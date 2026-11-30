import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

export const ids = { entity: 101, old: 201, current: 202, linked: 203, partial: 204 };
export const oldAnswer = '第一版暂不支持线上下单，只展示店铺、菜单与地址。';
export const currentAnswer = '现行线上下单规则：顾客可以线上下单，只能到店自取。';
export const linkedAnswer = '手机端菜单需要大字号并支持高对比度。';
export const cases = [
  { id: 'current', q: '现行线上下单规则', gold: [ids.current] },
  { id: 'history-first', q: '第一版购买按钮', gold: [ids.old] },
  { id: 'current-first', q: '线上下单', gold: [ids.current] },
  { id: 'linked', q: '巷口咖啡的界面规范是什么？', gold: [ids.linked] },
  { id: 'missing', q: '巷口咖啡的拿铁售价多少元？', gold: [] },
  { id: 'paraphrase', q: '顾客在线付款后可以在哪里取餐？', gold: [ids.current] },
  { id: 'budget', q: '巷口咖啡', gold: [] },
];

export async function modules(repo) {
  const lib = (file) => import(pathToFileURL(join(repo, 'lib', file)).href);
  const [store, tools, revisions, tokens] = await Promise.all([
    lib('store.js'), lib('tools.js'), lib('revisions.js'), lib('tokens.js'),
  ]);
  return { store, tools, revisions, tokens };
}

export async function seed({ store, revisions }, cwd, { long = false } = {}) {
  mkdirSync(cwd);
  assert.equal(existsSync(join(cwd, '.dsh', 'trivium.jsonl')), false);
  const db = await store.openWorkspaceDb(cwd);
  const stamp = '2026-01-10T12:00:00.000Z';
  const add = (id, type, name, text) => db.insertWithId(id, Array(1536).fill(0),
    { type, name, text, status: 'active', createdAt: stamp, updatedAt: stamp, uri: 'fixture:' + id });
  add(ids.entity, 'entity', '巷口咖啡', '巷口咖啡的网站项目。');
  add(ids.old, 'decision', '第一版购买按钮', oldAnswer);
  add(ids.current, 'decision', '现行线上下单规则', currentAnswer);
  add(ids.linked, 'preference', '无障碍规格', linkedAnswer);
  add(ids.partial, 'experience', '校对笔记', '校对说明。'.repeat(100));
  const expected = Object.values(ids);
  for (let i = 0; long && i < 14; i++) {
    add(310 + i, 'experience', '打包测试 ' + i, ('记录' + i + '，校对资料并保留原样。').repeat(11));
    expected.push(310 + i);
  }
  for (const id of expected.filter(id => id !== ids.entity)) db.link(id, ids.entity, 'about', 1);
  assert.equal(revisions.supersede(db, { oldId: ids.old, successorId: ids.current, reason: 'synthetic confirmation' }).ok, true);
  db.flush();
  assert.deepEqual(db.allNodeIds().map(Number).filter(id => db.get(id)?.payload?.type !== 'workspace').sort((a,b)=>a-b), expected);
  assert.equal(revisions.revisionStateOf(db, ids.old).currentId, ids.current);
  assert.equal(expected.some(id => /拿铁|元/.test(db.get(id).payload.text)), false);
  return db;
}

