import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { atomicWriteFile } from "./atomic.js";
import { acquireWorkspaceLock } from "./workspace-lock.js";
import { looksHttpUrl } from "./embed.js";
import { validateDatabaseDimension } from "./database-dimensions.js";
import { TURN_ADDITIONAL_BUDGET } from "./context-budget.js";

export const SETTINGS_FILE = join(homedir(), ".dsh", "trivium.json");

/** This file can hold an embedding API key; keep it owner-only. No-op on Windows. */
const SETTINGS_FILE_MODE = 0o600;

/** An explicit settings file wins. An isolated DSH home has its own settings. */
export function settingsFilePath() {
  const override = process.env.DSH_TRIVIUM_SETTINGS?.trim();
  if (override) return resolve(override);
  const dshHome = process.env.DSH_HOME?.trim();
  return dshHome ? resolve(dshHome, "trivium.json") : SETTINGS_FILE;
}

function readStoredSettings(file = settingsFilePath()) {
  try {
    const raw = JSON.parse(readFileSync(file, "utf8"));
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Invalid Trivium settings object");
    return raw;
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
}

// Settings are shared by all workspaces. Keep the existing synchronous API,
// holding only the settings lock for a short read/modify/rename. Never await a
// workspace lock here: the caller may already own one.
function updateSettings(change) {
  const file = settingsFilePath();
  const deadline = performance.now() + 1500;
  const wait = new Int32Array(new SharedArrayBuffer(4));
  for (;;) {
    const lock = acquireWorkspaceLock(null, { file: file + ".lock", maintenance: true });
    if (lock.ok) {
      try {
        const previous = readStoredSettings(file);
        const next = change(previous);
        if (next !== previous) atomicWriteFile(file, JSON.stringify(next, null, 2), { mode: SETTINGS_FILE_MODE });
        return next;
      } finally {
        lock.release();
      }
    }
    // Windows can report EPERM while a released lock is still pending deletion.
    // Retry exclusive creation only. Preserve persistent filesystem errors.
    const closing = process.platform === "win32" && ["EPERM", "EACCES", "EBUSY"].includes(lock.causeCode);
    if (lock.reason !== "busy" && (!closing || performance.now() >= deadline))
      throw Object.assign(new Error(lock.error || "Cannot lock Trivium settings."), { code: lock.causeCode });
    if (performance.now() >= deadline)
      throw Object.assign(new Error("Trivium settings are busy. Retry the change."), { status: 409, code: "SETTINGS_BUSY" });
    Atomics.wait(wait, 0, 0, 15);
  }
}

export function readUiSettings() {
  try {
    return readStoredSettings();
  } catch {
    return {};
  }
}

export function listedWorkspaces(settings = readUiSettings()) {
  const raw = settings.workspaces;
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const cwd = String(item || "").trim();
    if (!cwd) continue;
    const key = resolve(cwd);
    const identity = process.platform === "win32" ? key.toLowerCase() : key;
    if (seen.has(identity)) continue;
    seen.add(identity);
    out.push(key);
  }
  return out;
}

function isInsideDir(parent, child) {
  const rel = relative(resolve(parent), resolve(child));
  return !isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + sep);
}

function usesDefaultSettings() {
  return relative(SETTINGS_FILE, settingsFilePath()) === "";
}

/** Remember a workspace for the panel and explicit maintenance. No-op if already listed. */
export function rememberWorkspace(cwd) {
  const key = String(cwd || "").trim();
  if (!key) return listedWorkspaces();
  const resolved = resolve(key);
  if (usesDefaultSettings() && isInsideDir(tmpdir(), resolved)) {
    return listedWorkspaces();
  }
  // Already registered workspaces can still open with read-only settings.
  const known = listedWorkspaces(readStoredSettings());
  if (known.some(path => relative(path, resolved) === "")) return known;
  return listedWorkspaces(updateSettings(prev => {
    const workspaces = listedWorkspaces(prev);
    if (workspaces.some(path => relative(path, resolved) === "")) return prev;
    return { ...prev, workspaces: [...workspaces, resolved] };
  }));
}

