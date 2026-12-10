/** Explicit document evidence. Keep original citations while comparing later revisions. */
import {createHash} from 'node:crypto';
import {closeSync,constants,fstatSync,lstatSync,openSync,opendirSync,readFileSync,readSync,realpathSync,statSync} from 'node:fs';
import {extname,isAbsolute,join,relative,resolve,sep} from 'node:path';
import {zeroVectorFor} from './database-dimensions.js';
import {sanitizeForWrite,payloadLooksDirty} from './hygiene.js';
import {estimateTokens} from './tokens.js';
import {readDerived,readGeneration,writeDerived} from './derived-cache.js';
import {cwdForDb} from './open-workspaces.js';
import {atomicWriteFile} from './atomic.js';
import {hasGeneratedUri} from './sidecar.js';

const fail=(status,code,message)=>{throw Object.assign(new Error(message),{status,code});};
const digest=value=>createHash('sha256').update(value).digest('hex');
const call=(db,request)=>JSON.parse(db.documentRequest(JSON.stringify(request)));
const sourceIdOk=id=>typeof id==='string'&&id.length>0&&id.length<=512&&!/[\x00-\x1f]/.test(id);
const SOURCE_BYTES = 64 * 1024;
const BLOCK_BYTES = 768;
const DOCUMENT_SOURCE_TYPE = 'trivium-document-source';
const DOCUMENT_LINK_TYPE = 'trivium-document-evidence';
const MAX_SCOPED_ROWS = 10000;
const LINK_RESPONSE_BYTES = 256 * 1024;
const CATALOG_KEY = 'document-evidence:sources';
const LAST_ID_KEY = 'document-evidence:last-id';
export const EVIDENCE_PAGE_SIZE = 20;
const SEARCH_LIMITS = Object.freeze({max_scan_nodes:12000,max_payload_bytes:16*1024*1024,max_text_bytes:2*1024*1024,
  max_edges:40000,max_postings:50000,max_candidates:512,max_return_bytes:256*1024,max_query_terms:96,max_matches:512,
  max_positions:400000,max_position_visits:100000});

function byteBoundary(bytes,offset) {
  while (offset > 0 && (bytes[offset] & 0xc0) === 0x80) offset--;
  return offset;
}

function blockRanges(bytes) {
  const ranges=[];
  for (let start=0;start<bytes.length;) {
    let end=byteBoundary(bytes,Math.min(start+BLOCK_BYTES,bytes.length));
    const lineEnd=bytes.lastIndexOf(10,end-1);
    const boundary=end<bytes.length ? (lineEnd>=start+BLOCK_BYTES/2?lineEnd:bytes.lastIndexOf(32,end-1)) : end-1;
    const natural=boundary>=start+BLOCK_BYTES/2 || end===bytes.length;
    if (natural && end<bytes.length) end=boundary+1;
    if (bytes.subarray(start,end).toString('utf8').trim()) ranges.push({start_byte:start,end_byte:end});
    start=natural?end:byteBoundary(bytes,end-64);
  }
  return ranges;
}

function sourceLocation(bytes,offset) {
  const lines=bytes.subarray(0,offset).toString('utf8').split(/\r\n|\r|\n/u);
  return {line:lines.length,column:[...lines.at(-1)].length+1};
}

function referenceFor(document,start,end) {
  return {document_id:document.document_id,revision:document.revision,start_byte:start,end_byte:end};
}

function describeExcerpt(document,bytes,reference) {
  return {reference,text:bytes.subarray(reference.start_byte,reference.end_byte).toString('utf8'),
    start:sourceLocation(bytes,reference.start_byte),end:sourceLocation(bytes,reference.end_byte)};
}

function checkedReference(document,bytes,reference) {
  const start=reference?.start_byte,end=reference?.end_byte;
  if (!reference || Object.keys(reference).length !== 4 || reference.document_id !== document.document_id || reference.revision !== document.revision
    || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start<0 || end<=start || end>bytes.length
    || byteBoundary(bytes,start)!==start || byteBoundary(bytes,end)!==end)
    fail(400,'DOCUMENT_REFERENCE_INVALID','Choose a valid UTF-8 excerpt from the loaded revision.');
  return referenceFor(document,start,end);
}

function uniqueQuoteStart(content, quote) {
  if (typeof quote !== 'string' || !quote) return -1;
  const start = content.indexOf(quote);
  return start >= 0 && content.indexOf(quote, start + 1) < 0 ? start : -1;
}

