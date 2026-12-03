/** Exercise the registered diagnostics against isolated live, closed and incomplete libraries. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import tdb from "triviumdb";

const root = realpathSync(mkdtempSync(join(tmpdir(), "trivium-status-")));
process.env.DSH_HOME = join(root, "home");
process.env.DSH_TRIVIUM_SETTINGS = join(root, "settings.json");
const store = await import("../lib/store.js");
const { registerMemoryApi } = await import("../lib/server.js");
const { KERNEL_MARKER_NAME, KERNEL_VERSION, relocationPath, upgradeDirectory } = await import("../lib/upgrade-state.js");
const { handoffPath } = await import("../lib/handoff.js");
let server;
registerMemoryApi({ webServer: { register(route) { server = createServer(route.handler); } } },
  { liveOptions: () => ({}), status: {} });

function snapshot(dir) {
  return readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).map(entry => {
    const file = join(dir, entry.name);
    if (entry.isDirectory()) return [entry.name, snapshot(file)];
    return [entry.name, statSync(file, { bigint: true }).mtimeNs, createHash("sha256").update(readFileSync(file)).digest("hex")];
  });
}

async function get(cwd, route = "status", expected = 200) {
  const url = new URL("/api/dsh-trivium/" + route, "http://127.0.0.1:" + server.address().port);
  if (cwd) url.searchParams.set("cwd", cwd);
  const response = await fetch(url, { headers: { connection: "close" } });
  const data = await response.json();
  assert.equal(response.status, expected, JSON.stringify(data));
  return data;
}

function seed(cwd, marked = true) {
  const dir = join(cwd, ".dsh");
  mkdirSync(dir, { recursive: true });
  const db = new tdb.TriviumDB(store.dbPathFor(cwd), { dim: 1024 });
  try {
    db.insertWithId(101, Array(1024).fill(0), { type: "decision", text: "Keep this one fact.", status: "active" });
    db.flush();
  } finally { db.close(); }
  if (marked) writeFileSync(join(dir, KERNEL_MARKER_NAME), KERNEL_VERSION + "\n");
}

try {
  const fixtures = join(root, "closed");
  const closed = join(fixtures, "closed"), prepare = join(fixtures, "prepare");
  const fresh = join(fixtures, "new"), missing = join(fixtures, "old-location");
  const damaged = join(fixtures, "incomplete"), moved = join(fixtures, "moved");
  const noLock = join(fixtures, "no-lock"), remnants = join(fixtures, "old-folder");
  const legacy = join(fixtures, "format13"), future = join(fixtures, "future");
  const live = join(root, "live");
  const db = await store.openWorkspaceDb(live);
  seed(closed);
  seed(prepare, false);
  seed(noLock);
  unlinkSync(store.dbPathFor(noLock) + ".lock");
  mkdirSync(join(remnants, ".dsh"), { recursive: true });
  writeFileSync(join(remnants, ".dsh", "trivium-document-roots.json"), "{}");
  seed(moved);
  writeFileSync(handoffPath(moved), JSON.stringify({
    version: 1, workspace: missing, projectScopeId: "test", assignments: [], entries: [],
  }));
  mkdirSync(fresh);
  for (const [cwd, format] of [[legacy, 13], [future, 99], [damaged, null]]) {
    const dir = join(cwd, ".dsh");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, KERNEL_MARKER_NAME), KERNEL_VERSION + "\n");
    // Only the format gate reads these synthetic headers. Never open them as databases.
    if (format) writeFileSync(store.dbPathFor(cwd), Buffer.from([84, 86, 68, 66, format, 0]));
    else writeFileSync(store.dbPathFor(cwd) + ".vec", "orphan");
  }
  const settings = JSON.stringify({ gitSidecarEnabled: true, workspaces: [closed, prepare, fresh, missing, damaged, moved, legacy, future, noLock, remnants] });
  writeFileSync(process.env.DSH_TRIVIUM_SETTINGS, settings);
  const before = snapshot(fixtures);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  assert.equal((await get()).nodeCount, db.nodeCount());
  const observed = await get(closed);
  assert.equal(observed.dbHealth.state, "ready");
  assert.equal(observed.nodeCount, 1);
  assert.equal(observed.databaseDimensions, 1024);
  assert.deepEqual(observed.workspaces.find(w => w.cwd === closed),
    { cwd: closed, path: store.dbPathFor(closed), nodeCount: 1, open: false });
  assert.equal((await get(closed, "integrity")).nodes, 1);
  assert.deepEqual((await get(closed, "supersede-proposals")).proposals, []);
  assert.equal(store.getOpenWorkspaceDb(closed), null);
  assert.equal((await get()).cwd, live);
  assert.equal(store.getOpenWorkspaceDb(live), db);
  assert.equal((await get(live)).nodeCount, db.nodeCount());
  console.log("ok live handles stay usable and closed diagnostics preserve the active workspace");

  const gated = await get(prepare);
  assert.equal(gated.dbHealth.state, "prepareRequired");
  assert.equal(gated.nodeCount, 1);
  assert.equal(gated.databaseDimensions, 1024);
  for (const [cwd, state] of [[legacy, "migrationRequired"], [future, "newerFormat"],
    [damaged, "corrupt"], [moved, "relocationRequired"], [missing, "missing"], [noLock, "missingLock"], [remnants, "corrupt"]]) {
    const status = await get(cwd);
    assert.equal(status.dbHealth.state, state);
    assert.equal(status.nodeCount, null);
    assert.equal(store.getOpenWorkspaceDb(cwd), null);
  }
  assert.equal((await get(join(root, "unknown"))).dbHealth.state, "unselected");
  assert.equal((await get(fresh)).dbHealth.state, "uninitialized");
  await get(missing, "supersede-proposals", 409);
  await get(missing, "nodes", 409);
  await get(fresh, "integrity", 409);
  assert.equal(existsSync(missing), false);
  assert.equal(existsSync(store.dbPathFor(noLock) + ".lock"), false);
  assert.deepEqual(snapshot(fixtures), before);
  assert.equal(readFileSync(process.env.DSH_TRIVIUM_SETTINGS, "utf8"), settings);
  console.log("ok format, missing, damaged and moved libraries preserve all files, timestamps and settings");

  const otherWriter = new tdb.TriviumDB(store.dbPathFor(closed), { dim: 1024 });
  try {
    assert.equal((await get(closed)).dbHealth.state, "locked");
    assert.equal((await get()).cwd, live);
  } finally { otherWriter.close(); }
  assert.equal((await get(closed)).dbHealth.state, "ready");
  console.log("ok a busy library is isolated and can be probed again after its writer closes");

  mkdirSync(upgradeDirectory(moved));
  writeFileSync(relocationPath(moved), "{}");
  assert.equal((await get(moved)).dbHealth.state, "relocationPending");
  assert.equal((await get(prepare, "nodes", 409)).code, "WORKSPACE_UPGRADE_PREPARE_REQUIRED");
  await get(fresh, "nodes");
  assert.ok(store.getOpenWorkspaceDb(fresh), "first ordinary use can still initialize a new library");
  await get(closed, "nodes");
  assert.ok(store.getOpenWorkspaceDb(closed), "the temporary reader released its native lock");
  console.log("ok relocation and preparation gates remain visible, and ordinary opens still work");
} finally {
  if (server.listening) await new Promise(resolve => server.close(resolve));
  store.closeAll();
  rmSync(root, { recursive: true, force: true });
}
