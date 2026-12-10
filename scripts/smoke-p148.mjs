/** Cross-library proposal identity, portable citations and recall preview parity. */
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const root = mkdtempSync(join(tmpdir(),'graph-transfer-'));
process.env.DSH_HOME = root;
process.env.DSH_TRIVIUM_SETTINGS = join(root,'settings.json');
const store = await import('../lib/store.js');
const docs = await import('../lib/document-evidence.js');
const reviews = await import('../lib/supersede-review.js');
const {recallPreview} = await import('../lib/recall-preview.js');
try {
  const source = await store.openWorkspaceDb(join(root,'source'));
  const cwd = join(root,'target');
  let target = await store.openWorkspaceDb(cwd);
  const old = store.insertNode(source,{type:'decision',text:'Retain 30 days',uri:'ctx:old'});
  store.insertNode(source,{type:'decision',text:'Retain 60 days',uri:'ctx:new',review:'supersede-proposed',proposedSupersedes:[old]});
  const unrelated = store.insertNode(target,{type:'decision',text:'Other policy',uri:'ctx:other'});
  const content = '保留期\nRetain 30 days';
  const {document:doc} = docs.saveEvidenceDocument(source,{sourceId:'policy.md',content});
  docs.attachDocumentEvidence(source,{factId:old,documentId:doc.document_id,revision:doc.revision,quote:'Retain 30 days'});
  const graph = JSON.parse(JSON.stringify(store.exportGraph(source)));
  {
    const bad = structuredClone(graph);
    bad.nodes.find(n=>n.payload.proposedSupersedes).payload.proposedSupersedes=[999];
    assert.equal(store.importGraph(target,bad).ok,false);
    assert.equal(store.findByUri(target,'ctx:old'),null);
  }
  const broken = structuredClone(graph);
  broken.edges = broken.edges.filter(e=>e.label!=='trivium.evidence.fact');
  assert.equal(store.importGraph(target,broken).ok,false);
  assert.equal(store.planImportGraph(target,graph).summary.citations,1);
  for (let i=0;i<2;i++) assert.equal(store.importGraph(target,graph).citations,1);
  store.closeAll();
  target = await store.openWorkspaceDb(cwd);
  const mapped = store.findByUri(target,'ctx:old');
  const [proposal] = reviews.listSupersedeProposals(target);
  assert.notEqual(mapped,unrelated);
  assert.deepEqual(proposal.targets.map(t=>t.id),[mapped]);
  const {links} = docs.documentEvidenceStatus(target);
  assert.equal(links.length,1);
  assert.equal(links[0].factId,mapped);
  assert.equal(links[0].status,'current');
  const documentId = Number(links[0].reference.document_id);
  assert.match(docs.searchEvidenceFragments(target,{documentId,revision:doc.revision,query:'Retain'}).context,/30 days/);
  docs.saveEvidenceDocument(target,{sourceId:'policy.md',documentId,expectedRevision:doc.revision,content:'Retain 60 days'});
  assert.equal(docs.documentEvidenceStatus(target).links[0].status,'source_changed');
  assert.equal(store.importGraph(target,graph).ok,false);
  for (let i=0;i<6;i++) store.insertNode(target,{type:'decision',text:'Peregrine option '+i});
  const preview = recallPreview(target,{cwd,query:'Peregrine',mode:'auto',budget:300});
  assert.ok(preview.candidates.length>=6);
  await checkDistinctFacts();
  await checkReviewConflicts(graph);
  console.log('Portable citations, proposal mapping, atomic rejection and recall preview passed');
} finally {
  store.closeAll();
  rmSync(root,{recursive:true,force:true});
}

function expectConflict(db, graph) {
  const before = store.dbFingerprint(db);
  assert.equal(store.planImportGraph(db,graph).code,'GRAPH_REFERENCE_CONFLICT');
  assert.equal(store.importGraph(db,graph).code,'GRAPH_REFERENCE_CONFLICT');
  assert.equal(store.dbFingerprint(db),before);
}