// Ignore byte shifts and line-ending changes outside the quoted text. Keep the
// full enclosing lines and their Markdown heading path, including qualifiers.
function documentContext(document) {
  const bytes = Buffer.from(document.content, 'utf8');
  const lines = [], headings = [];
  let offset = 0, section = '';
  for (const [raw] of document.content.matchAll(/[^\r\n]*(?:\r\n|\r|\n|$)/gu)) {
    const text = raw.replace(/[\r\n]+$/u, '');
    const heading = text.match(/^ {0,3}(#{1,6})[ \t]+(\S.*)$/u);
    if (heading) {
      const level = heading[1].length;
      while (headings.length && headings.at(-1)[0] >= level) headings.pop();
      headings.push([level, heading[2]]);
      section = digest(JSON.stringify(headings));
    }
    lines.push({offset, text, section});
    offset += Buffer.byteLength(raw, 'utf8');
  }
  const lineAt = value => {
    let low = 0, high = lines.length;
    while (low + 1 < high) {
      const mid = (low + high) >>> 1;
      if (lines[mid].offset > value) high = mid;
      else low = mid;
    }
    return low;
  };
  const hashRange = (start, end) => {
    const first = lineAt(start), last = lineAt(end - 1);
    return digest(JSON.stringify([lines[first].section, lines.slice(first, last + 1).map(line => line.text)]));
  };
  return {bytes, hashRange};
}

function originalContextHash(document, context, reference, quote) {
  const exact = uniqueQuoteStart(document.content, quote);
  if (exact < 0) return null;
  const start = Buffer.byteLength(document.content.slice(0, exact), 'utf8');
  const end = start + Buffer.byteLength(quote, 'utf8');
  return start === reference.start_byte && end === reference.end_byte ? context.hashRange(start, end) : null;
}

function preserveLegacyContexts(db, document) {
  const ids = scopedIds(db, {type: DOCUMENT_LINK_TYPE, sourceId: document.source_id});
  const updates = [];
  let context;
  for (const id of ids) {
    const link = db.getPayload(id);
    if (!link || link.excerptContextHash !== undefined || link.reference?.document_id !== document.document_id
      || link.reference.revision !== document.revision || link.contentHash !== document.content_hash
      || !db.getEdge(id, Number(document.document_id), 'trivium.evidence.document')) continue;
    context ??= documentContext(document);
    const excerptContextHash = originalContextHash(document, context, link.reference, link.quote);
    updates.push({type:'updatePayload', id, payload:{...link, excerptContextHash}});
  }
  // Captures only the verified outgoing revision. It is safe if put fails
  // after this transaction, and safe to retry against the same revision.
  if (updates.length) db.commitTransaction(updates);
}

function documentProjection(db, query) {
  try {
    return db.tql(query);
  } catch (error) {
    if (error.code !== 'TDB_QUERY_BUDGET') throw error;
    fail(422, 'DOCUMENT_WORK_LIMIT', 'Document inspection exceeds the database query budget.');
  }
}

function nextIds(db, count) {
  // Caller-supplied IDs may be sparse and belong to any node type. Project
  // one scalar from TDB, then reuse the committed upper bound on tracked
  // handles until the next unrelated mutation. Native inserts stay exclusive.
  const cached = readDerived(db, LAST_ID_KEY);
  const highest = cached.hit ? cached.value : documentProjection(db, 'MATCH (n) RETURN MAX(n.id) AS id')[0]?.id;
  const max = highest === null ? 0 : Number(highest);
  if (!Number.isSafeInteger(max) || max < 0 || !Number.isSafeInteger(max + count))
    fail(422, 'DOCUMENT_ID_LIMIT', 'Document IDs exceed the supported range.');
  return Array.from({length: count}, (_, i) => max + i + 1);
}
function scopedIds(db, filters) {
  try {
    // The link retains its filter fields even when the fact or document is
    // deleted. Index the existing payloads without rewriting those links.
    if (cwdForDb(db)) {
      const indexed = new Set(db.indexInfo().filter(index => index.kind === 'hash').map(index => index.field));
      for (const field of Object.keys(filters)) if (!indexed.has(field)) db.createIndex(field);
      return db.indexedLookup(filters, MAX_SCOPED_ROWS).sort((a, b) => a - b);
    }
    // Public read helpers also accept a read-only TDB handle. Its existing
    // indexes, if any, can still serve this projection without creating one.
    const rows = db.tql(`FIND ${JSON.stringify(filters)} RETURN _.id AS id ORDER BY _.id LIMIT ${MAX_SCOPED_ROWS + 1}`);
    if (rows.length <= MAX_SCOPED_ROWS) return rows.map(row => row.id);
  } catch (error) {
    if (error.code !== 'TDB_QUERY_BUDGET') throw error;
  }
  fail(422,'DOCUMENT_WORK_LIMIT','Too many evidence associations. Narrow to a fact or source.');
}

function sourceCatalog(db) {
  const cached = readDerived(db, CATALOG_KEY);
  if (cached.hit) return cached.value;
  // TDB 0.9.1 stores the managed-source marker in nested data. Project only
  // that metadata, then keep the resulting catalog on the live handle.
  const rows = documentProjection(db, `FIND {_tdb_document: {$exists: true}} RETURN _.id AS id, _.data AS data ORDER BY _.id LIMIT ${MAX_SCOPED_ROWS + 1}`);
  if (rows.length > MAX_SCOPED_ROWS) fail(422,'DOCUMENT_WORK_LIMIT','The document catalog exceeds its metadata budget.');
  const roots = rows.filter(row => row.data?.type === DOCUMENT_SOURCE_TYPE)
    .map(row => ({id: Number(row.id), sourceId: row.data.sourceId}));
  const catalog = {roots, markers:rows.length};
  writeDerived(db, CATALOG_KEY, catalog);
  return catalog;
}

function validatePage(afterId, limit) {
  if (!Number.isSafeInteger(afterId) || afterId < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > MAX_SCOPED_ROWS) {
    fail(400,'DOCUMENT_PAGE_INVALID','Choose a valid evidence page cursor and limit.');
  }
}
export function getEvidenceDocument(db,documentId) {
  const id=Number(documentId);
  if(!Number.isSafeInteger(id)||id<=0)fail(400,'DOCUMENT_INVALID','Document ID must be a positive safe integer.');
  const p=db.getPayload(id);
  if(!p?._tdb_document||p.data?.type!==DOCUMENT_SOURCE_TYPE)fail(404,'DOCUMENT_NOT_FOUND','This document is not managed by the evidence feature.');
  return call(db,{operation:'get',document_id:String(id)});
}
export function evidenceDocuments(db, {sourceId, afterId = 0, limit = MAX_SCOPED_ROWS} = {}) {
  if (sourceId !== undefined && !sourceIdOk(sourceId)) fail(400,'DOCUMENT_INVALID','Invalid source ID.');
  validatePage(afterId, limit);
  return sourceCatalog(db).roots.filter(row => row.id > afterId && (sourceId === undefined || row.sourceId === sourceId))
    .slice(0, limit).map(({id}) => {
      const document = db.getPayload(id)._tdb_document;
      return {documentId: document.document_id, sourceId: document.source_id, revision: document.revision, contentHash: document.content_hash};
    });
}
export function saveEvidenceDocument(db,request) {
  if(!request||Array.isArray(request)||Object.keys(request).some(k=>!['sourceId','content','documentId','expectedRevision'].includes(k))||!sourceIdOk(request.sourceId)
    ||typeof request.content!=='string'||!request.content.trim()||Buffer.byteLength(request.content,'utf8')>SOURCE_BYTES
    ||request.expectedRevision!==undefined&&(typeof request.expectedRevision!=='string'||request.expectedRevision.length>160))fail(400,'DOCUMENT_INVALID','Provide a source ID and at most 64 KiB of explicit text.');
  if(!sanitizeForWrite(request.content).ok||!sanitizeForWrite(request.sourceId).ok)fail(422,'DOCUMENT_DIRTY','Source rejected by the existing content guard.');
  let previous=request.documentId===undefined?null:getEvidenceDocument(db,request.documentId);
  const catalog = previous ? readDerived(db, CATALOG_KEY).value : sourceCatalog(db);
  if(!previous) {
    const existing=catalog.roots.find(d=>d.sourceId===request.sourceId);
    if(existing)previous=getEvidenceDocument(db,existing.id);
  }
  if(previous&&previous.source_id!==request.sourceId)fail(409,'DOCUMENT_SOURCE_MISMATCH','A source identity cannot be changed in place.');
  if(previous&&request.expectedRevision!==undefined&&request.expectedRevision!==previous.revision)fail(409,'DOCUMENT_REVISION_CHANGED','The source changed. Reload before replacing it.');
  if(previous&&previous.content===request.content){db.flush();return {ok:true,reused:true,document:previous};}
  if(previous&&request.expectedRevision!==previous.revision)fail(409,'DOCUMENT_REVISION_REQUIRED','Replacing a source requires its current revision.');
  const bytes=Buffer.from(request.content,'utf8'),ranges=blockRanges(bytes),ids=nextIds(db,ranges.length+(previous?0:1));
  const rootId=previous?Number(previous.document_id):ids.shift(),vector=zeroVectorFor(db);
  const document={source_id:request.sourceId,source_revision:'sha256:'+digest(bytes),parser_id:'dsh-explicit-blocks-v2',content:request.content,
    root:{id:String(rootId),vector,payload:{type:DOCUMENT_SOURCE_TYPE,sourceId:request.sourceId}},
    blocks:ranges.map((range,index)=>({key:'excerpt-'+index,kind:'body',...range,
      node:{id:String(ids[index]),vector,payload:{type:'trivium-document-fragment'}}}))};
  if (previous) preserveLegacyContexts(db, previous);
  const saved=call(db,{operation:'put',document,...(previous?{expected_revision:previous.revision}:{})});
  db.flush();
  writeDerived(db, LAST_ID_KEY, ids.at(-1) ?? rootId);
  // Reuse the catalog during directory imports. TDB counts both roots and
  // blocks as document markers and replaces old blocks on revision.
  if (catalog) {
    if (previous) catalog.markers -= previous.blocks.length;
    else {
      catalog.roots.push({id:rootId, sourceId:request.sourceId});
      catalog.markers++;
    }
    catalog.markers += saved.blocks.length;
    if (catalog.markers <= MAX_SCOPED_ROWS) writeDerived(db, CATALOG_KEY, catalog);
  }
  return {ok:true,reused:false,document:saved};
}

export function searchEvidenceFragments(db,{documentId,revision,query,limit=4,budgetTokens=300}={}) {
  if (!Number.isSafeInteger(documentId) || documentId<=0 || typeof revision!=='string' || !revision || revision.length>160
    || typeof query!=='string' || !query.trim() || Buffer.byteLength(query,'utf8')>1024
    || !Number.isSafeInteger(limit) || limit<1 || limit>8 || !Number.isSafeInteger(budgetTokens) || budgetTokens<64 || budgetTokens>1200)
    fail(400,'DOCUMENT_SEARCH_INVALID','Choose a loaded source, a short query and a budget of 64–1200.');
  const document=getEvidenceDocument(db,documentId),bytes=Buffer.from(document.content,'utf8');
  if (document.revision!==revision) fail(409,'DOCUMENT_REVISION_CHANGED','Reload the changed source before searching.');
  if (bytes.length>SOURCE_BYTES || !sanitizeForWrite(document.content).ok) fail(422,'DOCUMENT_WORK_LIMIT','The source exceeds the supported inspection limits.');
  const legacy=document.blocks.some(block=>block.node_id && block.end_byte-block.start_byte>BLOCK_BYTES);
  const result=runEvidenceSearch(db,{text:query.trim(),level:'block',document_ids:[String(documentId)],source_ids:[document.source_id],
    expected_revisions:{[documentId]:revision},max_documents:1,hits_per_document:limit,...(legacy?{include_matches:true}:{})});
  const fragments=[],lines=[],ranges=new Set();let omitted=0;
  for(const group of result.groups || []) for (const hit of group.hits || []) {
    const reference=fragmentReference(document,bytes,hit);
    if (!reference) {omitted++;continue;}
    const key=reference.start_byte+':'+reference.end_byte;
    if (ranges.has(key)) continue;
    ranges.add(key);
    const excerpt=describeExcerpt(document,bytes,reference);
    const label=`${document.source_id}:${excerpt.start.line}-${excerpt.end.line}`;
    const block=`${label}\n${excerpt.text}`;
    const attempt=[...lines,block].join('\n\n');
    if (estimateTokens(attempt)>budgetTokens) {omitted++;continue;}
    lines.push(block);fragments.push({...excerpt,blockKey:hit.block_key,score:hit.score});
  }
  const context=lines.join('\n\n');
  return {ok:true,sourceId:document.source_id,documentId:document.document_id,revision,fragments,context,budgetTokens,
    estimatedTokens:estimateTokens(context),matchedUnits:result.matched_units,omitted,truncated:result.matched_units>limit,answerability:'not_assessed'};
}

function runEvidenceSearch(db,query) {
  try { return call(db,{operation:'search',query:{...query,limits:SEARCH_LIMITS}}); }
  catch(error) {
    if (error.code==='TDB_DOCUMENT_REVISION_MISMATCH') fail(409,'DOCUMENT_REVISION_CHANGED','Reload the changed source before searching.');
    if (/QUEUE_?FULL|BUDGET/i.test(String(error.code)) || error.resource) fail(422,'DOCUMENT_WORK_LIMIT','Document search exceeded its work budget.');
    if (/CANCELLED|DEADLINE/i.test(String(error.code))) fail(408,'DOCUMENT_SEARCH_TIMEOUT','Document search did not finish.');
    throw error;
  }
}

function fragmentReference(document,bytes,hit) {
  const whole=checkedReference(document,bytes,hit.evidence?.reference);
  if (whole.end_byte-whole.start_byte<=BLOCK_BYTES) return whole;
  const match=hit.matches?.[0]?.evidence?.reference;
  if (!match) return null;
  const around=checkedReference(document,bytes,match);
  if(around.start_byte<whole.start_byte || around.end_byte>whole.end_byte)
    fail(500,'DOCUMENT_SEARCH_SCOPE_VIOLATION','Native match escaped its evidence block.');
  return referenceFor(document,byteBoundary(bytes,Math.max(whole.start_byte,around.start_byte-160)),
    byteBoundary(bytes,Math.min(whole.end_byte,around.end_byte+384)));
}

const searchId=id=>typeof id==='number' || typeof id==='string' && /^[1-9][0-9]*$/u.test(id) ? Number(id) : NaN;
const orderedString=(a,b)=>a<b?-1:a>b?1:0;

/** Search only explicitly selected saved source revisions on this database handle. */
export function searchEvidenceSources(db, request={}) {
  const invalid=()=>fail(400,'DOCUMENT_SEARCH_INVALID','Select 1-8 saved source revisions, a short query and a budget of 64-1200.');
  if(!request || typeof request!=='object' || Array.isArray(request) || Object.keys(request).some(k=>!['sources','query','limit','budgetTokens'].includes(k))) invalid();
  const {sources,query,limit=8,budgetTokens=600}=request;
  if(!Array.isArray(sources)||sources.length<1||sources.length>8||typeof query!=='string'||!query.trim()||Buffer.byteLength(query,'utf8')>1024
    ||!Number.isSafeInteger(limit)||limit<1||limit>8||!Number.isSafeInteger(budgetTokens)||budgetTokens<64||budgetTokens>1200) invalid();
  const selected=new Map(), sourceIds=new Set(); let totalBytes=0, legacy=false;
  for(const selection of sources) {
    if(!selection||typeof selection!=='object'||Array.isArray(selection)||Object.keys(selection).length!==3
      ||!sourceIdOk(selection.sourceId)||typeof selection.revision!=='string'||!selection.revision||selection.revision.length>160) invalid();
    const id=searchId(selection.documentId);
    if(!Number.isSafeInteger(id)||id<=0||selected.has(String(id))||sourceIds.has(selection.sourceId)) invalid();
    const document=getEvidenceDocument(db,id), bytes=Buffer.from(document.content,'utf8');
    if(document.document_id!==String(id)||document.source_id!==selection.sourceId)
      fail(404,'DOCUMENT_NOT_FOUND','The selected source is not available in this workspace.');
    if(document.revision!==selection.revision) fail(409,'DOCUMENT_REVISION_CHANGED','Reload the changed source before searching.');
    totalBytes+=bytes.length;
    if(bytes.length>SOURCE_BYTES||totalBytes>8*SOURCE_BYTES||!sanitizeForWrite(document.content).ok)
      fail(422,'DOCUMENT_WORK_LIMIT','The selected sources exceed the supported inspection limits.');
    legacy ||= document.blocks.some(block=>block.node_id && block.end_byte-block.start_byte>BLOCK_BYTES);
    const scope={sourceId:document.source_id,documentId:document.document_id,revision:document.revision};
    selected.set(String(id),{document,bytes,scope}); sourceIds.add(scope.sourceId);
  }
  const records=[...selected.values()].sort((a,b)=>orderedString(a.scope.sourceId,b.scope.sourceId));
  const scopes=records.map(record=>record.scope);
  const result=runEvidenceSearch(db,{text:query.trim(),level:'block',document_ids:scopes.map(row=>row.documentId),
    source_ids:scopes.map(row=>row.sourceId),expected_revisions:Object.fromEntries(scopes.map(row=>[row.documentId,row.revision])),
    max_documents:scopes.length,hits_per_document:limit,...(legacy?{include_matches:true}:{})});
  const candidates=[],ranges=new Set(); let omitted=0, received=0;
  for(const group of result.groups || []) for(const hit of group.hits || []) {
    received++;
    const record=selected.get(hit.evidence?.reference?.document_id);
    if(!record) fail(500,'DOCUMENT_SEARCH_SCOPE_VIOLATION','Native results escaped the selected sources.');
    const {document,bytes,scope}=record;
    const reference=fragmentReference(document,bytes,hit);
    if(!reference) {omitted++;continue;}
    candidates.push({...scope,...describeExcerpt(document,bytes,reference),blockKey:hit.block_key,score:hit.score});
  }
  candidates.sort((a,b)=>(b.score??0)-(a.score??0)||orderedString(a.sourceId,b.sourceId)||
    a.reference.start_byte-b.reference.start_byte||a.reference.end_byte-b.reference.end_byte||orderedString(a.blockKey,b.blockKey));
  const fragments=[],lines=[];
  for(const fragment of candidates) {
    const {reference}=fragment, key=JSON.stringify([fragment.sourceId,reference.document_id,reference.revision,reference.start_byte,reference.end_byte]);
    if(ranges.has(key)) continue;
    ranges.add(key);
    const block=fragment.sourceId+':'+fragment.start.line+'-'+fragment.end.line+'\n'+fragment.text;
    if(fragments.length===limit||estimateTokens([...lines,block].join('\n\n'))>budgetTokens) {omitted++;continue;}
    fragments.push(fragment); lines.push(block);
  }
  const context=lines.join('\n\n'), matchedUnits=result.matched_units;
  return {ok:true,sources:scopes,fragments,context,budgetTokens,estimatedTokens:estimateTokens(context),
    matchedUnits,omitted,truncated:omitted>0||matchedUnits>received,answerability:'not_assessed'};
}

export {groupDocumentEvidenceLinks} from './document-citation-groups.js';

const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
export const factHash=p=>digest(JSON.stringify(canonical(p)));
// Generating the Git projection can add a URI to a previously cited fact.
// Match that exact pre-generation payload without ignoring other fact edits.
export function citationHashes(fact) {
  const hashes = [factHash(fact)];
  if (hasGeneratedUri(fact)) {
    const {uri, ...before} = fact;
    hashes.push(factHash(before), factHash({...before,uri:''}), factHash({...before,uri:null}));
  }
  return hashes;
}
export const documentReviewBasis = (hash, revision, status) => digest(JSON.stringify([hash, revision, status]));
export function attachDocumentEvidence(db,request) {
  if(!request||Array.isArray(request)||Object.keys(request).some(k=>!['factId','documentId','revision','quote','reference'].includes(k))||!Number.isSafeInteger(request.factId)||request.factId<=0
    ||typeof request.revision!=='string'||request.revision.length>160||typeof request.quote!=='string'||!request.quote.trim()||request.quote.length>2000)fail(400,'DOCUMENT_INVALID','Choose a fact, current source revision and an exact quote.');
  if(!sanitizeForWrite(request.quote).ok)fail(422,'DOCUMENT_DIRTY','Quote rejected by the existing content guard.');
  const fact=db.getPayload(request.factId);
  if(!['entity','preference','decision','experience'].includes(fact?.type)||payloadLooksDirty(fact))fail(404,'DOCUMENT_FACT_NOT_FOUND','The selected memory fact is unavailable.');
  const document=getEvidenceDocument(db,request.documentId);
  if(document.revision!==request.revision)fail(409,'DOCUMENT_REVISION_CHANGED','The source changed. Reload before linking.');
  const bytes=Buffer.from(document.content,'utf8');
  let reference;
  if (request.reference!==undefined) reference=checkedReference(document,bytes,request.reference);
  else {
    const start=uniqueQuoteStart(document.content,request.quote);
    if(start<0)fail(422,'DOCUMENT_QUOTE_AMBIGUOUS','The quote must occur exactly once in the source. Include more context.');
    reference=referenceFor(document,Buffer.byteLength(document.content.slice(0,start),'utf8'),Buffer.byteLength(document.content.slice(0,start+request.quote.length),'utf8'));
  }
  const evidence=call(db,{operation:'resolve',reference});
  if(evidence.text!==request.quote)fail(422,'DOCUMENT_QUOTE_INVALID','The resolved text differs from the requested quote.');
  const uris=citationHashes(fact).map(hash=>'trivium:evidence:'+digest(JSON.stringify([request.factId,hash,reference])));
  const [uri]=uris;
  for(const id of scopedIds(db, {type: DOCUMENT_LINK_TYPE, factId: request.factId, sourceId: document.source_id})) {
    const p=db.getPayload(id);
    if(uris.includes(p?.uri)) {
      if(!db.getEdge(id,request.factId,'trivium.evidence.fact')||!db.getEdge(id,Number(document.document_id),'trivium.evidence.document'))
        fail(409,'DOCUMENT_LINK_CHANGED','The old association changed; inspect it before relinking.');
      db.flush();return {ok:true,reused:true,evidenceId:id,reference};
    }
  }
  const [id]=nextIds(db,1);
  const excerptContextHash=originalContextHash(document,documentContext(document),reference,request.quote);
  db.commitTransaction([{type:'insertWithId',id,vector:zeroVectorFor(db),payload:{type:DOCUMENT_LINK_TYPE,uri,factId:request.factId,factHash:factHash(fact),reference,
    quote:request.quote,sourceId:document.source_id,contentHash:document.content_hash,excerptContextHash,
    location:{start:sourceLocation(bytes,reference.start_byte),end:sourceLocation(bytes,reference.end_byte)},createdAt:new Date().toISOString()}},
    {type:'link',src:id,dst:request.factId,label:'trivium.evidence.fact',weight:1},
    {type:'link',src:id,dst:Number(document.document_id),label:'trivium.evidence.document',weight:1}]);
  db.flush();
  writeDerived(db, LAST_ID_KEY, id);
  return {ok:true,reused:false,evidenceId:id,reference};
}
function compareSourceRevision(document,context,link) {
  const {bytes,hashRange}=context;
  const exact=uniqueQuoteStart(document.content,link.quote);
  const same=exact>=0;
  const start=same?Buffer.byteLength(document.content.slice(0,exact),'utf8'):
    byteBoundary(bytes,Math.max(0,Math.min(link.reference.start_byte,bytes.length)-160));
  const end=byteBoundary(bytes,Math.min(bytes.length,start+(same?Buffer.byteLength(link.quote,'utf8'):384)));
  return {previous:{revision:link.reference.revision,text:link.quote,location:link.location || null},
    current:{...describeExcerpt(document,bytes,referenceFor(document,start,end)),match:same?'same-excerpt':'near-previous-byte'},
    contextUnchanged:Boolean(same && link.excerptContextHash && link.excerptContextHash===hashRange(start,end))};
}

function evidenceReader(db, payloads) {
  const facts = new Map(payloads);
  const currentDocuments = new Map();
  const currentDocument = id => {
    if (!currentDocuments.has(id)) {
      const document = getEvidenceDocument(db, id);
      currentDocuments.set(id, {document, context:documentContext(document)});
    }
    return currentDocuments.get(id);
  };
  return id => {
    const link = db.getPayload(id);
    const {factId, reference} = link;
    if (!facts.has(factId)) facts.set(factId, db.getPayload(factId));
    const fact = facts.get(factId);
    const hashes = fact ? citationHashes(fact) : [];
    const history = link.reviewHistory || [];
    const last = history.at(-1);
    const documentId = Number(reference?.document_id);
    let status = 'current', resolved, errorCode, comparison;
    if (!fact || !db.getEdge(id, factId, 'trivium.evidence.fact')) status = 'fact_missing';
    else if (!hashes.includes(link.factHash)) status = 'fact_changed';
    else if (!reference || !db.getEdge(id, documentId, 'trivium.evidence.document')) status = 'source_missing';
    else {
      try { resolved = call(db, {operation:'resolve', reference}); }
      catch (error) {
        errorCode = error.code || 'DOCUMENT_UNAVAILABLE';
        status = errorCode === 'TDB_DOCUMENT_REVISION_MISMATCH' ? 'source_changed'
          : errorCode === 'TDB_NODE_NOT_FOUND' ? 'source_missing' : 'reference_unavailable';
      }
    }
    let reviewBasis;
    if (status === 'source_changed' || status === 'fact_changed') {
      try {
        const {document, context} = currentDocument(documentId);
        comparison = compareSourceRevision(document, context, link);
        if (status === 'source_changed' && comparison.contextUnchanged) {
          status = 'source_unchanged';
          errorCode = null;
        } else if (document.source_id === link.sourceId &&
            (status === 'source_changed' || db.getEdge(id, documentId, 'trivium.evidence.document'))) {
          const bases = hashes.map(hash => documentReviewBasis(hash, document.revision, status));
          reviewBasis = bases.includes(last?.basis) ? last.basis : bases[0];
        }
      } catch { /* The old quote remains available without a comparison. */ }
    }
    const closed = Boolean(reviewBasis && last?.action === 'resolve' && last.basis === reviewBasis);
    // Include the previous decision to reject a stale tab even after undo.
    const reviewRevision = reviewBasis && digest(JSON.stringify([id,link.uri,reviewBasis,history.length,last]));
    return {
      evidenceId:id, factId, sourceId:link.sourceId, reference, quote:link.quote,
      location:link.location || null, createdAt:link.createdAt, status,
      needsReview:!closed && status !== 'current' && status !== 'source_unchanged', verification:'manual-link-not-entailed',
      ...(reviewBasis ? {reviewBasis, reviewRevision, closed, factText:String(fact.text || fact.name || '')} : {}),
      ...(history.length ? {reviewCount:history.length, lastReview:last} : {}),
      ...(comparison ? {comparison} : {}), ...(resolved ? {resolved} : {}), ...(errorCode ? {errorCode} : {}),
    };
  };
}

// Called under the workspace write lock. A decision acknowledges one old
// citation at one pair of revisions. Keep both the quote and the audit trail.
export function reviewDocumentEvidence(db, {evidenceId, reviewRevision, action, ...extra}) {
  if (Object.keys(extra).length || !Number.isSafeInteger(evidenceId) || evidenceId <= 0 ||
      !['resolve','reopen'].includes(action) || !/^[a-f0-9]{64}$/.test(reviewRevision)) {
    fail(400,'DOCUMENT_INVALID','Choose a citation and its current review revision.');
  }
  const link = db.getPayload(evidenceId);
  if (link?.type !== DOCUMENT_LINK_TYPE) fail(404,'DOCUMENT_LINK_MISSING','Reload the evidence list.');
  const current = evidenceReader(db)(evidenceId);
  if (current.reviewRevision !== reviewRevision || current.closed !== (action === 'reopen')) {
    fail(409,'DOCUMENT_REVIEW_CHANGED','The fact, source or review changed. Reload the evidence list.');
  }
  const entry = {action, at:new Date().toISOString(), basis:current.reviewBasis};
  db.updatePayload(evidenceId, {...link, reviewHistory:[...(link.reviewHistory || []),entry]});
  db.flush();
  return {ok:true, evidenceId, factId:link.factId, action};
}

function evidenceRows(db, factIds, limit) {
  const ids = JSON.stringify([...new Set(factIds)]);
  return documentProjection(db,
    `FIND {type:"${DOCUMENT_LINK_TYPE}",factId:{$in:${ids}}} RETURN _.id AS id ORDER BY _.id LIMIT ${limit + 1}`);
}

/** One bounded, read-only projection for the whole task. Filter on stored fact
 * IDs so a broken edge still surfaces for review. Never return excerpt bodies. */
export function taskEvidenceStatus(db, factIds, {limit = 128, payloads} = {}) {
  if (!Array.isArray(factIds) || factIds.length > 128 || factIds.some(id => !Number.isSafeInteger(id) || id <= 0)
      || !Number.isSafeInteger(limit) || limit < 1 || limit > 128)
    fail(400, 'DOCUMENT_INVALID', 'Choose up to 128 task facts and evidence links.');
  if (!factIds.length) return {links:[], truncated:false};
  const rows = evidenceRows(db, factIds, limit);
  const read = evidenceReader(db, payloads);
  const links = rows.slice(0, limit).map(row => {
    const {evidenceId, factId, status, needsReview, reference, closed} = read(Number(row.id));
    return {evidenceId, factId, status:closed ? 'reviewed_history' : status, needsReview, reference};
  });
  return {links, truncated:rows.length > limit};
}

// A generation ends on every database mutation. Cache only small status
// projections, never document bodies. A workspace with no links pays one
// existence probe per generation, even when building the whole short map.
const reviewCaches = new WeakMap();

function linkedFacts(db) {
  // The type index is present on current workspaces. Older snapshots can
  // lack it, so fall back to the same bounded projection used for links.
  if (db.indexedLookup) {
    try {
      if (!db.indexedLookup({type:DOCUMENT_LINK_TYPE},1).length) return new Set();
    } catch (error) {
      // With rowOverflow=throw, two or more links exceed the existence
      // probe's one-row budget. Continue with the bounded projection.
      if (!['TDB_INVALID_INPUT','TDB_QUERY_BUDGET'].includes(error.code)) throw error;
    }
  }
  const rows = documentProjection(db, `FIND {type:"${DOCUMENT_LINK_TYPE}"} RETURN _.factId AS factId LIMIT 129`);
  return rows.length <= 128 ? new Set(rows.map(row => Number(row.factId))) : null;
}

export function documentReviews(db, ids, payloads, work) {
  const result = new Map();
  if (!ids.length || typeof db.documentRequest !== 'function') return result;
  const generation = readGeneration(db);
  if (work) {
    // Count the native evidence calls separately from name and graph reads.
    const handle = db;
    db = Object.fromEntries(['indexedLookup','tql','getEdge','getPayload','documentRequest']
      .filter(name => typeof handle[name] === 'function')
      .map(name => [name,(...args) => {
        work.evidenceReads++;
        return handle[name](...args);
      }]));
  }
  let cache = reviewCaches.get(generation);
  if (!cache) {
    cache = {linked:linkedFacts(db), states:new Map()};
    if (generation) reviewCaches.set(generation,cache);
  }
  const selected = [...new Set(ids)].filter(id => !cache.linked || cache.linked.has(id));
  const missing = selected.filter(id => !cache.states.has(id));
  const read = missing.length ? evidenceReader(db,payloads) : null;
  // Split a truncated group so one heavily cited fact cannot suppress its
  // neighbours. Only an individually incomplete fact remains uncertain.
  const inspect = group => {
    const rows = evidenceRows(db,group,128);
    const truncated = rows.length > 128;
    if (truncated && group.length > 1) {
      const half = Math.floor(group.length / 2);
      inspect(group.slice(0,half));
      inspect(group.slice(half));
      return;
    }
    const pending = new Set();
    if (!truncated) {
      for (const row of rows) {
        const link = read(Number(row.id));
        if (link.needsReview) pending.add(link.factId);
      }
    }
    for (const id of group) {
      cache.states.set(id,truncated ? 'evidence_incomplete' : pending.has(id) ? 'document' : '');
    }
  };
  for (let i = 0; i < missing.length; i += 128) inspect(missing.slice(i,i+128));
  for (const id of selected) if (cache.states.get(id)) result.set(id,cache.states.get(id));
  return result;
}

export function documentEvidenceStatus(db, {factId, sourceId, afterId = 0, limit = MAX_SCOPED_ROWS} = {}) {
  if(factId!==undefined&&(!Number.isSafeInteger(factId)||factId<=0))fail(400,'DOCUMENT_INVALID','Invalid fact ID.');
  if(sourceId!==undefined&&!sourceIdOk(sourceId))fail(400,'DOCUMENT_INVALID','Invalid source ID.');
  validatePage(afterId, limit);
  const filters = {type: DOCUMENT_LINK_TYPE};
  if (factId !== undefined) filters.factId = factId;
  if (sourceId !== undefined) filters.sourceId = sourceId;
  const ids = scopedIds(db, filters).filter(id => id > afterId);
  const links = [], read = evidenceReader(db);
  let bytes = 2;
  for (const id of ids.slice(0, limit)) {
    const link = read(id);
    const linkBytes = Buffer.byteLength(JSON.stringify(link), 'utf8') + 1;
    if (bytes + linkBytes > LINK_RESPONSE_BYTES) {
      if (!links.length) fail(413,'DOCUMENT_RESPONSE_LIMIT','One evidence association exceeds the response budget.');
      break;
    }
    links.push(link);
    bytes += linkBytes;
  }
  const reviews=links.filter(link=>link.needsReview);
  return {ok:true,links,needsReview:reviews.length,reviewFactIds:[...new Set(reviews.map(link=>link.factId))],
    nextEvidenceAfter: ids.length > links.length ? links.at(-1).evidenceId : null};
}

const IMPORT_EXTENSIONS=new Set(['.md','.txt']);
const IMPORT_SKIP_DIRS=new Set(['node_modules','.git','.dsh','dist','coverage','.tmp']);
const IMPORT_SCAN_LIMIT=512;
const skipDirectory=name=>name.startsWith('.')||IMPORT_SKIP_DIRS.has(name.toLowerCase());
const relativeLabel=(base,path)=>relative(base,path).split(sep).join('/')||'.';
const inside=(base,path)=>{
  const tail=relative(base,path);
  return !isAbsolute(tail)&&tail.split(sep)[0]!=='..';
};

function directoryRoot(dir,workspace) {
  if(typeof dir!=='string'||!dir.trim()||dir.length>1024||/[\x00-\x1f]/.test(dir))fail(400,'DOCUMENT_INVALID','Provide a directory path to import.');
  const outside=()=>fail(400,'DOCUMENT_DIRECTORY_SCOPE','Choose a regular directory inside this workspace.');
  const base=workspace?realpathSync.native(workspace):null;
  const requested=base?resolve(base,dir):resolve(dir);
  if(base) {
    if(isAbsolute(dir)||/^[a-z]:/i.test(dir)||!inside(base,requested))outside();
    let parent=base;
    for(const part of relative(base,requested).split(sep).filter(Boolean)) {
      if(skipDirectory(part))outside();
      parent=join(parent,part);
      const entry=lstatSync(parent,{throwIfNoEntry:false});
      if(entry?.isSymbolicLink())outside();
      if(!entry?.isDirectory())break;
    }
  }
  let stat;
  try{stat=(base?lstatSync:statSync)(requested,{throwIfNoEntry:false});}
  catch(error){if(error.code!=='ENOTDIR')throw error;}
  if(!stat)fail(404,'DOCUMENT_DIRECTORY_NOT_FOUND','The directory does not exist.');
  if(!stat.isDirectory())fail(400,'DOCUMENT_INVALID','Provide a directory, not a file or link.');
  const root=realpathSync.native(requested);
  if(base&&(!inside(base,root)||relative(base,root).split(sep).some(skipDirectory)))outside();
  return {root,directory:base?relativeLabel(base,root):root};
}

function readDirectoryFile(root,file,maxBytes) {
  const entry=lstatSync(file);
  if(!entry.isFile()||!inside(root,realpathSync.native(file)))return {reason:'link'};
  if(entry.size>maxBytes)return {reason:'too-large'};
  const fd=openSync(file,constants.O_RDONLY|(constants.O_NOFOLLOW||0));
  try {
    const opened=fstatSync(fd);
    if(!opened.isFile()||opened.dev!==entry.dev||opened.ino!==entry.ino||!inside(root,realpathSync.native(file)))return {reason:'link'};
    if(opened.size>maxBytes)return {reason:'too-large'};
    const bytes=Buffer.allocUnsafe(maxBytes+1);
    let offset=0;
    while(offset<bytes.length) {
      const count=readSync(fd,bytes,offset,bytes.length-offset,null);
      if(!count)break;
      offset+=count;
    }
    if(offset>maxBytes)return {reason:'too-large'};
    let content;
    try{content=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes.subarray(0,offset));}
    catch{return {reason:'invalid-text'};}
    if(!content.trim())return {reason:'empty'};
    return sanitizeForWrite(content).ok?{content}:{reason:'dirty'};
  } finally {closeSync(fd);}
}

// Existing source IDs contain the original absolute root's digest. Move the
// directory binding, never the document, so every reference stays valid.
const rootDigest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const bindingsPath = workspace => join(workspace, '.dsh', 'trivium-document-roots.json');

function directoryBindings(workspace) {
  const owners = new Map();
  if (!workspace) return owners; // Standalone native handles have no workspace sidecars.
  const file = bindingsPath(workspace);
  const invalid = () => fail(409, 'DOCUMENT_BINDINGS_INVALID', 'Restore the workspace directory bindings before importing.');
  try {
    const parent = lstatSync(join(workspace, '.dsh'), {throwIfNoEntry:false});
    if (parent && !parent.isDirectory()) invalid();
    const entry = lstatSync(file, {throwIfNoEntry:false});
    if (!entry) return owners;
    if (!entry.isFile()) invalid();
    const state = JSON.parse(readFileSync(file, 'utf8'));
    if (state?.version !== 1 || !Array.isArray(state.bindings)) invalid();
    for (const binding of state.bindings) {
      const {sourceRoot, roots, previewId} = binding;
      if (!Array.isArray(roots) || !roots.includes(sourceRoot) || !rootDigest(previewId)) invalid();
      for (const root of roots) {
        if (!rootDigest(root) || owners.has(root)) invalid();
        owners.set(root, binding);
      }
    }
    return owners;
  } catch {
    invalid();
  }
}

function bindingWorkspace(db, workspace) {
  const owner = cwdForDb(db);
  if (!workspace && !owner) fail(400, 'DOCUMENT_INVALID', 'Choose the workspace containing these sources.');
  const base = realpathSync.native(workspace || owner);
  if (owner && realpathSync.native(owner) !== base)
    fail(409, 'DOCUMENT_WORKSPACE_MISMATCH', 'Use the workspace that owns this database.');
  return base;
}

function directoryCatalog(db, owners) {
  const groups = new Map();
  for (const {sourceId} of sourceCatalog(db).roots) {
    const match = /^directory:([a-f0-9]{64})\/(.+)$/u.exec(sourceId);
    if (!match) continue;
    const [, sourceRoot, path] = match;
    const binding = owners.get(sourceRoot);
    if (binding && binding.sourceRoot !== sourceRoot)
      fail(409, 'DOCUMENT_BINDING_CONFLICT', 'A bound directory also has independent sources.');
    if (!groups.has(sourceRoot)) groups.set(sourceRoot, {
      sourceRoot, activeRoot: binding?.roots.at(-1) || sourceRoot, documentCount: 0, examples: [],
    });
    const group = groups.get(sourceRoot);
    group.documentCount++;
    if (group.examples.length < 3) group.examples.push(path);
  }
  return groups;
}

/** Old absolute paths need not exist. The digest also works across hosts. */
export function listEvidenceDirectories(db, {workspace} = {}) {
  const owners = directoryBindings(bindingWorkspace(db, workspace));
  return [...directoryCatalog(db, owners).values()];
}

function previousDirectoryId(from) {
  if (rootDigest(from)) return from;
  if (typeof from !== 'string' || !isAbsolute(from) || /[\x00-\x1f]/.test(from))
    fail(400, 'DOCUMENT_INVALID', 'Supply the previous absolute directory or its source root digest.');
  return digest(resolve(from));
}

function importBinding(db, workspace, root) {
  const targetRoot = digest(root);
  // The optional workspace restricts the file scan. When the database has
  // an owner, its bindings remain authoritative even for direct SDK imports.
  const owners = directoryBindings(cwdForDb(db) || workspace);
  const binding = owners.get(targetRoot);
  if (!binding) return {sourceRoot:targetRoot};
  if (binding.roots.at(-1) !== targetRoot)
    fail(409, 'DOCUMENT_DIRECTORY_REBOUND', 'This source directory moved. Use its current location or explicitly rebind it.');
  if (!directoryCatalog(db, owners).has(binding.sourceRoot))
    fail(409, 'DOCUMENT_BINDING_CONFLICT', 'The bound source is missing from this database. Check the workspace copy.');
  return binding;
}

function directoryPlan(db,{dir,workspace,limit=32,maxFileBytes=SOURCE_BYTES,maxDepth=3},target) {
  if(!Number.isSafeInteger(limit)||limit<1||limit>64)fail(400,'DOCUMENT_INVALID','The import limit must be 1–64 files.');
  if(!Number.isSafeInteger(maxFileBytes)||maxFileBytes<1024||maxFileBytes>SOURCE_BYTES)fail(400,'DOCUMENT_INVALID','The per-file byte limit is out of range.');
  if(!Number.isSafeInteger(maxDepth)||maxDepth<0||maxDepth>3)fail(400,'DOCUMENT_INVALID','The directory depth must be 0–3.');
  const {root,directory}=target || directoryRoot(dir,workspace);
  const binding=target?.binding || importBinding(db,workspace,root);
  const prefix='directory:'+binding.sourceRoot+'/';
  const found=[],skipped=[];
  let scanned=0,truncated=false;
  const walk=(folder,depth)=>{
    const entries=[];
    let handle;
    try {
      if(!lstatSync(folder).isDirectory()||!inside(root,realpathSync.native(folder))) {
        skipped.push({path:relativeLabel(root,folder),reason:'link'});
        return;
      }
      handle=opendirSync(folder);
      for(let entry;(entry=handle.readSync());) {
        if(scanned===IMPORT_SCAN_LIMIT){truncated=true;break;}
        scanned++;
        entries.push(entry);
      }
    }catch{skipped.push({path:relativeLabel(root,folder),reason:'unreadable'});return;}
    finally{handle?.closeSync();}
    for(const entry of entries.sort((a,b)=>a.name.localeCompare(b.name,'en'))) {
      const full=join(folder,entry.name),path=relativeLabel(root,full);
      if(entry.isDirectory()){
        if(depth>=maxDepth||skipDirectory(entry.name))skipped.push({path,reason:'directory'});
        else if(scanned<IMPORT_SCAN_LIMIT)walk(full,depth+1);
        else truncated=true;
      } else if(!entry.isFile())skipped.push({path,reason:'link'});
      else if(!IMPORT_EXTENSIONS.has(extname(entry.name).toLowerCase()))skipped.push({path,reason:'extension'});
      else found.push({full,path});
    }
  };
  walk(root,0);
  const files=[];
  for(const {full,path} of found.slice(0,limit)) {
    const visibleId=prefix+path;
    const sourceId=sourceIdOk(visibleId)?visibleId:prefix+digest(path)+'/'+path.split('/').at(-1).slice(-160);
    if(!sourceIdOk(sourceId)||!sanitizeForWrite(sourceId).ok){skipped.push({path,reason:'dirty'});continue;}
    let reading;
    try{reading=readDirectoryFile(root,full,maxFileBytes);}
    catch{reading={reason:'unreadable'};}
    if(reading.reason){skipped.push({path,reason:reading.reason});continue;}
    const {content}=reading;
    const contentHash='sha256:'+digest(content);
    const existing=evidenceDocuments(db,{sourceId,limit:1})[0];
    const action=!existing?'add':existing.contentHash===contentHash?'unchanged':'update';
    files.push({path,sourceId,content,contentHash,existing,action});
  }
  for(const {path} of found.slice(limit))skipped.push({path,reason:'limit'});
  if(truncated)skipped.push({path:'.',reason:'scan-limit'});
  const fingerprint=[workspace?resolve(workspace):null,root,limit,maxFileBytes,maxDepth,scanned,skipped,
    files.map(({path,sourceId,contentHash,existing,action})=>[path,sourceId,contentHash,existing,action])];
  // Preserve existing previews for untouched roots. Moving away and back
  // invalidates the old confirmation even if all file contents still match.
  if(binding.previewId)fingerprint.push(binding.previewId);
  const previewId=digest(JSON.stringify(fingerprint));
  return {root,directory,scanned,limit,files,skipped,previewId};
}

function directoryPreview({directory,scanned,limit,files,skipped,previewId}) {
  return {ok:true,directory,scanned,limit,previewId,files:files.map(({path,sourceId,action})=>({path,sourceId,action})),skipped,
    counts:{added:files.filter(row=>row.action==='add').length,updated:files.filter(row=>row.action==='update').length,
      unchanged:files.filter(row=>row.action==='unchanged').length,skipped:skipped.length}};
}

export function previewEvidenceDirectory(db,options={}) {
  return directoryPreview(directoryPlan(db,options));
}

function rebindPlan(db, {workspace, from, dir}) {
  const base = bindingWorkspace(db, workspace);
  const owners = directoryBindings(base);
  const groups = directoryCatalog(db, owners);
  const previousRoot = previousDirectoryId(from);
  const prior = owners.get(previousRoot);
  const sourceRoot = prior?.sourceRoot || previousRoot;
  const group = groups.get(sourceRoot);
  if (!group) fail(404, 'DOCUMENT_DIRECTORY_SOURCE_NOT_FOUND', 'Choose an existing directory source from this workspace.');
  const target = directoryRoot(dir, base);
  const targetRoot = digest(target.root);
  if (targetRoot !== sourceRoot && (groups.has(targetRoot) || (owners.has(targetRoot) && owners.get(targetRoot) !== prior)))
    fail(409, 'DOCUMENT_BINDING_CONFLICT', 'The destination already belongs to a different directory source.');
  // Use the same bounded scan and revision checks as a subsequent panel
  // import. This shows adds and changes without applying any of them.
  const preview = directoryPreview(directoryPlan(db, {workspace:base}, {...target, binding:prior || {sourceRoot}}));
  const previewId = digest(JSON.stringify(['rebind', group, targetRoot, preview.previewId]));
  return {
    base, owners, prior,
    result: {...preview, ...group, targetRoot, alreadyBound:group.activeRoot === targetRoot, previewId},
  };
}

export function previewEvidenceRebind(db, options = {}) {
  return rebindPlan(db, options).result;
}

/** Call under the same workspace lock as directory import. Only the binding
 * file changes. The last root is active; prior roots stay reserved so a later
 * import from an old location cannot silently overwrite the moved originals. */
export function rebindEvidenceDirectory(db, options = {}) {
  if (!rootDigest(options.previewId))
    fail(400, 'DOCUMENT_DIRECTORY_PREVIEW_REQUIRED', 'Preview this directory binding before confirming it.');
  const {base, owners, prior, result} = rebindPlan(db, options);
  const {alreadyBound, sourceRoot, targetRoot, previewId} = result;
  if (options.previewId !== previewId && !(alreadyBound && prior?.previewId === options.previewId))
    fail(409, 'DOCUMENT_DIRECTORY_CHANGED', 'The directory or binding changed. Preview it again.');
  if (alreadyBound) return {...result, applied:false};
  const roots = (prior?.roots || [sourceRoot]).filter(root => root !== targetRoot);
  roots.push(targetRoot);
  const bindings = [...new Set(owners.values())].filter(binding => binding !== prior);
  bindings.push({sourceRoot, roots, previewId});
  atomicWriteFile(bindingsPath(base), JSON.stringify({version:1, bindings}, null, 2) + '\n', {mode:0o600});
  return {...result, activeRoot:targetRoot, applied:true};
}

/** Uses the exact bytes checked by the preview. Existing unqualified source IDs stay independent. */
export function importEvidenceDirectory(db,options={}) {
  const {root,directory,scanned,limit,files,skipped,previewId}=directoryPlan(db,options);
  if(options.previewId!==undefined&&options.previewId!==previewId)
    fail(409,'DOCUMENT_DIRECTORY_CHANGED','The files or document revisions changed. Preview the directory again.');
  const added=[],updated=[],unchanged=[];
  for(const {path,sourceId,content,existing,action} of files) {
    if(action==='unchanged'){unchanged.push(sourceId);continue;}
    let saved;
    try{saved=saveEvidenceDocument(db,{sourceId,content,...(existing?{documentId:existing.documentId,expectedRevision:existing.revision}:{})});}
    catch(error){skipped.push({path,reason:error.code==='DOCUMENT_REVISION_CHANGED'?'conflict':(error.code||'failed')});continue;}
    if(saved.reused){unchanged.push(sourceId);continue;}
    if(existing) {
      const entry={path,sourceId,revision:saved.document.revision,affectedFactIds:[],affectedLinks:0,moreLinks:false};
      try {
        const status=documentEvidenceStatus(db,{sourceId,limit:EVIDENCE_PAGE_SIZE});
        Object.assign(entry,{affectedFactIds:status.reviewFactIds,affectedLinks:status.needsReview,moreLinks:status.nextEvidenceAfter!==null});
      }catch{entry.reviewUnavailable=true;}
      updated.push(entry);
    } else added.push({path,sourceId,documentId:saved.document.document_id});
  }
  return {ok:true,...(!options.workspace?{root}:{}),directory,scanned,limit,added,updated,unchanged,skipped,
    counts:{added:added.length,updated:updated.length,unchanged:unchanged.length,skipped:skipped.length}};
}
