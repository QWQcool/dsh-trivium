/** Exercise native document allocation and read-only task citations above 10k nodes. */
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const root = mkdtempSync(join(tmpdir(), 'trivium-large-docs-'));
process.env.DSH_HOME = join(root, 'home');
process.env.DSH_TRIVIUM_SETTINGS = join(root, 'settings.json');
const store = await import('../lib/store.js');
const docs = await import('../lib/document-evidence.js');
const settings = await import('../lib/settings.js');
const workspace = join(root, 'project');
const dir = 'manual';
const file = name => join(workspace, dir, name + '.md');
const kept = 'Retain audit logs for 30 days.';
const revised = 'Keep request logs for 7 days.';
const content = '# Audit\n' + kept + '\n\n# Requests\n' + revised;

function countReads(db) {
  const calls = {max:0, catalog:0, queries:0, payloads:[], edges:0, documents:[]};
  const record = {
    allNodeIds() { assert.fail('Document operations must not export all node IDs'); },
    tql(query) {
      calls.queries++;
      if (query.includes('MAX(n.id)')) calls.max++;
      if (query.includes('_tdb_document')) calls.catalog++;
    },
    getPayload(id) { calls.payloads.push(id); },
    getEdge() { calls.edges++; },
    documentRequest(request) { calls.documents.push(JSON.parse(request).operation); },
  };
  for (const [name, observe] of Object.entries(record)) {
    const original = db[name].bind(db);
    db[name] = (...args) => {
      observe(...args);
      return original(...args);
    };
  }
  return calls;
}

