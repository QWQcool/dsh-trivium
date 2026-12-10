/** Resolve file-local references before the single graph import transaction. */
import { NODE_TYPES, EDGE_LABELS, REVISION_EDGES, nowIso } from './schema.js';
import { BUSINESS_NODE_TYPES } from './sidecar.js';
import { validateRevisionStructure } from './revision-graph.js';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { zeroVectorFor } from './database-dimensions.js';
import { sanitizeForWrite } from './hygiene.js';
import { citationHashes, documentReviewBasis, factHash } from './document-evidence.js';

const hash = value => createHash('sha256').update(value).digest('hex');
function requireMatch(ok, message) {
  if (!ok) throw Object.assign(new Error(message), {code:'GRAPH_REFERENCE_CONFLICT'});
}

function referenceConflict(message) {
  return {ok:false, status:409, code:'GRAPH_REFERENCE_CONFLICT', message,
    conflicts:[{code:'reference-conflict',message}]};
}

function portableKey(payload) {
  const {proposedSupersedes, rejectedSupersedes, ...identity} = payload;
  return factHash(identity);
}

function mapProposals(db, rows, idMap, payloads, cited) {
  for (const row of rows) {
    const live = db.getPayload(row.dest);
    for (const field of ['proposedSupersedes', 'rejectedSupersedes']) {
      const targets = row.payload[field];
      if (targets === undefined) continue;
      requireMatch(row.payload.type === 'decision' && Array.isArray(targets), 'Invalid replacement targets');
      const mapped = targets.map(id => {
        const dest = idMap.get(id);
        requireMatch(Number.isSafeInteger(id) && dest && dest !== row.dest && payloads.get(id)?.type === 'decision',
          'Cannot identify replacement target #' + id);
        return dest;
      });
      if (field === 'proposedSupersedes') {
        requireMatch(!live?.[field]?.length || isDeepStrictEqual(live[field], mapped),
          'Resolve the existing replacement proposal before importing');
      }
      row.payload[field] = mapped;
    }
    // An ordinary merge can change the cited text, timestamps and tombstones.
    // Only reuse a destination when the mapped citation still describes it.
    if (live && cited.has(row.oldId)) {
      requireMatch(isDeepStrictEqual(live,row.payload), 'Existing cited fact differs at #' + row.oldId);
    }
    if (row.payload.rejectedSupersedes && live?.rejectedSupersedes?.length) {
      row.payload.rejectedSupersedes = [...new Set([...live.rejectedSupersedes, ...row.payload.rejectedSupersedes])];
    }
    // An omitted field survives mergePayload. Check both directions, including
    // a refusal imported over an open local proposal and the reverse replay.
    const proposed = row.payload.proposedSupersedes ?? live?.proposedSupersedes ?? [];
    const rejected = new Set(row.payload.rejectedSupersedes ?? live?.rejectedSupersedes ?? []);
    requireMatch(!proposed.some(id => rejected.has(id)),
      'Replacement is both proposed and rejected at #' + row.oldId);
  }
}

