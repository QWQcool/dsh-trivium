/** Native write lookup, exact review hints and legacy fallbacks. All data is synthetic. */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import engine from "triviumdb";

const root = mkdtempSync(join(tmpdir(), "trivium-write-lookup-"));
process.env.DSH_HOME = join(root, "profile");
process.env.DSH_TRIVIUM_SETTINGS = join(root, "settings.json");
const store = await import("../lib/store.js");
const extract = await import("../lib/extract.js");
const settings = await import("../lib/settings.js");
const vector = Array(8).fill(0);
const decision = (name, text) => ({ type: "decision", status: "active", name, text });

function countReads(db) {
  const counts = {};
  for (const name of ["allNodeIds", "get", "getPayload", "getIncomingEdges", "nodeCount", "indexedLookup", "tql"]) {
    counts[name] = 0;
    const original = db[name].bind(db);
    db[name] = (...args) => {
      counts[name]++;
      return original(...args);
    };
  }
  return counts;
}

async function largeBatch() {
  const cwd = join(root, "large");
  const db = await store.openWorkspaceDb(cwd);
  for (let first = 1000; first < 21000; first += 250) {
    const ids = Array.from({ length: 250 }, (_, i) => first + i);
    db.batchInsertWithIds(ids, ids.map(() => vector), ids.map(id => ({
      ...decision("row" + id, "synthetic decision " + id), createdAt: "2026-01-01T00:00:00Z",
    })));
  }
  db.flush();
  const nodes = db.nodeCount();
  const reads = countReads(db);
  const candidates = Array.from({ length: 6 }, (_, i) => {
    const text = "Queue " + i + " retains logs for " + (20 + i) + " days.";
    return { type: "decision", name: "queue" + i, text, quote: text };
  });
  const turns = [{ role: "user", text: candidates.map(c => c.text).join(" "), seq: 1, recorded: true }];
  const run = () => extract.distill({
    db, turns, sessionId: "s", llmCall: async () => JSON.stringify({ candidates }),
  });
  const start = performance.now();
  const first = await run();
  const elapsedMs = performance.now() - start;
  console.log(JSON.stringify({ nodes, reads, elapsedMs, writes: first.applied.length }));
  assert.equal(first.more, false);
  assert.equal(first.applied.length, 6);
  assert.ok(first.applied.every(row => row.action === "insert"));
  assert.equal(reads.allNodeIds, 0);
  assert.equal(reads.indexedLookup, 1, "one decision projection per batch");
  assert.ok(reads.get + reads.getPayload + reads.getIncomingEdges < 100, "only hydrate matches and touched rows");
  assert.ok(reads.tql < 32);
  assert.deepEqual((await run()).applied.map(row => row.id), first.applied.map(row => row.id));

  // A late, sparse ID is visible across types. The cap applies to matches,
  // not the number of unrelated facts examined before the first match.
  const text = candidates[0].text;
  const sparse = 4_999_999_999;
  const extra = { ...decision("other", text), type: "preference" };
  db.insertWithId(sparse, vector, extra);
  await extract.savePending(cwd, { sessionId: "review", turns, unverified: [candidates[0]] });
  const matches = () => extract.pendingSummary(cwd).windows[0].unverified[0].existingFacts.map(row => row.id);
  assert.deepEqual(matches(), [first.applied[0].id, sparse]);
  const projections = reads.indexedLookup;
  const firstPage = extract.pendingSummary(cwd).windows[0];
  firstPage.unverified[0].existingFacts.pop();
  assert.deepEqual(matches(), [first.applied[0].id, sparse]);
  assert.equal(reads.indexedLookup, projections, "repeat reads reuse only exact-match hints");
  const file = extract.pendingPath(cwd);
  writeFileSync(file, JSON.stringify({ windows: [{ sessionId: "other", turns, unverified: [candidates[0]] }] }));
  const refreshed = extract.pendingSummary(cwd).windows[0];
  assert.equal(refreshed.sessionId, "other");
  assert.notEqual(refreshed.etag, firstPage.etag);
  assert.equal(reads.indexedLookup, projections, "fresh pending windows can share matching graph hints");
  db.patchPayload(sparse, { $set: { status: "archived" } });
  assert.deepEqual(matches(), [first.applied[0].id]);
  for (let i = 1; i <= 10; i++) db.insertWithId(sparse + i, vector, extra);
  assert.deepEqual(matches(), [first.applied[0].id, ...Array.from({ length: 7 }, (_, i) => sparse + i + 1)]);
  assert.equal(reads.allNodeIds, 0);
  console.log("ok six writes and replay, late review hints, archive invalidation and stable first eight");
}

