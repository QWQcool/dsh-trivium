/** Document internals stay separate from ordinary memory and review follows every read. */
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const root = mkdtempSync(join(tmpdir(),'trivium-evidence-p145-'));
process.env.DSH_HOME = join(root,'home');
process.env.DSH_TRIVIUM_SETTINGS = join(root,'settings.json');
const cwd = join(root,'project');
const store = await import('../lib/store.js');
const docs = await import('../lib/document-evidence.js');
const {writeUiSettings} = await import('../lib/settings.js');
const {registerTools} = await import('../lib/tools.js');
const {searchEntity} = await import('../lib/entity-search.js');
const {recallPreview} = await import('../lib/recall-preview.js');
const {setSessionPins,batchChipAction} = await import('../lib/pins.js');
const tools = new Map();
const reads = registerTools({effect:fn=>fn(),on(){},tools:{register:t=>tools.set(t.name,t)}});
const session = {id:'review',header:{cwd}};
const run = (name,args) => tools.get(name).execute(args,{agent:{session},callId:'read'});
const find = (options={}) => run('ctx_find',{query:'retention',entity_id:101,pack_tokens:600,...options});
const cursor = output => output.match(/Cursor: (\S+)/)[1];
const old = 'Retain backups for 30 days.';
const next = 'Retain backups for 60 days.';
const sourceId = 'policy.md';
let db;
const links = () => docs.documentEvidenceStatus(db,{factId:201}).links;
const decide = ({evidenceId,reviewRevision},action) =>
  docs.reviewDocumentEvidence(db,{evidenceId,reviewRevision,action});
