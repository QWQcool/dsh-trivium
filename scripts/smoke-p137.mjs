/** Exercise the shipped offline commands against moved, isolated native libraries. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = realpathSync(mkdtempSync(join(tmpdir(), "trivium-move-")));
const settings = join(root, "profile", "trivium.json");
process.env.DSH_HOME = join(root, "profile");
process.env.DSH_TRIVIUM_SETTINGS = settings;
const cli = fileURLToPath(new URL("./upgrade-kernel.mjs", import.meta.url));
const store = await import("../lib/store.js");
const docs = await import("../lib/document-evidence.js");
const handoff = await import("../lib/handoff.js");
const snapshots = await import("../lib/read-snapshots.js");
const config = await import("../lib/settings.js");
const { upgradeStatePath, workspaceIdentity } = await import("../lib/upgrade-state.js");
const { acquireWorkspaceLock } = await import("../lib/workspace-lock.js");

function run(args, failure, nodeOptions = []) {
  const child = spawnSync(process.execPath, [...nodeOptions, cli, ...args], { encoding: "utf8", windowsHide: true });
  if (child.error) throw child.error;
  assert.equal(child.status, failure ? 1 : 0, child.stderr || child.stdout);
  if (failure) return assert.match(child.stderr, failure);
  return JSON.parse(child.stdout);
}

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).sort((a,b) => a.name.localeCompare(b.name)).map(item => {
    const path = join(dir, item.name);
    return [item.name, item.isDirectory() ? files(path) : createHash("sha256").update(readFileSync(path)).digest("hex")];
  });
}

const old = join(root, "Old project");
const cwd = join(root, "新项目");
const move = ["relocate", cwd, "--from", old];
const live = join(cwd, ".dsh");
const assignment = { ticketId: "ticket", assignmentId: "one", workerId: "worker" };
const envelope = {
  version: 1, projectScopeId: "project", ...assignment, eventId: "event", sessionId: "session",
  sourceTurns: [{ role: "user", text: "Keep the archive." }],
  candidates: [{ type: "decision", text: "Keep the archive.", quote: "Keep the archive." }],
};
try {
  mkdirSync(join(old, "manual"), { recursive: true });
  writeFileSync(join(old, "manual", "rules.md"), "Keep the archive.");
  const db = await store.openWorkspaceDb(old);
  const source = docs.importEvidenceDirectory(db, { workspace: old, dir: "manual" }).added[0];
  await handoff.configureHandoff(old, { projectScopeId: "project", assignments: [assignment] });
  const receipt = await handoff.submitHandoff(old, envelope);
  const snapshot = snapshots.createReadSnapshot(db, old);
  store.closeAll();
  config.writeSidecarHash(old, "old-hash");
  run(["prepare", old]);
  renameSync(old, cwd);
  const original = files(root);
  assert.equal(run(["status", cwd]).relocation, "required");
  await assert.rejects(store.openWorkspaceDb(cwd), { code: "WORKSPACE_RELOCATION_REQUIRED" });
  run(["relocate", cwd, "--from", join(root, "unrelated")], /RELOCATION_CONFLICT/);
  const preview = run(move);
  assert.equal(preview.handoffReceipts, 1);
  assert.equal(preview.settings.sidecarHashMoved, true);
  assert.deepEqual(files(root), original);
  console.log("ok preview checks ownership and retained files with no writes");

  const journal = JSON.parse(readFileSync(upgradeStatePath(cwd)));
  const before = join(cwd, ".dsh-trivium-upgrade", journal.attempt, "before");
  const retained = files(before);
  const archivedInbox = join(before, "trivium-handoff.json");
  const saved = readFileSync(archivedInbox);
  writeFileSync(archivedInbox, "changed");
  run(move, /UPGRADE_DATA_CHANGED/);
  writeFileSync(archivedInbox, saved);
  writeFileSync(upgradeStatePath(cwd), JSON.stringify({ ...journal, phase: "preparing" }));
  run(move, /UPGRADE_OPERATION_PENDING/);
  writeFileSync(upgradeStatePath(cwd), JSON.stringify(journal));
  const confirm = [...move, "--confirm", preview.previewId];
  const extra = join(live, "pending-example");
  writeFileSync(extra, "later");
  run(confirm, /RELOCATION_CHANGED/);
  rmSync(extra);
  config.writeSidecarHash(old, "changed-hash");
  run(confirm, /RELOCATION_CHANGED/);
  config.writeSidecarHash(old, "old-hash");
  config.writeUiSettings({ pluginLocale: "en" });
  const busy = acquireWorkspaceLock(cwd, { maintenance: true });
  assert.ok(busy.ok);
  try { run(confirm, /UPGRADE_BUSY/); } finally { busy.release(); }
  console.log("ok changed backup, unfinished operation, stale preview and busy writer refuse adoption");

  const lock = acquireWorkspaceLock(null, { file: settings + ".lock", maintenance: true });
  assert.ok(lock.ok);
  try { run(confirm, /SETTINGS_BUSY/); } finally { lock.release(); }
  assert.equal(run(["status", cwd]).relocation, "required");
  // Fail the final settings rename in the child, after both local replacements.
  const fault = join(root, "fail-rename.cjs");
  writeFileSync(fault, `
    const fs = require("node:fs"), rename = fs.renameSync;
    fs.renameSync = (from, to) => {
      if (to === process.env.DSH_TRIVIUM_SETTINGS) throw new Error("synthetic settings rename failure");
      return rename(from, to);
    };
    require("node:module").syncBuiltinESMExports();
  `);
  run(confirm, /synthetic settings rename failure/, ["--require", fault]);
  assert.ok(config.listedWorkspaces().includes(old));
  writeFileSync(join(live, "trivium-handoff.json.12345678-1234-1234-1234-123456789012.tmp"), "partial");
  const pending = run(["status", cwd]);
  assert.equal(pending.relocation, "pending");
  assert.equal(pending.previewId, preview.previewId);
  await assert.rejects(store.openWorkspaceDb(cwd), { code: "WORKSPACE_RELOCATION_PENDING" });
  run(["rollback", cwd], /WORKSPACE_RELOCATION_PENDING/);
  assert.equal(run(confirm).applied, true);
  assert.equal(run(confirm).changed, false);
  assert.deepEqual(config.listedWorkspaces(), [cwd]);
  assert.equal(config.readUiSettings().pluginLocale, "en");
  assert.equal(config.sidecarHashOf(cwd), "old-hash");
  assert.equal(config.sidecarHashOf(old), "");
  assert.equal(existsSync(old), false);
  assert.deepEqual(handoff.handoffReceipt(cwd, envelope), receipt);
  assert.equal((await handoff.submitHandoff(cwd, envelope)).replayed, true);
  assert.equal(snapshots.getReadSnapshot(cwd, snapshot.snapshotId).snapshotId, snapshot.snapshotId);
  assert.equal(run(["status", cwd]).before, before);
  assert.deepEqual(files(before), retained);
  console.log("ok interrupted relocation resumes, preserves the inbox, snapshot and registry, and is idempotent");

  const [group] = run(["sources", cwd]).directories;
  assert.ok(source.sourceId.includes(group.sourceRoot));
  const bind = ["rebind", cwd, "--from", group.sourceRoot, "--dir", "manual"];
  const plan = run(bind);
  assert.equal(plan.counts.unchanged, 1);
  assert.equal(run([...bind, "--confirm", plan.previewId]).applied, true);
  const reopened = await store.openWorkspaceDb(cwd);
  assert.deepEqual(docs.importEvidenceDirectory(reopened, { workspace: cwd, dir: "manual" }).unchanged, [source.sourceId]);
  store.closeAll();
  console.log("ok directory listing and explicit rebinding reuse the original source via the public import path");

  const later = join(root, "second move");
  renameSync(cwd, later);
  const again = ["relocate", later, "--from", cwd];
  run([...again, "--confirm", run(again).previewId]);
  config.writeSidecarHash(later, "later-file", "later-graph");
  assert.equal(run(["rollback", later]).phase, "rolled-back");
  assert.deepEqual(config.readSidecarBaseline(later), { fileHash: "old-hash", graphHash: "" });
  assert.equal(config.sidecarHashOf(old), "");
  const restored = run(["status", later]);
  assert.deepEqual(files(restored.before), retained);
  assert.deepEqual(handoff.handoffReceipt(later, envelope), receipt);
  assert.equal(snapshots.getReadSnapshot(later).snapshotId, snapshot.snapshotId);
  assert.ok(existsSync(join(restored.after, "trivium-document-roots.json")));
  assert.equal(JSON.parse(readFileSync(handoff.handoffPath(later))).workspace, workspaceIdentity(later));
  console.log("ok rollback after two moves adapts the restored inbox and preserves both complete groups");

  const fresh = join(root, "fresh");
  const moved = join(root, "moved");
  await store.openWorkspaceDb(fresh);
  store.closeAll();
  renameSync(fresh, moved);
  const simple = ["relocate", moved, "--from", fresh];
  const prior = files(root);
  const planOnly = run(simple);
  assert.deepEqual(files(root), prior);
  assert.equal(planOnly.upgradeRecord, false);
  run([...simple, "--confirm", planOnly.previewId]);
  assert.ok(config.listedWorkspaces().includes(moved));
  assert.equal(existsSync(upgradeStatePath(moved)), false);
  console.log("ok a fresh library with no upgrade journal can move without inventing an upgrade");

  const inboxOnly = join(root, "worker");
  const adopted = join(root, "owner");
  await handoff.configureHandoff(inboxOnly, { projectScopeId: "project", assignments: [assignment] });
  const waiting = await handoff.submitHandoff(inboxOnly, envelope);
  renameSync(inboxOnly, adopted);
  assert.equal(run(["status", adopted]).relocation, "required");
  await assert.rejects(store.openWorkspaceDb(adopted), { code: "WORKSPACE_RELOCATION_REQUIRED" });
  run(["prepare", adopted], /WORKSPACE_RELOCATION_REQUIRED/);
  const inboxMove = ["relocate", adopted, "--from", inboxOnly];
  run([...inboxMove, "--confirm", run(inboxMove).previewId]);
  assert.equal(existsSync(store.dbPathFor(adopted)), false);
  assert.deepEqual(handoff.handoffReceipt(adopted, envelope), waiting);
  await store.openWorkspaceDb(adopted);
  console.log("ok a queued inbox can move before the first database open");
} finally {
  store.closeAll();
  rmSync(root, { recursive: true, force: true });
}
