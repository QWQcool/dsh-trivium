/** Runtime host discovery for external read-only consumers (e.g. 1.1 MCP).
 * Stored beside the active Trivium settings file so workspace `.dsh/` groups stay untouched. */
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, realpathSync, unlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { atomicWriteFile } from "./atomic.js";
import { settingsFilePath } from "./settings.js";

export const HOST_DISCOVERY_VERSION = 1;
const MAX_DISCOVERY_BYTES = 8192;
let activeHostBaseUrl = "";

function workspaceKey(cwd) {
  const abs = resolve(String(cwd || ""));
  let physical = abs;
  try {
    physical = realpathSync(abs);
  } catch {
    // Workspace may not exist yet or may have been moved; fall back to resolved path.
  }
  return process.platform === "win32" ? physical.toLowerCase() : physical;
}

export function isLoopbackBaseUrl(value) {
  if (value === "" || value === undefined || value === null) return true;
  if (typeof value !== "string" || value.length > 256) return false;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:") return false;
    if (!["127.0.0.1", "localhost", "[::1]"].includes(parsed.hostname)) return false;
    if (parsed.pathname !== "/" || parsed.search || parsed.hash || parsed.username || parsed.password) return false;
    return Boolean(parsed.port);
  } catch {
    return false;
  }
}

export function normalizeLoopbackBaseUrl(value) {
  if (!value) return "";
  if (!isLoopbackBaseUrl(value)) {
    throw Object.assign(new Error("Host discovery baseUrl must be an explicit loopback http URL with port."), {
      code: "HOST_DISCOVERY_INVALID_URL",
    });
  }
  const parsed = new URL(value);
  return `${parsed.protocol}//${parsed.host}`;
}

export function noteHostBaseUrl(baseUrl) {
  const normalized = normalizeLoopbackBaseUrl(baseUrl);
  if (normalized) activeHostBaseUrl = normalized;
  return activeHostBaseUrl;
}

export function getHostBaseUrl() {
  return activeHostBaseUrl;
}

export function hostDiscoveryDir() {
  return join(dirname(settingsFilePath()), "trivium-hosts");
}

export function hostDiscoveryPath(cwd) {
  if (typeof cwd !== "string" || !cwd.trim()) {
    throw Object.assign(new Error("Choose an explicit workspace."), { code: "WORKSPACE_REQUIRED" });
  }
  const digest = createHash("sha256").update(workspaceKey(cwd), "utf8").digest("hex");
  return join(hostDiscoveryDir(), `${digest}.json`);
}

export function isHostProcessAlive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  if (pid === process.pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === "EPERM";
  }
}

export function publishHostDiscovery(cwd, { baseUrl = activeHostBaseUrl, mode = "host", readApiVersion = 1, pid = process.pid } = {}) {
  const file = hostDiscoveryPath(cwd);
  if (!Number.isSafeInteger(pid) || pid <= 0) {
    throw Object.assign(new Error("pid must be a positive safe integer."), { code: "HOST_DISCOVERY_INVALID" });
  }
  if (!["host", "router"].includes(mode)) {
    throw Object.assign(new Error("mode must be 'host' or 'router'."), { code: "HOST_DISCOVERY_INVALID" });
  }
  const normalizedUrl = normalizeLoopbackBaseUrl(baseUrl);
  const record = {
    version: HOST_DISCOVERY_VERSION,
    workspace: resolve(cwd),
    pid,
    mode,
    baseUrl: normalizedUrl,
    readApiVersion: Number.isSafeInteger(readApiVersion) && readApiVersion > 0 ? readApiVersion : 1,
    updatedAt: new Date().toISOString(),
  };
  atomicWriteFile(file, JSON.stringify(record) + "\n", { mode: 0o600 });
  return { ok: true, path: file, record };
}

export function readHostDiscovery(cwd) {
  const file = hostDiscoveryPath(cwd);
  let stat;
  try {
    stat = lstatSync(file, { throwIfNoEntry: false });
  } catch {
    return { ok: false, present: true, alive: false, stale: true, code: "HOST_DISCOVERY_UNREADABLE", record: null, path: file };
  }
  if (!stat) {
    return { ok: true, present: false, alive: false, stale: false, record: null, path: file };
  }
  if (stat.isSymbolicLink() || !stat.isFile() || stat.size > MAX_DISCOVERY_BYTES) {
    return { ok: false, present: true, alive: false, stale: true, code: "HOST_DISCOVERY_INVALID", record: null, path: file };
  }
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    if (
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed) ||
      parsed.version !== HOST_DISCOVERY_VERSION ||
      typeof parsed.workspace !== "string" ||
      !parsed.workspace.trim() ||
      !Number.isSafeInteger(parsed.pid) ||
      parsed.pid <= 0 ||
      !["host", "router"].includes(parsed.mode) ||
      !isLoopbackBaseUrl(parsed.baseUrl)
    ) {
      return { ok: false, present: true, alive: false, stale: true, code: "HOST_DISCOVERY_INVALID", record: null, path: file };
    }
    const alive = isHostProcessAlive(parsed.pid);
    return { ok: true, present: true, alive, stale: !alive, record: parsed, path: file };
  } catch {
    return { ok: false, present: true, alive: false, stale: true, code: "HOST_DISCOVERY_INVALID", record: null, path: file };
  }
}

export function clearHostDiscovery(cwd, { pid = process.pid } = {}) {
  const file = hostDiscoveryPath(cwd);
  const current = readHostDiscovery(cwd);
  if (!current.present) return { ok: true, cleared: false, path: file };
  if (current.ok && current.record?.pid !== pid) return { ok: true, cleared: false, path: file };
  try {
    unlinkSync(file);
    return { ok: true, cleared: true, path: file };
  } catch (err) {
    if (err?.code === "ENOENT") return { ok: true, cleared: false, path: file };
    return { ok: false, cleared: false, path: file };
  }
}
