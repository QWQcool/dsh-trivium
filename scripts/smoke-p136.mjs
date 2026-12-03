/** Move an actual synthetic workspace and reuse its directory source identities. */
import assert from 'node:assert/strict';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const root = mkdtempSync(join(tmpdir(), 'trivium-rebind-'));
process.env.DSH_HOME = join(root, 'home');
process.env.DSH_TRIVIUM_SETTINGS = join(root, 'settings.json');
const store = await import('../lib/store.js');
const docs = await import('../lib/document-evidence.js');
const old = join(root, 'before');
const workspace = join(root, 'after');
const file = join(workspace, '.dsh', 'trivium-document-roots.json');
const quote = 'Audit logs stay for 30 days.';
const makeDirectory = (cwd, dir, text) => {
  mkdirSync(join(cwd, dir), {recursive:true});
  writeFileSync(join(cwd, dir, 'guide.md'), text);
};
let reader;
try {
  makeDirectory(old, 'manual', quote);
  makeDirectory(old, 'other', 'The other project has a separate policy.');
  const from = realpathSync.native(join(old, 'manual'));
  const initial = await store.openWorkspaceDb(old);
  const source = docs.importEvidenceDirectory(initial, {workspace:old, dir:'manual'}).added[0];
  const other = docs.importEvidenceDirectory(initial, {workspace:old, dir:'other'}).added[0];
  docs.saveEvidenceDocument(initial, {sourceId:'guide.md', content:'Unqualified legacy text.'});
  const saved = docs.evidenceDocuments(initial);
  const {revision} = saved.find(row => row.sourceId === source.sourceId);
  const factId = store.insertNode(initial, {type:'decision', text:quote});
  docs.attachDocumentEvidence(initial, {factId, documentId:Number(source.documentId), revision, quote});
  const [original] = docs.documentEvidenceStatus(initial, {factId}).links;
  store.closeAll();
  renameSync(old, workspace);
  assert.equal(existsSync(from), false);

  reader = store.openWorkspaceDbReadOnly(workspace);
  const groups = docs.listEvidenceDirectories(reader, {workspace});
  assert.equal(groups.length, 2);
  const {sourceRoot} = groups.find(group => source.sourceId.startsWith('directory:' + group.sourceRoot + '/'));
  const otherRoot = groups.find(group => group.sourceRoot !== sourceRoot).sourceRoot;
  const options = {workspace, from, dir:'manual'};
  const oldPreview = docs.previewEvidenceDirectory(reader, {workspace, dir:'manual'});
  assert.equal(oldPreview.counts.added, 1);
  const preview = docs.previewEvidenceRebind(reader, options);
  assert.equal(preview.sourceRoot, sourceRoot);
  assert.equal(preview.counts.unchanged, 1);
  assert.equal(preview.files[0].sourceId, source.sourceId);
  assert.equal(existsSync(file), false);
  assert.throws(() => docs.rebindEvidenceDirectory(reader, options), {code:'DOCUMENT_DIRECTORY_PREVIEW_REQUIRED'});
  assert.throws(() => docs.previewEvidenceRebind(reader, {...options, from:'a'.repeat(64)}), {code:'DOCUMENT_DIRECTORY_SOURCE_NOT_FOUND'});
  assert.throws(() => docs.previewEvidenceRebind(reader, {...options, dir:'../'}), {code:'DOCUMENT_DIRECTORY_SCOPE'});
  writeFileSync(join(workspace, 'manual', 'guide.md'), 'Audit logs stay for 90 days.');
  assert.throws(() => docs.rebindEvidenceDirectory(reader, {...options, previewId:preview.previewId}), {code:'DOCUMENT_DIRECTORY_CHANGED'});
  assert.equal(existsSync(file), false);
  const revised = docs.previewEvidenceRebind(reader, {...options, from:sourceRoot});
  assert.equal(revised.counts.updated, 1);
  const confirm = {...options, previewId:revised.previewId};
  assert.equal(docs.rebindEvidenceDirectory(reader, confirm).applied, true);
  const persisted = readFileSync(file, 'utf8');
  assert.equal(docs.rebindEvidenceDirectory(reader, confirm).applied, false);
  assert.equal(docs.previewEvidenceRebind(reader, options).alreadyBound, true);
  assert.equal(readFileSync(file, 'utf8'), persisted);
  assert.deepEqual(docs.evidenceDocuments(reader), saved);
  assert.deepEqual(docs.documentEvidenceStatus(reader, {factId}).links, [original]);
  assert.throws(() => docs.previewEvidenceRebind(reader, {...options, from:otherRoot}), {code:'DOCUMENT_BINDING_CONFLICT'});
  console.log('ok read-only database, missing old root, explicit confirmation, conflicts, retries and unchanged history');
  reader.close();
  reader = null;

  const db = await store.openWorkspaceDb(workspace);
  assert.throws(() => docs.importEvidenceDirectory(db, {workspace, dir:'manual', previewId:oldPreview.previewId}), {code:'DOCUMENT_DIRECTORY_CHANGED'});
  const after = docs.previewEvidenceDirectory(db, {workspace, dir:'manual'});
  const updated = docs.importEvidenceDirectory(db, {workspace, dir:'manual', previewId:after.previewId});
  assert.equal(updated.added.length, 0);
  assert.deepEqual(updated.updated[0].affectedFactIds, [factId]);
  assert.equal(updated.updated[0].sourceId, source.sourceId);
  assert.equal(docs.evidenceDocuments(db, {sourceId:source.sourceId})[0].documentId, source.documentId);
  assert.deepEqual(docs.evidenceDocuments(db).filter(row => row.sourceId !== source.sourceId), saved.filter(row => row.sourceId !== source.sourceId));
  const [changed] = docs.documentEvidenceStatus(db, {factId}).links;
  assert.equal(changed.status, 'source_changed');
  assert.deepEqual(changed.reference, original.reference);
  assert.equal(changed.quote, quote);
  assert.deepEqual(docs.importEvidenceDirectory(db, {dir:join(workspace, 'manual')}).unchanged, [source.sourceId]);
  console.log('ok explicit import after restart preserves IDs, original citations, independent roots and legacy sources');

  const beforeNextMove = docs.previewEvidenceDirectory(db, {workspace, dir:'manual'});
  makeDirectory(workspace, 'replacement', 'Audit logs stay for 90 days.');
  const second = {workspace, from:revised.targetRoot, dir:'replacement'};
  const move = request => docs.rebindEvidenceDirectory(db, {...request, previewId:docs.previewEvidenceRebind(db, request).previewId});
  assert.equal(move(second).sourceRoot, sourceRoot);
  assert.throws(() => docs.importEvidenceDirectory(db, {workspace, dir:'manual'}), {code:'DOCUMENT_DIRECTORY_REBOUND'});
  writeFileSync(join(workspace, 'replacement', 'extra.md'), 'A new document in the same series.');
  const extra = docs.importEvidenceDirectory(db, {workspace, dir:'replacement'});
  assert.deepEqual(extra.unchanged, [source.sourceId]);
  assert.equal(extra.added[0].sourceId, 'directory:' + sourceRoot + '/extra.md');
  assert.equal(move(options).applied, true);
  assert.throws(() => docs.importEvidenceDirectory(db, {workspace, dir:'manual', previewId:beforeNextMove.previewId}), {code:'DOCUMENT_DIRECTORY_CHANGED'});
  assert.throws(() => docs.importEvidenceDirectory(db, {workspace, dir:'replacement'}), {code:'DOCUMENT_DIRECTORY_REBOUND'});
  assert.equal(move({...options, from:otherRoot, dir:'other'}).sourceRoot, otherRoot);
  assert.throws(() => docs.previewEvidenceRebind(db, {...options, dir:'other'}), {code:'DOCUMENT_BINDING_CONFLICT'});
  makeDirectory(workspace, 'independent', quote);
  docs.importEvidenceDirectory(db, {workspace, dir:'independent'});
  assert.throws(() => docs.previewEvidenceRebind(db, {...options, dir:'independent'}), {code:'DOCUMENT_BINDING_CONFLICT'});
  assert.deepEqual(docs.importEvidenceDirectory(db, {workspace, dir:'other'}).unchanged, [other.sourceId]);
  assert.deepEqual(docs.importEvidenceDirectory(db, {workspace, dir:'manual'}).unchanged, [source.sourceId]);
  console.log('ok repeated moves, rollback, stale import preview, new files and multiple independent bindings');

  for (const bad of ['{', '{"version":2}', '{"version":1,"bindings":[{}]}']) {
    writeFileSync(file, bad);
    assert.throws(() => docs.importEvidenceDirectory(db, {workspace, dir:'manual'}), {code:'DOCUMENT_BINDINGS_INVALID'});
    assert.throws(() => docs.rebindEvidenceDirectory(db, confirm), {code:'DOCUMENT_BINDINGS_INVALID'});
    assert.equal(readFileSync(file, 'utf8'), bad);
  }
  console.log('ok invalid bindings stop import and rebind without overwriting the file');
} finally {
  reader?.close();
  store.closeAll();
  rmSync(root, {recursive:true, force:true});
}
