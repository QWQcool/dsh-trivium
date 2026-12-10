/** Format 15 preparation and rollback with an existing v1 migration record. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { DIM } from "../lib/schema.js";
import { KERNEL_MARKER_NAME, KERNEL_VERSION, assertWorkspaceUpgradeIdle, upgradeDirectory, upgradeStatePath, workspaceIdentity } from "../lib/upgrade-state.js";

const require = createRequire(import.meta.url);
const { TriviumDB } = require("triviumdb");
const cli = fileURLToPath(new URL("./upgrade-kernel.mjs", import.meta.url));
const workspace = mkdtempSync(join(tmpdir(), "dsh-upgrade-p120-"));
const live = join(workspace, ".dsh");
const env = { ...process.env, DSH_HOME: join(workspace, "profile"), DSH_TRIVIUM_SETTINGS: join(workspace, "settings.json") };
process.env.DSH_HOME = env.DSH_HOME;
process.env.DSH_TRIVIUM_SETTINGS = env.DSH_TRIVIUM_SETTINGS;
const store = await import("../lib/store.js");

function run(command, failure, cwd = workspace, extra = []) {
  const child = spawnSync(process.execPath, [cli, command, cwd, ...extra], { env, encoding: "utf8", windowsHide: true });
  if (child.error) throw child.error;
  if (failure) {
    assert.equal(child.status, 1);
    assert.match(child.stderr, failure);
    return;
  }
  assert.equal(child.status, 0, child.stderr);
  return JSON.parse(child.stdout);
}

function files(root, subdir = root) {
  return readdirSync(subdir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap(entry => {
    const path = join(subdir, entry.name);
    if (entry.isDirectory()) return files(root, path);
    return [[relative(root, path), createHash("sha256").update(readFileSync(path)).digest("hex")]];
  });
}

try {
  mkdirSync(live);
  const dbPath = join(live, "trivium.tdb");
  const db = new TriviumDB(dbPath, { dim: DIM });
  const id = db.insert(Array(DIM).fill(0), { text: "original" });
  db.flush();
  db.close();
  writeFileSync(join(live, "trivium-handoff.json"), "original receipt\n");
  mkdirSync(join(live, "read-snapshots"));
  writeFileSync(join(live, "read-snapshots", "sentinel"), "original snapshot\n");
  const original = files(live);
  const previous = { version: 1, workspace: workspaceIdentity(workspace), attempt: randomUUID(), phase: "active",
    sourceFormat: 13, targetKernel: "0.9.2", source: "a".repeat(64), target: "b".repeat(64) };
  const previousDir = join(upgradeDirectory(workspace), previous.attempt, "before");
  mkdirSync(previousDir, { recursive: true });
  writeFileSync(join(previousDir, "retained-legacy"), "older rollback group\n");
  writeFileSync(upgradeStatePath(workspace), JSON.stringify(previous));

  assert.equal(run("status").mode, "migration");
  assert.equal(run("status").prepareRequired, true);
  await assert.rejects(store.openWorkspaceDb(workspace), { code: "WORKSPACE_UPGRADE_PREPARE_REQUIRED" });
  writeFileSync(upgradeStatePath(workspace), JSON.stringify({ ...previous, targetKernel: KERNEL_VERSION, attempt: randomUUID() }));
  await assert.rejects(store.openWorkspaceDb(workspace), { code: "WORKSPACE_UPGRADE_PREPARE_REQUIRED" });
  writeFileSync(upgradeStatePath(workspace), JSON.stringify(previous));
  const reader = store.openWorkspaceDbReadOnly(workspace);
  try { assert.equal(reader.getPayload(id).text, "original"); }
  finally { reader.close(); }
  assert.equal(run("check").source_format, 15);
  assert.deepEqual(files(live), original);
  console.log("ok opening for write requires preparation for this kernel and a retained library, while read-only access leaves the files intact");

  const prepared = run("prepare");
  const status = run("status");
  assert.equal(status.mode, "direct");
  assert.equal(status.activeFormat, 15);
  assert.equal(status.targetKernel, KERNEL_VERSION);
  assert.equal(status.prepareRequired, false);
  assert.deepEqual(JSON.parse(readFileSync(status.previousRecord, "utf8")), previous);
  assert.ok(existsSync(join(previousDir, "retained-legacy")));
  assert.deepEqual(files(status.before), original);
  assert.deepEqual(files(live), original);
  console.log("ok direct check and complete preparation preserve the prior journal and both file groups");

  // The capture has been renamed into place but the last journal update did not run.
  const { target, ...interrupted } = prepared;
  writeFileSync(upgradeStatePath(workspace), JSON.stringify({ ...interrupted, phase: "preparing" }));
  assert.throws(() => assertWorkspaceUpgradeIdle(workspace), { code: "WORKSPACE_UPGRADE_IN_PROGRESS" });
  assert.deepEqual(run("prepare"), prepared);
  assert.deepEqual(files(status.before), original);
  console.log("ok preparation resumes using the verified complete copy");

  const vector = join(status.before, "trivium.tdb.vec");
  const parked = join(workspace, "saved-vector");
  renameSync(vector, parked);
  run("status", /UPGRADE_DATA_CHANGED/);
  await assert.rejects(store.openWorkspaceDb(workspace), { code: "UPGRADE_DATA_CHANGED" });
  assert.deepEqual(files(live), original);
  renameSync(parked, vector);
  const sentinel = join(status.before, "read-snapshots", "sentinel");
  writeFileSync(sentinel, "modified snapshot\n");
  await assert.rejects(store.openWorkspaceDb(workspace), { code: "UPGRADE_DATA_CHANGED" });
  assert.deepEqual(files(live), original);
  writeFileSync(sentinel, "original snapshot\n");
  console.log("ok first write blocks a missing vector and altered snapshot before marking or touching the live library");

  const writer = await store.openWorkspaceDb(workspace);
  writer.updatePayload(id, { text: "newer checkpoint" });
  writer.flush();
  store.closeAll();
  assert.equal(readFileSync(join(live, KERNEL_MARKER_NAME), "utf8"), KERNEL_VERSION + "\n");
  const reopened = await store.openWorkspaceDb(workspace);
  assert.equal(reopened.getPayload(id).text, "newer checkpoint");
  store.closeAll();
  const newer = files(live);
  assert.deepEqual(run("prepare"), prepared);
  const receipt = join(status.before, "trivium-handoff.json");
  writeFileSync(receipt, "changed before rollback\n");
  run("rollback", /UPGRADE_DATA_CHANGED/);
  assert.deepEqual(files(live), newer);
  writeFileSync(receipt, "original receipt\n");
  const coordination = join(status.before, "trivium.tdb.lock");
  renameSync(coordination, parked);
  run("prepare", /UPGRADE_DATA_CHANGED/);
  run("rollback", /UPGRADE_DATA_CHANGED/);
  assert.deepEqual(files(live), newer);
  renameSync(parked, coordination);
  assert.equal(run("rollback").phase, "rolled-back");
  assert.deepEqual(files(live), original);
  assert.deepEqual(files(run("status").after), newer);
  assert.deepEqual(files(status.before), original);
  await assert.rejects(store.openWorkspaceDb(workspace), { code: "WORKSPACE_UPGRADE_PREPARE_REQUIRED" });
  assert.deepEqual(files(live), original);
  console.log("ok rollback refuses drift and restores the original group while archiving the new checkpoint");

  const fresh = join(workspace, "new-workspace");
  const newDb = await store.openWorkspaceDb(fresh);
  const newId = store.insertNode(newDb, { type: "decision", name: "fresh", text: "native 0.9.3 setup" });
  store.closeAll();
  assert.equal((await store.openWorkspaceDb(fresh)).getPayload(newId).text, "native 0.9.3 setup");
  console.log("ok a newly created library reopens without running prepare");
  store.closeAll();

  const config = await import("../lib/settings.js");
  const { acquireWorkspaceLock } = await import("../lib/workspace-lock.js");
  const sync = join(workspace, "sync");
  config.writeUiSettings({ gitSidecarEnabled: true });
  let graph = await store.openWorkspaceDb(sync);
  const entity = store.insertNode(graph, { type: "entity", name: "Service" });
  store.closeAll();
  config.writeUiSettings({ gitSidecarEnabled: false });
  graph = await store.openWorkspaceDb(sync);
  const local = store.insertNode(graph, { type: "decision", text: "Keep this local rule" });
  store.ensureLink(graph, local, entity, "about");
  graph.flush();
  store.closeAll();
  const baseline = config.readSidecarBaseline(sync);
  assert.deepEqual(run("prepare", null, sync).sidecarBaseline, baseline);
  config.writeUiSettings({ gitSidecarEnabled: true, pluginLocale: "en" });
  graph = await store.openWorkspaceDb(sync);
  store.insertNode(graph, { type: "decision", text: "After prepare" });
  store.closeAll();
  assert.notDeepEqual(config.readSidecarBaseline(sync), baseline);
  config.writeSidecarHash(fresh, "other-workspace");
  const lock = acquireWorkspaceLock(null, { maintenance: true, file: env.DSH_TRIVIUM_SETTINGS + ".lock" });
  assert.ok(lock.ok);
  try { run("rollback", /SETTINGS_BUSY/, sync); }
  finally { lock.release(); }
  assert.equal(run("status", null, sync).phase, "rolling-back");
  await assert.rejects(store.openWorkspaceDb(sync), { code: "WORKSPACE_UPGRADE_IN_PROGRESS" });
  assert.equal(run("rollback", null, sync).phase, "rolled-back");
  assert.deepEqual(config.readSidecarBaseline(sync), baseline);
  assert.equal(config.sidecarHashOf(fresh), "other-workspace");
  assert.equal(config.readUiSettings().pluginLocale, "en");
  graph = await store.openWorkspaceDb(sync);
  assert.equal(graph.getPayload(local).status, "active");
  assert.ok(store.hasEdge(graph, local, entity, "about"));
  store.closeAll();
  console.log("ok interrupted settings restore retries before writable reopen, preserving the local fact, edge and unrelated settings");

  const savedSettings = join(workspace, "saved-settings.json");
  const legacyBaseline = { fileHash: config.sidecarHashOf(sync), graphHash: "" };
  const previousArgs = ["--previous-settings", savedSettings];
  const oldJournal = run("prepare", null, sync);
  delete oldJournal.sidecarBaseline;
  writeFileSync(upgradeStatePath(sync), JSON.stringify(oldJournal));
  config.writeSidecarHash(sync, "after-legacy-prepare");
  run("rollback", /UPGRADE_SIDECAR_BASELINE_REQUIRED/, sync);
  const syncLive = join(sync, ".dsh");
  const untouched = files(syncLive);
  for (const hashes of [{ [fresh]: legacyBaseline.fileHash }, { [sync]: "a".repeat(64) }]) {
    writeFileSync(savedSettings, JSON.stringify({ sidecarHashByCwd: hashes }));
    run("rollback", /UPGRADE_SIDECAR_BASELINE_REQUIRED/, sync, previousArgs);
    assert.deepEqual(files(syncLive), untouched);
    assert.equal(config.sidecarHashOf(sync), "after-legacy-prepare");
  }
  assert.equal(run("status", null, sync).phase, "active");
  writeFileSync(savedSettings, JSON.stringify({ sidecarHashByCwd: { [sync]: legacyBaseline.fileHash } }));
  run("rollback", null, sync, previousArgs);
  assert.deepEqual(config.readSidecarBaseline(sync), legacyBaseline);
  console.log("ok older journals reject unrelated or stale settings and accept a matching file-only baseline");

  // Recreate an older tool stopping after moving the outgoing group. The
  // first retry then reaches the settings lock after restoring the library.
  const pending = run("prepare", null, sync);
  delete pending.sidecarBaseline;
  const runDir = join(upgradeDirectory(sync), pending.attempt);
  const restore = "restore-" + randomUUID();
  cpSync(join(runDir, "before"), join(runDir, restore), { recursive: true });
  writeFileSync(upgradeStatePath(sync), JSON.stringify({
    ...pending, phase: "rolling-back", restore, rollbackSource: pending.source,
  }));
  renameSync(syncLive, join(runDir, "after"));
  config.writeSidecarHash(sync, "newer");
  const busy = acquireWorkspaceLock(null, { maintenance: true, file: env.DSH_TRIVIUM_SETTINGS + ".lock" });
  assert.ok(busy.ok);
  try { run("rollback", /SETTINGS_BUSY/, sync, previousArgs); }
  finally { busy.release(); }
  assert.deepEqual(JSON.parse(readFileSync(upgradeStatePath(sync), "utf8")).sidecarBaseline, legacyBaseline);
  assert.equal(run("rollback", null, sync).phase, "rolled-back");
  assert.deepEqual(config.readSidecarBaseline(sync), legacyBaseline);
  graph = await store.openWorkspaceDb(sync);
  assert.equal(graph.getPayload(local).status, "active");
  assert.ok(store.hasEdge(graph, local, entity, "about"));
  store.closeAll();
  console.log("ok interrupted older rollback pins the baseline across a settings failure and preserves local facts on reopen");

  const empty = join(workspace, "no-baseline");
  config.writeUiSettings({ gitSidecarEnabled: false });
  await store.openWorkspaceDb(empty);
  store.closeAll();
  run("prepare", null, empty);
  config.writeSidecarHash(empty, "later-file", "later-graph");
  run("rollback", null, empty);
  assert.deepEqual(config.readSidecarBaseline(empty), { fileHash: "", graphHash: "" });
  console.log("ok restoring an absent baseline clears only that workspace's later hashes");
} finally {
  store.closeAll();
  rmSync(workspace, { recursive: true, force: true });
}