async function checkDistinctFacts() {
  const db = await store.openWorkspaceDb(join(root,'legacy-source'));
  const dest = await store.openWorkspaceDb(join(root,'legacy-target'));
  const text = 'Retain 60 days.';
  const a = store.insertNode(db,{type:'decision',text,uri:'ctx:keep'});
  const b = store.insertNode(db,{type:'decision',text,name:'Another customer'});
  const entity = store.insertNode(db,{type:'entity',name:'Other',uri:'ctx:entity'});
  store.ensureLink(db,b,entity,'about');
  const raw = {type:'decision',text:'Keep the original receipt.'};
  db.insertWithId(111,Array(db.dim()).fill(0),raw);
  const {document} = docs.saveEvidenceDocument(db,{sourceId:'legacy.md',content:text+' '+raw.text});
  for (const [factId,quote] of [[a,text],[111,raw.text]]) {
    docs.attachDocumentEvidence(db,{factId,quote,documentId:document.document_id,revision:document.revision});
  }
  const graph = JSON.parse(JSON.stringify(store.exportGraph(db)));
  assert.equal(store.importGraph(dest,graph).ok,true);
  graph.nodes.reverse();
  const replay = store.planImportGraph(dest,graph);
  assert.equal(replay.ok,true);
  const map = replay.plan.idMap;
  assert.notEqual(map.get(a),map.get(b));
  assert.equal(store.importGraph(dest,graph).created,0);
  assert.ok(dest.getEdge(map.get(b),map.get(entity),'about'));
  assert.ok(!dest.getEdge(map.get(a),map.get(entity),'about'));
  assert.deepEqual(dest.getPayload(map.get(111)),raw);
  const {links} = docs.documentEvidenceStatus(dest);
  assert.deepEqual(links.map(row=>row.status),['current','current']);
  const wrong = structuredClone(graph);
  wrong.nodes.find(row=>row.id===a).payload.text='Conflicting local identity';
  expectConflict(dest,wrong);
  const extra = structuredClone(graph);
  extra.edges.push({...extra.edges.find(e=>e.label==='trivium.evidence.fact'),to:b});
  expectConflict(dest,extra);
  const citation = links.find(row=>row.factId===map.get(a));
  dest.unlink(citation.evidenceId,citation.factId,'trivium.evidence.fact');
  expectConflict(dest,graph);

  const ambiguous = {nodes:[1,2].map(id=>({id,payload:{type:'decision',text,name:'Customer '+id}}))};
  expectConflict(dest,ambiguous);
}

async function checkReviewConflicts(graph) {
  const refused = await store.openWorkspaceDb(join(root,'refused'));
  const pending = await store.openWorkspaceDb(join(root,'pending'));
  store.insertNode(refused,{type:'decision',text:'Offset IDs'});
  assert.equal(store.importGraph(refused,graph).ok,true);
  assert.equal(store.importGraph(pending,graph).ok,true);
  const id = store.findByUri(refused,'ctx:new');
  assert.equal(reviews.rejectSupersede(refused,id).ok,true);
  expectConflict(refused,graph);
  assert.equal(reviews.listSupersedeProposals(refused).length,0);
  const rejected = JSON.parse(JSON.stringify(store.exportGraph(refused)));
  expectConflict(pending,rejected);
  assert.equal(reviews.listSupersedeProposals(pending).length,1);
  const fresh = await store.openWorkspaceDb(join(root,'rejection-replay'));
  assert.equal(store.importGraph(fresh,rejected).ok,true);
  assert.deepEqual(fresh.getPayload(store.findByUri(fresh,'ctx:new')).rejectedSupersedes,
    [store.findByUri(fresh,'ctx:old')]);
  const confirmed = structuredClone(graph);
  confirmed.edges.push({from:graph.nodes.find(n=>n.payload.uri==='ctx:new').id,
    to:graph.nodes.find(n=>n.payload.uri==='ctx:old').id,label:'supersedes'});
  expectConflict(pending,confirmed);
}