/** Paths may no longer exist. Match lexically using the platform's case rules. */
export function relocateWorkspaceSettings(from, to, { dryRun = false, beforeWrite } = {}) {
  if (!isAbsolute(from) || !isAbsolute(to)) throw new Error("Workspace relocation requires absolute paths.");
  const destination = resolve(to);
  const matches = path => relative(path, from) === "" || relative(path, destination) === "";
  let result;
  function relocate(previous) {
    if ((previous.workspaces != null && !Array.isArray(previous.workspaces)) ||
        [previous.sidecarHashByCwd, previous.sidecarGraphHashByCwd].some(map => map != null && (typeof map !== "object" || Array.isArray(map)))) {
      throw Object.assign(new Error("The workspace registry or sidecar hash map is malformed."), {
        status: 409, code: "SETTINGS_RELOCATION_CONFLICT",
      });
    }
    const workspaces = [];
    let registered = false;
    let changed = false;
    for (const path of previous.workspaces || []) {
      if (typeof path !== "string" || !path.trim() || !matches(path.trim())) {
        workspaces.push(path);
        continue;
      }
      if (!registered) workspaces.push(destination);
      if (registered || path !== destination) changed = true;
      registered = true;
    }
    const next = { ...previous };
    let sidecarHashMoved = false;
    for (const field of ["sidecarHashByCwd", "sidecarGraphHashByCwd"]) {
      if (!previous[field]) continue;
      const hashes = next[field] = { ...previous[field] };
      for (const path of Object.keys(hashes)) {
        if (path === destination || !matches(path)) continue;
        if (Object.hasOwn(hashes, destination) && hashes[destination] !== hashes[path])
          throw Object.assign(new Error("The old and new workspace have conflicting sidecar hashes."), {
            status: 409, code: "SETTINGS_RELOCATION_CONFLICT",
          });
        hashes[destination] = hashes[path];
        delete hashes[path];
        sidecarHashMoved = true;
      }
    }
    // Only bind confirmation to the affected registry entries. An unrelated
    // preference edit is safe to merge, even between preview and confirmation.
    const inputs = [registered, next.sidecarHashByCwd?.[destination] ?? null];
    if (next.sidecarGraphHashByCwd?.[destination]) inputs.push(next.sidecarGraphHashByCwd[destination]);
    const revision = createHash("sha256").update(JSON.stringify(inputs)).digest("hex");
    result = { changed: changed || sidecarHashMoved, registered, sidecarHashMoved, revision };
    if (!dryRun) beforeWrite?.(result);
    if (!result.changed) return previous;
    if (changed) next.workspaces = workspaces;
    return next;
  }
  if (dryRun) relocate(readStoredSettings());
  else updateSettings(relocate);
  return result;
}

export function recallModeOf(opts = {}) {
  const mode = opts.recallMode;
  if (mode === "auto" || mode === "anchor" || mode === "off") return mode;
  if (opts.autoRecall === true && opts.anchorRecall === true) return "off";
  if (opts.anchorRecall === true) return "anchor";
  if (opts.autoRecall === true) return "auto";
  return "off";
}

/** Title-bar Chips tab + pin inject. Missing key = off. */
export function chipsEnabledOf(opts = {}) {
  return opts.chipsEnabled === true;
}

/**
 * Stage 1 escape hatch: scope inheritance and the multi-writer router.
 *
 * Missing key means **off**, and off has to mean "0.8.3 behaviour": the default
 * path never reads a parent library and never starts a second writer. This is
 * the switch `ROADMAP-AND-SUPERAGENT.md` §160 requires, and it is checked at the
 * two entry points (`readInheritedMap`, `startRouter`) rather than sprinkled
 * through call sites — a gate is only useful if there is one of it.
 */
export function scopeInheritanceOf(opts = readUiSettings()) {
  return opts?.scopeInheritance === true;
}

/**
 * Fuzzy fact merging (F1, external audit 2026-11-04).
 *
 * The audit showed that a similarity threshold cannot separate "the same fact
 * worded differently" from "a correction that changes one qualifier": 1.5 vs 5.1
 * seconds, 生产环境 vs 测试环境, 十六天 vs 六十天 all scored high enough to merge,
 * and a merge retires the old fact. The guards were fixed, but a threshold tuned
 * on a handful of hand-written samples is not evidence that it generalises —
 * so the feature ships **off**, and turning it on is a deliberate choice.
 *
 * Off means the old behaviour: exact/substring match only. No data is at risk by
 * upgrading.
 */
export function identityMergeOf(opts = readUiSettings()) {
  return opts?.identityMerge === true;
}

/**
 * P route. Missing key means **propose**: an automatic path may only record an
 * intent, and a hard `supersedes` edge needs a person (panel / API) or a caller
 * that passes an explicit target id.
 *
 * `"auto"` restores the 0.8.6 behaviour (wording heuristic writes the edge). It
 * exists as an escape hatch and for the tests that cover the old contract; it is
 * not advertised in the panel because the whole point of P is that it is unsafe.
 */
export function supersedeModeOf(opts = readUiSettings()) {
  return String(opts?.supersedeMode || "").toLowerCase() === "auto" ? "auto" : "propose";
}

/** Checkpoint canvas. Nested under chips; missing key = off. */
export function sessionLayerEnabledOf(opts = {}) {
  return chipsEnabledOf(opts) && opts.sessionLayerEnabled === true;
}

/** Git JSONL sidecar write. Missing key = off. Import still runs when this is off. */
export function gitSidecarEnabledOf(opts = {}) {
  return opts.gitSidecarEnabled === true;
}