const pack = () => searchEntity(db,{entityId:101,query:'retention',packTokens:600});
const preview = query => recallPreview(db,{cwd,sessionId:session.id,query,mode:'auto'}).text;
try {
  writeUiSettings({embeddingDimensions:8});
  db = await store.openWorkspaceDb(cwd);
  db.insertWithId(101,Array(8).fill(0),{type:'entity',uri:'atlas',name:'Atlas'});
  db.insertWithId(201,Array(8).fill(0),{type:'decision',uri:'policy',name:'retention',text:old});
  db.link(201,101,'about');
  const {document:first} = docs.saveEvidenceDocument(db,{sourceId,content:'Zirconium\n'+old});
  const documentId = Number(first.document_id);
  const fragmentId = Number(first.blocks[0].node_id);
  const {evidenceId} = docs.attachDocumentEvidence(db,{documentId,revision:first.revision,factId:201,quote:old});
  const original = links()[0];
  assert.equal(await run('ctx_find',{query:'Zirconium'}),'No memory hits.');
  assert.doesNotMatch(preview('Zirconium').recall,/Zirconium/);
  const listed = store.listNodes(db).map(row=>row.id);
  const protectedNode = {code:'DOCUMENT_NODE_PROTECTED'};
  for (const id of [documentId,fragmentId,evidenceId]) {
    assert.ok(!listed.includes(id));
    assert.match(await run('ctx_read',{id}),/^Not found/);
    assert.throws(()=>store.archiveNode(db,id),protectedNode);
    assert.throws(()=>store.deleteNode(db,id),protectedNode);
    assert.throws(()=>store.updateNode(db,id,{text:'edited'}),protectedNode);
    assert.throws(()=>store.mergeNodes(db,201,id),protectedNode);
    assert.throws(()=>store.ensureLink(db,id,201,'about'),protectedNode);
  }
  assert.throws(()=>batchChipAction(db,{action:'delete',ids:[201,evidenceId]}),protectedNode);
  assert.deepEqual(links()[0],original);
  console.log('ok source, fragment and citation isolated, mixed batch rejected before writing');

  setSessionPins(db,session.id,[201]);
  const firstRead = await find();
  assert.ok(firstRead.includes(old));
  assert.ok((await pack()).memoryPack.context.includes(old));
  const {document:second} = docs.saveEvidenceDocument(db,{sourceId,documentId,expectedRevision:first.revision,content:next});
  assert.match(await find({query:'Repeat that again',followup_cursor:cursor(firstRead)}),/unavailable/);
  const delta = await find({since:cursor(firstRead)});
  assert.match(delta,/Needs review/);
  assert.ok(!delta.includes(old));
  assert.deepEqual(reads.takeRead(session,'read',delta),[]);
  const result = await pack();
  assert.equal(result.textCandidates[0].review,'document');
  assert.ok(!result.memoryPack.context.includes(old));
  assert.equal((await pack()).work.cache.status,'hit');
  for (const value of [await run('ctx_read',{id:201}),await run('ctx_find',{query:'retention'}),
    await find({resume:true}),JSON.stringify(preview('retention'))]) {
    assert.ok(!value.includes('30 days'),value);
    assert.match(value,/review/i);
  }
  const unpinned = recallPreview(db,{cwd,query:'retention',mode:'auto'}).text.recall;
  assert.match(unpinned,/Needs review/);
  assert.doesNotMatch(unpinned,/30 days/);
  assert.equal(store.buildShortMapReport(db).entries.some(row=>row.id===201),false);
  console.log('ok changed citation suppresses old wording in tools, packs, preview, pins and short map');

  const stale = links()[0];
  store.updateNode(db,201,{text:next});
  assert.throws(()=>decide(stale,'resolve'),{code:'DOCUMENT_REVIEW_CHANGED'});
  docs.attachDocumentEvidence(db,{documentId,revision:second.revision,factId:201,quote:next});
  const changed = links()[0];
  assert.equal(changed.status,'fact_changed');
  assert.ok(!(await find()).includes(next));
  decide(changed,'resolve');
  assert.throws(()=>decide(changed,'resolve'),{code:'DOCUMENT_REVIEW_CHANGED'});
  assert.ok((await find()).includes(next));
  assert.ok((await find({resume:true})).includes(next));
  assert.ok((await pack()).memoryPack.context.includes(next));
  assert.ok(preview('retention').pins.includes(next));
  store.closeAll();
  db = await store.openWorkspaceDb(cwd);
  const closed = links()[0];
  assert.equal(closed.closed,true);
  assert.equal(closed.needsReview,false);
  assert.deepEqual(closed.reference,original.reference);
  assert.equal(closed.quote,old);
  decide(closed,'reopen');
  assert.ok(!(await find()).includes(next));
  assert.throws(()=>decide(changed,'resolve'),{code:'DOCUMENT_REVIEW_CHANGED'});
  decide(links()[0],'resolve');
  assert.equal(links()[0].reviewCount,3);
  docs.saveEvidenceDocument(db,{sourceId,documentId,expectedRevision:second.revision,content:'A new policy applies.'});
  assert.ok(links().every(link=>link.needsReview));
  decide(links()[0],'resolve');
  assert.ok(!(await find({resume:true})).includes(next));
  assert.ok(!(await find()).includes(next));
  decide(links()[1],'resolve');
  assert.ok((await find()).includes(next));
  console.log('ok independent closure, persistence, reopen, stale confirmation and subsequent revision');

  const source = await store.openWorkspaceDb(join(root,'portable'));
  const targetPath = join(root,'destination');
  const target = await store.openWorkspaceDb(targetPath);
  const previous = store.insertNode(source,{type:'decision',text:old});
  const proposal = store.insertNode(source,{type:'decision',text:next,
    review:'supersede-proposed',proposedSupersedes:[previous]});
  const {document} = docs.saveEvidenceDocument(source,{sourceId,content:next});
  const attach = {factId:proposal,documentId:Number(document.document_id),revision:document.revision,quote:next};
  docs.attachDocumentEvidence(source,attach);
  const {ensureBusinessUris} = await import('../lib/sidecar.js');
  ensureBusinessUris(source);
  assert.equal(docs.attachDocumentEvidence(source,attach).reused,true);
  assert.equal(docs.documentEvidenceStatus(source).links[0].status,'current');
  docs.saveEvidenceDocument(source,{sourceId,documentId:attach.documentId,expectedRevision:document.revision,content:old});
  const pending = docs.documentEvidenceStatus(source).links[0];
  docs.reviewDocumentEvidence(source,{action:'resolve',evidenceId:pending.evidenceId,reviewRevision:pending.reviewRevision});
  store.insertNode(target,{type:'decision',text:'Unrelated'});
  const graph = JSON.parse(JSON.stringify(store.exportGraph(source)));
  for (let i=0;i<2;i++) assert.equal(store.importGraph(target,graph).citations,1);
  store.closeAll();
  db = await store.openWorkspaceDb(targetPath);
  const transferred = docs.documentEvidenceStatus(db).links;
  assert.equal(transferred.length,1);
  const [link] = transferred;
  assert.notEqual(link.factId,proposal);
  assert.equal(link.status,'source_changed');
  assert.equal(link.closed,true);
  assert.equal(link.reviewCount,1);
  db.updatePayload(link.factId,{...db.getPayload(link.factId),text:'A different retention period'});
  const edited = docs.documentEvidenceStatus(db).links[0];
  assert.equal(edited.status,'fact_changed');
  assert.equal(edited.needsReview,true);
  console.log('ok generated URI, remapped proposal and review closure survive exchange and reopen');
} finally {
  store.closeAll();
  rmSync(root,{recursive:true,force:true,maxRetries:3});
}
