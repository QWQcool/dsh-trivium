#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  constants, copyFileSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, unlinkSync,
} from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { atomicWriteFile } from "../lib/atomic.js";
import { databaseDimension, openExistingDatabaseReadOnly, validateDatabaseDimension } from "../lib/database-dimensions.js";
import { DATABASE_FORMAT, KERNEL_VERSION, assertWorkspaceUpgradeIdle, needsWorkspaceKernelMarker, readDatabaseFormat, readUpgradeRecord, readUpgradeState, relocationPath,
  fileDigest, fingerprint, requireDirectLock, upgradeDirectory, upgradeStatePath, upgradingPhases, verifyPreparedLibrary, walk, workspaceIdentity } from "../lib/upgrade-state.js";
import { acquireWorkspaceLock } from "../lib/workspace-lock.js";
import { readSidecarBaseline, relocateWorkspaceSettings, settingsFilePath, writeSidecarHash } from "../lib/settings.js";
import { assertHandoffLocation, handoffPath, readHandoffRecord } from "../lib/handoff-state.js";

const require = createRequire(import.meta.url);
const databaseName = "trivium.tdb";
const targetKernel = KERNEL_VERSION;
const targetFormat = DATABASE_FORMAT;
const isDatabaseFile = name => name === databaseName || name.startsWith(databaseName + ".");
const sidecar = name => !isDatabaseFile(name);

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