/** Plugin UI language. Missing key = follow the DSH host. */
export function pluginLocaleOf(opts = {}) {
  const v = String(opts.pluginLocale || "").toLowerCase();
  if (v === "zh" || v === "en" || v === "host") return v;
  return "host";
}

/** Settings fold. Missing key = collapsed. */
export function configPanelOpenOf(opts = {}) {
  return opts.configPanelOpen === true;
}

/**
 * Injection allowance for one user turn, in tokens.
 *
 * The engine default (300) is tuned for `autoRecall`, which injects at most
 * three L0 records and never expands. `anchorRecall` is different by design: a
 * named entity is worth one record, so the interesting part is its 1-hop
 * neighbours, and 300 tokens fits the anchor plus one neighbour before the rest
 * are deferred as `over-budget`. This key is the operator's lever, not a new
 * default: missing key = the built-in 300, so an untouched install behaves
 * exactly as before.
 *
 * The 2000 ceiling is a typo guard, not a tuning target. One L0 record costs
 * roughly 90-150 tokens, so 2000 already holds 13-20 records — far more than
 * one anchor plus its 1-hop neighbours can produce. An accidental extra zero
 * must not turn every turn into a six-figure-token prompt.
 */
export const TURN_BUDGET_MAX = 2000;

export function turnBudgetOf(opts = {}) {
  const raw = opts?.turnTokenBudget;
  if (raw === undefined || raw === null || raw === "") return TURN_ADDITIONAL_BUDGET;
  const n = Number(raw);
  if (!Number.isFinite(n)) return TURN_ADDITIONAL_BUDGET;
  return Math.min(TURN_BUDGET_MAX, Math.max(0, Math.floor(n)));
}

/**
 * Rule extraction of "tool X failed then succeeded" recoveries.
 *
 * The rule fires whenever one tool call failed and another in the same turn
 * succeeded, so an ordinary debugging session leaves a row of identical
 * `grep failed then succeeded` / `read failed then succeeded` experiences
 * behind — rows that carry no reusable fact, inflate duplicate reports, and
 * compete with real memories for the injection budget. Missing key = on, so an
 * existing store keeps the behaviour it had before this switch existed.
 */
export function toolRecoveryOf(opts = readUiSettings()) {
  return opts?.toolRecovery !== false;
}

function hashAt(raw, cwd) {
  if (!raw || typeof raw !== "object") return "";
  const key = resolve(String(cwd || ""));
  if (Object.hasOwn(raw, key)) return String(raw[key] || "");
  const alias = Object.keys(raw).find(path => relative(path, key) === "");
  return alias ? String(raw[alias] || "") : "";
}

export function sidecarHashOf(cwd) {
  return hashAt(readUiSettings().sidecarHashByCwd, cwd);
}

// File bytes can differ from the imported graph projection (v1, whitespace,
// normalized rows). Keep both bases, preserving the old file hash for downgrade.
const temporaryBaselines = new Map();

export function readSidecarBaseline(cwd, file = settingsFilePath()) {
  const key = resolve(cwd);
  if (file === settingsFilePath() && usesDefaultSettings() && isInsideDir(tmpdir(), key) && temporaryBaselines.has(key))
    return temporaryBaselines.get(key);
  const settings = readStoredSettings(file);
  return {
    fileHash: hashAt(settings.sidecarHashByCwd, cwd),
    graphHash: hashAt(settings.sidecarGraphHashByCwd, cwd),
  };
}

export function writeSidecarHash(cwd, hash, graphHash = "") {
  const key = resolve(String(cwd || ""));
  if (usesDefaultSettings() && isInsideDir(tmpdir(), key)) {
    if (hash || graphHash) temporaryBaselines.set(key, { fileHash: hash, graphHash });
    else temporaryBaselines.delete(key);
    return readUiSettings();
  }
  return updateSettings(prev => {
    const next = { ...prev };
    let changed = false;
    for (const [field, value] of [["sidecarHashByCwd", hash], ["sidecarGraphHashByCwd", graphHash]]) {
      const map = { ...prev[field] };
      if (hashAt(map, key) === String(value || "")) continue;
      for (const path of Object.keys(map)) {
        if (relative(path, key) === "") delete map[path];
      }
      if (value) map[key] = String(value);
      next[field] = map;
      changed = true;
    }
    return changed ? next : prev;
  });
}

export function applyRecallMode(target, mode) {
  const next = mode === "auto" || mode === "anchor" ? mode : "off";
  target.recallMode = next;
  target.autoRecall = next === "auto";
  target.anchorRecall = next === "anchor";
  return target;
}

export function writeUiSettings(patch) {
  return updateSettings(prev => patchSettings(prev, patch));
}

