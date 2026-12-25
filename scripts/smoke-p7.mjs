/**
 * Legacy episode nodes stay out of find / short map / chips; pins clip to 300 tokens.
 * Uses a temp dir — does not open the workspace .tdb DSH may already hold.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BUSINESS_EDGES, NODE_TYPES } from "../lib/schema.js";
import { buildPinInject, listChips, setSessionPins } from "../lib/pins.js";
import { SETTINGS_FILE } from "../lib/settings.js";
import {
  buildShortMapReport,
  closeAll,
  insertNode,
  listNodes,
  openWorkspaceDb,
  searchNodes,
} from "../lib/store.js";
import { estimateTokens } from "../lib/tokens.js";

const cwd = mkdtempSync(join(tmpdir(), "dsh-trivium-p7-"));
let failed = 0;
const prevSettings = existsSync(SETTINGS_FILE) ? readFileSync(SETTINGS_FILE, "utf8") : null;

function assert(cond, msg) {
  if (cond) {
    console.log("ok  " + msg);
    return;
  }
  failed += 1;
  console.error("FAIL " + msg);
}

try {
  assert(NODE_TYPES.includes("episode"), "NODE_TYPES retains episode for legacy DB read safety");
  assert(!BUSINESS_EDGES.includes("continues") && !BUSINESS_EDGES.includes("forks_from"), "legacy plot edges stay out of BUSINESS_EDGES");

  const db = await openWorkspaceDb(cwd);
  const sessionId = "sess-p7";
  const summary = "本段：鉴权改为 header X，并修了登录超时。";
  // Seed a raw legacy episode node directly, matching older pre-1.0 databases.
  const ep = insertNode(db, {
    type: "episode",
    kind: "checkpoint",
    sessionId,
    atSeq: 12,
    summary,
    name: "检查点",
    text: summary,
  });
  assert(Number.isFinite(ep) && ep > 0, "seeded legacy episode node");

  const hits = searchNodes(db, "鉴权改为 header X", { topK: 8 });
  assert(!hits.some((h) => h.payload?.type === "episode"), "searchNodes skips legacy episode nodes");

  const map = buildShortMapReport(db, 400);
  assert(!map.text.includes("本段：鉴权"), "short map skips legacy episode nodes");
  assert(!listNodes(db).some((n) => n.type === "episode"), "listNodes skips legacy episode nodes by default");

  const prefA = insertNode(db, { type: "preference", name: "pA", text: "记住：本仓库鉴权走 header X。" });
  const decB = insertNode(db, { type: "decision", name: "dB", text: "采用方案 A 做登录，不要另起服务。" });
  const expC = insertNode(db, { type: "experience", text: "一次临时排障", fail: "err", fix: "ok" });
  const chips = listChips(db);
  assert(chips.some((c) => c.id === prefA) && chips.some((c) => c.id === decB), "chips lists preference & decision");
  assert(!chips.some((c) => c.id === ep) && !chips.some((c) => c.id === expC), "chips excludes episode & experience");

  const longIds = [];
  for (let i = 0; i < 12; i += 1) {
    longIds.push(insertNode(db, {
      type: "preference",
      name: `long-${i}`,
      text: `记住第 ${i} 条约定：` + "这是用来测试 300 token 裁剪上限的长文本。".repeat(4),
    }));
  }
  const pin = setSessionPins(db, sessionId, longIds);
  assert(pin.tokens <= 300, `buildPinInject stays within 300 tokens (got ${pin.tokens})`);
  assert(pin.clipped === true && pin.ids.length < longIds.length, "overflowing pins clip cleanly");
  assert(estimateTokens(pin.text) === pin.tokens, "reported pin tokens match text");
  assert(buildPinInject(db, "other-session").ids.length === 0, "pins stay isolated per session");
} finally {
  closeAll();
  if (prevSettings !== null) writeFileSync(SETTINGS_FILE, prevSettings, "utf8");
  rmSync(cwd, { recursive: true, force: true });
}

if (failed) {
  console.error(failed + " failed");
  process.exit(1);
}
console.log("P7 legacy episode isolation + pin budget passed");
