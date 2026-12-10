#!/usr/bin/env node
/**
 * Large-library timing probe (P2-B).
 *
 * Paging and async cursors are only worth building if a measured read actually
 * blocks. This seeds a synthetic library, then times the read paths the panel
 * uses and reports p50/p95 plus how often the fixed work budget rejects them.
 *
 * Usage: node scripts/measure-large-db.mjs [--sizes 5000,20000] [--reps 20] [--out FILE]
 * Add --mixed for interleaved writes, dense one-hop scopes and review queues.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, statSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const args = {};
for (let i = 2; i < process.argv.length; i += 1) {
  const key = process.argv[i];
  if (!key.startsWith('--')) continue;
  const value = process.argv[i + 1];
  if (value === undefined || value.startsWith('--')) args[key.slice(2)] = true;
  else { args[key.slice(2)] = value; i += 1; }
}
const sizes = String(args.sizes || '5000').split(',').map(Number).filter((n) => Number.isSafeInteger(n) && n > 0);
const reps = Math.max(3, Number(args.reps || 20));

const root = mkdtempSync(join(tmpdir(), 'trivium-large-'));
process.env.DSH_HOME = join(root, 'home');
process.env.DSH_TRIVIUM_SETTINGS = join(root, 'settings.json');
const store = await import('../lib/store.js');
const { searchEntity } = await import('../lib/entity-search.js');

const base = { status: 'active', createdAt: '2026-11-20T00:00:00.000Z', updatedAt: '2026-11-20T00:00:00.000Z' };
const pct = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];
};
const time = async (fn) => {
  const started = process.hrtime.bigint();
  let code = '';
  try { await fn(); } catch (error) { code = error.code || error.message; }
  return { ms: Number(process.hrtime.bigint() - started) / 1e6, code };
};

const report = { at: new Date().toISOString(), reps, sizes: [] };

async function mixedWorkload(cwd, size) {
  const extract = await import('../lib/extract.js');
  const settings = await import('../lib/settings.js');
  settings.writeUiSettings({ embeddingDimensions: 4, embeddingEnabled: false });
  const db = await store.openWorkspaceDb(cwd);
  const vector = [0, 0, 0, 0];
  const anchor = db.insert(vector, { type: 'entity', name: 'Relay', aliases: ['中继'], ...base });
  const dense = db.insert(vector, { type: 'entity', name: 'Hub', ...base });
  for (let i = 2; i < size; i += 500) {
    const names = Array.from({ length: Math.min(500, size - i) }, (_, n) =>
      ({ type: 'entity', name: 'Service ' + (i + n), aliases: ['服务' + (i + n)], ...base }));
    db.batchInsert(names.map(() => vector), names);
  }
  const fact = i => ({ type: 'decision', name: 'rule ' + i, text: 'Retention ' + i + ' days', ...base });
  const facts = Array.from({ length: 1000 }, (_, i) => fact(i));
  const ids = db.batchInsert(facts.map(() => vector), facts);
  for (const id of ids.slice(0, 300)) db.link(id, dense, 'about');
  db.flush();

  const reads = {};
  for (const name of ['tql', 'indexedLookup', 'indexInfo', 'nodeCount', 'getPayload', 'get', 'getEdge',
    'getIncomingEdges', 'reachableDetailed', 'allNodeIds', 'documentRequest']) {
    const original = db[name].bind(db);
    db[name] = (...values) => {
      reads[name] = (reads[name] || 0) + 1;
      return original(...values);
    };
  }
  async function measure(run) {
    const times = [];
    const totals = {};
    for (let i = 0; i < reps; i++) {
      const start = performance.now();
      const counts = await run(i);
      times.push(performance.now() - start);
      for (const [key, value] of Object.entries(counts)) totals[key] = (totals[key] || 0) + value;
    }
    return { p50: pct(times, 50), p95: pct(times, 95), ...totals };
  }
  function resetReads() { for (const key of Object.keys(reads)) delete reads[key]; }
  function readCount() { return Object.values(reads).reduce((a, b) => a + b, 0); }

  let coldTimeout = false;
  try { await searchEntity(db, { entityName: '中继', query: 'Retention' }); }
  catch (error) {
    if (error.code !== 'ENTITY_SEARCH_TIMEOUT') throw error;
    coldTimeout = true;
  }
  const searchTimes = [];
  const writes = await measure(async i => {
    const id = store.insertNode(db, fact(2000 + i));
    store.ensureLink(db, id, anchor, 'about');
    resetReads();
    const start = performance.now();
    let result;
    try { result = await searchEntity(db, { entityName: '中继', query: 'Retention ' + (2000 + i) }); }
    catch (error) {
      if (error.code !== 'ENTITY_SEARCH_TIMEOUT') throw error;
      return { timeouts: 1, searchReads: readCount(), nameRows: error.work.nameRows, nameHits: error.work.nameIndexHits };
    } finally { searchTimes.push(performance.now() - start); }
    assert.equal(result.scope.rawCount, i + 2);
    assert.ok(result.textCandidates.some(hit => Number(hit.id) === id));
    return { timeouts: 0, searchReads: readCount(), nameRows: result.work.nameRows, nameHits: result.work.nameIndexHits };
  });
  writes.searchP50 = pct(searchTimes, 50);
  writes.searchP95 = pct(searchTimes, 95);

  const lookup = query => searchEntity(db, { entityId: dense, query });
  const first = await lookup('Retention 500');
  assert.equal(first.scope.rawCount, 301);
  const denseReads = await measure(async i => {
    resetReads();
    const index = 100 + i % 200;
    const result = await lookup('Retention ' + index);
    assert.equal(result.scope.fingerprint, first.scope.fingerprint);
    assert.ok(result.textCandidates.some(hit => Number(hit.id) === ids[index]));
    return { reads: readCount(), scopeHits: Number(result.work.scopeCacheHit === true) };
  });
  for (const id of ids.slice(300)) db.link(id, dense, 'about');
  await assert.rejects(lookup('Retention 500'), { code: 'ENTITY_SEARCH_WORK_LIMIT' });

  const windows = Array.from({ length: 500 }, (_, i) => ({
    sessionId: 'task-' + i, turns: [{ role: 'user', text: 'Check rule ' + i }], unverified: [facts[i]],
  }));
  const reviews = Array.from({ length: 1500 }, (_, i) => ({
    sessionId: 'task-' + (i % 500), candidateId: extract.pendingCandidateId(fact(i + 3000)),
    action: 'dismiss', nodeId: null, sourceKeys: [extract.sourceReviewKey([{ text: 'prior ' + i }])],
  }));
  writeFileSync(extract.pendingPath(cwd), JSON.stringify({ windows }));
  writeFileSync(extract.pendingReviewPath(cwd), JSON.stringify({ version: 1, reviews }));
  const page = offset => extract.pendingSummary(cwd, { db, reviewOffset: offset });
  resetReads();
  const coldPage = page(0);
  const coldReviewReads = readCount();
  assert.equal(coldPage.history.total, reviews.length);
  const review = await measure(i => {
    resetReads();
    const offset = i % reviews.length;
    const result = page(offset);
    assert.equal(result.history.entries[0].candidateId, reviews[reviews.length - 1 - offset].candidateId);
    assert.equal(result.windows.length, windows.length);
    assert.equal(result.windows.at(-1).unverified[0].existingFacts[0].id, ids[499]);
    return { reads: readCount() };
  });
  return { entities: size, coldTimeout, writes, denseReads, rejectedNodes: 1001, coldReviewReads, review };
}

try {
  for (const size of sizes) {
    const cwd = join(root, `db-${size}`);
    if (args.mixed) {
      report.sizes.push(await mixedWorkload(cwd, size));
      store.closeAll();
      continue;
    }
    let db = await store.openWorkspaceDb(cwd);
    const seeded = Date.now();
    db.insertWithId(101, Array(1536).fill(0), { type: 'entity', name: 'ScaleHub', text: '规模测试实体。', ...base });
    const hubFacts = Math.min(900, Math.floor(size / 5));
    for (let i = 0; i < hubFacts; i += 1) {
      const id = 1001 + i;
      db.insertWithId(id, Array(1536).fill(0), { type: 'decision', name: `策略 ${i}`, text: `ScaleHub 的第 ${i} 条合成事实：保留 ${i % 97} 天。`, ...base });
      db.link(id, 101, 'about', 1);
    }
    const remaining = Math.max(0, size - 1 - hubFacts);
    for (let i = 0; i < remaining; i += 1) {
      const id = 50000 + i;
      db.insertWithId(id, Array(1536).fill(0), { type: 'entity', name: `Noise ${i}`, text: `与实体无关的第 ${i} 条背景记录。`, ...base });
    }
    db.flush();
    const seedMs = Date.now() - seeded;

    const entityRuns = [];
    for (let i = 0; i < reps; i += 1) {
      // A distinct query per sample: an identical one is served from the query cache and would hide the real work.
      entityRuns.push(await time(() => searchEntity(db, { entityId: 101, query: `第 ${i} 条合成事实 保留 ${i % 97} 天`, limit: 5 })));
    }
    const packRuns = [];
    for (let i = 0; i < reps; i += 1) {
      packRuns.push(await time(() => searchEntity(db, { entityId: 101, query: `ScaleHub 第 ${i} 条保留多少天`, limit: 5, packTokens: 300 })));
    }
    const statusRuns = [];
    for (let i = 0; i < reps; i += 1) {
      statusRuns.push(await time(() => { db.allNodeIds(); }));
    }
    const bytes = readdirSync(join(cwd, '.dsh')).reduce((total, name) => {
      try { return total + statSync(join(cwd, '.dsh', name)).size; } catch { return total; }
    }, 0);

    report.sizes.push({
      size,
      hubFacts,
      seedMs,
      diskBytes: bytes,
      entitySearch: {
        p50: pct(entityRuns.map((r) => r.ms), 50),
        p95: pct(entityRuns.map((r) => r.ms), 95),
        rejected: entityRuns.filter((r) => r.code === 'ENTITY_SEARCH_WORK_LIMIT').length,
        samples: entityRuns.length,
      },
      packSearch: {
        p50: pct(packRuns.map((r) => r.ms), 50),
        p95: pct(packRuns.map((r) => r.ms), 95),
        rejected: packRuns.filter((r) => r.code === 'ENTITY_SEARCH_WORK_LIMIT').length,
        samples: packRuns.length,
      },
      nodeCount: {
        p50: pct(statusRuns.map((r) => r.ms), 50),
        p95: pct(statusRuns.map((r) => r.ms), 95),
        samples: statusRuns.length,
      },
    });
    store.closeAll();
  }
} finally {
  try { store.closeAll(); } catch { /* closed */ }
  rmSync(root, { recursive: true, force: true });
}

console.log(JSON.stringify(report, null, 2));
if (args.out) {
  const target = resolve(args.out);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, JSON.stringify(report, null, 2) + '\n');
  console.log('wrote ' + target);
}