function patchSettings(prev, patch) {
  const next = { ...prev };
  let mode = recallModeOf(prev);
  if (patch.recallMode === "auto" || patch.recallMode === "anchor" || patch.recallMode === "off") {
    mode = patch.recallMode;
  } else if (patch.autoRecall === true && patch.anchorRecall === true) {
    mode = "off";
  } else if (patch.anchorRecall === true) {
    mode = "anchor";
  } else if (patch.autoRecall === true) {
    mode = "auto";
  } else {
    if (patch.autoRecall === false && mode === "auto") mode = "off";
    if (patch.anchorRecall === false && mode === "anchor") mode = "off";
  }
  if (["recallMode", "autoRecall", "anchorRecall"].some(key => Object.hasOwn(patch, key))) {
    applyRecallMode(next, mode);
  }
  if (typeof patch.extractEnabled === "boolean") next.extractEnabled = patch.extractEnabled;
  if (typeof patch.toolRecovery === "boolean") next.toolRecovery = patch.toolRecovery;
  if (patch.turnTokenBudget !== undefined) {
    const n = Number(patch.turnTokenBudget);
    if (Number.isFinite(n)) {
      next.turnTokenBudget = Math.min(TURN_BUDGET_MAX, Math.max(0, Math.floor(n)));
    }
  }
  if (typeof patch.chipsEnabled === "boolean") next.chipsEnabled = patch.chipsEnabled;
  if (typeof patch.sessionLayerEnabled === "boolean") next.sessionLayerEnabled = patch.sessionLayerEnabled;
  if (typeof patch.gitSidecarEnabled === "boolean") next.gitSidecarEnabled = patch.gitSidecarEnabled;
  if (typeof patch.configPanelOpen === "boolean") next.configPanelOpen = patch.configPanelOpen;
  if (typeof patch.pluginLocale === "string") {
    const loc = String(patch.pluginLocale || "").toLowerCase();
    next.pluginLocale = loc === "zh" || loc === "en" ? loc : "host";
  }
  if (typeof patch.embeddingEnabled === "boolean") next.embeddingEnabled = patch.embeddingEnabled;
  if (typeof patch.embeddingUrl === "string") {
    const url = patch.embeddingUrl.trim();
    next.embeddingUrl = !url || looksHttpUrl(url) ? url : prev.embeddingUrl || "";
  }
  if (typeof patch.embeddingModel === "string") next.embeddingModel = patch.embeddingModel.trim();
  if (Object.hasOwn(patch, "embeddingDimensions")) next.embeddingDimensions = validateDatabaseDimension(patch.embeddingDimensions);
  if (typeof patch.embeddingRequestDimensions === "boolean") next.embeddingRequestDimensions = patch.embeddingRequestDimensions;
  if (typeof patch.embeddingQueryPrefix === "string") next.embeddingQueryPrefix = patch.embeddingQueryPrefix.slice(0, 2048);
  if (typeof patch.embeddingApiKey === "string" && patch.embeddingApiKey.trim()) {
    next.embeddingApiKey = patch.embeddingApiKey.trim();
  }
  // Legacy callers can supply these collections in a patch. Individual removals
  // use writePins, writeSidecarHash or the explicit relocation operation.
  if (patch.pinsBySession && typeof patch.pinsBySession === "object")
    next.pinsBySession = { ...prev.pinsBySession, ...patch.pinsBySession };
  if (Array.isArray(patch.workspaces))
    next.workspaces = listedWorkspaces({ workspaces: [...listedWorkspaces(prev), ...patch.workspaces] });
  if (patch.sidecarHashByCwd && typeof patch.sidecarHashByCwd === "object")
    next.sidecarHashByCwd = { ...prev.sidecarHashByCwd, ...patch.sidecarHashByCwd };
  return Object.keys(next).some(key => next[key] !== prev[key]) ? next : prev;
}

export function pinsOf(sessionId, settings = readUiSettings()) {
  const raw = settings.pinsBySession;
  if (!raw || typeof raw !== "object") return [];
  const ids = raw[String(sessionId || "")];
  if (!Array.isArray(ids)) return [];
  return [...new Set(ids.map(Number).filter((id) => Number.isFinite(id)))];
}

export function writePins(sessionId, ids) {
  return updatePins(sessionId, () => ids);
}

export function updatePins(sessionId, change) {
  const key = String(sessionId || "");
  let nextIds;
  function apply(previous) {
    const ids = change(pinsOf(key, previous), previous);
    nextIds = [...new Set((ids || []).map(Number).filter(Number.isFinite))];
    if (!key) return previous;
    const pinsBySession = { ...previous.pinsBySession, [key]: nextIds };
    if (!nextIds.length) delete pinsBySession[key];
    return { ...previous, pinsBySession };
  }
  if (key) updateSettings(apply);
  else apply(readUiSettings());
  return nextIds;
}

export function settingsFileExists() {
  return existsSync(settingsFilePath());
}
