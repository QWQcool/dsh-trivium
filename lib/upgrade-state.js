import { createHash } from "node:crypto";
import { closeSync, createReadStream, lstatSync, openSync, readFileSync, readdirSync, readSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import { atomicWriteFile } from "./atomic.js";

const require = createRequire(import.meta.url);
export const KERNEL_VERSION = require("../package.json").dependencies.triviumdb;
export const DATABASE_FORMAT = 15;
export const KERNEL_MARKER_NAME = "trivium-kernel";
const databaseName = "trivium.tdb";
const markerContent = KERNEL_VERSION + "\n";
const kernelMarker = cwd => join(cwd, ".dsh", KERNEL_MARKER_NAME);

export const upgradeDirectory = cwd => join(resolve(cwd), ".dsh-trivium-upgrade");
export const upgradeStatePath = cwd => join(upgradeDirectory(cwd), "state.json");
export const relocationPath = cwd => join(upgradeDirectory(cwd), "relocating.json");
export const upgradingPhases = new Set(["preparing", "activating", "rolling-back"]);

export function workspaceIdentity(cwd) {
  const path = realpathSync(resolve(cwd));
  return process.platform === "win32" ? path.toLowerCase() : path;
}

function entry(path) {
  return lstatSync(path, { throwIfNoEntry: false });
}

export function readDatabaseFormat(path) {
  const stat = entry(path);
  if (!stat) return null;
  if (!stat.isFile())
    throw Object.assign(new Error(`Expected a regular database file at ${path}`), { code: "UPGRADE_PATH_INVALID" });
  const fd = openSync(path, "r");
  try {
    const header = Buffer.alloc(6);
    if (readSync(fd, header, 0, header.length, 0) !== header.length || header.toString("ascii", 0, 4) !== "TVDB")
      throw Object.assign(new Error(`Invalid TDB header at ${path}`), { code: "UPGRADE_INVALID_HEADER" });
    return header.readUInt16LE(4);
  } finally { closeSync(fd); }
}

// The offline relocation command must validate the original journal before
// it can adopt the new physical path. Ordinary readers also check ownership.
export function readUpgradeRecord(cwd) {
  const invalid = () => Object.assign(new Error("The workspace upgrade record is unreadable. Keep both database copies for inspection."), {
    status: 409, code: "WORKSPACE_UPGRADE_UNREADABLE",
  });
  try {
    if (!lstatSync(upgradeDirectory(cwd)).isDirectory() || !lstatSync(upgradeStatePath(cwd)).isFile()) throw invalid();
    const state = JSON.parse(readFileSync(upgradeStatePath(cwd), "utf8"));
    const digest = value => typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
    if (state?.version !== 1 || !isAbsolute(state.workspace) ||
        (state.retainedWorkspace !== undefined && !isAbsolute(state.retainedWorkspace)) ||
        (state.sidecarBaseline !== undefined && (typeof state.sidecarBaseline?.fileHash !== "string" ||
          typeof state.sidecarBaseline?.graphHash !== "string")) ||
        (state.restoreDigest !== undefined && !digest(state.restoreDigest)) ||
        typeof state.attempt !== "string" || !/^[0-9a-f-]{36}$/.test(state.attempt) ||
        !["preparing", "activating", "active", "rolling-back", "rolled-back"].includes(state.phase) ||
        (state.mode !== undefined && !["direct", "migration"].includes(state.mode)) ||
        (state.mode === "direct" && (state.phase === "activating" || (state.source !== undefined && !digest(state.source)))) ||
        (["activating", "active", "rolling-back"].includes(state.phase) && (!digest(state.source) || !digest(state.target))) ||
        (state.phase === "rolling-back" && (!digest(state.rollbackSource) ||
          typeof state.restore !== "string" || !/^restore-[0-9a-f-]{36}$/.test(state.restore)))) throw invalid();
    return state;
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw invalid();
  }
}

export function readUpgradeState(cwd) {
  if (entry(relocationPath(cwd))) {
    throw Object.assign(new Error("Workspace relocation is incomplete. Resume dsh-trivium-upgrade relocate before opening the library."), {
      status: 409, code: "WORKSPACE_RELOCATION_PENDING",
    });
  }
  const state = readUpgradeRecord(cwd);
  if (state && state.workspace !== workspaceIdentity(cwd)) {
    throw Object.assign(new Error("The upgrade journal belongs to a different workspace path. Check status and preview relocation."), {
      status: 409, code: "WORKSPACE_RELOCATION_REQUIRED",
    });
  }
  return state;
}

export function assertWorkspaceUpgradeIdle(cwd) {
  const state = readUpgradeState(cwd);
  if (upgradingPhases.has(state?.phase)) {
    throw Object.assign(new Error("Workspace upgrade operation is incomplete. Use dsh-trivium-upgrade status, then resume the operation."), {
      status: 409, code: "WORKSPACE_UPGRADE_IN_PROGRESS",
    });
  }
  return state;
}

/** Check before constructing a writable native handle, which may itself change the file group. */
export function needsWorkspaceKernelMarker(cwd, state) {
  // A marker records the last writer. A partial copy or a restored older
  // library can leave it behind, so always check the actual file group first.
  const file = join(cwd, ".dsh", databaseName);
  const format = readDatabaseFormat(file);
  if (format === null) {
    // These files refer to an existing library. A Git JSONL checkout, a
    // pending source window or an unprocessed handoff can precede first open.
    const names = entry(dirname(file)) ? readdirSync(dirname(file)) : [];
    const retained = [KERNEL_MARKER_NAME, "read-snapshots", "trivium.task-checkpoints.json",
      "trivium-document-roots.json", "trivium-usage.json", "trivium-pending-reviews.json"];
    if (state || names.some(name => retained.includes(name) || name.startsWith(databaseName + ".")))
      throw Object.assign(new Error("The database file is missing. Restore the complete workspace library before opening it."), { code: "TDB_CORRUPTED_FILE" });
    return true;
  }
  if (format < DATABASE_FORMAT)
    throw Object.assign(new Error("Run the offline dsh-trivium-upgrade migration for this workspace first."), { status: 409, code: "TDB_MIGRATION_REQUIRED" });
  if (format > DATABASE_FORMAT)
    throw Object.assign(new Error("The workspace database requires a newer TriviumDB kernel."), { code: "TDB_UNSUPPORTED_DATABASE_VERSION" });

  const marker = kernelMarker(cwd);
  const markerStat = entry(marker);
  if (markerStat?.isFile() && markerStat.size === markerContent.length && readFileSync(marker, "utf8") === markerContent)
    return false;

  if (state?.phase === "active" && state.targetKernel === KERNEL_VERSION) {
    const before = join(upgradeDirectory(cwd), state.attempt, "before");
    if (entry(before)?.isDirectory() && entry(join(before, databaseName))?.isFile()) return true;
  }
  throw Object.assign(new Error("Stop the hosts using this workspace and run the dsh-trivium-upgrade prepare command from the new plugin package before opening it for writing."),
    { status: 409, code: "WORKSPACE_UPGRADE_PREPARE_REQUIRED" });
}

export function *walk(root, prefix = "") {
  for (const name of readdirSync(join(root, prefix)).sort()) {
    const path = join(prefix, name), stat = lstatSync(join(root, path));
    if (!stat.isDirectory() && !stat.isFile()) throw Object.assign(new Error(`Unsupported entry at ${join(root, path)}`), { code: "UPGRADE_PATH_INVALID" });
    yield { path, directory: stat.isDirectory() };
    if (stat.isDirectory()) yield *walk(root, path);
  }
}

export async function fileDigest(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

export async function fingerprint(path, include = () => true) {
  if (!entry(path)?.isDirectory()) throw Object.assign(new Error(`Missing directory at ${path}`), { code: "UPGRADE_LAYOUT_CONFLICT" });
  const digest = createHash("sha256");
  for (const item of walk(path)) {
    if (!include(item.path.split(sep)[0])) continue;
    if (item.path === databaseName + ".lock" && !item.directory) continue;
    if (item.directory) digest.update(JSON.stringify([item.path, "directory"]));
    else digest.update(JSON.stringify([item.path, await fileDigest(join(path, item.path))]));
  }
  return digest.digest("hex");
}

// The lock's contents vary, so its required presence is checked separately.
export function requireDirectLock(path) {
  if (!entry(join(path, databaseName + ".lock"))?.isFile())
    throw Object.assign(new Error(`Missing coordination file at ${path}. Restore the matching complete group.`),
      { status: 409, code: "UPGRADE_DATA_CHANGED" });
}

// Share the CLI's exact journal digest. Only the first upgraded writer needs
// to stream the retained files again. Ordinary opens use the kernel marker.
export async function verifyPreparedLibrary(cwd, state) {
  const before = join(upgradeDirectory(cwd), state.attempt, "before");
  if (state.mode === "direct") requireDirectLock(before);
  if (await fingerprint(before) !== state.source) {
    throw Object.assign(new Error(`Retained library changed at ${before}. Restore the matching complete group before opening for write.`),
      { status: 409, code: "UPGRADE_DATA_CHANGED" });
  }
}

export function markWorkspaceKernel(cwd) {
  atomicWriteFile(kernelMarker(cwd), markerContent, { mode: 0o600 });
}
