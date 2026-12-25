/**
 * Maintenance gate (packaging, turn identity, corrections UI data, sidecar
 * recovery, deadline cleanup).
 *
 *   PKG-22   the read-only checker and the deadline cleaner ship in the package
 *   TURN-22  a rebuilt message object with the same id stays the same user turn
 *   UNTIL-22 dry-run lists; --apply clears only deadlines that appear in the body
 *   UNTIL-23 --all clears explicit deadlines too
 *
 * The two CLIs are driven as real child processes, so a broken shebang, a bad
 * relative import or a package.json `files` omission fails here.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

import { closeAll, insertNode, openWorkspaceDb, searchNodes } from "../lib/store.js";
import { selectContextRecords, turnKeyOf } from "../lib/context-budget.js";
import {
  beginTurn,
  commit,
  correctionSessions,
  pendingCorrections,
  queueCorrection,
  reserve,
  resetAll,
  setSessionWorkspace,
} from "../lib/turn-ledger.js";
import {
  SIDECAR_DEBOUNCE_MS,
  flushSidecarNow,
  scheduleSidecarWrite,
  sidecarHealth,
  sidecarPath,
  syncSidecarOnOpen,
} from "../lib/sidecar.js";
import { writeUiSettings } from "../lib/settings.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const scripts = join(ROOT, "scripts");
const settings = join(mkdtempSync(join(tmpdir(), "dsh-trivium-p22-")), "settings.json");
process.env.DSH_TRIVIUM_SETTINGS = settings;

let checks = 0;
function check(value, label) {
  checks += 1;
  assert.ok(value, label);
  console.log(`ok  ${label}`);
}
function equal(actual, expected, label) {
  checks += 1;
  assert.equal(actual, expected, label);
  console.log(`ok  ${label}`);
}

function run(script, args) {
  const out = spawnSync(process.execPath, [join(scripts, script), ...args], {
    encoding: "utf8",
    env: { ...process.env, DSH_TRIVIUM_SETTINGS: settings },
  });
  return { status: out.status, stdout: out.stdout || "", stderr: out.stderr || "" };
}

const root = mkdtempSync(join(tmpdir(), "dsh-trivium-p22-ws-"));
try {
  /* ------------------------------------------------------------- PKG-22 */
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  equal(pkg.bin?.["dsh-trivium-check"], "scripts/check-integrity.mjs", "PKG-22 the checker has a bin entry");
  equal(pkg.bin?.["dsh-trivium-query"], "scripts/query-snapshot.mjs", "PKG-22 the snapshot query CLI has a bin entry");
  equal(pkg.bin?.["dsh-trivium-upgrade"], "scripts/upgrade-kernel.mjs", "PKG-22 the upgrade CLI has a bin entry");
  check(pkg.files?.includes("scripts/check-integrity.mjs"), "PKG-22 the checker ships in the package");
  check(!pkg.bin?.["dsh-trivium-clear-until"] && !pkg.bin?.["dsh-trivium-prefs"] && !pkg.bin?.["dsh-trivium-pelorus"], "PKG-22 legacy experimental CLIs are removed for 1.0");

  /* ------------------------------------------------------------ TURN-22 */
  const first = { id: "msg-1", source: { kind: "user" }, content: [{ type: "text", text: "同一个问题" }] };
  const rebuilt = { id: "msg-1", source: { kind: "user" }, content: [{ type: "text", text: "同一个问题" }] };
  equal(turnKeyOf([first]), turnKeyOf([rebuilt]), "TURN-22 a rebuilt object with the same id is the same turn");
  const nested = { source: { kind: "user", messageId: "nested-9" } };
  const nestedRebuilt = { source: { kind: "user", messageId: "nested-9" } };
  equal(turnKeyOf([nested]), turnKeyOf([nestedRebuilt]), "TURN-22 a nested source id is used too");
  const anonymous = { source: { kind: "user" } };
  equal(turnKeyOf([anonymous]), turnKeyOf([anonymous]), "TURN-22 the same object stays the same turn");
  check(turnKeyOf([anonymous]) !== turnKeyOf([{ source: { kind: "user" } }]), "TURN-22 two anonymous objects stay separate turns");

  /* ------------------------------------------------------------ CORR-22 */
  resetAll();
  setSessionWorkspace("sess-corr", root);
  beginTurn("sess-corr", "uid:corr-1");
  queueCorrection("sess-corr", { id: 42, l0: "该事实已被 #43 替代。", type: "decision" });
  let groups = correctionSessions(root);
  equal(groups.length, 1, "CORR-22 a pending correction is visible");
  equal(groups[0].pending.length, 1, "CORR-22 the pending list has the correction");
  equal(groups[0].pending[0].id, 42, "CORR-22 the pending id is reported");
  const correctionPlan = selectContextRecords({ corrections: pendingCorrections("sess-corr") });
  const delivered = reserve(
    "sess-corr",
    "uid:corr-1",
    correctionPlan.records,
    { totalTokens: correctionPlan.tokens },
  );
  commit(delivered);
  groups = correctionSessions(root);
  equal(groups[0].pending.length, 0, "CORR-22 delivery removes the pending entry");
  equal(groups[0].sent.length, 1, "CORR-22 delivery records a sent entry");
  equal(groups[0].sent[0].id, 42, "CORR-22 the sent id is reported");
  equal(correctionSessions(join(root, "another-workspace")).length, 0, "CORR-22 another workspace sees nothing");
  resetAll();

  /* -------------------------------------------------------------- B3-22 */
  // Derived data may fail after the graph transaction committed. The failure
  // must be visible, and reopening must repair it without losing facts.
  const sidecarRoot = join(root, "ws-sidecar-recovery");
  writeUiSettings({ gitSidecarEnabled: true });
  let sidecarDb = await openWorkspaceDb(sidecarRoot);
  insertNode(sidecarDb, {
    type: "decision",
    name: "旁路恢复一",
    text: "旁路恢复测试的第一条决策。",
    uri: "ctx://decision/b3-1",
  });
  flushSidecarNow(sidecarRoot, sidecarDb);
  const sidecarFile = sidecarPath(sidecarRoot);
  check(existsSync(sidecarFile), "B3-22 the sidecar is written before the failure");

  rmSync(sidecarFile, { force: true });
  mkdirSync(sidecarFile);
  insertNode(sidecarDb, {
    type: "decision",
    name: "旁路恢复二",
    text: "旁路恢复测试的第二条决策。",
    uri: "ctx://decision/b3-2",
  });
  scheduleSidecarWrite(sidecarRoot, sidecarDb);
  await new Promise((resolve) => setTimeout(resolve, SIDECAR_DEBOUNCE_MS + 600));
  const broken = sidecarHealth();
  check(broken.ok === false && Boolean(broken.error), "B3-22 a derived-write failure is visible, not silent");

  rmSync(sidecarFile, { recursive: true, force: true });
  const repaired = await syncSidecarOnOpen(sidecarRoot, sidecarDb);
  equal(repaired.action, "bootstrap-write", "B3-22 reopening rebuilds the missing sidecar");
  check(sidecarHealth().ok === true, "B3-22 health returns to ok after the rebuild");
  sidecarDb.flush();
  closeAll();

  sidecarDb = await openWorkspaceDb(sidecarRoot);
  const recoveredHits = searchNodes(sidecarDb, "旁路恢复", { topK: 5 });
  check(recoveredHits.length >= 2, "B3-22 the text index is rebuilt on reopen");
  const sidecarText = readFileSync(sidecarFile, "utf8");
  check(sidecarText.includes("b3-1") && sidecarText.includes("b3-2"), "B3-22 both facts survive in the rebuilt sidecar");
  writeUiSettings({ gitSidecarEnabled: false });
  sidecarDb.flush();
  closeAll();

  /* ------------------------------------------------------------- PKG-23 */
  const integrity = run("check-integrity.mjs", [sidecarRoot, "--json"]);
  equal(integrity.status, 0, "PKG-23 the shipped checker runs from a child process");
  const integrityReport = JSON.parse(integrity.stdout);
  check(integrityReport.ok === true, "PKG-23 a healthy workspace passes");
  equal(integrityReport.nodes, 3, "PKG-23 the checker sees the workspace root and two decisions");

  console.log(`\nP22 maintenance gate passed (${checks} checks)`);
} finally {
  closeAll();
  rmSync(root, { recursive: true, force: true });
  rmSync(join(settings, ".."), { recursive: true, force: true });
}
