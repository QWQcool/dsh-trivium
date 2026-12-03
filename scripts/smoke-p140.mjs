/** Cross-session task resume with real TDB handles and the registered model tool. */
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = mkdtempSync(join(tmpdir(), 'trivium-resume-p140-'));
process.env.DSH_HOME = join(root, 'home');
process.env.DSH_TRIVIUM_SETTINGS = join(root, 'settings.json');
const { openWorkspaceDb, closeAll } = await import('../lib/store.js');
const { writeUiSettings } = await import('../lib/settings.js');
const { registerTools } = await import('../lib/tools.js');
const { previewTaskChanges, saveTaskCheckpoint, resumeTask, taskChangeCheckpointPath } = await import('../lib/task-changes.js');
const { attachDocumentEvidence, saveEvidenceDocument } = await import('../lib/document-evidence.js');
const { estimateTokens } = await import('../lib/tokens.js');
const { memoryFactFingerprint } = await import('../lib/source-events.js');
const cwd = join(root, 'project');
const file = taskChangeCheckpointPath(cwd);
const before = { timeNow: () => new Date('2026-11-01') };
const after = { timeNow: () => new Date('2026-12-01') };
const request = { entityId:101, query:'retention', packTokens:1200, limit:20 };
let db;
const read = (input={}, options=after) => resumeTask(cwd,db,{...request,...input},options);
const update = (id,patch) => db.updatePayload(id,{...db.getPayload(id),...patch});
function put(id,name,text,fields={}) {
  db.insertWithId(id,Array(8).fill(0),{type:'decision',status:'active',uri:'fixture:'+id,name,text,...fields});
  if (id >= 200) db.link(id,101,'about');
}
try {
  writeUiSettings({embeddingDimensions:8});
  db = await openWorkspaceDb(cwd);
  put(101,'Atlas','Project',{type:'entity',aliases:['山峰']});
  put(201,'retention','Obsolete retention policy.');
  put(202,'temporary','Expired instruction.',{untilAt:'2026-11-15T00:00:00Z'});
  put(203,'choice','Archived instruction.');
  put(204,'scope','Detached instruction.');
  put(205,'Audit every seven days','The audit interval was seven days.',{untilAt:'2027-01-14T00:00:00Z'});
  assert.equal((await read({},before)).state,'no_checkpoint');
  assert.equal(existsSync(file),false);
  const preview = await previewTaskChanges(cwd,db,101,before);
  await saveTaskCheckpoint(cwd,db,{entityId:101,viewRevision:preview.viewRevision},before);
  const bytes = readFileSync(file);

  // Keep native document and chunk IDs above the explicit fixture range.
  db.insertWithId(1000,Array(8).fill(0),{type:'entity',name:'Unrelated'});
  const sourceId = 'manual.md', quote = db.getPayload(205).text;
  const {document} = saveEvidenceDocument(db,{sourceId,content:quote});
  const documentId = Number(document.document_id);
  const {evidenceId} = attachDocumentEvidence(db,{factId:205,documentId,revision:document.revision,quote});
  assert.ok((await read({},before)).context.includes(quote));
  saveEvidenceDocument(db,{sourceId,documentId,expectedRevision:document.revision,content:'Await approval.'});
  const revision = await read({},before);
  assert.equal(revision.state,'unchanged');
  const flagged = revision.facts.find(row=>row.id===205);
  assert.equal(flagged.text,quote);
  assert.deepEqual(flagged.review,['document']);
  assert.equal(flagged.evidence[0].evidenceId,evidenceId);
  assert.equal(revision.context.includes(quote),false);
  assert.doesNotMatch(revision.context,/seven days|2027-01-14/);
  console.log('ok document review is live even with no checkpoint delta');

  put(206,'retention','Retain backups for 35 days.');
  db.link(206,201,'supersedes');
  update(203,{status:'archived'});
  db.unlink(204,101,'about');
  put(207,'next','Check the release receipt.');
  put(208,'pending','Tentative proposal.',{review:'supersede-proposed'});
  put(209,'region','Conflicting east.');
  put(210,'region','Conflicting west.');
  put(211,'long','完整决定'.repeat(150));
  db.flush();
  closeAll();
  db = await openWorkspaceDb(cwd);
  const result = await read();
  assert.equal(result.state,'changed');
  assert.deepEqual(result.facts[0].replaces,[201]);
  assert.equal(result.facts[0].id,206);
  assert.equal(result.facts.find(r=>r.id===207).change,'added');
  assert.deepEqual(result.retired,[
    {retiredId:202,reason:'expired'},{retiredId:203,reason:'archived'},{retiredId:204,reason:'left_scope'},
  ]);
  assert.equal(result.facts.filter(r=>r.review?.includes('conflicting_current')).length,2);
  assert.doesNotMatch(result.context,/Obsolete|Expired instruction|Archived instruction|Detached|Tentative|Conflicting|seven days/);
  assert.equal(result.work.embeddingCalls,0);
  assert.equal(result.estimatedTokens,estimateTokens(result.context));
  assert.equal((await resumeTask(cwd,db,{entityName:'山峰',query:'retention',packTokens:1200,limit:20},after)).context,result.context);
  const small = await read({query:'region',limit:1,packTokens:96});
  assert.ok(small.estimatedTokens<=96 && small.omittedFacts>0);
  assert.ok(!small.facts.some(row=>[209,210,211].includes(row.id)));
  assert.equal(JSON.parse(small.context.split('\n')[1]).omittedFacts,small.omittedFacts);
  assert.ok(small.omittedReview>=3);
  assert.equal(JSON.parse(small.context.split('\n')[1]).omittedReview,small.omittedReview);
  const focused = await read({query:'next',limit:1});
  assert.deepEqual(focused.facts.map(row=>row.id),[207]);
  assert.equal(focused.omittedRetired,1);
  assert.equal(JSON.parse(focused.context.split('\n')[1]).omittedRetired,1);
  console.log('ok persisted changes, current-only bodies, numeric IDs and whole-group budgeting');

  const tools = new Map();
  const reads = registerTools({effect:fn=>fn(),on(){},tools:{register:tool=>tools.set(tool.name,tool)}});
  const session = {id:'new-session',header:{cwd}};
  const find = (args,callId) => tools.get('ctx_find').execute({query:'retention',entity_id:101,resume:true,pack_tokens:1200,...args},{agent:{session},callId});
  const output = await find({},'one');
  assert.match(output,/35 days/);
  assert.doesNotMatch(output,/Tentative|Conflicting|seven days/);
  const seen = reads.takeRead(session,'one',output);
  assert.ok(seen.some(row=>row.id===206 && row.fingerprint===memoryFactFingerprint(db.getPayload(206))));
  assert.ok(!seen.some(row=>[205,208,209,210].includes(row.id)));
  await assert.rejects(async()=>find({resume:'true'}),{code:'INVALID_ARGS'});
  for (const args of [{since:'abc'},{followup_cursor:'abc'},{include_stale:true},{entity_name:'Atlas'}]) {
    assert.match(await find(args),/^ctx_find (failed|unavailable)/);
  }
  assert.deepEqual(readFileSync(file),bytes);
  console.log('ok tool observation covers only returned wording and never advances the checkpoint');

  await assert.rejects(resumeTask(root,db,request),{code:'WORKSPACE_NOT_OPEN'});
  await assert.rejects(read({semantic:true}),{status:400});
  await assert.rejects(read({packTokens:95}),{status:400});
  await assert.rejects(read({}, {signal:AbortSignal.abort()}),{status:499});
  const pending = read();
  update(207,{text:'New instruction.'});
  await assert.rejects(pending,{code:'TASK_CHANGES_PREVIEW_CHANGED'});
  put(102,'Atlas','Other project',{type:'entity'});
  await assert.rejects(resumeTask(cwd,db,{entityName:'Atlas',query:'task'}),{choiceCount:2});
  update(101,{uri:'fixture:replacement'});
  const different = await read();
  assert.equal(different.state,'anchor_replaced');
  assert.equal(different.checkpointAt,null);
  assert.deepEqual(different.retired,[]);
  assert.doesNotMatch(different.context,/replaces/);
  update(101,{uri:''});
  const legacy = await read();
  assert.equal(legacy.state,'identity_unavailable');
  assert.match(legacy.context,/35 days/);
  await assert.rejects(previewTaskChanges(cwd,db,101,after),{code:'TASK_CHANGES_IDENTITY_UNAVAILABLE'});
  assert.deepEqual(readFileSync(file),bytes);
  console.log('ok cancellation, mid-read changes, isolation, ambiguity and legacy identity boundaries');
} finally {
  closeAll();
  rmSync(root,{recursive:true,force:true,maxRetries:3});
}
