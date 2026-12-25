/** p150 — 1.0 task-resume unverified framing, short map navigation hints, and blind eval v2 offline contract. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = mkdtempSync(join(tmpdir(), "trivium-p150-"));
process.env.DSH_HOME = join(root, "home");
process.env.DSH_TRIVIUM_SETTINGS = join(root, "settings.json");

const store = await import("../lib/store.js");
const docs = await import("../lib/document-evidence.js");
const tasks = await import("../lib/task-changes.js");
const { writeUiSettings } = await import("../lib/settings.js");
const { derivedCacheStats } = await import("../lib/derived-cache.js");

const cwd = join(root, "ws");
writeUiSettings({ embeddingDimensions: 8 });

try {
  const db = await store.openWorkspaceDb(cwd);
  // 1) Ordinary unique entity without checkpoint stays clean (no extra noise tokens).
  db.insertWithId(100, Array(8).fill(0), { type: "entity", status: "active", uri: "u:100", name: "Solitary" });
  const plainMap = store.buildShortMapReport(db, 400);
  assert.match(plainMap.text, /named: entity:Solitary\b/);
  assert.doesNotMatch(plainMap.text, /Solitary#100|\[resume\]|review=/);
  console.log("ok ordinary unique entity keeps compact short map label");

  // 2) Duplicate entity names get disambiguated with #id; checkpoints add #id[resume] and invalidate cache.
  db.insertWithId(101, Array(8).fill(0), { type: "entity", status: "active", uri: "u:101", name: "Juniper" });
  db.insertWithId(102, Array(8).fill(0), { type: "entity", status: "active", uri: "u:102", name: "Juniper" });
  db.insertWithId(201, Array(8).fill(0), { type: "decision", status: "active", uri: "u:201", name: "retention", text: "Keep logs 14 days." });
  db.insertWithId(202, Array(8).fill(0), { type: "decision", status: "active", uri: "u:202", name: "audit", text: "Audit every 7 days." });
  db.link(101, 201, "about");
  db.link(101, 202, "about");
  const dupMap = store.buildShortMapReport(db, 400);
  assert.match(dupMap.text, /entity:Juniper#101\b/);
  assert.match(dupMap.text, /entity:Juniper#102\b/);
  assert.doesNotMatch(dupMap.text, /\[resume\]/);

  const preview = await tasks.previewTaskChanges(cwd, db, 101);
  await tasks.saveTaskCheckpoint(cwd, db, { entityId: 101, viewRevision: preview.viewRevision });
  const cpMap = store.buildShortMapReport(db, 400);
  assert.match(cpMap.text, /entity:Juniper#101\[resume\]/);
  assert.match(cpMap.text, /entity:Juniper#102(?!\[resume\])/);
  const hitsBefore = derivedCacheStats(db).hits;
  const cpMapCached = store.buildShortMapReport(db, 400);
  assert.equal(cpMapCached.text, cpMap.text);
  assert.equal(derivedCacheStats(db).hits, hitsBefore + 1);
  console.log("ok short map disambiguates duplicate entities and marks checkpointed entities with cache coherence");

  // 3) Document review hides disputed wording in map (with review=1 count) and marks unverified:true after confirmed rows in resume.
  const { document } = docs.saveEvidenceDocument(db, { sourceId: "audit.md", content: "Audit every 7 days." });
  docs.attachDocumentEvidence(db, { factId: 202, documentId: document.document_id, revision: document.revision, quote: "Audit every 7 days." });
  docs.saveEvidenceDocument(db, { sourceId: "audit.md", documentId: document.document_id, expectedRevision: document.revision, content: "Audit cycle pending review." });
  const revMap = store.buildShortMapReport(db, 400);
  assert.equal(revMap.reviewHidden, 1);
  assert.match(revMap.text, /review=1/);
  assert.doesNotMatch(revMap.text, /Audit every 7 days/);

  const resumed = await tasks.resumeTask(cwd, db, { entityId: 101, query: "audit", packTokens: 600 });
  const lines = resumed.context.split("\n");
  assert.match(lines[0], /unverified:true cannot answer values; return unknown/);
  const rows = lines.slice(2).map((line) => JSON.parse(line));
  const confirmedIdx = rows.findIndex((r) => r.id === 201);
  const unverifiedIdx = rows.findIndex((r) => r.id === 202);
  assert.ok(confirmedIdx >= 0 && unverifiedIdx > confirmedIdx, "unverified row must follow confirmed rows");
  assert.equal(rows[unverifiedIdx].unverified, true);
  assert.equal(rows[unverifiedIdx].text, undefined);
  assert.doesNotMatch(resumed.context, /Audit every 7 days/);
  console.log("ok task-resume explicitly marks unverified:true rows after confirmed facts");

  store.closeAll();

  // 4) Blind multi-session eval v2 runs cleanly in offline mode.
  const evalScript = fileURLToPath(new URL("./memory-eval-agent-v2.mjs", import.meta.url));
  const res = spawnSync(process.execPath, [evalScript], { encoding: "utf8" });
  assert.equal(res.status, 0, `memory-eval-agent-v2 failed:\n${res.stdout}\n${res.stderr}`);
  assert.match(res.stdout, /Offline v2 fixture passed/);
  console.log("ok blind multi-session eval v2 offline suite passes");
} finally {
  store.closeAll();
  rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