function entry(path) {
  try { return lstatSync(path); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
}

function directory(path) {
  const stat = entry(path);
  if (stat && !stat.isDirectory()) fail("UPGRADE_PATH_INVALID", `Expected a regular directory at ${path}`);
  return !!stat;
}

function format(dir) {
  return directory(dir) ? readDatabaseFormat(join(dir, databaseName)) : null;
}

async function verify(path, expected) {
  if (await fingerprint(path) !== expected)
    fail("UPGRADE_DATA_CHANGED", `Files changed at ${path}. Keep both copies and inspect the upgrade state.`);
}

function copyTree(source, destination, include = () => true) {
  mkdirSync(destination, { mode: 0o700 });
  for (const item of walk(source)) {
    if (!include(item.path.split(sep)[0])) continue;
    const target = join(destination, item.path);
    if (item.directory) mkdirSync(target, { mode: 0o700 });
    else copyFileSync(join(source, item.path), target, constants.COPYFILE_EXCL);
  }
}

function move(cwd, from, to) {
  const inside = path => {
    const tail = relative(cwd, path);
    return tail && !isAbsolute(tail) && tail.split(sep)[0] !== "..";
  };
  if (!directory(from) || !inside(realpathSync(from)) || !inside(join(realpathSync(dirname(to)), basename(to))) || entry(to))
    fail("UPGRADE_LAYOUT_CONFLICT", `Cannot safely move ${from} to ${to}`);
  renameSync(from, to);
}

// The journal is persisted before either rename. These are the only three
// layouts owned by this operation, including a crash between the renames.
async function exchange(cwd, { live, saved, incoming, outgoingDigest, incomingDigest }) {
  const hasLive = directory(live), hasSaved = directory(saved), hasIncoming = directory(incoming);
  if (hasLive && !hasSaved && hasIncoming) {
    await verify(live, outgoingDigest);
    await verify(incoming, incomingDigest);
    move(cwd, live, saved);
  } else if (hasLive && hasSaved && !hasIncoming) {
    await verify(saved, outgoingDigest);
    await verify(live, incomingDigest);
    return;
  } else if (!hasLive && hasSaved && hasIncoming) {
    await verify(saved, outgoingDigest);
    await verify(incoming, incomingDigest);
  } else fail("UPGRADE_LAYOUT_CONFLICT", "Unexpected workspace layout. All directories were retained for inspection.");
  move(cwd, incoming, live);
}

function save(cwd, state, phase, extra = {}) {
  const next = { ...state, ...extra, phase };
  atomicWriteFile(upgradeStatePath(cwd), JSON.stringify(next, null, 2) + "\n", { mode: 0o600 });
  return next;
}

function paths(cwd, state) {
  const run = join(upgradeDirectory(cwd), state.attempt);
  if (!directory(run)) fail("UPGRADE_LAYOUT_CONFLICT", `Missing upgrade directory at ${run}`);
  return { live: join(cwd, ".dsh"), run, old: join(run, "before"), newer: join(run, "after"), ready: join(run, "ready") };
}

function startAttempt(cwd, previous, sourceFormat, mode) {
  const state = { version: 1, workspace: workspaceIdentity(cwd), attempt: randomUUID(), sourceFormat, mode, targetKernel,
    sidecarBaseline: readSidecarBaseline(cwd) };
  const run = join(upgradeDirectory(cwd), state.attempt);
  mkdirSync(run, { mode: 0o700 });
  if (previous) atomicWriteFile(join(run, "previous-state.json"), JSON.stringify(previous, null, 2) + "\n", { mode: 0o600 });
  return save(cwd, state, "preparing");
}

function checkKernel() {
  if (require("triviumdb/package.json").version !== targetKernel)
    fail("UPGRADE_KERNEL_REQUIRED", `Install the TDB ${targetKernel} dependencies first.`);
}

function official({ upstream, tool, python }, source, destination, execute) {
  if (!upstream) fail("UPGRADE_TOOL_REQUIRED", `Pass --upstream with a TriviumDB v${targetKernel} checkout and its built migration tool.`);
  const script = join(resolve(upstream), "scripts", "migrate.py");
  const args = [script, "--source", source, "--destination", destination, execute ? "--execute" : "--check", "--storage", "mmap"];
  if (tool) args.push("--tool", resolve(tool));
  const result = spawnSync(python || (process.platform === "win32" ? "python" : "python3"), args,
    { encoding: "utf8", windowsHide: true, maxBuffer: 256 * 1024, env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
  if (result.error) throw result.error;
  if (result.status !== 0) fail("UPGRADE_TOOL_FAILED", result.stderr.trim() || result.stdout.trim() || "The official migrator failed.");
  const report = JSON.parse(result.stdout);
  if (report.tool !== "tdb-migrate-2" || report.protocol !== 1 || !report.checked ||
      report.committed !== execute || report.target_format !== targetFormat ||
      !Number.isSafeInteger(report.facts?.nodes) || report.facts.nodes < 0) fail("UPGRADE_TOOL_RESULT", "The official migration receipt did not match the workspace contract.");
  try { validateDatabaseDimension(report.facts?.dimension); }
  catch { fail("UPGRADE_TOOL_RESULT", "The official migration receipt did not report a valid database dimension."); }
  return report;
}

function readDatabase(path) {
  return openExistingDatabaseReadOnly(require("triviumdb").TriviumDB, join(path, databaseName));
}

function checkDatabaseIdle(path) {
  const file = join(path, databaseName);
  const stat = entry(file);
  if (!stat) return;
  if (!stat.isFile()) fail("UPGRADE_PATH_INVALID", `Expected a regular database file at ${file}`);
  try { readDatabase(path).close(); }
  catch (error) {
    // A damaged upgraded library must still be eligible for rollback.
    if (!["TDB_MIGRATION_REQUIRED", "TDB_CORRUPTED_FILE", "TDB_UNSUPPORTED_DATABASE_VERSION"].includes(error.code)) throw error;
  }
}

function checkApplicationIdle(cwd) {
  const lock = acquireWorkspaceLock(cwd, { maintenance: true });
  if (!lock.ok) fail("UPGRADE_BUSY", "Stop the workspace host and wait for any pending write to finish.");
  lock.release();
}

function requireLegacy(path) {
  const version = format(path);
  if (version === targetFormat) fail("UPGRADE_ALREADY_CURRENT", "This library opens directly. Use prepare to retain a complete copy before the first write with the new kernel.");
  if (version === null || version < 5 || version >= targetFormat)
    fail("UPGRADE_SOURCE_FORMAT", "Choose an existing legacy .dsh/trivium.tdb created by your previous TDB version.");
  return version;
}

function requireCurrent(path) {
  if (format(path) !== targetFormat)
    fail("UPGRADE_SOURCE_FORMAT", `Prepare requires an existing format ${targetFormat} library. Use check and migrate for legacy formats.`);
}

async function prepare(cwd, state) {
  assertHandoffLocation(cwd);
  const live = join(cwd, ".dsh");
  const resuming = state?.mode === "direct" && state.phase === "preparing";
  if (!resuming && upgradingPhases.has(state?.phase))
    fail("UPGRADE_OPERATION_PENDING", "Finish the recorded migration or rollback first. See status.");
  requireCurrent(live);
  if (state?.mode === "direct" && state.phase === "active" && state.targetKernel === targetKernel) {
    await verifyPreparedLibrary(cwd, state);
    return state;
  }

  checkKernel();
  checkApplicationIdle(cwd);
  // Hold the native read lease during the copy so a second writer cannot open
  // the database. The journal also stops participating hosts and sidecar writes.
  const db = readDatabase(live);
  try {
    if (!resuming) state = startAttempt(cwd, state, targetFormat, "direct");
    const source = await fingerprint(live);
    if (state.source && state.source !== source)
      fail("UPGRADE_DATA_CHANGED", "The live library changed during preparation. Keep the files and inspect the upgrade state.");
    state = save(cwd, state, "preparing", { source });
    const { old, run } = paths(cwd, state);
    if (directory(old)) {
      await verifyPreparedLibrary(cwd, state);
    } else {
      const captured = join(run, "capture-" + randomUUID());
      copyTree(live, captured);
      await verify(captured, source);
      await verify(live, source);
      move(cwd, captured, old);
    }
    return save(cwd, state, "active", { target: source, facts: { dimension: databaseDimension(db), nodes: db.nodeCount() } });
  } finally { db.close(); }
}

async function activate(cwd, state) {
  const { live, old, ready } = paths(cwd, state);
  if (directory(live) && !directory(old)) {
    checkApplicationIdle(cwd);
    checkDatabaseIdle(live);
  }
  await exchange(cwd, { live, saved: old, incoming: ready, outgoingDigest: state.source, incomingDigest: state.target });
  return save(cwd, state, "active");
}

async function migrate(cwd, state, args) {
  assertHandoffLocation(cwd);
  if (state?.phase === "active") {
    if (format(paths(cwd, state).live) !== targetFormat) fail("UPGRADE_LAYOUT_CONFLICT", "The active library differs from its upgrade record.");
    return state;
  }
  if (state?.phase === "activating") return activate(cwd, state);
  if (state?.phase === "rolling-back") fail("UPGRADE_ROLLBACK_PENDING", "Resume rollback before starting an upgrade.");
  if (state?.mode === "direct" && state.phase === "preparing")
    fail("UPGRADE_OPERATION_PENDING", "Resume prepare or cancel it with rollback. See status.");
  const live = join(cwd, ".dsh");
  const sourceFormat = requireLegacy(live);
  if (!args.upstream) fail("UPGRADE_TOOL_REQUIRED", `Pass --upstream with the official TriviumDB v${targetKernel} migration checkout.`);
  checkKernel();
  checkApplicationIdle(cwd);
  state = startAttempt(cwd, state, sourceFormat, "migration");
  const { run, ready } = paths(cwd, state);
  const source = await fingerprint(live);
  const native = join(run, "native");
  const trial = official(args, join(live, databaseName), join(run, "checked"), false);
  if (trial.source_format !== sourceFormat) fail("UPGRADE_SOURCE_FORMAT", "The source format changed before migration.");
  await verify(live, source);
  const report = official(args, join(live, databaseName), native, true);
  if (report.facts.dimension !== trial.facts.dimension || report.facts.nodes !== trial.facts.nodes)
    fail("UPGRADE_TOOL_RESULT", "The conversion receipt disagrees with the checked source dimension or node count.");
  if (report.source_format !== sourceFormat) fail("UPGRADE_SOURCE_FORMAT", "The source format changed while the migrator was running.");
  if (!directory(native)) fail("UPGRADE_TOOL_RESULT", "The official migrator did not publish a directory.");
  await verify(live, source);
  copyTree(live, ready, sidecar);
  if (await fingerprint(live, sidecar) !== await fingerprint(ready, sidecar))
    fail("UPGRADE_DATA_CHANGED", "The pending and workspace files changed during staging.");
  for (const name of readdirSync(native).filter(name => name === "database.tdb" || name.startsWith("database.tdb."))) {
    const path = join(native, name);
    if (!entry(path)?.isFile() || name === "database.tdb.migration") fail("UPGRADE_TOOL_RESULT", `Unverified migration output at ${path}`);
    copyFileSync(path, join(ready, databaseName + name.slice("database.tdb".length)), constants.COPYFILE_EXCL);
  }
  if (format(ready) !== targetFormat) fail("UPGRADE_TOOL_RESULT", "The staged database format is invalid.");
  const db = readDatabase(ready);
  try {
    if (databaseDimension(db) !== report.facts.dimension || db.nodeCount() !== report.facts.nodes)
      fail("UPGRADE_TOOL_RESULT", "The staged database differs from the conversion receipt.");
  } finally { db.close(); }
  state = save(cwd, state, "activating", { source, target: await fingerprint(ready), facts: report.facts });
  return activate(cwd, state);
}

async function rollbackBaseline(cwd, state, old, args) {
  if (state.sidecarBaseline) return state.sidecarBaseline;
  // Old journals only captured .dsh. A retained JSONL can be an unconsumed
  // pull, so its bytes cannot establish which snapshot the old graph applied.
  const jsonl = join(old, "trivium.jsonl");
  if (!entry(jsonl)) return { fileHash: "", graphHash: "" };
  if (!args["previous-settings"])
    fail("UPGRADE_SIDECAR_BASELINE_REQUIRED", "This older journal has a retained JSONL. Supply --previous-settings with the matching saved pre-upgrade settings file.");
  const file = resolve(args["previous-settings"]);
  if (!entry(file)?.isFile()) fail("UPGRADE_ARGUMENTS", "Expected the saved pre-upgrade settings file.");
  const baseline = readSidecarBaseline(state.retainedWorkspace || cwd, file);
  // A matching file digest prevents an older host from treating a stale
  // snapshot as incoming on reopen. Older settings may lack the graph digest.
  if (baseline.fileHash !== await fileDigest(jsonl) || (baseline.graphHash && !/^[0-9a-f]{64}$/.test(baseline.graphHash)))
    fail("UPGRADE_SIDECAR_BASELINE_REQUIRED", "Saved settings do not match this workspace's retained JSONL. Supply matching pre-upgrade settings or recover the complete library, journal and settings from one backup.");
  return baseline;
}

async function rollback(cwd, state, args) {
  if (!state) fail("UPGRADE_NO_ROLLBACK", "This workspace has no recorded upgrade.");
  if (state.phase === "rolled-back") return state;
  if (state.phase === "preparing") {
    const live = join(cwd, ".dsh");
    if (state.mode === "direct") {
      requireCurrent(live);
      if (state.source) await verify(live, state.source);
    } else requireLegacy(live);
    return save(cwd, state, "rolled-back");
  }
  const { live, old, newer, run } = paths(cwd, state);
  if (state.phase === "activating") {
    if (!directory(live)) {
      await verify(old, state.source);
      move(cwd, old, live);
      return save(cwd, state, "rolled-back");
    }
    if (!directory(old)) {
      await verify(live, state.source);
      return save(cwd, state, "rolled-back");
    }
    state = await activate(cwd, state);
  }
  if (state.phase === "active") {
    if (!directory(live) || entry(newer)) fail("UPGRADE_LAYOUT_CONFLICT", "The active upgrade layout changed.");
    checkApplicationIdle(cwd);
    checkDatabaseIdle(live);
    await verifyPreparedLibrary(cwd, state);
    const sidecarBaseline = await rollbackBaseline(cwd, state, old, args);
    const restore = "restore-" + randomUUID();
    copyTree(old, join(run, restore));
    await verify(join(run, restore), state.source);
    // Keep the original recovery group byte-for-byte intact. Only the working
    // copy of a relocated inbox needs a different physical owner on restore.
    let restoreDigest = state.source;
    if (state.retainedWorkspace && state.retainedWorkspace !== state.workspace) {
      const inbox = join(run, restore, "trivium-handoff.json");
      const record = readHandoffRecord(inbox);
      if (record) {
        if (record.workspace !== state.retainedWorkspace) fail("UPGRADE_LAYOUT_CONFLICT", "The retained inbox belongs to a different workspace.");
        writeRecord(inbox, { ...record, workspace: state.workspace });
        restoreDigest = await fingerprint(join(run, restore));
      }
    }
    state = save(cwd, state, "rolling-back", { restore, rollbackSource: await fingerprint(live), restoreDigest, sidecarBaseline });
  }
  if (!state.sidecarBaseline) {
    // An interrupted older rollback may already have moved one or both
    // groups. Pin the verified settings before continuing any part of it.
    await verifyPreparedLibrary(cwd, state);
    const sidecarBaseline = await rollbackBaseline(cwd, state, old, args);
    state = save(cwd, state, "rolling-back", { sidecarBaseline });
  }
  const { sidecarBaseline } = state;
  const incoming = join(run, state.restore);
  if (state.mode === "direct") requireDirectLock(directory(incoming) ? incoming : live);
  await exchange(cwd, { live, saved: newer, incoming, outgoingDigest: state.rollbackSource, incomingDigest: state.restoreDigest ?? state.source });
  // Keep the journal blocking opens until the shared settings agree with the
  // restored library. Retrying after a failed settings replacement is safe.
  writeSidecarHash(cwd, sidecarBaseline.fileHash, sidecarBaseline.graphHash);
  return save(cwd, state, "rolled-back", { sidecarBaseline });
}

function writeRecord(file, record) {
  atomicWriteFile(file, JSON.stringify(record, null, 2) + "\n", { mode: 0o600 });
}

function relocationInProgress(cwd) {
  const file = relocationPath(cwd), stat = entry(file);
  if (!stat) return null;
  if (!stat.isFile()) fail("RELOCATION_INVALID", "Invalid relocation journal.");
  const record = JSON.parse(readFileSync(file, "utf8"));
  if (record?.version !== 1 || !isAbsolute(record.from) || record.to !== workspaceIdentity(cwd)
      || !/^[a-f0-9]{64}$/.test(record.previewId) || !/^[a-f0-9]{64}$/.test(record.libraryId))
    fail("RELOCATION_INVALID", "Restore the relocation journal for this workspace.");
  return record;
}

function maintenanceLibrary(cwd, command) {
  const live = join(cwd, ".dsh");
  const version = format(live);
  if (version === null) {
    // Workers can submit to an inbox before its first owner opens a database.
    if (command !== "relocate" || !entry(handoffPath(cwd))?.isFile())
      fail("UPGRADE_SOURCE_FORMAT", "Choose a moved workspace containing its complete library.");
    needsWorkspaceKernelMarker(cwd, readUpgradeRecord(cwd));
  }
  if (version !== null && (version < 5 || version > targetFormat))
    fail("UPGRADE_SOURCE_FORMAT", "Use the maintenance tool compatible with this database format.");
  return { live, version };
}

async function withMaintenanceLock(cwd, options, fn) {
  const lock = acquireWorkspaceLock(cwd, { ...options, maintenance: true });
  if (!lock.ok) fail("UPGRADE_BUSY", "Stop all hosts and wait for the current workspace operation to finish.");
  try { return await fn(); }
  finally { lock.release(); }
}

// The user moves the complete project while offline. Explicitly adopt just
// the matching physical identities, without modifying database or backup files.
async function relocate(cwd, args, { live, version }) {
  const fromPath = resolve(args.from), to = workspaceIdentity(cwd);
  const from = process.platform === "win32" ? fromPath.toLowerCase() : fromPath;
  if (from === to || entry(join(fromPath, ".dsh", databaseName)) || entry(upgradeStatePath(fromPath)) || entry(handoffPath(fromPath)))
    fail("RELOCATION_SOURCE_ACTIVE", "Supply the previous physical path after moving the whole project. A second library at that path is ambiguous.");
  const settingsFile = settingsFilePath();
  const settingsRelative = relative(live, settingsFile);
  if (!isAbsolute(settingsRelative) && settingsRelative.split(sep)[0] !== "..")
    fail("RELOCATION_CONFLICT", "Use a shared settings file outside the library being relocated.");
  const pending = relocationInProgress(cwd);
  if (pending && pending.from !== from) fail("RELOCATION_CONFLICT", "Resume using the original --from path shown by status.");
  const state = readUpgradeRecord(cwd);
  if (upgradingPhases.has(state?.phase))
    fail("UPGRADE_OPERATION_PENDING", "Restore the original project path and finish the interrupted upgrade or rollback before relocating.");
  let retainedWorkspace = state?.retainedWorkspace || from;
  if (state) {
    const layout = paths(cwd, state);
    if (state.phase === "active" || directory(layout.old)) await verify(layout.old, state.source);
    if (state.phase === "active" && version !== targetFormat)
      fail("UPGRADE_LAYOUT_CONFLICT", "The active library format differs from the recorded upgrade.");
    if (state.phase === "active") {
      const retained = readHandoffRecord(join(layout.old, "trivium-handoff.json"));
      if (retained && ![from, to, state.retainedWorkspace].includes(retained.workspace))
        fail("RELOCATION_CONFLICT", "The retained inbox belongs to another workspace.");
      if (retained) retainedWorkspace = retained.workspace;
    }
  }
  const inbox = handoffPath(cwd);
  if (entry(inbox) && !entry(inbox).isFile()) fail("RELOCATION_CONFLICT", "Expected a regular handoff file.");
  const handoff = readHandoffRecord(inbox);
  const settings = relocateWorkspaceSettings(fromPath, cwd, { dryRun: true });
  const owners = [state, handoff].filter(Boolean).map(record => record.workspace);
  if (owners.some(owner => owner !== from && owner !== to)
      || (!pending && owners.includes(to) && !owners.includes(from) && settings.changed))
    fail("RELOCATION_CONFLICT", "The previous path must match the upgrade journal and handoff owner.");
  const journal = state && { ...state, workspace: to, retainedWorkspace };
  const movedInbox = handoff && { ...handoff, workspace: to };
  const library = await fingerprint(live, name => !["trivium-write.lock", "trivium-handoff.json", "trivium-handoff.json.lock"].includes(name)
    && !/^trivium-handoff\.json\.[0-9a-f-]{36}\.tmp$/.test(name));
  // Hash the intended final records so a crash between their individual
  // atomic replacements can resume with the original confirmation.
  const libraryId = createHash("sha256").update(JSON.stringify({
    from, to, library, journal, movedInbox, settingsFile,
  })).digest("hex");
  if (pending && pending.libraryId !== libraryId)
    fail("RELOCATION_CONFLICT", "The library, records or settings location changed during relocation. Restore the matching files and resume.");
  const previewId = createHash("sha256").update(libraryId + settings.revision).digest("hex");
  const changed = Boolean(pending || owners.includes(from) || settings.changed);
  const result = { workspace: cwd, from: fromPath, previewId, pending: !!pending, changed, applied: false,
    activeFormat: version, upgradeRecord: !!state, handoffReceipts: handoff?.entries.length || 0, settingsFile, settings,
    next: "Use sources and rebind for imported directories before importing from their new locations." };
  if (!args.confirm || !changed) return result;
  if (args.confirm !== previewId) fail("RELOCATION_CHANGED", "The workspace changed. Preview relocation again.");
  relocateWorkspaceSettings(fromPath, cwd, { beforeWrite(current) {
    if (current.revision !== settings.revision) fail("RELOCATION_CHANGED", "The registry changed. Preview relocation again.");
    writeRecord(relocationPath(cwd), { version: 1, from, to, previewId, libraryId });
    if (handoff?.workspace === from) writeRecord(inbox, movedInbox);
    if (state) writeRecord(upgradeStatePath(cwd), journal);
  } });
  unlinkSync(relocationPath(cwd));
  return { ...result, pending: false, applied: true };
}

async function maintenance(command, cwd, args) {
  const { live, version } = maintenanceLibrary(cwd, command);
  if (command !== "relocate") {
    assertWorkspaceUpgradeIdle(cwd);
    assertHandoffLocation(cwd);
  }
  const execute = async () => {
    // A native read lease also excludes a live writer. A missing lock file
    // must never be created as a side effect of preview.
    let db;
    if (version === targetFormat) {
      if (!entry(join(live, databaseName + ".lock"))?.isFile())
        fail("UPGRADE_LAYOUT_CONFLICT", "Restore the complete library including the database coordination file.");
      db = readDatabase(live);
    }
    try {
      if (command === "relocate") return await relocate(cwd, args, { live, version });
      requireCurrent(live);
      const docs = await import("../lib/document-evidence.js");
      if (command === "sources") return { workspace: cwd, directories: docs.listEvidenceDirectories(db, { workspace: cwd }) };
      const options = { workspace: cwd, from: args.from, dir: args.dir };
      return args.confirm
        ? docs.rebindEvidenceDirectory(db, { ...options, previewId: args.confirm })
        : docs.previewEvidenceRebind(db, options);
    } finally { db?.close(); }
  };
  if (!args.confirm) return execute();
  return withMaintenanceLock(cwd, {}, () => command === "relocate"
    ? withMaintenanceLock(cwd, { file: join(live, "trivium-handoff.json.lock") }, execute)
    : execute());
}

function check(cwd, _state, args) {
  const live = join(cwd, ".dsh");
  if (format(live) === targetFormat) {
    checkKernel();
    const db = readDatabase(live);
    try {
      return { mode: "direct", source_format: targetFormat, target_format: targetFormat, checked: true, committed: false,
        facts: { dimension: databaseDimension(db), nodes: db.nodeCount() } };
    } finally { db.close(); }
  }
  const sourceFormat = requireLegacy(live);
  const report = official(args, join(live, databaseName), join(upgradeDirectory(cwd), "check-" + randomUUID()), false);
  if (report.source_format !== sourceFormat) fail("UPGRADE_SOURCE_FORMAT", "The source format changed during the check.");
  return report;
}

const help = `Usage: dsh-trivium-upgrade <status|check|prepare|migrate> <workspace> [--upstream <checkout>] [--tool <executable>] [--python <command>]
       dsh-trivium-upgrade rollback <workspace> [--previous-settings <saved-settings-for-older-journals>]
       dsh-trivium-upgrade relocate <new-workspace> --from <old-absolute-workspace> [--confirm <previewId>]
       dsh-trivium-upgrade sources <workspace>
       dsh-trivium-upgrade rebind <workspace> --from <old-absolute-directory-or-digest> --dir <new-relative-directory> [--confirm <previewId>]
Move the complete offline project first. Preview relocation, then repeat with its previewId.
Rebind each imported directory before previewing and confirming its next document import.
Stop all workspace hosts first. Use prepare before upgrading an existing format ${targetFormat} library in place.
For older formats, use check and migrate with the official TDB v${targetKernel} migration tool.
Resume an interrupted operation with prepare, migrate, or rollback according to status.`;

const operations = { check, prepare, migrate, rollback };

async function run(argv) {
  if (!argv.length || argv.includes("--help") || argv.includes("-h")) { console.log(help); return; }
  const [command, workspace, ...rest] = argv;
  const maintaining = ["relocate", "sources", "rebind"].includes(command);
  if (!(maintaining || command === "status" || Object.hasOwn(operations, command)) || !workspace || workspace.startsWith("-"))
    fail("UPGRADE_ARGUMENTS", help);
  const args = {};
  const allowed = command === "relocate" ? ["--from", "--confirm"] : command === "rebind" ? ["--from", "--dir", "--confirm"]
    : maintaining ? [] : ["--upstream", "--tool", "--python"];
  if (command === "rollback") allowed.push("--previous-settings");
  for (let i = 0; i < rest.length; i += 2) {
    const key = rest[i].slice(2), value = rest[i + 1];
    if (!allowed.includes(rest[i]) || !value || value.startsWith("--") || args[key])
      fail("UPGRADE_ARGUMENTS", help);
    args[key] = value;
  }
  if ((command === "relocate" && (!args.from || !isAbsolute(args.from))) ||
      (command === "rebind" && (!args.from || !args.dir)) ||
      (args.confirm && !/^[a-f0-9]{64}$/.test(args.confirm))) fail("UPGRADE_ARGUMENTS", help);
  const cwd = realpathSync(resolve(workspace)), base = upgradeDirectory(cwd);
  if (!directory(cwd)) fail("UPGRADE_PATH_INVALID", "Choose an existing workspace directory.");
  if (command === "status") {
    const state = readUpgradeRecord(cwd);
    const pending = relocationInProgress(cwd);
    let owner = state?.workspace;
    if (entry(handoffPath(cwd))?.isFile()) {
      try {
        const inboxOwner = readHandoffRecord(handoffPath(cwd))?.workspace;
        if (inboxOwner && inboxOwner !== workspaceIdentity(cwd)) owner = inboxOwner;
      }
      catch { /* A damaged inbox must not hide upgrade recovery information. */ }
    }
    if (pending || (owner && owner !== workspaceIdentity(cwd))) {
      console.log(JSON.stringify({ workspace: cwd, phase: state?.phase || "none",
        relocation: pending ? "pending" : "required", from: pending?.from || owner,
        previewId: pending?.previewId, next: upgradingPhases.has(state?.phase)
          ? "Return to the previous path and finish the interrupted operation."
          : "Run relocate with --from, then repeat with --confirm and the previewId." }, null, 2));
      return;
    }
    const layout = state && directory(join(base, state.attempt)) ? paths(cwd, state) : null;
    const live = join(cwd, ".dsh");
    let activeFormat;
    try { activeFormat = format(live); } catch (error) { activeFormat = error.code || "unreadable"; }
    let prepareRequired = false;
    if (activeFormat === targetFormat && !upgradingPhases.has(state?.phase)) {
      try {
        if (needsWorkspaceKernelMarker(cwd, state)) await verifyPreparedLibrary(cwd, state);
      }
      catch (error) {
        if (error.code !== "WORKSPACE_UPGRADE_PREPARE_REQUIRED") throw error;
        prepareRequired = true;
      }
    }
    const previous = layout && join(layout.run, "previous-state.json");
    console.log(JSON.stringify({ workspace: cwd, phase: state?.phase || "none", activeFormat, prepareRequired,
      targetKernel: state?.targetKernel ?? null,
      mode: state ? (state.mode ?? "migration") : null, sourceFormat: state?.sourceFormat ?? null,
      before: layout && directory(layout.old) ? layout.old : null, after: layout && directory(layout.newer) ? layout.newer : null,
      previousRecord: previous && entry(previous)?.isFile() ? previous : null }, null, 2));
    return;
  }
  const live = join(cwd, ".dsh");
  const hostHomes = [join(homedir(), ".dsh"), process.env.DSH_HOME].filter(Boolean);
  const liveIdentity = directory(live) ? workspaceIdentity(live) : null;
  if (hostHomes.some(path => entry(path) && workspaceIdentity(path) === liveIdentity))
    fail("UPGRADE_PATH_INVALID", "Choose a workspace library. The global DeepSeek Harness profile cannot be switched.");
  if (maintaining && !args.confirm) {
    console.log(JSON.stringify(await maintenance(command, cwd, args), null, 2));
    return;
  }
  if (maintaining) maintenanceLibrary(cwd, command);
  if (!directory(base)) mkdirSync(base, { mode: 0o700 });
  const lockFile = join(base, "operation.lock");
  if (entry(lockFile) && !entry(lockFile).isFile()) fail("UPGRADE_PATH_INVALID", `Invalid lock at ${lockFile}`);
  const lock = acquireWorkspaceLock(cwd, { file: lockFile, maintenance: true });
  if (!lock.ok) fail("UPGRADE_BUSY", "Another upgrade operation owns the workspace.");
  try {
    const result = maintaining ? await maintenance(command, cwd, args)
      : await operations[command](cwd, readUpgradeState(cwd), args);
    console.log(JSON.stringify(result, null, 2));
  } finally { lock.release(); }
}

try { await run(process.argv.slice(2)); }
catch (error) {
  console.error(`${error.code || "UPGRADE_FAILED"}: ${error.message}`);
  process.exitCode = 1;
}
