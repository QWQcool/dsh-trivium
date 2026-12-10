/** Exact entity lookup and one-hop read costs on a synthetic native library. */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import engine from "triviumdb";

const root = mkdtempSync(join(tmpdir(), "trivium-entity-scale-"));
process.env.DSH_HOME = join(root, "profile");
process.env.DSH_TRIVIUM_SETTINGS = join(root, "settings.json");
const { hardenEngine, insertNode } = await import("../lib/store.js");
const { captureTaskChangeScope, searchEntity } = await import("../lib/entity-search.js");
const { searchEntitySnapshot } = await import("../lib/entity-search-snapshot.js");
const { createReadSnapshot } = await import("../lib/read-snapshots.js");
const size = process.argv.includes("--large") ? 20000 : 5000;
const db = hardenEngine(new engine.TriviumDB(join(root, "test.tdb"), { dim: 4, maxQueryRows: 1000, rowOverflow: "throw" }));
const vector = [1, 0, 0, 0];
const entity = (name, aliases = []) => ({ type: "entity", name, aliases, status: "active" });
const body = { entityName: " ＲＥＬＡＹ ", query: "retry attempts", packTokens: 300 };
const workLimit = { status: 422, code: "ENTITY_SEARCH_WORK_LIMIT" };
const missing = { status: 404, code: "ENTITY_SEARCH_NAME_NOT_FOUND" };