// TDB 0.9.5 graph exports contain v2 document roots, blocks and contains edges.
// Preserve revisions and byte offsets. Allocate new IDs in the graph transaction
// so a failed import cannot leave a source without its facts, or vice versa.
function planDocuments(db, payloads, edges, idMap, firstId, originalFacts) {
  const roots = [], links = [], blocks = new Set(), ops = [];
  for (const [id, p] of payloads) {
    if (p?.type === 'trivium-document-evidence') links.push([id,p]);
    if (!p?._tdb_document) continue;
    if (p.data?.type === 'trivium-document-source') roots.push([id,p]);
    else blocks.add(id);
  }
  const summary = {documents:roots.length, citations:links.length};
  if (!roots.length && !links.length && !blocks.size) return {ops,summary};
  const sourceNames = new Set(), existing = new Map(), citations = new Map(), mapped = new Map();
  const edgeMap = new Map(edges.map(e => [[e.from,e.label,e.to].join('/'),e]));
  const citationEdges = new Map();
  for (const e of edges) {
    if (e.label !== 'trivium.evidence.fact' && e.label !== 'trivium.evidence.document') continue;
    requireMatch(payloads.get(e.from)?.type === 'trivium-document-evidence', 'Orphan citation edge');
    citationEdges.set(e.from, (citationEdges.get(e.from) || 0) + 1);
  }
  const edge = (from,label,to) => edgeMap.get([from,label,to].join('/'));
  for (const id of db.allNodeIds()) {
    const p = db.getPayload(id);
    if (p?.data?.type === 'trivium-document-source') {
      existing.set(p.data.sourceId, existing.has(p.data.sourceId) ? null : {id,p});
    }
    if (p?.type === 'trivium-document-evidence') {
      citations.set(p.uri, citations.has(p.uri) ? null : {id,p});
    }
  }
  let next = firstId;
  function insert(id,payload) {
    ops.push({type:'insertWithId',id,vector:zeroVectorFor(db),payload});
  }
  for (const [old,p] of roots) {
    const doc = p._tdb_document, prior = existing.get(doc.source_id);
    requireMatch(prior !== null, 'Ambiguous destination source ' + doc.source_id);
    requireMatch(doc.schema_version === 2 && String(old) === doc.document_id && Array.isArray(doc.blocks)
      && p.data.sourceId === doc.source_id && typeof doc.content === 'string'
      && sanitizeForWrite(doc.content).ok && sanitizeForWrite(doc.source_id).ok
      && doc.content_hash === 'sha256:' + hash(doc.content), 'Invalid document ' + doc.source_id);
    const id = prior?.id ?? next++;
    requireMatch(!sourceNames.has(doc.source_id), 'Duplicate source ' + doc.source_id);
    sourceNames.add(doc.source_id);
    mapped.set(old,id);
    const bytes = Buffer.from(doc.content);
    const remapped = doc.blocks.map((block,position) => {
      const oldBlock = Number(block.node_id), fragment = payloads.get(oldBlock);
      const contains = edge(old,'tdb.document.contains',oldBlock);
      const info = fragment?._tdb_document;
      requireMatch(blocks.delete(oldBlock) && contains?.metadata && info?.document_id === String(old)
        && info.revision === doc.revision && info.key === block.key && !block.parent
        && info.start_byte === block.start_byte && info.end_byte === block.end_byte
        && block.start_byte >= 0 && block.end_byte <= bytes.length && block.start_byte < block.end_byte
        && fragment.text === bytes.subarray(block.start_byte,block.end_byte).toString(),
        'Incomplete document block ' + oldBlock);
      const dest = prior ? Number(prior.p._tdb_document.blocks[position]?.node_id) : next++;
      const payload = {...fragment,_tdb_document:{...info,document_id:String(id)}};
      if (prior) {
        requireMatch(Number.isSafeInteger(dest) && db.getEdge(id,dest,'tdb.document.contains')
          && isDeepStrictEqual(db.getPayload(dest),payload),'Existing document differs: ' + doc.source_id);
      } else {
        insert(dest,payload);
        ops.push({type:'link',src:id,dst:dest,label:contains.label,weight:1,
          metadata:{...contains.metadata,document_id:String(id),position,revision:doc.revision,key:block.key}});
      }
      return {...block,node_id:String(dest)};
    });
    const payload = {...p,_tdb_document:{...doc,document_id:String(id),blocks:remapped}};
    if (prior) requireMatch(isDeepStrictEqual(prior.p,payload),'Existing source revision differs: ' + doc.source_id);
    else {
      insert(id,payload);
    }
  }
  requireMatch(!blocks.size,'Orphan document blocks');
  for (const [old,p] of links) {
    const document = Number(p.reference?.document_id), dest = mapped.get(document);
    const factId = idMap.get(p.factId), doc = payloads.get(document)?._tdb_document;
    requireMatch(dest && factId && BUSINESS_NODE_TYPES.includes(payloads.get(p.factId)?.type)
      && doc.source_id === p.sourceId && citationEdges.get(old) === 2
      && edge(old,'trivium.evidence.fact',p.factId) && edge(old,'trivium.evidence.document',document),
      'Unresolved document citation #' + old);
    const reference = {document_id:String(dest),revision:p.reference.revision,
      start_byte:p.reference.start_byte,end_byte:p.reference.end_byte};
    if (reference.revision === doc.revision) {
      requireMatch(Buffer.from(doc.content).subarray(reference.start_byte,reference.end_byte).toString() === p.quote,
        'Citation text changed #' + old);
    }
    // Proposal targets use local IDs. Translate only fingerprints that describe
    // this exact source state, leaving unrelated historical decisions stale.
    const before = originalFacts.get(p.factId) || [];
    const after = before.length ? citationHashes(payloads.get(p.factId)) : [];
    const fingerprint = after[before.indexOf(p.factHash)] ?? p.factHash;
    const uri = 'trivium:evidence:' + hash(JSON.stringify([factId,fingerprint,reference]));
    const payload = {...p,uri,factId,reference,factHash:fingerprint};
    const last = p.reviewHistory?.at(-1);
    if (last) {
      for (const status of ['fact_changed','source_changed']) {
        const index = before.findIndex(hash => documentReviewBasis(hash,doc.revision,status) === last.basis);
        if (index < 0) continue;
        const basis = documentReviewBasis(after[index],doc.revision,status);
        payload.reviewHistory = [...p.reviewHistory.slice(0,-1),{...last,basis}];
      }
    }
    if (citations.has(uri)) {
      const prior = citations.get(uri);
      requireMatch(prior && isDeepStrictEqual(prior.p,payload),'Conflicting citation history #' + old);
      const outgoing = db.get(prior.id)?.edges || [];
      const associations = outgoing.filter(e => e.label === 'trivium.evidence.fact' || e.label === 'trivium.evidence.document');
      requireMatch(associations.length === 2 && db.getEdge(prior.id,factId,'trivium.evidence.fact')
        && db.getEdge(prior.id,dest,'trivium.evidence.document'), 'Broken destination citation #' + old);
      citations.set(uri,null);
      continue;
    }
    citations.set(uri,null);
    const id = next++;
    insert(id,payload);
    ops.push({type:'link',src:id,dst:factId,label:'trivium.evidence.fact',weight:1},
      {type:'link',src:id,dst:dest,label:'trivium.evidence.document',weight:1});
  }
  return {summary,ops:[...ops.filter(op => op.type === 'insertWithId'), ...ops.filter(op => op.type === 'link')]};
}