function legacyAndHistory() {
  const db = new engine.TriviumDB(join(root, "legacy.tdb"), { dim: 8 });
  try {
    const old = decision("old", "Keep the launch record.");
    const fresh = decision("new", "Retain the current deployment report.");
    db.insertWithId(30, vector, old);
    db.insertWithId(10, vector, old);
    db.insertWithId(20, vector, fresh);
    db.link(20, 10, "supersedes");
    assert.equal(store.findMergeTarget(db, old), 30);
    assert.equal(store.findMergeTarget(db, old, { allowRevisionLinked: true }), 10);
    db.createIndex("type");
    assert.equal(store.findMergeTarget(db, old), 30);
    db.patchPayload(30, { $set: { status: "archived" } });
    assert.equal(store.findMergeTarget(db, old), null);
    // A truncated native projection must never hide an earlier candidate.
    const tql = db.tql.bind(db);
    db.tql = query => tql(query).slice(-1);
    assert.equal(store.findMergeTarget(db, old, { allowRevisionLinked: true }), 10);
    db.tql = tql;
    db.delete(30);
    assert.equal(store.findMergeTarget(db, old), null);
    console.log("ok legacy library without type index, history guards, ordering and truncated projection fallback");
  } finally {
    db.close();
  }
}

async function batchEdits() {
  const db = await store.openWorkspaceDb(join(root, "edits"));
  const one = decision("release", "允许自动发布到预览环境");
  const two = decision("release", "不允许自动发布到预览环境");
  const three = decision("logs", "保留日志 10 天");
  const four = decision("logs", "保留日志 100 天");
  const rows = extract.applyCandidates(db, [one, two, three, four]);
  assert.equal(new Set(rows.map(row => row.id)).size, 4);
  assert.equal(store.findMergeTarget(db, one), rows[0].id);
  const a = { type: "entity", name: "Atlas", text: "Project Atlas", aliases: ["Mountain"] };
  const b = { type: "entity", name: "Mountain", text: "Project Mountain", aliases: ["Ridge"] };
  const c = { type: "entity", name: "Ridge", text: "Project Ridge" };
  const aliases = extract.applyCandidates(db, [a, b, c]);
  assert.equal(aliases.length, 3);
  assert.equal(new Set(aliases.map(row => row.id)).size, 1, "later candidates must see aliases added by a merge");
  const original = { type: "preference", name: "部署窗口", text: "记住：发布窗口固定在每周四晚上。" };
  const reordered = { ...original, text: "记住：每周四晚上是发布窗口。" };
  const id = store.insertNode(db, original);
  assert.equal(store.findMergeTarget(db, reordered), null);
  writeFileSync(process.env.DSH_TRIVIUM_SETTINGS, JSON.stringify({ identityMerge: true }));
  assert.equal(store.findMergeTarget(db, reordered), null);
  assert.ok(id > 0);
  console.log("ok negation, numeric differences, same-batch alias updates and disabled fuzzy matching");
}

try {
  settings.writeUiSettings({ embeddingDimensions: 8 });
  await largeBatch();
  legacyAndHistory();
  await batchEdits();
} finally {
  store.closeAll();
  rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