let reader;
try {
  settings.writeUiSettings({embeddingDimensions:8});
  mkdirSync(join(workspace, dir), {recursive:true});
  writeFileSync(file('guide'), content);
  for (const name of ['alpha', 'beta', 'gamma']) writeFileSync(file(name), 'Independent note ' + name);
  const db = await store.openWorkspaceDb(workspace);
  const vector = Array(8).fill(0);
  const facts = [kept, revised, 'Independent note alpha'].map(text => store.insertNode(db, {type:'decision', text}));
  for (let start = 100; start < 12100; start += 250) {
    const ids = Array.from({length:250}, (_, i) => start + i);
    db.batchInsertWithIds(ids, ids.map(() => vector), ids.map(() => ({type:'noise'})));
  }
  const sparse = 4_999_999_999;
  const sentinel = {id:2, text:'Unrelated untyped payload'};
  db.insertWithId(sparse, vector, sentinel);
  const initialNodes = db.allNodeIds().length;
  assert.ok(initialNodes > 10000);
  const calls = countReads(db);
  const preview = docs.previewEvidenceDirectory(db, {workspace, dir});
  const result = docs.importEvidenceDirectory(db, {workspace, dir, previewId:preview.previewId});
  assert.deepEqual(result.skipped, []);
  assert.equal(result.added.length, 4);
  assert.equal(calls.max, 1);
  assert.equal(calls.catalog, 1);
  const documents = docs.evidenceDocuments(db);
  assert.deepEqual(documents.map(d => Number(d.documentId)), [1,3,5,7].map(n => sparse + n));
  assert.deepEqual(db.getPayload(sparse), sentinel);
  console.log('ok directory import', {initialNodes, files:result.added.length, maxQueries:calls.max, catalogQueries:calls.catalog});

  const source = name => documents.find(d => d.sourceId.endsWith('/' + name + '.md'));
  const guide = source('guide');
  const attach = (factId, doc, quote) => docs.attachDocumentEvidence(db, {
    factId, documentId:Number(doc.documentId), revision:doc.revision, quote,
  });
  const first = attach(facts[0], guide, kept);
  const second = attach(facts[1], guide, revised);
  attach(facts[2], source('alpha'), 'Independent note alpha');
  assert.equal(calls.max, 1);
  assert.equal(attach(facts[0], guide, kept).reused, true);
  const ids = facts.slice(0, 2);
  const before = docs.taskEvidenceStatus(db, ids);
  assert.deepEqual(before.links.map(link => link.status), ['current', 'current']);
  assert.deepEqual(docs.taskEvidenceStatus(db, ids, {limit:1}), {links:before.links.slice(0, 1), truncated:true});
  assert.throws(() => docs.taskEvidenceStatus(db, ['1']), {code:'DOCUMENT_INVALID'});
  writeFileSync(file('guide'), content.replace('7 days', '14 days'));
  const update = docs.importEvidenceDirectory(db, {workspace, dir});
  assert.deepEqual(update.updated[0].affectedFactIds, [facts[1]]);
  assert.throws(() => attach(facts[0], guide, kept), {code:'DOCUMENT_REVISION_CHANGED'});
  assert.equal(calls.max, 1);

  // A separate native write invalidates the saved bound. A failed flush must
  // leave the native commit discoverable on retry, without publishing stale IDs.
  const high = sparse + 1000;
  db.upsertWithId(high, vector, sentinel);
  const request = {sourceId:'retry.md', content:'Retry the same source after a flush error.'};
  const flush = db.flush.bind(db);
  db.flush = () => { throw new Error('simulated flush failure'); };
  assert.throws(() => docs.saveEvidenceDocument(db, request), /simulated flush failure/);
  db.flush = flush;
  const retry = docs.saveEvidenceDocument(db, request);
  assert.equal(retry.reused, true);
  assert.equal(Number(retry.document.document_id), high + 1);
  assert.equal(docs.evidenceDocuments(db, {sourceId:request.sourceId}).length, 1);
  const next = docs.saveEvidenceDocument(db, {sourceId:'next.md', content:'Next source.'});
  assert.equal(Number(next.document.document_id), high + 3);
  assert.equal(calls.max, 3);
  assert.deepEqual(db.getPayload(high), sentinel);
  // Simulate an intervening writer claiming a block halfway through a batch.
  // Retry only the failed file. Earlier and later files keep their IDs.
  for (const name of ['batch-a', 'batch-b', 'batch-c']) writeFileSync(file(name), 'Batch note ' + name);
  const put = db.documentRequest.bind(db);
  let conflict, writes = 0;
  db.documentRequest = request => {
    const {operation, document} = JSON.parse(request);
    if (operation === 'put' && ++writes === 2) {
      conflict = Number(document.blocks[0].node.id);
      db.insertWithId(conflict, vector, sentinel);
    }
    return put(request);
  };
  const partial = docs.importEvidenceDirectory(db, {workspace, dir});
  db.documentRequest = put;
  assert.equal(partial.added.length, 2);
  assert.equal(partial.skipped.length, 1);
  assert.equal(partial.skipped[0].reason, 'TDB_NODE_ALREADY_EXISTS');
  assert.deepEqual(db.getPayload(conflict), sentinel);
  const fresh = docs.previewEvidenceDirectory(db, {workspace, dir});
  const complete = docs.importEvidenceDirectory(db, {workspace, dir, previewId:fresh.previewId});
  assert.equal(complete.added.length, 1);
  assert.equal(complete.added[0].path, partial.skipped[0].path);
  assert.equal(complete.unchanged.length, 6);
  for (const prior of partial.added) {
    const [same] = docs.evidenceDocuments(db, {sourceId:prior.sourceId});
    assert.equal(same.documentId, prior.documentId);
  }
  const beforeDelete = calls.max;
  db.delete(conflict);
  docs.saveEvidenceDocument(db, {sourceId:'after-delete.md', content:'Read the native bound again.'});
  assert.equal(calls.max, beforeDelete + 1);
  store.closeAll();

  reader = store.openWorkspaceDbReadOnly(workspace);
  const payloads = new Map(ids.map(id => [id, reader.getPayload(id)]));
  const measured = countReads(reader);
  assert.deepEqual(docs.taskEvidenceStatus(reader, []), {links:[], truncated:false});
  const after = docs.taskEvidenceStatus(reader, [...ids, ids[0]], {payloads});
  assert.deepEqual(after, {links:[
    {evidenceId:first.evidenceId, factId:ids[0], status:'source_unchanged', needsReview:false, reference:first.reference},
    {evidenceId:second.evidenceId, factId:ids[1], status:'source_changed', needsReview:true, reference:second.reference},
  ], truncated:false});
  assert.equal(measured.queries, 1);
  assert.deepEqual(measured.payloads, [first.evidenceId, Number(guide.documentId), second.evidenceId]);
  assert.equal(measured.edges, 4);
  assert.deepEqual(measured.documents, ['resolve', 'get', 'resolve']);
  console.log('ok read-only task verification', measured);
  const separate = countReads(reader);
  const original = ids.flatMap(factId => docs.documentEvidenceStatus(reader, {factId}).links);
  assert.deepEqual(original.map(link => link.quote), [kept, revised]);
  assert.deepEqual(original.map(({evidenceId, factId, status, needsReview, reference}) =>
    ({evidenceId, factId, status, needsReview, reference})), after.links);
  assert.equal(separate.queries, 2);
  assert.equal(separate.payloads.length, 6);
  assert.equal(separate.edges, 4);
  assert.equal(separate.documents.length, 4);
  console.log('ok matching per-fact verification', separate);
  reader.close();
  reader = null;

  const reopened = await store.openWorkspaceDb(workspace);
  reopened.unlink(first.evidenceId, ids[0], 'trivium.evidence.fact');
  assert.equal(docs.taskEvidenceStatus(reopened, [ids[0]]).links[0].status, 'fact_missing');
  reopened.insertWithId(Number.MAX_SAFE_INTEGER, vector, sentinel);
  assert.throws(() => docs.saveEvidenceDocument(reopened, {sourceId:'overflow.md', content:'Overflow.'}), {code:'DOCUMENT_ID_LIMIT'});
  assert.deepEqual(docs.evidenceDocuments(reopened, {sourceId:'overflow.md'}), []);
  console.log('ok sparse IDs, invalidation, failed flush, revision conflicts, missing edges and safe-integer exhaustion');
} finally {
  reader?.close();
  store.closeAll();
  rmSync(root, {recursive:true, force:true});
}
