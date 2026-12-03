/** Same-message siblings and replays through the production extraction path. */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = mkdtempSync(join(tmpdir(), "trivium-p130-"));
process.env.DSH_HOME = join(root, "home");
process.env.DSH_TRIVIUM_SETTINGS = join(root, "settings.json");
const store = await import("../lib/store.js");
const { distill } = await import("../lib/extract.js");

async function replay(cwd, turns, candidates) {
  const db = await store.openWorkspaceDb(cwd);
  const result = await distill({
    db, turns, sessionId: "same-event",
    llmCall: async () => JSON.stringify({ candidates }),
  });
  assert.equal(result.llmFailed, false);
  assert.deepEqual(result.unverified ?? [], []);
  return store.findByType(db, "decision").map(({ id, payload }) => ({
    id, text: payload.text, uri: payload.uri, quote: payload.source.quote, updatedAt: payload.updatedAt,
  })).sort((a, b) => a.id - b.id);
}

async function checkSiblings(name, statements, { sharedQuote = false, messageId = name } = {}) {
  const cwd = join(root, name);
  const text = statements.join("；");
  const turns = [{ role: "user", text, messageId, seq: 4, recorded: true }];
  const candidates = statements.map(statement => ({
    type: "decision", name: "Atlas", text: statement, quote: sharedQuote ? text : statement,
  }));
  const first = await replay(cwd, turns, candidates);
  assert.deepEqual(first.map(row => row.text).sort(), [...statements].sort());
  for (const row of first) {
    assert.ok(row.uri);
    assert.equal(row.quote, sharedQuote ? text : row.text);
  }
  assert.equal(new Set(first.map(row => row.uri)).size, statements.length);
  store.closeAll();
  assert.deepEqual(await replay(cwd, turns, [...candidates].reverse()), first);
  store.closeAll();
  console.log("ok", name);
}

try {
  await checkSiblings("independent-quotes", ["Atlas 审计日志保留 30 天", "Atlas 访问密钥每 90 天轮换"]);
  await checkSiblings("shared-quote-equal-values", ["Atlas 审计日志保留 30 天", "Atlas 备份保留 30 天"], { sharedQuote: true });
  await checkSiblings("sequence-and-negation", ["允许自动发布到预览环境", "不允许自动发布到预览环境"], { messageId: null });
  await checkSiblings("substring-scope", ["审计日志需要归档保存", "离线环境审计日志需要归档保存"], { sharedQuote: true });
  await checkSiblings("different-values", ["Atlas 重试间隔 1.5 秒", "Atlas 重试间隔 5.1 秒"], { sharedQuote: true });
  await checkSiblings("case-sensitive-identifiers", ["Atlas 导出字段为 jobID", "Atlas 导出字段为 jobId"], { sharedQuote: true });

  const cwd = join(root, "legacy");
  const text = "Atlas 审计日志保留 30 天。";
  const turns = [{ role: "user", text, messageId: "legacy", recorded: true }];
  const db = await store.openWorkspaceDb(cwd);
  const uri = "ctx://decision/legacy-atlas";
  const id = store.insertNode(db, {
    type: "decision", name: "Atlas", text, uri,
    source: { messageId: "legacy", sessionId: "same-event", role: "user", quote: text, quoteMatch: "exact" },
  });
  const rewritten = { type: "decision", name: "Atlas", text: "Atlas 审计日志保留 30 天", quote: text };
  const rows = await replay(cwd, turns, [rewritten]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, id);
  assert.equal(rows[0].uri, uri);
  console.log("ok legacy identity survives a formatting-only retry");
} finally {
  store.closeAll();
  rmSync(root, { recursive: true, force: true });
}