export const displayedIds = (raw) => [...raw.matchAll(/^\[[^\]\n]+\] id=(\d+)/gm)].map(m => Number(m[1]));
export const pointers = (raw) => [...raw.matchAll(/^matched_history=#(\d+) → current=#(\d+)$/gm)]
  .map(m => [Number(m[1]), Number(m[2])]);

async function main() {
  const baseline = resolve(process.argv[2]);
  const prototype = fileURLToPath(new URL('..', import.meta.url));
  const root = mkdtempSync(join(tmpdir(), 'dsh-retrieval-ab-'));
  process.env.DSH_HOME = join(root, 'home');
  process.env.DSH_TRIVIUM_SETTINGS = join(root, 'settings.json');
  writeFileSync(process.env.DSH_TRIVIUM_SETTINGS, JSON.stringify({
    extractEnabled: false, autoRecall: false, chipsEnabled: false, embeddingEnabled: false, gitSidecarEnabled: false,
  }));
  const run = async (repo, arm) => {
    const m = await modules(repo);
    const registered = new Map();
    const tracker = m.tools.registerTools({
      effect: f => f(), on() {}, tools: { register(t) { registered.set(t.name, t); return () => {}; } },
    }, {});
    const results = [];
    const kernel = JSON.parse(readFileSync(join(repo, 'node_modules', 'triviumdb', 'package.json'))).version;
    for (const item of cases) {
      const cwd = join(root, arm + '-' + item.id);
      const db = await seed(m, cwd, { long: item.id === 'budget' });
      const session = { id: arm + '-' + item.id, header: { cwd } };
      const depth = 1;
      const topK = item.id === 'budget' ? 20 : 8;
      const candidates = m.store.searchNodes(db, item.q, { topK, expandDepth: depth })
        .map(h => ({ id: h.id, graph: Boolean(h.fromExpand) }));
      const runTool = async (name, args) => {
        const callId = name + ':' + item.id;
        const raw = await registered.get(name).execute(args, { agent: { session }, callId });
        assert.doesNotMatch(raw, /unavailable|failed:/);
        return { raw, observations: tracker.takeRead(session, callId, raw) ?? [] };
      };
      const { raw, observations } = await runTool('ctx_find', { query: item.q, top_k: topK });
      assert.ok(m.tokens.estimateTokens(raw) <= 1200);
      assert.doesNotMatch(raw, /暂不支持线上下单/);
      const history = await runTool('ctx_read', { id: ids.old });
      const old = JSON.parse(history.raw);
      assert.equal(old.id, ids.old);
      assert.equal(old.payload.text, oldAnswer);
      assert.equal(old.payload.status, 'active');
      if (arm === 'prototype') assert.deepEqual(old.revision, { state: 'superseded', currentId: ids.current });
      else assert.equal(old.revision, undefined);
      assert.equal(history.observations[0].id, ids.old);
      results.push({ ...item, candidates, displayed: displayedIds(raw), pointers: pointers(raw),
        estimate: m.tokens.estimateTokens(raw), observations, raw, historyRevision: old.revision,
        dbPath: m.store.dbPathFor(cwd),
      });
      m.store.closeAll();
    }
    return { kernel, results };
  };
  const a = await run(baseline, 'baseline'), b = await run(prototype, 'prototype');
  assert.equal(a.kernel, '0.9.3');
  assert.equal(b.kernel, a.kernel);
  for (const [i, before] of a.results.entries()) {
    const after = b.results[i];
    assert.notEqual(before.dbPath, after.dbPath);
    assert.deepEqual(after.candidates, before.candidates);
    assert.deepEqual(after.displayed, before.displayed);
    assert.deepEqual(after.observations, before.observations);
    for (const block of after.raw.split('\n\n').filter(s => /^retrieval=graph_candidate$/m.test(s))) {
      const id = displayedIds(block)[0];
      assert.ok(after.candidates.some(c => c.id === id && c.graph), block);
    }
  }
  const row = (arm, id) => arm.results.find(item => item.id === id);
  for (const [name, first, second] of [['history-first', ids.old, null], ['current-first', ids.current, ids.old], ['missing', ids.old, ids.current]]) {
    const before = row(a, name), after = row(b, name);
    const hits = after.candidates.map(c => c.id);
    assert.ok(hits.includes(first) && (second == null || hits.includes(second) && hits.indexOf(first) < hits.indexOf(second)), JSON.stringify(after));
    assert.deepEqual(after.pointers, [[ids.old, ids.current]]);
    assert.equal(before.pointers.length, name === 'current-first' ? 0 : 1);
  }
  assert.ok(row(b, 'linked').candidates.some(c => c.id === ids.linked && c.graph));
  const missing = row(b, 'missing');
  assert.ok(missing.candidates.some(c => c.graph) && missing.raw.includes('graph_candidate'));
  assert.ok(missing.observations.some(c => c.id === ids.linked), 'a complete graph fact still counts as observed');
  assert.ok(!missing.observations.some(c => c.id === ids.partial), 'a clipped graph preview is not a read');
  const budget = row(b, 'budget');
  assert.match(budget.raw, /omitted/);
  assert.ok(budget.estimate > 1150);
  const graphRows = budget.raw.split('\n\n').flatMap(block => displayedIds(block).filter(id=>id>=310).map(() => block));
  assert.ok(graphRows.some(block=>budget.candidates.some(c=>c.id===displayedIds(block)[0] && c.graph) && !/^retrieval=graph_candidate$/m.test(block)), 'when annotations would displace rows, skip them');
  assert.match(row(b, 'current').raw, /只能到店自取/);
  const summary = { node: process.version, kernel: a.kernel, pairedCases: cases.length,
    checks: 'same ordered candidates and shown IDs; identical read observations; original text and current ID kept separate; output budget',
    before: a.results, after: b.results };
  if (process.argv[3]) writeFileSync(resolve(process.argv[3]), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify({ ...summary, before: undefined, after: undefined,
    cases: a.results.map((x,i) => ({ id: x.id, delivered: x.displayed,
      pointers: [x.pointers,b.results[i].pointers], estimatedTokens: [x.estimate,b.results[i].estimate] })) }, null, 2));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
