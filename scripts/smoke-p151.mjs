/** p151 — 1.0 batch pending review, sidecar conflict preview/adopt, and maintenance wizard contract. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = mkdtempSync(join(tmpdir(), "trivium-p151-"));
process.env.DSH_HOME = join(root, "home");
process.env.DSH_TRIVIUM_SETTINGS = join(root, "settings.json");

const e = await import("../lib/extract.js");
const s = await import("../lib/store.js");
const sidecar = await import("../lib/sidecar.js");
const { reviewPendingBatch } = await import("../lib/pending-review.js");
const { registerMemoryApi } = await import("../lib/server.js");
const { writeUiSettings } = await import("../lib/settings.js");
const { readChanges } = await import("../lib/change-log.js");

const cwd = join(root, "ws-batch");
const conflictCwd = join(root, "ws-conflict");
writeUiSettings({ embeddingDimensions: 8, gitSidecarEnabled: true });

let server;
try {
  // 1) Batch pending review (confirm + dismiss + stale ETag + oversized guard + real HTTP).
  const db = await s.openWorkspaceDb(cwd);
  const turns = [{ role: "user", text: "部署配置待确认。", seq: 1, recorded: true, messageId: "m-1" }];
  const c1 = { type: "decision", name: "超时", text: "请求超时固定为 12 秒。", quote: "超时", reason: "source-unverified" };
  const c2 = { type: "decision", name: "重试", text: "失败重试最多 3 次。", quote: "重试", reason: "source-unverified" };
  const c3 = { type: "decision", name: "日志", text: "日志保留 45 天。", quote: "日志", reason: "source-unverified" };
  const c4 = {
    type: "decision",
    name: "超长",
    text: Array.from({ length: 28 }, (_, i) => `服务节点${i + 1}需要独立校验超时与重试策略；`).join(""),
    quote: "超长",
    reason: "source-unverified",
  };

  await e.savePending(cwd, { sessionId: "batch-s1", turns, unverified: [c1, c2, c3, c4], sourceReviewKey: e.sourceReviewKey(turns) });
  const summary0 = e.pendingSummary(cwd);
  const win0 = summary0.windows[0];
  assert.equal(win0.unverified.length, 4);

  // Oversized candidate must fail before writing any item in a confirm batch.
  await assert.rejects(
    reviewPendingBatch(cwd, db, {
      action: "confirm",
      sessionId: win0.sessionId,
      etag: win0.etag,
      candidateIds: [win0.unverified[0].id, win0.unverified[3].id],
    }),
    (err) => err.status === 422 && err.code === "PENDING_REVIEW_INVALID_CANDIDATE",
  );
  assert.equal(e.pendingSummary(cwd).windows[0].unverified.length, 4);

  // Start real loopback HTTP server via registerMemoryApi.
  let handler;
  const ctx = {
    effect: (fn) => fn(),
    webServer: { register: (entry) => { handler = entry.handler; return () => {}; } },
  };
  registerMemoryApi(ctx, { liveOptions: () => ({ gitSidecarEnabled: true }), status: () => ({ ok: true }) });
  server = createServer((req, res) => {
    handler(req, res).catch((err) => {
      res.statusCode = 500;
      res.end(String(err));
    });
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const reqJson = async (method, path, body) => {
    const resp = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { "content-type": "application/json", origin: baseUrl },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: resp.status, data: await resp.json() };
  };

  // Batch confirm c1 + c2 over HTTP.
  const confirmed = await reqJson("POST", `/api/dsh-trivium/pending/review-batch?cwd=${encodeURIComponent(cwd)}`, {
    action: "confirm",
    sessionId: win0.sessionId,
    etag: win0.etag,
    candidateIds: [win0.unverified[0].id, win0.unverified[1].id],
  });
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.data.settledCount, 2);
  assert.equal(confirmed.data.results.every((r) => r.settled && Number.isSafeInteger(r.nodeId)), true);

  // Stale ETag rejected cleanly.
  const stale = await reqJson("POST", `/api/dsh-trivium/pending/review-batch?cwd=${encodeURIComponent(cwd)}`, {
    action: "dismiss",
    sessionId: win0.sessionId,
    etag: win0.etag,
    candidateIds: [win0.unverified[2].id],
  });
  assert.equal(stale.status, 409);
  assert.equal(stale.data.code, "PENDING_REVIEW_STALE");

  // Batch dismiss remaining c3 + c4 with fresh ETag.
  const win1 = e.pendingSummary(cwd).windows[0];
  assert.equal(win1.unverified.length, 2);
  const dismissed = await reqJson("POST", `/api/dsh-trivium/pending/review-batch?cwd=${encodeURIComponent(cwd)}`, {
    action: "dismiss",
    sessionId: win1.sessionId,
    etag: win1.etag,
    candidateIds: win1.unverified.map((c) => c.id),
  });
  assert.equal(dismissed.status, 200);
  assert.equal(dismissed.data.settledCount, 2);
  assert.equal(e.pendingSummary(cwd).windows.length, 0);
  assert.equal(readChanges(cwd).entries.filter((r) => r.action === "pending-reviewed").length, 4);
  console.log("ok batch pending review confirms, dismisses, enforces stale ETag, and logs audit receipts");

  // 2) Sidecar conflict preview + explicit CAS adopt over HTTP.
  let cdb = await s.openWorkspaceDb(conflictCwd);
  const baseId = s.insertNode(cdb, { type: "decision", name: "api-port", text: "API port is 8080.", uri: "ctx://decision/base-port" });
  sidecar.writeSidecarNow(conflictCwd, cdb, { force: true });
  const initialJsonl = readFileSync(sidecar.sidecarPath(conflictCwd), "utf8");

  // Mutate both local DB (without overwriting baseline sidecar) and external JSONL file to trigger a real dual-change conflict.
  writeUiSettings({ embeddingDimensions: 8, gitSidecarEnabled: false });
  s.insertNode(cdb, { type: "decision", name: "local-only", text: "Local branch keeps debug logs.", uri: "ctx://decision/local-only" });
  cdb.flush();
  s.closeWorkspaceDb(conflictCwd, cdb);
  const incomingJsonl =
    initialJsonl.replace("API port is 8080.", "API port is 9090.") +
    JSON.stringify({ op: "node", uri: "ctx://decision/remote-only", type: "decision", name: "remote-only", text: "Remote branch enforces TLS 1.3.", status: "active" }) +
    "\n";
  writeFileSync(sidecar.sidecarPath(conflictCwd), incomingJsonl, "utf8");
  writeUiSettings({ embeddingDimensions: 8, gitSidecarEnabled: true });

  cdb = await s.openWorkspaceDb(conflictCwd);
  assert.equal(sidecar.sidecarHealth(conflictCwd).ok, false);

  const preview = await reqJson("GET", `/api/dsh-trivium/sidecar/conflict?cwd=${encodeURIComponent(conflictCwd)}`);
  assert.equal(preview.status, 200);
  assert.equal(preview.data.ok, true);
  assert.equal(preview.data.onlyLocal, 1);
  assert.equal(preview.data.onlyFile, 1);
  assert.equal(preview.data.modified, 1);
  assert.match(preview.data.fileHash, /^[a-f0-9]{64}$/);

  // Wrong expectedFileHash rejected with 409 SIDECAR_CHANGED.
  const staleAdopt = await reqJson("POST", `/api/dsh-trivium/sidecar/adopt?cwd=${encodeURIComponent(conflictCwd)}`, {
    expectedFileHash: "0".repeat(64),
  });
  assert.equal(staleAdopt.status, 409);
  assert.equal(staleAdopt.data.code, "SIDECAR_CHANGED");

  // Matching expectedFileHash adopts cleanly and clears health alert.
  const adopted = await reqJson("POST", `/api/dsh-trivium/sidecar/adopt?cwd=${encodeURIComponent(conflictCwd)}`, {
    expectedFileHash: preview.data.fileHash,
  });
  assert.equal(adopted.status, 200);
  assert.equal(adopted.data.action, "adopted");
  assert.equal(sidecar.sidecarHealth(conflictCwd).ok, true);
  const texts = s.listNodes(cdb).map((n) => n.text);
  assert.ok(texts.includes("API port is 9090."));
  assert.ok(texts.includes("Remote branch enforces TLS 1.3."));
  assert.ok(!texts.includes("Local branch keeps debug logs."));
  assert.ok(baseId > 0);
  console.log("ok sidecar conflict preview and CAS adopt resolve dual-change conflicts safely");

  // 3) Verify client bundle stays synced with src/client/* and reflects 1.0 ergonomics & cuts.
  const clientSrc = readFileSync(fileURLToPath(new URL("../lib/client.js", import.meta.url)), "utf8");
  assert.match(clientSrc, /data-pending-batch/);
  assert.match(clientSrc, /data-maintenance-wizard/);
  assert.match(clientSrc, /data-sidecar-conflict-actions/);
  assert.match(clientSrc, /data-advanced-queries/);
  assert.match(clientSrc, /data-chips-view/);
  assert.doesNotMatch(clientSrc, /sessionLayerEnabled/);
  assert.doesNotMatch(clientSrc, /recallAnchor/);
  console.log("ok client.js bundle includes 1.0 controls and excludes removed session-layer / anchor-recall controls");
} finally {
  if (server) await new Promise((done) => server.close(done));
  s.closeAll();
  rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