/**
 * Plan an import without writing anything: identity mapping (URI first), the
 * pre-allocation of ids, the whole-graph structural pass and the final pass
 * against the live chain. `importGraph` runs exactly this plan and then commits
 * it in one transaction, so a dry run and a real import cannot disagree.
 */
export function planGraphTransfer(db, graph, { reconcileSnapshot = false } = {}, operations) {
  const {workspaceId, findMergeTarget, successorOf, isRevisionLinked, mergePayload, edgeTarget, hasEdge} = operations;
  const body = graph?.graph && Array.isArray(graph.graph.nodes) ? graph.graph : graph;
  const nodes = Array.isArray(body?.nodes) ? body.nodes : null;
  if (!nodes) return { ok: false, message: "不是本插件导出的 JSON" };
  const edges = Array.isArray(body.edges) ? body.edges : [];
  const version = Number(body.version) || 1;

  const payloadByOldId = new Map();
  const duplicateIds = [];
  for (const row of nodes) {
    const oldId = Number(row?.id);
    if (!Number.isFinite(oldId)) continue;
    if (payloadByOldId.has(oldId)) {
      duplicateIds.push(oldId);
      continue;
    }
    payloadByOldId.set(oldId, row?.payload && typeof row.payload === "object" ? { ...row.payload } : null);
  }
  if (duplicateIds.length) {
    return {
      ok: false,
      status: 400,
      code: "DUPLICATE_ID",
      message: "导入文件包含重复的节点 id，未写入任何内容。",
      conflicts: duplicateIds.map((id) => ({ code: "duplicate-id", id })),
    };
  }

  const revisionEdges = edges
    .filter((e) => REVISION_EDGES.includes(String(e.label || "")))
    .map((e) => ({ from: Number(e.from), to: Number(e.to), metadata: e.metadata || null }));

  if (revisionEdges.length) {
    // Pure structural pass over the imported graph, before any write.
    const structure = validateRevisionStructure({
      edges: revisionEdges,
      payloadOf: (id) => payloadByOldId.get(Number(id)) || null,
    });
    if (!structure.ok) {
      return {
        ok: false,
        status: 409,
        code: "REVISION_LINKED",
        message: "导入的版本关系未通过校验，未写入任何内容。",
        conflicts: structure.conflicts,
      };
    }
  }

  // One stable URI may appear only once in a file: two nodes claiming the same
  // identity cannot be planned one-to-one.
  const uriOwner = new Map();
  for (const [oldId, payload] of payloadByOldId) {
    const uri = String(payload?.uri || "").trim();
    if (!uri) continue;
    if (uriOwner.has(uri)) {
      return {
        ok: false,
        status: 409,
        code: "DUPLICATE_URI",
        message: "导入文件里同一个 URI 对应了多个节点，未写入任何内容。",
        conflicts: [{ code: "duplicate-uri", uri }],
      };
    }
    uriOwner.set(uri, oldId);
  }

  const versionNodeIds = new Set();
  for (const edge of revisionEdges) {
    versionNodeIds.add(Number(edge.from));
    versionNodeIds.add(Number(edge.to));
  }

  const root = workspaceId(db);
  const usedIds = new Set((db.allNodeIds?.() || []).map(Number).filter(Number.isFinite));
  // A legacy text match is unsafe when another row will act on its identity.
  const referenced = new Set();
  const cited = new Set();
  const originalFacts = new Map();
  for (const [id, p] of payloadByOldId) {
    if (p?.type === 'trivium-document-evidence') {
      cited.add(p.factId);
      referenced.add(p.factId);
    }
    for (const field of ['proposedSupersedes','rejectedSupersedes']) {
      if (!Array.isArray(p?.[field])) continue;
      originalFacts.set(id,citationHashes(p));
      referenced.add(id);
      for (const target of p[field]) referenced.add(Number(target));
    }
  }
  // Reserve all exact identities before considering a text fallback. File
  // ordering must never let a similar row steal a citation or a proposal.
  const legacyKeys = new Map();
  for (const [id,p] of payloadByOldId) {
    if (!p?.uri && NODE_TYPES.includes(p?.type) && p.type !== 'workspace') legacyKeys.set(id,portableKey(p));
  }
  const wanted = new Set(legacyKeys.values());
  const byUri = new Map(), legacy = new Map(), protectedIds = new Set();
  for (const id of usedIds) {
    const p = db.getPayload ? db.getPayload(id) : db.get(id)?.payload;
    if (p?.uri) byUri.set(p.uri, byUri.has(p.uri) ? null : id);
    if (!p?.uri && wanted.size && NODE_TYPES.includes(p?.type)) {
      const key = portableKey(p);
      if (wanted.has(key)) legacy.set(key, legacy.has(key) ? null : id);
    }
    if (p?.type === 'trivium-document-evidence') protectedIds.add(p.factId);
    for (const targets of [p?.proposedSupersedes,p?.rejectedSupersedes]) {
      if (!Array.isArray(targets)) continue;
      protectedIds.add(id);
      for (const target of targets) protectedIds.add(Number(target));
    }
  }
  const reserved = new Set(legacy.values()), claimed = new Set();
  const idMap = new Map();
  const creates = [];
  const merges = [];
  for (const [oldId, payload] of payloadByOldId) {
    if (!payload) continue;
    const type = String(payload.type || "");
    if (type === "workspace") {
      if (root != null) idMap.set(oldId, root);
      continue;
    }
    if (!NODE_TYPES.includes(type)) continue;
    const uri = String(payload.uri || "").trim();
    let dest = null;
    if (uri) {
      /*
       * A stable URI is the only identity. Text similarity must never merge two
       * version nodes: that is what turned `new --supersedes--> old` into a
       * self loop when one body contained the other (REVIEW P1-3).
       */
      dest = byUri.get(uri);
      if (dest === null || (dest !== undefined && db.get(dest)?.payload?.type !== type))
        return referenceConflict('Ambiguous or incompatible destination URI: ' + uri);
    } else if (versionNodeIds.has(oldId)) {
      return {
        ok: false,
        status: 409,
        code: "REVISION_LINKED",
        message: "版本链上的节点缺少稳定 URI，无法确定身份，未写入任何内容。",
        conflicts: [{ code: "ambiguous-identity", id: oldId }],
      };
    } else {
      dest = legacy.get(legacyKeys.get(oldId));
      if (dest === null) return referenceConflict('Ambiguous legacy reference #' + oldId);
      if (dest == null && !referenced.has(oldId)) {
        const excluded = (p,id) => Boolean(p?.uri) || reserved.has(id) || protectedIds.has(id);
        dest = findMergeTarget(db, payload, {excludeFact:excluded});
        if (dest != null && findMergeTarget(db, payload, {
          excludeFact:(p,id) => id === dest || excluded(p,id),
        }) != null) return referenceConflict('Ambiguous text match #' + oldId);
      }
    }
    if (dest != null) {
      if (claimed.has(dest)) return referenceConflict('Multiple source facts map to #' + dest);
      claimed.add(dest);
      idMap.set(oldId, Number(dest));
      merges.push({ oldId, payload, dest: Number(dest) });
    } else {
      creates.push({ oldId, payload, preservePayload: referenced.has(oldId) });
    }
  }

  // Pre-allocate ids so nodes and edges can be committed in one transaction.
  let nextId = 1;
  for (const id of usedIds) nextId = Math.max(nextId, id + 1);
  for (const row of creates) {
    while (usedIds.has(nextId)) nextId += 1;
    if (!Number.isSafeInteger(nextId)) {
      return { ok: false, status: 400, code: "ID_RANGE", message: "无法分配安全整数 id，未写入任何内容。" };
    }
    row.dest = nextId;
    usedIds.add(nextId);
    idMap.set(row.oldId, nextId);
    nextId += 1;
  }

  let documents;
  try {
    mapProposals(db, [...creates, ...merges], idMap, payloadByOldId, cited);
    documents = planDocuments(db, payloadByOldId, edges, idMap, nextId, originalFacts);
  } catch (error) {
    return referenceConflict(error.message);
  }
  const mappedRevision = [];
  for (const edge of revisionEdges) {
    const from = idMap.get(Number(edge.from));
    const to = idMap.get(Number(edge.to));
    if (from == null || to == null) {
      return {
        ok: false,
        status: 409,
        code: "REVISION_LINKED",
        message: "导入的版本关系引用了文件里不存在的节点，未写入任何内容。",
        conflicts: [{ code: "unmapped", id: Number(edge.from) }],
      };
    }
    mappedRevision.push({ from: Number(from), to: Number(to), metadata: edge.metadata });
  }

  const conflicts = [];
  for (const row of merges) {
    const live = db.get(row.dest)?.payload || {};
    if (String(row.payload.text || "").trim() === String(live.text || "").trim()) continue;
    if (isRevisionLinked(db, row.dest)) conflicts.push({ code: "chain-body", id: row.dest });
  }
  for (const edge of mappedRevision) {
    const existing = successorOf(db, edge.to);
    if (existing != null && Number(existing) !== edge.from) {
      conflicts.push({ code: "already-superseded", id: edge.to });
    }
  }
  if (conflicts.length) {
    return {
      ok: false,
      status: 409,
      code: "REVISION_LINKED",
      message: "导入内容与现有的决策替代链冲突，未写入。",
      conflicts,
    };
  }

  /*
   * Validate the graph the import would leave behind — live edges plus the
   * mapped ones — not just the file. This catches a mapping that collapses two
   * identities into one, or closes a cycle against existing history.
   */
  const plannedPayloadByDest = new Map();
  for (const [oldId, payload] of payloadByOldId) {
    const dest = idMap.get(oldId);
    if (dest != null && payload) plannedPayloadByDest.set(Number(dest), payload);
  }
  // Validate the exact payloads to be committed, including snapshot removals.
  // JSON imports merge; Git JSONL additionally archives omitted business nodes.
  for (const row of merges) {
    const live = db.get(row.dest)?.payload || {};
    // Preserve the fact fingerprint on identical reimports, including citations.
    if (isDeepStrictEqual(live, row.payload)) continue;
    plannedPayloadByDest.set(row.dest, {
      ...mergePayload(live, { ...row.payload, until: row.payload.until ?? "" }),
      // Imports restore the explicit snapshot state; ordinary extraction merges
      // keep mergePayload's conservative treatment of local archived records.
      status: row.payload.status || live.status || "active",
    });
  }
  const archivedIds = [];
  if (reconcileSnapshot) {
    const present = new Set(idMap.values());
    for (const id of db.allNodeIds?.() || []) {
      const payload = db.get(Number(id))?.payload || {};
      if (present.has(Number(id)) || !BUSINESS_NODE_TYPES.includes(payload.type) || payload.status === "archived") continue;
      plannedPayloadByDest.set(Number(id), { ...payload, status: "archived", updatedAt: nowIso() });
      archivedIds.push(Number(id));
    }
  }
  const finalPayloadOf = (id) => plannedPayloadByDest.get(Number(id)) || db.get(Number(id))?.payload || null;
  const finalRevisionEdges = [];
  for (const id of db.allNodeIds?.() || []) {
    for (const e of db.get(id)?.edges || []) {
      if (String(e.label) === EDGE_LABELS.supersedes) {
        finalRevisionEdges.push({ from: Number(id), to: edgeTarget(e) });
      }
    }
  }
  for (const edge of mappedRevision) finalRevisionEdges.push({ from: edge.from, to: edge.to });
  const importedIds = new Set(idMap.values());
  for (const {from,to} of finalRevisionEdges) {
    if (!importedIds.has(from)) continue;
    const p = finalPayloadOf(from);
    if (p?.proposedSupersedes?.includes(to) || p?.rejectedSupersedes?.includes(to)) {
      return referenceConflict('Confirmed replacement conflicts with proposal history at #' + from);
    }
  }
  const finalStructure = validateRevisionStructure({ edges: finalRevisionEdges, payloadOf: finalPayloadOf });
  if (!finalStructure.ok) {
    return {
      ok: false,
      status: 409,
      code: "REVISION_LINKED",
      message: "映射到本地节点后版本链不成立，未写入任何内容。",
      conflicts: finalStructure.conflicts,
    };
  }

  /*
   * Counts only: no write. The executor recomputes them while building its
   * operations; the preview needs the same numbers without touching the db.
   */
  let plannedBusiness = 0;
  for (const e of edges) {
    const label = e.label || EDGE_LABELS.about;
    if (REVISION_EDGES.includes(String(label))) continue;
    const from = idMap.get(Number(e.from));
    const to = idMap.get(Number(e.to));
    if (from == null || to == null || from === to) continue;
    if (hasEdge(db, from, to, label)) continue;
    plannedBusiness += 1;
  }
  let plannedRevision = 0;
  const plannedPairs = new Set();
  for (const edge of mappedRevision) {
    const pair = edge.from + "\u0000" + edge.to;
    if (plannedPairs.has(pair)) continue;
    plannedPairs.add(pair);
    if (hasEdge(db, edge.from, edge.to, EDGE_LABELS.supersedes)) continue;
    plannedRevision += 1;
  }

  const describe = (payload) => ({
    type: String(payload?.type || ""),
    name: String(payload?.name || "").slice(0, 120),
    uri: String(payload?.uri || ""),
  });

  return {
    ok: true,
    version,
    summary: {
      created: creates.map((row) => ({ oldId: row.oldId, id: row.dest, ...describe(row.payload) })),
      updated: merges.map((row) => {
        const live = db.get(row.dest)?.payload || {};
        return {
          id: row.dest,
          oldId: row.oldId,
          ...describe(plannedPayloadByDest.get(row.dest) || row.payload),
          bodyChanged: String(live.text || "").trim() !== String(row.payload.text || "").trim(),
        };
      }),
      archived: archivedIds.map((id) => ({ id, ...describe(db.get(id)?.payload || {}) })),
      relations: { business: plannedBusiness, revision: plannedRevision },
      ...documents.summary,
      nodes: idMap.size,
    },
    plan: { version, edges, root, idMap, creates, merges, archivedIds, plannedPayloadByDest, mappedRevision, documents },
  };
}
