// Child of verify-memory-evidence-live --roundtrip. Each install gets a fresh
// module cache and releases its native binding before switching packages.
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename, dirname, join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const home = resolve(process.env.DSH_HOME);
const root = dirname(home);
assert.equal(dirname(root), resolve(tmpdir()));
assert.match(basename(root), /^trivium-host-memory-[A-Za-z0-9]{6}$/);
assert.equal(process.env.DSH_TRIVIUM_SETTINGS, join(root,'settings.json'));
const cwd = join(root,'workspace-a');
const installed = join(home,'profiles','web','node_modules','dsh-trivium');
const load = name => import(pathToFileURL(join(installed,'lib',name+'.js')));
const store = await load('store');
const handoff = await load('handoff');
const extract = await load('extract');
const file = join(root,'receipts.json');
const stage = Number(process.argv[2]);
assert.ok(Number.isInteger(stage) && stage >= 0 && stage <= 4);
const receipts = stage ? JSON.parse(readFileSync(file,'utf8')) : [];
assert.equal(receipts.length,stage);
const assignment = {ticketId:'migration',assignmentId:'test',workerId:'worker'};
const envelope = eventId => {
  const text = 'Keep the release receipt for stage ' + eventId + '.';
  return {version:1,projectScopeId:'project',...assignment,eventId,sessionId:'roundtrip',
    sourceTurns:[{role:'user',text,messageId:eventId,recorded:true}],
    candidates:[{type:'decision',text,quote:text}]};
};

try {
  if (!stage) (await load('settings')).writeUiSettings({embeddingDimensions:8});
  let db = await store.openWorkspaceDb(cwd);
  if (!stage) {
    const insert = (id,type,name,text) => db.insertWithId(id,Array(8).fill(0),{
      type,name,text,status:'active',createdAt:'2026-01-01T00:00:00Z',uri:'test:roundtrip:'+id,
    });
    insert(101,'entity','Atlas','Atlas project');
    insert(201,'decision','Fallback','Atlas fallback is manual.');
    insert(202,'decision','Deployment','Deployment stage 0');
    for (const id of [201,202]) db.link(id,101,'about');
    db.flush();
    await handoff.configureHandoff(cwd,{projectScopeId:'project',assignments:[assignment]});
    const turns = [{role:'user',text:'Discuss the plan.'}];
    await extract.savePending(cwd,{sessionId:'review',turns,sourceReviewKey:extract.sourceReviewKey(turns),
      unverified:['First proposal','Second proposal'].map(text=>({type:'decision',text,reason:'source-unverified'}))});
  }
  for (const receipt of receipts) {
    const input = envelope(receipt.eventId);
    assert.deepEqual(handoff.handoffReceipt(cwd,input),receipt);
    assert.equal((await handoff.submitHandoff(cwd,input)).replayed,true);
    assert.equal(db.getPayload(receipt.outcomes[0].nodeId).text,input.candidates[0].text);
  }
  if (stage < 4) {
    const input = envelope('s'+stage);
    await handoff.submitHandoff(cwd,input);
    assert.equal((await handoff.drainHandoff(cwd,db)).processed,1);
    const receipt = handoff.handoffReceipt(cwd,input);
    assert.equal(receipt.outcomes[0].status,'committed');
    writeFileSync(file,JSON.stringify([...receipts,receipt]));
  }
  if (stage === 1) {
    const names = ['Alder','Birch','Cedar','Dogwood','Elm','Fir','Ginkgo','Hazel','Juniper'];
    const text = 'Juniper keeps logs for 30 days.';
    const turns = [{role:'user',text:names.join(', ')+'. '+text,seq:1,recorded:true}];
    const candidates = [...names.map(name=>({type:'entity',name,text:name,quote:name})),
      {type:'decision',name:'Retention',text,quote:text,linkName:'Juniper',linkLabel:'decided'}];
    const sessionId = 'cross-batch';
    const checkpoint = progress => extract.savePending(cwd,{turns,sessionId,progress});
    const first = await extract.distill({db,turns,sessionId,checkpoint,llmCall:async()=>JSON.stringify({candidates})});
    assert.equal(first.more,true);
    await checkpoint(first.progress);
    store.closeAll();
    db = await store.openWorkspaceDb(cwd);
    const saved = extract.loadPendingWindows(cwd).find(row=>row.sessionId===sessionId);
    assert.equal(saved.progress.links.length,1);
    const next = await extract.distill({...saved,db,llmCall:async()=>assert.fail('Deferred candidates must finish locally')});
    assert.ok(extract.extractOutcome(next).consume);
    await extract.settlePending(cwd,sessionId,turns,[],undefined,{completedWindow:true});
    assert.ok(!extract.loadPendingWindows(cwd).some(row=>row.sessionId===sessionId));
  }
} finally {
  store.closeAll();
}
