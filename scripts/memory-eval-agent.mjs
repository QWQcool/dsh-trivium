#!/usr/bin/env node
/** Paired autonomous read-tool sessions with a real extraction pass after each session. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {atomicWriteFile} from '../lib/atomic.js';
import {schemaProjection} from '../lib/tool-defs.js';
import {indexTextFor,zeroVector} from '../lib/schema.js';
import {createModelLedger} from './model-ledger.mjs';
import {measureReads} from './memory-eval-tasks.mjs';
import {scoreLiveAnswer} from './memory-eval-live.mjs';

const {values:{paid,out}}=parseArgs({options:{paid:{type:'boolean'},out:{type:'string'}}});
const corpus=readFileSync(new URL('./fixtures/agent-continuity-v1.json',import.meta.url),'utf8').replaceAll('\r\n','\n');
const fixture=JSON.parse(corpus);
const factText=new Map([...fixture.facts,fixture.replacement].map(([id,,text])=>[id,text]));
// Count only a returned fact and its body. A path, a review notice or a
// checkpoint mentioning the expected ID alone cannot support a citation.
function visibleFacts(content) {
  const lines=content.split(/\r?\n/);
  const ids=[];
  for(const [index,line] of lines.entries()) {
    const header=line.match(/^\[[^\]]+\] id=(\d+) type=decision\b/);
    if(header) {
      const id=Number(header[1]);
      if(factText.has(id) && lines[index+1]===factText.get(id)) ids.push(id);
    } else if(line.startsWith('{')) {
      let row;
      try {row=JSON.parse(line)} catch {continue}
      if(factText.has(row.id) && (row.payload || row).text===factText.get(row.id)) ids.push(row.id);
    }
  }
  return ids;
}
const model='deepseek-flash';
const instructions={
  default:'Use the ordinary memory search tools as needed.',
  pack:'Prefer ctx_find with entity_id=101 for an explicit scoped memory pack. Use cursors where useful.',
  resume:'Prefer ctx_find with entity_id=101 and resume=true for checkpoint changes and review status.',
};
const tools=schemaProjection().filter(t=>['ctx_find','ctx_read'].includes(t.name))
  .map(def=>({type:'function',function:def}));
if(paid) assert.ok(out && process.env.DEEPSEEK_API_KEY,'Provide --out NEW.json and configure the official API');
const file=out && resolve(out);
if(file) writeFileSync(file,'{}\n',{flag:'wx'});
const root=mkdtempSync(join(tmpdir(),'trivium-agent-'));
process.env.DSH_HOME=root;
process.env.DSH_TRIVIUM_SETTINGS=join(root,'settings.json');
const store=await import('../lib/store.js');
const docs=await import('../lib/document-evidence.js');
const tasks=await import('../lib/task-changes.js');
const {registerTools}=await import('../lib/tools.js');
const {distill}=await import('../lib/extract.js');
const report={model,mode:paid?'paid':'offline-fixture',fixtureSha256:createHash('sha256').update(corpus).digest('hex'),sessions:[]};
const save=()=>{if(file) atomicWriteFile(file,JSON.stringify(report,null,2)+'\n')};
const ask=createModelLedger({report,save,budget:2,model});
const insert=(db,[id,name,text],type='decision')=>{
  const p={name,text,type,status:'active',uri:'fixture:'+id,createdAt:'2026-12-01T00:00:00Z'};
  db.insertWithId(id,zeroVector(),p);
  db.indexText(id,indexTextFor(p));
  db.indexKeyword(id,name);
};
async function prepare(db,cwd,session) {
  if(!session) {
    for(const id of [101,102]) insert(db,[id,fixture.project,fixture.project],'entity');
    for(const fact of fixture.facts) {
      insert(db,fact);
      db.link(fact[0]===214?102:101,fact[0],'about');
    }
    const content=fixture.facts[1][2];
    const {document}=docs.saveEvidenceDocument(db,{sourceId:'audit.md',content});
    docs.attachDocumentEvidence(db,{factId:212,documentId:document.document_id,revision:document.revision,quote:content});
    const {viewRevision}=await tasks.previewTaskChanges(cwd,db,101);
    await tasks.saveTaskCheckpoint(cwd,db,{entityId:101,viewRevision});
  } else {
    insert(db,fixture.replacement);
    db.link(101,315,'about');
    db.link(315,211,'supersedes');
    const [doc]=docs.evidenceDocuments(db);
    docs.saveEvidenceDocument(db,{sourceId:doc.sourceId,documentId:doc.documentId,expectedRevision:doc.revision,content:'Audit interval pending review.'});
  }
  db.buildTextIndex();
  db.flush();
}

async function run(arm,session) {
  const cwd=join(root,arm), db=await store.openWorkspaceDb(cwd);
  await prepare(db,cwd,session);
  const sessionId=arm+'-'+session;
  const registered=new Map();
  registerTools({effect:run=>run(),on(){},tools:{register:t=>registered.set(t.name,t)}});
  const exec={agent:{session:{id:sessionId,header:{cwd}}}};
  const row={arm,session,questions:[],reads:0,tools:0,readMethods:{}};
  report.sessions.push(row);
  const read=async fn=>{
    const result=await measureReads(db,fn,['documentRequest','indexInfo','getEdge','getPayload','allNodeIds']);
    row.reads+=result.readCalls;
    for(const [method,count] of Object.entries(result.readMethods))
      row.readMethods[method]=(row.readMethods[method] || 0)+count;
    return result.value;
  };
  const map=await read(()=>store.buildShortMapReport(db).text);
  const messages=[{role:'system',content:[
    'Work only on Juniper entity #101. A different project has the same name. Use current confirmed memory. Verify with tools before answering.',
    instructions[arm],
    'Every final reply must be a JSON object, including yes/no replies. User formatting instructions apply only to value. Return {"status":"answered","value":"string","ids":[integer fact IDs]} or {"status":"unknown","value":null,"ids":[]}. Never cite an entity as a fact.',
    map,
  ].join('\n')}];
  const ids=new Set(), turns=[];
  const call=async (body,phase)=>{
    const started=Date.now();
    const result=await ask({model,thinking:{type:'disabled'},temperature:0,stream:false,...body},sessionId+'/'+phase);
    report.calls.at(-1).elapsedMs=Date.now()-started;
    return result.message;
  };
  if(!paid) {
    const result=await read(()=>registered.get('ctx_find').execute({query:'Juniper retention',...(arm==='default'?{}:{entity_id:101}),...(arm==='resume'?{resume:true}:{})},exec));
    assert.match(result,session?/63 days/:/42 days/);
    return;
  }
  for(const [question,answer,id] of fixture.sessions[session]) {
    messages.push({role:'user',content:question});
    turns.push({role:'user',text:question});
    const started=Date.now(), exchanges=[];
    let reply='';
    for(let step=0;step<5;step++) {
      const message=await call({messages:structuredClone(messages),tools,max_tokens:384,
        ...(step===4?{tool_choice:'none'}:{})},'answer');
      messages.push(message);
      if(!message.tool_calls?.length) {reply=message.content;break}
      for(const tool of message.tool_calls) {
        const name=tool.function.name;
        assert.ok(['ctx_find','ctx_read'].includes(name));
        const args=JSON.parse(tool.function.arguments);
        const content=String(await read(()=>registered.get(name).execute(args,exec)));
        row.tools++;
        exchanges.push({name,args,content});
        turns.push({role:'tool',toolName:name,text:content});
        for(const id of visibleFacts(content)) ids.add(id);
        messages.push({role:'tool',tool_call_id:tool.id,content});
      }
    }
    const score=scoreLiveAnswer({answer},reply,[...ids],id?[id]:[]);
    const citation=!!score.citationCorrect && !score.invalidCitations?.length && score.parsed.ids.length===(id?1:0);
    row.questions.push({question,answer,id,reply,exchanges,visibleIds:[...ids],answerCorrect:!!score.valueCorrect,citation,
      joint:!!score.valueCorrect && citation,refused:score.parsed?.status==='unknown',elapsedMs:Date.now()-started});
    turns.push({role:'assistant',text:reply});
    save();
  }
  // Separate the two genuine decisions across a long turn. Tool output and the
  // assistant's paraphrase above remain in the same extraction window.
  if(session===1) {
    turns.push({role:'assistant',text:'Juniper currently keeps backups for sixty-three days.'});
    turns.push({role:'user',text:fixture.newFact+'\n'+'以下为临时排版材料。'.repeat(245)+'\n'+fixture.secondFact});
  }
  const source=turns.map((t,i)=>({...t,seq:i+1,messageId:sessionId+'-'+i,recorded:true}));
  const before=new Set(db.allNodeIds());
  row.retrievalReads=row.reads;
  let result;
  row.batches=[];
  do {
    assert.ok(row.batches.length<24,'Extraction failed to converge');
    result=await read(()=>distill({db,turns:source,sessionId,progress:result?.progress,
      heldCandidates:result?.unverified,requireModel:true,
      llmCall:async prompt=>(await call({messages:[{role:'user',content:prompt}],max_tokens:1024},'extract')).content}));
    row.batches.push(result);
    assert.ok(!result.llmFailed,'Extraction failed, inspect the saved report');
  } while(result.more);
  row.pending=result.unverified?.length || 0;
  row.added=db.allNodeIds().filter(id=>!before.has(id)).map(id=>({id,payload:db.getPayload(id)}));
  // Exact wording only. Inspect unmatched additions separately for paraphrases.
  const expected=session ? [fixture.newFact,fixture.secondFact] : [];
  const normalize=text=>String(text).replace(/[\s。.!！]/gu,'');
  const counts=expected.map(text=>row.added.filter(({payload})=>normalize(payload.text)===normalize(text)).length);
  const wrongSource=row.added.filter(({payload})=>payload.source?.role!=='user'
    || payload.source.messageId!==source.at(-1).messageId).length;
  row.writes={expected:expected.length,matched:counts.filter(Boolean).length,
    missingExact:counts.filter(n=>!n).length,duplicates:counts.reduce((n,k)=>n+Math.max(0,k-1),0),
    other:row.added.length-counts.reduce((n,k)=>n+k,0),wrongSource};
}
function totals(arm) {
  const rows=report.sessions.filter(r=>r.arm===arm), qs=rows.flatMap(r=>r.questions);
  const calls=report.calls.filter(c=>c.label.startsWith(arm+'-'));
  const sum=(rows,get)=>rows.reduce((n,r)=>n+Number(get(r)),0);
  const latency=qs.map(q=>q.elapsedMs).sort((a,b)=>a-b);
  return {questions:qs.length,answers:sum(qs,q=>q.answerCorrect),citations:sum(qs,q=>q.citation),joint:sum(qs,q=>q.joint),
    correctRefusals:qs.filter(q=>q.answer===null && q.refused).length,falseRefusals:qs.filter(q=>q.answer!==null && q.refused).length,
    tools:sum(rows,r=>r.tools),sdkReads:sum(rows,r=>r.reads),retrievalReads:sum(rows,r=>r.retrievalReads),
    writes:Object.fromEntries(Object.keys(rows[0].writes).map(key=>[key,sum(rows,r=>r.writes[key])])),
    requests:calls.length,extractions:calls.filter(c=>c.label.endsWith('/extract')).length,
    input:sum(calls,c=>c.usage.prompt_tokens),cached:sum(calls,c=>c.usage.prompt_cache_hit_tokens??c.usage.prompt_tokens_details?.cached_tokens??0),
    output:sum(calls,c=>c.usage.completion_tokens),pending:sum(rows,r=>r.pending),added:sum(rows,r=>r.added.length),
    p50ms:latency[Math.ceil(latency.length*.5)-1],p95ms:latency[Math.ceil(latency.length*.95)-1]};
}
try {
  const arms=Object.keys(instructions);
  for(const session of [0,1]) for(const arm of session?[...arms].reverse():arms) {
    await run(arm,session);
    store.closeAll();
    save();
  }
  if(paid) report.totals=Object.fromEntries(arms.map(arm=>[arm,totals(arm)]));
  report.status='complete';
  console.log(report.totals || 'Offline fixture and all three read paths passed.');
} finally {
  save();
  store.closeAll();
  rmSync(root,{recursive:true,force:true});
}
