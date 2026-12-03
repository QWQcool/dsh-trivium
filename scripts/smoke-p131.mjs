/** Broken extraction answers must survive a host restart and preserve good rows. */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const root = mkdtempSync(join(tmpdir(), "trivium-response-"));
process.env.DSH_HOME = join(root, "home");
process.env.DSH_TRIVIUM_SETTINGS = join(root, "settings.json");
const { apply, workspaceStatus } = await import("../lib/index.js");
const { distill, extractOutcome, loadPendingWindows, parseModelJson, savePending } = await import("../lib/extract.js");
const { openWorkspaceDb, closeAll } = await import("../lib/store.js");

const cwd = join(root, "workspace");
const text = "The archive retains invoices for seven years.";
const fact = { type: "decision", name: "Archive retention", text, quote: text };
const turns = [{ role: "user", text, seq: 10, messageId: "first", recorded: true }];
const logs = [];
let calls = 0;

async function start(answer) {
  const handlers = new Map();
  const ctx = {
    llm: { async *stream() {
      calls++;
      yield { type: "text-delta", index: 0, text: answer };
      yield { type: "finish", reason: { kind: "stop" } };
    } },
    logger: () => ({ warn(value) { logs.push(String(value)); }, info() {}, error() {}, debug() {} }),
    inject(_deps, run) { run(ctx); },
    effect(run) { run(); },
    on(event, handler) { handlers.set(event, handler); return () => {}; },
    tools: { register() { return () => {}; } },
  };
  apply(ctx, {});
  const session = {
    id: "new-session-" + calls,
    header: { cwd },
    requestHeader: () => ({ config: { provider: "fixture", model: "fixture" } }),
  };
  await handlers.get("agent/created")({ agent: { session, inject() {} } });
  return workspaceStatus(cwd).lastExtract;
}

try {
  const db = await openWorkspaceDb(cwd);
  const list = JSON.stringify([fact]);
  const valid = JSON.stringify({ candidates: [fact] });
  for (const raw of [list, valid, "Here is the result: " + valid, "```json\n" + valid + "\n```"]) {
    assert.deepEqual(parseModelJson(raw), [{ ...fact, via: "model" }]);
  }
  const run = raw => distill({ db, turns, sessionId: "parser", llmCall: async () => raw });
  for (const raw of ["[]", '{"candidates":[]}', "```json\n[]\n```"]) {
    assert.equal(extractOutcome(await run(raw)).consume, true, "valid empty list");
  }
  for (const raw of ["no answer", "{broken", valid.slice(0, -1), "{}", '{"candidates":{}}',
    '```json\n{"candidates":[]}\n```\n```json\n' + valid + '\n```',
    '{"candidates":[null]}', '{"candidates":[{"type":"decision","text":42}]}']) {
    const result = await run(raw);
    assert.equal(result.llmFailure.code, "EXTRACT_INVALID_RESPONSE");
    assert.equal(extractOutcome(result).consume, false);
    assert.equal(result.applied.length, 0);
  }
  console.log("ok valid empty, fenced, wrapped and array answers remain distinct from malformed output");

  await savePending(cwd, { sessionId: "original", turns });
  const marker = "synthetic-private-provider-content";
  const broken = await start("{broken " + marker);
  assert.equal(broken.llmFailed, true);
  assert.equal(broken.llmFailure.code, "EXTRACT_INVALID_RESPONSE");
  assert.equal(JSON.stringify([broken, logs]).includes(marker), false);
  assert.deepEqual(loadPendingWindows(cwd)[0].turns, turns);
  assert.equal(calls, 1);
  closeAll();
  console.log("ok malformed answer preserves the source, reports a safe error and stops retrying");

  const partial = await start(JSON.stringify({ candidates: [fact, null] }));
  assert.equal(partial.llmFailure.code, "EXTRACT_INVALID_RESPONSE");
  assert.equal(partial.applied, 1);
  assert.equal(loadPendingWindows(cwd).length, 1);
  assert.equal(calls, 2);
  closeAll();

  const recovered = await start(valid);
  assert.equal(recovered.llmFailed, false);
  assert.equal(calls, 3);
  assert.deepEqual(loadPendingWindows(cwd), []);
  const reopened = await openWorkspaceDb(cwd);
  const facts = reopened.allNodeIds().map(id => reopened.getPayload(id)).filter(row => row.text === text);
  assert.equal(facts.length, 1);
  assert.equal(facts[0].source.messageId, "first");
  console.log("ok a partial reply preserves its good row and a fresh host settles the corrected replay once");
} finally {
  closeAll();
  if (dirname(resolve(root)) === resolve(tmpdir())) rmSync(root, { recursive: true, force: true });
}
