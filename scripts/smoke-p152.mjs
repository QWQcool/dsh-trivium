/** p152 — 1.0 `./read` public export contract and runtime host discovery hook (Route B foundation). */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = mkdtempSync(join(tmpdir(), "trivium-p152-"));
process.env.DSH_HOME = join(root, "home");
process.env.DSH_TRIVIUM_SETTINGS = join(root, "settings.json");

const readPub = await import("../lib/read-public.js");
const discovery = await import("../lib/host-discovery.js");
const store = await import("../lib/store.js");
const { registerMemoryApi } = await import("../lib/server.js");
const { writeUiSettings } = await import("../lib/settings.js");

const cwd = join(root, "project");
writeUiSettings({ embeddingDimensions: 8 });

let server;
try {
  // 1) Contract version and core read exports exist.
  assert.equal(readPub.READ_CONTRACT_VERSION, 1);
  for (const name of [
    "openWorkspaceDbReadOnly",
    "buildShortMapReport",
    "searchNodes",
    "formatHit",
    "listNodes",
    "listIncomingBusiness",
    "searchEntity",
    "resumeTask",
    "previewTaskChanges",
    "listTaskCheckpoints",
    "createReadSnapshot",
    "getReadSnapshot",
    "queryReadSnapshot",
    "querySnapshotDirectory",
    "checkRevisionIntegrity",
    "readHostDiscovery",
    "hostDiscoveryPath",
    "isHostProcessAlive",
  ]) {
    assert.equal(typeof readPub[name], "function", `missing export ${name} on ./read`);
  }

  // 2) Opening a workspace publishes runtime discovery outside `.dsh/` (zero workspace pollution).
  const db = await store.openWorkspaceDb(cwd);
  store.insertNode(db, { type: "entity", name: "Bridge", text: "Bridge", uri: "u:bridge" });
  const factId = store.insertNode(db, { type: "decision", name: "mode", text: "External readers use read-only mode.", uri: "u:mode" });
  const entityId = store.findByType(db, "entity")[0].id;
  store.ensureLink(db, entityId, factId, "about");
  db.flush();

  const dshFiles = readdirSync(join(cwd, ".dsh"));
  assert.equal(dshFiles.some((name) => name.includes("host")), false, ".dsh/ must not contain ephemeral host discovery files");
  const live = readPub.readHostDiscovery(cwd);
  assert.equal(live.ok, true);
  assert.equal(live.present, true);
  assert.equal(live.alive, true);
  assert.equal(live.stale, false);
  assert.equal(live.record.pid, process.pid);
  assert.ok(existsSync(live.path));

  // 3) Loopback HTTP server updates baseUrl in discovery; non-loopback URLs are rejected.
  assert.throws(() => discovery.publishHostDiscovery(cwd, { baseUrl: "http://example.com:8080" }), {
    code: "HOST_DISCOVERY_INVALID_URL",
  });
  let handler;
  const ctx = {
    effect: (fn) => fn(),
    webServer: { register: (entry) => { handler = entry.handler; return () => {}; } },
  };
  registerMemoryApi(ctx, { liveOptions: () => ({}), status: () => ({ ok: true }) });
  server = createServer((req, res) => { handler(req, res).catch(() => { res.statusCode = 500; res.end(); }); });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const port = server.address().port;
  const resp = await fetch(`http://127.0.0.1:${port}/api/dsh-trivium/status?cwd=${encodeURIComponent(cwd)}`);
  assert.equal(resp.status, 200);
  const afterHttp = readPub.readHostDiscovery(cwd);
  assert.equal(afterHttp.record.baseUrl, `http://127.0.0.1:${port}`);

  // 4) Foreign PID is never deleted by clearHostDiscovery; closing own DB clears own record.
  assert.equal(discovery.clearHostDiscovery(cwd, { pid: process.pid + 999999 }).cleared, false);
  store.closeWorkspaceDb(cwd, db);
  const afterClose = readPub.readHostDiscovery(cwd);
  assert.equal(afterClose.present, false);
  assert.equal(afterClose.alive, false);

  // 5) Stale PID and corrupt discovery files fail closed cleanly.
  discovery.publishHostDiscovery(cwd, { pid: 99999999, baseUrl: `http://127.0.0.1:${port}` });
  const stale = readPub.readHostDiscovery(cwd);
  assert.equal(stale.ok, true);
  assert.equal(stale.present, true);
  assert.equal(stale.alive, false);
  assert.equal(stale.stale, true);

  writeFileSync(discovery.hostDiscoveryPath(cwd), "{broken", "utf8");
  const corrupt = readPub.readHostDiscovery(cwd);
  assert.equal(corrupt.ok, false);
  assert.equal(corrupt.code, "HOST_DISCOVERY_INVALID");

  // 6) Offline direct readOnly consumer uses `./read` cleanly after host exits.
  const ro = readPub.openWorkspaceDbReadOnly(cwd);
  try {
    const map = readPub.buildShortMapReport(ro, 400);
    assert.match(map.text, /entity:Bridge/);
    const hits = readPub.searchNodes(ro, "read-only mode");
    assert.ok(hits.some((h) => Number(h.id) === factId));
    const integrity = readPub.checkRevisionIntegrity(ro);
    assert.equal(integrity.ok, true);
  } finally {
    ro.close();
  }
  console.log("ok 1.0 ./read public export and runtime host discovery passed");
} finally {
  if (server) await new Promise((done) => server.close(done));
  store.closeAll();
  rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
