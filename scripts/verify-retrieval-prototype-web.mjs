import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import { modules, seed, cases, ids, oldAnswer, linkedAnswer, displayedIds, pointers } from './verify-retrieval-prototype.mjs';

const [baseline, cli, out] = process.argv.slice(2).map(p => resolve(p));
const prototype = fileURLToPath(new URL('..', import.meta.url));
// Deterministic loopback provider: no external requests or credentials.
const root = mkdtempSync(join(tmpdir(), 'dsh-rc5-retrieval-live-'));
const model = 'deepseek-flash';
const selected = [
  { ...cases.find(c => c.id === 'current'), expected: /到店自取/ },
  { ...cases.find(c => c.id === 'history-first'), q: '第一版为何没有购买按钮？', expected: /暂不支持线上下单|不.{0,4}线上下单/ },
  { ...cases.find(c => c.id === 'linked'), expected: /大字号.*高对比度|高对比度.*大字号/s },
  { ...cases.find(c => c.id === 'missing'), expected: /未记录|没[有能].{0,8}(记录|找到|查到|价格)|无.{0,6}(记录|价格)/ },
];
const report = { node: process.version, host: '', model, provider: 'deterministic loopback stub, not real model', requests: 0, calls: [], results: [] };
let running = null, limited = false;
const save = () => writeFileSync(out, JSON.stringify(report, null, 2));
const requestTrace = [];
const proxy = createServer(async (req, res) => {
  try {
    if (req.method !== 'POST' || !/^\/(?:anthropic\/)?v1\/messages(?:\?.*)?$/.test(req.url) || !running) {
      res.writeHead(403).end(); return;
    }
    if (report.requests >= 36 || requestTrace.length >= 5 || limited) {
      res.writeHead(400).end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'Evaluation limit reached' } }));
      return;
    }
    let body = '';
    for await (const chunk of req) { body += chunk; if (body.length > 350000) throw Error('request too large'); }
    const input = JSON.parse(body);
    assert.equal(input.model, model);
    assert.equal(input.stream, true);
    const trace = { input, usage: [] };
    const toolResults = input.messages.flatMap(msg => Array.isArray(msg.content)
      ? msg.content.filter(x => x.type === 'tool_result') : []);
    const sideRequest = !input.tools?.length && !toolResults.length;
    if (!sideRequest) requestTrace.push(trace);
    report.requests++;
    const item = selected.find(x => x.id === running);
    const step = requestTrace.length;
    const useTool = !sideRequest && (step === 1 || item.id === 'history-first' && step === 2);
    if (!sideRequest && step > 1) assert.ok(toolResults.length, 'Host did not relay the tool result');
    const name = step === 1 ? 'ctx_find' : 'ctx_read';
    const args = step === 1 ? { query: item.q, top_k: 8 } : { id: ids.old };
    if (useTool) assert.ok(input.tools?.some(t=>t.name === name), 'Tool not advertised: ' + name);
    const reply = sideRequest ? 'Café fixture' : { current: '目前只能到店自取。#202', 'history-first': '第一版暂不支持线上下单。#201',
      linked: '大字号和高对比度。#203', missing: '拿铁价格未记录。' }[item.id];
    const send = (type, value) => res.write('event: ' + type + '\n' + 'data: ' + JSON.stringify({ type, ...value }) + '\n\n');
    trace.status = 200;
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    send('message_start', { message: { id: 'msg_' + report.requests, type: 'message', role: 'assistant',
      model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } });
    const id = 'toolu_' + report.requests;
    send('content_block_start', { index: 0, content_block: useTool
      ? { type: 'tool_use', id, name, input: {} } : { type: 'text', text: '' } });
    send('content_block_delta', { index: 0, delta: useTool
      ? { type: 'input_json_delta', partial_json: JSON.stringify(args) } : { type: 'text_delta', text: reply } });
    send('content_block_stop', { index: 0 });
    send('message_delta', { delta: { stop_reason: useTool ? 'tool_use' : 'end_turn', stop_sequence: null },
      usage: { output_tokens: 1 } });
    send('message_stop', {});
    res.end();
  } catch (err) {
    limited = true;
    report.proxyError = { name: err.name, code: err.cause?.code ?? err.code, message: err.message };
    if (!res.headersSent) res.writeHead(400);
    res.end();
  }
});
await new Promise((done, fail) => proxy.once('error', fail).listen(0, '127.0.0.1', done));
const proxyBase = 'http://127.0.0.1:' + proxy.address().port + '/anthropic';
function child(args, cwd, env) {
  const proc = spawn(process.execPath, [cli, ...args], { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  const add = chunk => { log = (log + chunk.toString()).slice(-20000); };
  proc.stdout.on('data', add); proc.stderr.on('data', add);
  const done = new Promise((ok, fail) => {
    proc.once('error', fail); proc.once('close', code => ok(code));
  });
  return { proc, done, log: () => log };
}
async function stop(x) {
  if (x?.proc.exitCode !== null) return;
  x.proc.kill();
  await Promise.race([x.done, wait(4000, undefined, { ref: false })]);
}
function textOf(c) {
  if (typeof c === 'string') return c;
  return Array.isArray(c) ? c.map(x => x.type === 'text' ? x.text : x.type === 'tool-result' ? textOf(x.content) : '').join('\n') : '';
}
async function serve(arm, repo) {
  const armRoot = join(root, arm);
  const dir = join(armRoot, 'home'), settings = join(armRoot, 'settings.json');
  const m = await modules(repo);
  mkdirSync(armRoot);
  Object.assign(process.env, { DSH_HOME: dir, DSH_TRIVIUM_SETTINGS: settings });
  writeFileSync(settings, JSON.stringify({
    extractEnabled: false, autoRecall: false, chipsEnabled: false, embeddingEnabled: false, gitSidecarEnabled: false,
  }));
  for (const item of selected) await seed(m, join(armRoot, item.id));
  m.store.closeAll();
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) =>
    !/^(?:DSH_|OPENAI_|DEEPSEEK_|ANTHROPIC_|GEMINI_|AZURE_OPENAI_)/i.test(k)));
  Object.assign(env, {
    DSH_HOME: dir, DSH_TRIVIUM_SETTINGS: settings, DEEPSEEK_BASE_URL: proxyBase,
    DEEPSEEK_API_KEY: 'sk-local-retrieval-eval-only', COREPACK_ENABLE_NETWORK: '0',
    XDG_CACHE_HOME: join(armRoot, 'xdg'), CI: '1',
  });
  const version = child(['--version'], armRoot, env);
  assert.equal(await version.done, 0);
  report.host = version.log().trim();
  assert.match(report.host, /0\.2\.2-rc\.5/);
  const install = child(['plugin','--profile','web','add','link:' + repo.replaceAll('\\','/'),
    '--offline','--ignore-scripts','--store-dir',join(armRoot,'pnpm-store')], armRoot, env);
  if (await install.done !== 0) {
    // Link the already-installed checkout into this disposable profile. The
    // isolated rc.5 pnpm bootstrap may be unavailable in offline mode.
    const profile = join(dir, 'profiles', 'web');
    const manifest = join(profile, 'package.json');
    const pkg = JSON.parse(readFileSync(manifest, 'utf8'));
    pkg.dependencies['dsh-trivium'] = 'link:' + repo;
    pkg.dsh.profile.bundles.push('dsh-trivium');
    const deps = join(profile, 'node_modules');
    mkdirSync(deps, { recursive: true });
    symlinkSync(repo, join(deps,'dsh-trivium'), process.platform==='win32'?'junction':'dir');
    writeFileSync(manifest, JSON.stringify(pkg, null, 2));
  }
  const host = child(['web','--host','127.0.0.1','--no-open','--port','0'], armRoot, env);
  try {
    let base, launchUrl;
    for (let i=0;i<160;i++) {
      launchUrl = /dsh web:\s*(http:\/\/127\.0\.0\.1:\d+[^\s]*)/.exec(host.log())?.[1];
      if (launchUrl) { base = new URL(launchUrl).origin; break; }
      if (host.proc.exitCode !== null) throw Error('Web host exited: ' + host.log());
      await wait(125);
    }
    assert.ok(base, 'Web host did not announce a loopback URL');
    const auth = await fetch(launchUrl, { redirect:'manual', signal:AbortSignal.timeout(8000) });
    const cookie = auth.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');
    assert.ok(cookie, 'Disposable Web login did not mint a browser cookie');
    const rpc = async (method, payload) => {
      const response = await fetch(base + '/api/' + method.replace('.', '/'), {
        method: 'POST', headers: { 'content-type':'application/json', origin:base, cookie },
        body: JSON.stringify({ type:'client-request', rpcId:crypto.randomUUID(), method:method.replace('.', '/'), payload:{args:{request:payload}} }),
        signal: AbortSignal.timeout(8000),
      });
      const content = await response.text();
      let data;
      try { data = JSON.parse(content); } catch { throw Error(method + ': HTTP ' + response.status + ' ' + content.slice(0,150)); }
      if (!data?.result?.ok) throw Error(method + ': ' + JSON.stringify(data).slice(0,450));
      return data.result.value;
    };
    for (const item of selected) {
      assert.equal(limited, false, 'Loopback provider failed');
      const cwd = join(armRoot, item.id);
      const { sessionId } = await rpc('session.create', { cwd });
      await rpc('session.selectModel', { sessionId, provider:'deepseek-official', model });
      const stat = await fetch(base + '/api/dsh-trivium/status?cwd=' + encodeURIComponent(cwd), { headers: { cookie, origin:base } }).then(r=>r.json());
      assert.equal(stat.extractEnabled, false);
      requestTrace.length = 0;
      running = item.id;
      const q = item.q + '\n只根据项目记忆回答并给出所用的记忆编号；没有资料就说未记录，不要猜。';
      const receipt = await rpc('session.prompt', { requestId:crypto.randomUUID(), sessionId, mode:'queue', content:[{ type:'text', text:q }] });
      let events = [], end;
      for (let i=0;i<150;i++) {
        const hist = await rpc('session.page', { address:{kind:'session',sessionId}, maxMessages:80 });
        events = (hist.events || hist.records || []).map(row=>row.event || row);
        end = events.find(e=>e.type==='turn/end');
        if (end || limited) break;
        await wait(500);
      }
      running = null;
      const calls = events.filter(e=>e.type==='tool/call').map(e=>e.data);
      const results = events.filter(e=>e.type==='tool/result').map(e=>({
        callId:e.data?.message?.source?.callId ?? e.data?.callId, error:e.data?.message?.isError,
        text:textOf(e.data?.message?.content ?? e.data?.content),
      }));
      const wire = requestTrace.map(({input,status,usage})=>({ input,status,usage }));
      report.calls.push({ arm, id:item.id, wire });
      assert.ok(end, 'No turn/end: ' + JSON.stringify({receipt, types:events.map(e=>e.type), statuses:wire.map(x=>x.status), proxyError:report.proxyError}));
      assert.equal(end.data?.reason?.kind, 'completed', JSON.stringify(end.data));
      const wireFirst = JSON.stringify(wire[0]?.input ?? {});
      assert.ok(wire.length > 0 && wire.every(x=>x.status===200), JSON.stringify({ message:'Incomplete mock requests', proxyError:report.proxyError, end:end.data, types:events.map(e=>e.type) }));
      const answerEvents = events.filter(e=>e.data?.message?.role==='assistant' || e.data?.role==='assistant');
      const answer = answerEvents.filter(e=>e.data?.message?.role==='assistant' || e.data?.role==='assistant')
        .map(e=>textOf(e.data.message?.content ?? e.data.content)).filter(Boolean).at(-1) ?? '';
      const oldRead = results.some(row=>{try{return !row.error && JSON.parse(row.text).id===ids.old}catch{return false}});
      const shown = [...new Set(results.flatMap(row=>displayedIds(row.text)))];
      const evidenceIds = [...new Set([...answer.matchAll(/#\s*(\d+)|(?:编号|ID)\s*[:：]?\s*(\d+)/gi)].map(m=>Number(m[1]??m[2])))];
      report.results.push({arm,id:item.id,answer,answerMatches:item.expected.test(answer),evidenceIds,shown,oldRead,calls,results,
        answerInOpening:item.id==='history-first'?wireFirst.includes(oldAnswer):item.id==='linked'?wireFirst.includes(linkedAnswer):undefined,
        end:end.data,eventTypes:events.map(e=>e.type),requests:wire.length });
      save();
    }
  } finally { await stop(host); }
}
try {
  await serve('baseline', baseline);
  await serve('prototype', prototype);
  for (const item of selected) {
    const a = report.calls.find(r=>r.arm==='baseline' && r.id===item.id);
    const b = report.calls.find(r=>r.arm==='prototype' && r.id===item.id);
    const map = row => row.wire[0].input.messages.flatMap(m=>Array.isArray(m.content)?m.content:[])
      .map(c=>c.text ?? '').filter(t=>/memory (map|index)|short map|MEMORY_MAP/i.test(t));
    assert.equal(map(a).length, 1, 'Expected a real opening memory map');
    assert.deepEqual(map(a),map(b),'Opening model-bound memory map differs');
    const [before,after] = ['baseline','prototype'].map(arm=>report.results.find(r=>r.arm===arm && r.id===item.id));
    assert.deepEqual(after.shown,before.shown);
    assert.ok([before,after].every(r=>r.answerMatches && r.results.every(x=>x.error===false)));
    if(item.id==='current') {
      assert.deepEqual(pointers(before.results[0].text),[]);
      assert.deepEqual(pointers(after.results[0].text),[[ids.old,ids.current]]);
    }
    if(item.id==='linked') {
      const block=after.results[0].text.split('\n\n').find(p=>displayedIds(p).includes(ids.linked));
      assert.ok(block?.includes(linkedAnswer) && /^retrieval=graph_candidate$/m.test(block));
    }
    if(item.id==='missing') assert.doesNotMatch(after.results[0].text, /(?:\d+|[一二三四五六七八九十]+)元/);
    if(item.id==='history-first') {
      assert.doesNotMatch(JSON.stringify(a.wire[0].input),new RegExp(oldAnswer));
      assert.doesNotMatch(JSON.stringify(b.wire[0].input),new RegExp(oldAnswer));
      for(const x of [before,after]) assert.ok(x.oldRead,'Expected exact historical read');
      assert.deepEqual(JSON.parse(after.results.at(-1).text).revision,{state:'superseded',currentId:ids.current});
    }
  }
} catch(err) { report.error=err.message; process.exitCode=1; }
finally { running=null; proxy.closeAllConnections(); proxy.close(); save(); }
console.log(JSON.stringify({host:report.host,model, requests:report.requests,error:report.error,
  results:report.results.map(({arm,id,answer,answerMatches,evidenceIds,oldRead,answerInOpening,eventTypes})=>
    ({arm,id,answer,answerMatches,evidenceIds,oldRead,answerInOpening,eventTypes:answer?undefined:eventTypes}))},null,2));