try {
  db.createIndex("type");
  db.batchInsert(Array(size - 1).fill(vector), Array.from({ length: size - 1 }, (_, i) => ({
    ...entity("service-" + i, ["服务" + i]), text: "Unrelated payload. ".repeat(12)
  })));
  const target = db.insert(vector, entity("Ridge Relay", ["relay", "Relay", "中继"]));
  const fact = db.insert(vector, { type: "decision", text: "Retry limit is 4 attempts." });
  db.link(fact, target, "about");
  db.flush();
  const snapshot = createReadSnapshot(db, root);
  assert.equal(db.tql('FIND {type: "entity"} RETURN _.id AS id LIMIT 1001').length, 1001);

  // Cross-check reported work against actual native calls, including cache hits.
  const calls = { nameQueries: 0, payloadReads: 0, scopeQueries: 0 };
  for (const [method, key] of Object.entries({ tql: "nameQueries", getPayload: "payloadReads",
    reachableDetailed: "scopeQueries", getEdge: "scopeQueries" })) {
    const original = db[method].bind(db);
    db[method] = (...args) => { calls[key]++; return original(...args); };
  }
  const measured = async run => {
    const before = { ...calls };
    const start = performance.now();
    const result = await run();
    const ms = performance.now() - start;
    for (const key of Object.keys(calls)) assert.equal(result.work[key], calls[key] - before[key], key);
    assert.equal(result.work.embeddingCalls, 0);
    assert.equal(result.entityId, target);
    return { result, ms };
  };

  const cold = await measured(() => searchEntity(db, body));
  assert.equal(cold.result.work.nameQueries, 1);
  assert.equal(cold.result.work.nameRows, size);
  assert.equal(cold.result.work.examinedNodes, 2);
  assert.equal(cold.result.work.payloadReads, 2);
  assert.equal(cold.result.work.scopeQueries, 9);
  assert.match(cold.result.memoryPack.context, /4 attempts/);
  const repeat = await measured(() => searchEntity(db, body));
  assert.equal(repeat.result.work.cache.status, "hit");
  assert.equal(repeat.result.work.nameQueries + repeat.result.work.scopeQueries + repeat.result.work.payloadReads, 0);
  for (const limits of [{ nodes: 1 }, { edges: 1 }, { payloadBytes: 10 }, { nameRows: 1 }]) {
    await assert.rejects(searchEntity(db, body, { limits }), workLimit);
  }

  const timings = [];
  for (let i = 0; i < 30; i++) {
    const { result, ms } = await measured(() => searchEntity(db, { entityName: "中继", query: "retry attempts " + i }));
    assert.equal(result.work.nameIndexHits, 1);
    assert.equal(result.work.nameRows + result.work.nameQueries, 0);
    assert.equal(result.work.payloadReads, 2);
    assert.equal(result.work.scopeQueries, 9);
    assert.deepEqual(result.textCandidates.map(hit => Number(hit.id)), [fact]);
    timings.push(ms);
  }
  timings.sort((a, b) => a - b);
  const named = await measured(() => captureTaskChangeScope(db, { entityName: "ridge relay" }));
  const direct = await measured(() => captureTaskChangeScope(db, target));
  assert.equal(named.result.fingerprint, direct.result.fingerprint);
  assert.equal(named.result.work.nameIndexHits, 1);
  assert.equal(direct.result.work.nameQueries + direct.result.work.nameIndexHits, 0);
  console.log(JSON.stringify({ entities: size, coldMs: cold.ms, cold: cold.result.work,
    distinctQuestions: timings.length, warmP50Ms: timings[14], warmP95Ms: timings[28],
    repeatedMs: repeat.ms, repeated: repeat.result.work }));

  db.patchPayload(target, { $set: { aliases: ["new relay"] } });
  const renamed = { ...body, entityName: "new relay" };
  // Incomplete projections must never authorize a name or seed a partial index.
  for (const limits of [{ nameRows: 1000 }, { nameBytes: 200 }, { nameLabels: 5 }]) {
    await assert.rejects(searchEntity(db, renamed, { limits }), workLimit);
  }
  // The snapshot-only allowance cannot extend live work, and even an
  // immutable worker must discard a projection that exceeds its own window.
  for (const options of [{}, { source: "snapshot", immutableWorker: true, asOf: snapshot.createdAt }]) {
    const before = calls.nameQueries;
    const clock = () => calls.nameQueries === before ? 0 : options.immutableWorker ? 501 : 151;
    await assert.rejects(searchEntity(db, renamed, { ...options, clock }), { status: 408, code: "ENTITY_SEARCH_TIMEOUT" });
  }
  assert.equal((await searchEntity(db, renamed)).work.nameQueries, 1);
  await assert.rejects(searchEntity(db, body), missing);
  const frozen = await searchEntitySnapshot(root, snapshot.snapshotId, { ...body, semantic: true }, {
    embedding: async () => ({ status: "disabled", calls: 0 })
  });
  assert.equal(frozen.entityId, target);
  assert.equal(frozen.work.nameRows, size);
  assert.equal(frozen.work.nameIndexHits, 1);
  assert.equal(frozen.work.payloadReads, 4);
  assert.equal(frozen.work.scopeQueries, 18);
  assert.equal(frozen.work.limits.snapshotNameMs, 500);
  assert.match(frozen.memoryPack.context, /4 attempts/);
  console.log(JSON.stringify({ snapshot: frozen.work }));

  // Recheck eligibility with the current clock even when identity keys are warm.
  const soon = db.insert(vector, { ...entity("new relay"), untilAt: "2026-12-03T00:00:00Z" });
  db.insert(vector, { ...entity("new relay"), status: "archived" });
  await assert.rejects(captureTaskChangeScope(db, { entityName: "new relay" },
    { timeNow: () => new Date("2026-12-01") }), error => error.status === 409 && error.choiceCount === 2);
  const afterExpiry = await captureTaskChangeScope(db, { entityName: "new relay" }, { timeNow: () => new Date("2026-12-04") });
  assert.equal(afterExpiry.entityId, target);
  assert.equal(afterExpiry.work.nameIndexHits, 1);
  db.compareAndSetPayloadField(soon, "name", "new relay", "former relay");
  assert.equal((await searchEntity(db, renamed)).work.nameQueries, 1);

  // A write during the asynchronous provider call must invalidate even a
  // previously unique name. All matches count, but only eight are displayed.
  const others = Array.from({ length: 10 }, (_, i) => 90000 - i);
  await assert.rejects(searchEntity(db, { ...renamed, semantic: true }, { embedding: async () => {
    for (const id of others) db.upsertWithId(id, vector, entity("other-" + id, ["new relay"]));
    return { status: "disabled", calls: 0 };
  } }), { status: 409, code: "ENTITY_SEARCH_SCOPE_CHANGED" });
  await assert.rejects(searchEntity(db, renamed), error => {
    assert.equal(error.code, "ENTITY_SEARCH_NAME_AMBIGUOUS");
    assert.equal(error.choiceCount, 11);
    assert.deepEqual(error.choices.map(row => row.id), [target, ...others.sort((a, b) => a - b).slice(0, 7)]);
    return true;
  });
  console.log("ok exact names, scope reads, limits, snapshots, expiry, ambiguity and native invalidation");

  const byName = { entityName: "Ridge Relay", query: "rollout quota" };
  await searchEntity(db, byName);
  const added = insertNode(db, { type: "decision", name: "rollout", text: "rollout quota" }, { linkToWorkspace: false });
  db.link(added, target, "about");
  const changed = await searchEntity(db, byName);
  assert.equal(changed.work.nameIndexHits, 1);
  assert.equal(changed.work.nameRows, 0);
  assert.equal(changed.work.cache.status, "miss");
  assert.equal(Number(changed.textCandidates[0].id), added);
  db.unlink(added, target, "about");
  assert.equal((await searchEntity(db, byName)).textCandidates.length, 0);
  db.upsertWithId(target, vector, { type: "decision", text: "formerly the anchor" });
  await assert.rejects(searchEntity(db, byName), missing);
  console.log("ok ordinary fact insertion and linking preserve names while refreshing scope, and replacement drops names");

  const hub = db.insert(vector, entity("Dense"));
  const deadline = Date.parse("2032-01-01T00:00:00Z");
  let now = deadline - 10;
  const read = (query, options = {}) => searchEntity(db, { entityId: hub, query },
    { timeNow: () => new Date(now), ...options });
  for (let i = 0; i < 64; i++) {
    const id = db.insert(vector, { type: "decision", text: i ? "regular" : "expiring", status: "active",
      ...(i ? {} : { untilAt: new Date(deadline).toISOString() }) });
    db.link(id, hub, "about");
  }
  const dense = await read("regular");
  const reused = await read("expiring");
  assert.equal(reused.work.scopeCacheHit, true);
  assert.equal(reused.work.scopeQueries + reused.work.payloadReads, 0);
  assert.equal(reused.textCandidates.length, 1);
  assert.deepEqual(reused.textCandidates, (await read("expiring", { cache: false })).textCandidates);
  await assert.rejects(read("regular", { limits: { nodes: 64 } }), workLimit);
  now = deadline + 1;
  const expired = await read("expiring");
  assert.equal(expired.textCandidates.length, 0);
  assert.equal(expired.work.scopeCacheHit, undefined);
  assert.notEqual(expired.scope.fingerprint, dense.scope.fingerprint);
  const extra = db.insert(vector, { type: "decision", text: "expiring" });
  db.link(extra, hub, "about");
  assert.equal(Number((await read("expiring")).textCandidates[0].id), extra);
  console.log("ok dense reuse respects budget, expiry, current links and matching uncached evidence");
} finally {
  db.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
