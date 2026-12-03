/** Independent desktop/Web processes share one settings file. Use only synthetic data. */
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  listedWorkspaces, pinsOf, readUiSettings, rememberWorkspace, relocateWorkspaceSettings,
  sidecarHashOf, updatePins, writePins, writeSidecarHash, writeUiSettings,
} from "../lib/settings.js";
import { acquireWorkspaceLock } from "../lib/workspace-lock.js";

const iterations = 12;
const child = process.argv[2] === "--writer";
const root = child ? process.env.DSH_HOME : mkdtempSync(join(tmpdir(), "trivium-settings-"));
const file = join(root, "trivium.json");
process.env.DSH_HOME = root;
process.env.DSH_TRIVIUM_SETTINGS = file;

async function writeBurst(index) {
  const start = once(process, "message");
  process.send("ready");
  await start;
  for (let i = 0; i < iterations; i++) {
    const id = index * iterations + i + 1;
    const workspace = join(root, "workspace-" + id);
    rememberWorkspace(workspace);
    writeSidecarHash(workspace, "hash-" + id);
    writePins("session-" + index, [id]);
    updatePins("shared", current => [...current, id]);
    writeUiSettings(index % 2 ? { pluginLocale: "zh" } : { chipsEnabled: true });
  }
}

async function concurrentUpdates() {
  const workers = Array.from({length: 4}, (_, index) =>
    fork(fileURLToPath(import.meta.url), ["--writer", String(index)], { stdio: ["ignore", "inherit", "inherit", "ipc"] }));
  const completed = Promise.all(workers.map(async worker => {
    assert.deepEqual(await once(worker, "exit"), [0, null]);
  }));
  try {
    await Promise.all(workers.map(worker => once(worker, "message", { signal: AbortSignal.timeout(15000) })));
    for (const worker of workers) worker.send("go");
    await completed;
  } finally {
    for (const worker of workers) if (worker.exitCode === null) worker.kill();
    await completed;
  }
  const count = workers.length * iterations;
  assert.equal(listedWorkspaces().length, count);
  const ids = Array.from({length: count}, (_, i) => i + 1);
  assert.deepEqual(pinsOf("shared").sort((a, b) => a - b), ids);
  for (const id of ids) assert.equal(sidecarHashOf(join(root, "workspace-" + id)), "hash-" + id);
  workers.forEach((_, i) => assert.deepEqual(pinsOf("session-" + i), [(i + 1) * iterations]));
  const saved = readUiSettings();
  assert.equal(saved.chipsEnabled, true);
  assert.equal(saved.pluginLocale, "zh");
  assert.equal(saved.autoRecall, true);
  assert.equal(saved.futureOption, "retained");
  assert.deepEqual(pinsOf("legacy"), [8]);
  console.log("ok four concurrent processes retain legacy settings, flags, workspaces, sidecars and pins");
}

function contention() {
  const lockPath = file + ".lock";
  if (process.platform === "win32") {
    // Reproduce a just-deleted Windows lock that is still closing. The next
    // attempt must acquire the lock normally before reading or writing.
    const open = fs.openSync;
    let attempts = 0;
    try {
      fs.openSync = (path, flags, ...args) => {
        if (path === lockPath && flags === "wx" && ++attempts === 1)
          throw Object.assign(new Error("pending deletion"), { code: "EPERM" });
        return open(path, flags, ...args);
      };
      syncBuiltinESMExports();
      writeUiSettings({ pluginLocale: "zh" });
      assert.equal(attempts, 2);
    } finally {
      fs.openSync = open;
      syncBuiltinESMExports();
    }
  }
  const before = readFileSync(file);
  const held = acquireWorkspaceLock(null, { file: lockPath, maintenance: true });
  assert.equal(held.ok, true);
  try {
    utimesSync(lockPath, 1, 1);
    assert.throws(() => writeUiSettings({ chipsEnabled: false }), { code: "SETTINGS_BUSY", status: 409 });
    assert.deepEqual(readFileSync(file), before);
  } finally {
    assert.equal(held.release(), true);
  }
  writeFileSync(lockPath, JSON.stringify({ pid: 0, nonce: "abandoned" }));
  utimesSync(lockPath, 1, 1);
  writePins("legacy", []);
  assert.deepEqual(pinsOf("legacy"), []);
  assert.equal(existsSync(lockPath), false);
  assert.throws(() => writeUiSettings({ embeddingDimensions: -2 }), { code: "DB_DIMENSION_INVALID" });
  assert.equal(existsSync(lockPath), false);
  console.log("ok live contention is bounded, old abandoned locks recover, failed changes unlock");
}

function relocation() {
  const old = join(root, "Gone");
  const destination = join(root, "Moved");
  const movedFrom = process.platform === "win32" ? old.toLowerCase() : old;
  rememberWorkspace(old);
  rememberWorkspace(destination);
  writeSidecarHash(old, "original");
  const before = readFileSync(file);
  const plan = relocateWorkspaceSettings(movedFrom, destination, { dryRun: true });
  assert.deepEqual(plan, { changed: true, registered: true, sidecarHashMoved: true, revision: plan.revision });
  assert.match(plan.revision, /^[a-f0-9]{64}$/);
  assert.deepEqual(readFileSync(file), before);
  writeSidecarHash(destination, "different");
  const conflicted = readFileSync(file);
  assert.throws(() => relocateWorkspaceSettings(movedFrom, destination), { code: "SETTINGS_RELOCATION_CONFLICT" });
  assert.deepEqual(readFileSync(file), conflicted);
  writeSidecarHash(destination, "");
  writeUiSettings({ pluginLocale: "en" });
  assert.deepEqual(relocateWorkspaceSettings(movedFrom, destination), plan);
  assert.equal(readUiSettings().pluginLocale, "en");
  assert.equal(sidecarHashOf(destination), "original");
  if (process.platform === "win32") assert.equal(sidecarHashOf(destination.toLowerCase()), "original");
  assert.equal(sidecarHashOf(old), "");
  assert.equal(listedWorkspaces().includes(old), false);
  assert.equal(listedWorkspaces().filter(path => path === destination).length, 1);
  const stable = readFileSync(file);
  assert.equal(relocateWorkspaceSettings(movedFrom, destination).changed, false);
  assert.deepEqual(readFileSync(file), stable);
  console.log("ok relocation rechecks conflicts, preserves unrelated edits and retries idempotently");
}

if (child) {
  await writeBurst(Number(process.argv[3]));
} else {
  try {
    const missing = join(root, "absent");
    assert.equal(relocateWorkspaceSettings(missing, root, { dryRun: true }).changed, false);
    assert.equal(existsSync(file), false);
    writeFileSync(file, JSON.stringify({ autoRecall: true, futureOption: "retained", pinsBySession: { legacy: [8] } }));
    await concurrentUpdates();
    contention();
    relocation();
  } finally {
    if (dirname(resolve(root)) === resolve(tmpdir())) rmSync(root, {recursive: true, force: true});
  }
}
