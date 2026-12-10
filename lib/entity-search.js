/** Explicit, read-only entity search. Not used by automatic recall. */
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { BUSINESS_EDGES, EDGE_LABELS, DIM } from "./schema.js";
import { databaseDimension } from "./database-dimensions.js";
import { currentHeadOf, makePayloadTextScorer } from "./store.js";
import { isStalePayload, resolveUntilAt } from "./until.js";
import { payloadLooksDirty } from "./hygiene.js";
import { embedText, embeddingEnabled, embeddingRevision, normalizeVector } from "./embed.js";
import { rankEntityFacts, currentFactAmbiguities, buildMemoryPack } from './memory-pack.js';
import { entityNameGeneration, readDerived, writeDerived } from './derived-cache.js';
import { entityAliasLine, normalizeEntityName as normalizeName, queryMentionsEntityName } from './entity-alias.js';
import { makeBilingualBodyScorer } from './query-terms.js';
import { documentReviews } from './document-evidence.js';

export const ENTITY_SEARCH_LIMITS = Object.freeze({ nodes: 1000, edges: 10000, payloadBytes: 512 * 1024,
  nameRows: 50000, nameBytes: 8 * 1024 * 1024, nameLabels: 200000, snapshotNameMs: 500,
  responseBytes: 512 * 1024, cpuMs: 150, totalMs: 15000, queryBytes: 4096, limit: 20 });
const TYPES = new Set(["entity", "preference", "decision", "experience"]);
const SUPERSEDES = EDGE_LABELS.supersedes;
const MAX_ENTITY_NAME = 160;
const MAX_NAME_CHOICES = 8;

export function isScopedFollowup(query) {
  return query.length <= 192 && (/^(?:please\s+)?(?:confirm|repeat|restate|remind me)\b.*\b(?:same|again|after (?:the|that) (?:change|update))\b/i.test(query)
    || /^(?:请)?(?:再说|重述|复述|再确认|确认).*(?:刚才|同一|上次|变更后|原来)/u.test(query));
}

export function scopedPackEvidence(result) {
  if (result.source !== 'live' || !result.memoryPack) return null;
  const ids = result.memoryPack.facts.map(row => Number(row.id)).filter(id => id !== result.entityId);
  return ids.length ? { entityId: result.entityId, fingerprint: result.scope.fingerprint, ids } : null;
}

export function entitySearchError(status, code, message) {
  return Object.assign(new Error(message), { status, code });
}
function invalid(message) { throw entitySearchError(400, "ENTITY_SEARCH_INVALID", message); }

export function validateEntitySearch(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)
      || ![Object.prototype, null].includes(Object.getPrototypeOf(body))) invalid("Expected a JSON object.");
  const allowed = new Set(["entityId", "entityName", "query", "limit", "semantic", "packTokens"]);
  for (const key of Object.keys(body)) if (!allowed.has(key)) invalid("Unknown entity search field: " + key);
  const byName = Object.hasOwn(body, "entityName");
  if (byName) {
    if (Object.hasOwn(body, "entityId")) invalid("Choose either entityId or entityName.");
    if (typeof body.entityName !== "string" || body.entityName.length > MAX_ENTITY_NAME || !normalizeName(body.entityName)) {
      invalid("entityName must be non-empty text of at most 160 characters.");
    }
  } else if (!Number.isSafeInteger(body.entityId) || body.entityId <= 0) invalid("entityId must be a positive safe integer.");
  if (typeof body.query !== "string" || !body.query.trim() || Buffer.byteLength(body.query, "utf8") > ENTITY_SEARCH_LIMITS.queryBytes) invalid("query must be non-empty text of at most 4096 UTF-8 bytes.");
  const limit = body.limit === undefined ? 5 : body.limit;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > ENTITY_SEARCH_LIMITS.limit) invalid("limit must be 1..20 per channel.");
  if (Object.hasOwn(body, "semantic") && typeof body.semantic !== "boolean") invalid("semantic must be boolean.");
  if (body.packTokens !== undefined && (!Number.isSafeInteger(body.packTokens) || body.packTokens < 0 || body.packTokens > 2000)) invalid('packTokens must be an integer in 0..2000.');
  return { ...(byName ? { entityName: body.entityName.trim() } : { entityId: body.entityId }), query: body.query.trim(), limit, semantic: body.semantic === true,
    ...(body.packTokens !== undefined ? { packTokens: body.packTokens } : {}) };
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}

function abortError() { return entitySearchError(499, "ENTITY_SEARCH_CANCELLED", "Entity search was cancelled."); }
function configError() { return entitySearchError(409, "ENTITY_SEARCH_EMBEDDING_CHANGED", "Embedding configuration changed; retry explicitly."); }
async function boundedEmbedding(provider, query, { signal, timeoutMs, dimensions }) {
  if (signal?.aborted) throw abortError();
  const controller = new AbortController();
  let timer, abort;
  try {
    const cancelled = new Promise((_resolve, reject) => { abort = () => { controller.abort(); reject(abortError()); }; signal?.addEventListener("abort", abort, { once: true }); });
    const timeout = new Promise(resolve => { timer = setTimeout(() => { controller.abort(); resolve({ status: "timeout", reason: "embedding_deadline", calls: 1 }); }, timeoutMs); });
    try { return await Promise.race([Promise.resolve().then(() => provider(query, { signal: controller.signal, timeoutMs, dimensions })), timeout, cancelled]); }
    catch (error) {
      if (signal?.aborted || String(error?.code || "").startsWith("ENTITY_SEARCH_")) throw error;
      return { status: "failed", reason: "embedding_unavailable", calls: 1 };
    }
  } finally { clearTimeout(timer); signal?.removeEventListener("abort", abort); controller.abort(); }
}

/** One query only; explicit caller opt-in is checked by searchEntity(). */
export async function entityQueryEmbedding(query, { signal, timeoutMs = 15000, expectedRevision = embeddingRevision(), dimensions = DIM } = {}) {
  if (signal?.aborted) throw abortError();
  if (embeddingRevision() !== expectedRevision) throw configError();
  if (!embeddingEnabled()) return { status: "disabled", reason: "embedding_disabled", calls: 0 };
  const controller = new AbortController();
  let timer;
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  try {
    let timedOut = false;
    const timeout = new Promise(resolve => { timer = setTimeout(() => {
      timedOut = true; controller.abort(); resolve(null);
    }, Math.max(1, Math.min(15000, timeoutMs))); });
    const cancelled = new Promise(resolve => controller.signal.addEventListener("abort", () => resolve(null), { once: true }));
    let mismatch;
    const vector = await Promise.race([embedText(query, { query: true, signal: controller.signal, timeoutMs, dimensions,
      onFailure: failure => { mismatch = failure; } }), timeout, cancelled]);
    if (signal?.aborted) throw abortError();
    if (embeddingRevision() !== expectedRevision) throw configError();
    if (timedOut) return { status: "timeout", reason: "embedding_deadline", calls: 1 };
    return vector ? { status: "ran", vector, calls: 1 }
      : { status: "failed", reason: mismatch ? "database_dimension_mismatch" : "embedding_unavailable_or_invalid", calls: 1 };
  } finally { clearTimeout(timer); signal?.removeEventListener("abort", abort); controller.abort(); }
}

function normalise(error) {
  if (String(error?.code || "").startsWith("ENTITY_SEARCH_")) return error;
  if (["TDB_DATABASE_CLOSED", "TDB_SHUTDOWN", "TDB_CONSOLE_SESSION_CLOSED"].includes(error?.code)) return entitySearchError(409, "ENTITY_SEARCH_UNAVAILABLE", "The selected database closed; retry explicitly.");
  if (["TDB_QUERY_BUDGET", "TDB_TRAVERSAL_BUDGET_EXCEEDED", "QueueFull"].includes(error?.code)) return entitySearchError(422, "ENTITY_SEARCH_WORK_LIMIT", "Entity search exceeded its work budget.");
  if (["TDB_QUERY_CANCELLED", "TDB_QUERY_DEADLINE_EXCEEDED"].includes(error?.code)) return entitySearchError(408, "ENTITY_SEARCH_TIMEOUT", "Entity search exceeded its deadline.");
  return entitySearchError(500, "ENTITY_SEARCH_FAILED", "Entity search could not be completed.");
}

const TASK_SCOPE = Symbol('task-change-scope');
const nameIndexes = new WeakMap();

// A snapshot may have a lower native row or allocation ceiling. In that case
// partition the complete type index by ID range, without a full ORDER BY.
function* namePages(db, limit, work, check, budget) {
  const read = (where, count) => {
    check();
    work.nameQueries++;
    return db.tql(`FIND {type: "entity"} ${where} RETURN _.id AS id, _.name AS name, _.aliases AS aliases LIMIT ${count}`);
  };
  let pageSize = 5000;
  try {
    yield read("", limit);
    return;
  } catch (error) {
    if (error?.code !== "TDB_QUERY_BUDGET" && !(error?.code === "QueueFull" && error.details?.resource === "memory_bytes")) throw error;
    if (error.code === "TDB_QUERY_BUDGET" && Number.isSafeInteger(error.details?.budget)) {
      pageSize = Math.min(pageSize, error.details.budget - 1);
      if (pageSize < 1) budget();
    }
  }
  check();
  work.nameQueries++;
  let ids;
  try { ids = db.indexedLookup({ type: "entity" }, limit); }
  catch (error) {
    if (error.code !== "TDB_INVALID_INPUT") throw error;
    // Legacy snapshots can predate the type index. A smaller LIMIT is safe
    // only when it still covers every node, including every possible match.
    work.nameQueries++;
    const count = db.nodeCount();
    if (!Number.isSafeInteger(count) || count < 0 || count >= limit) budget();
    yield read("", count + 1);
    return;
  }
  if (ids.length >= limit || ids.some(id => !Number.isSafeInteger(id) || id <= 0)) budget();
  ids.sort((a, b) => a - b);
  for (let start = 0; start < ids.length; start += pageSize) {
    const end = Math.min(start + pageSize, ids.length);
    const page = read(`WHERE _.id >= ${ids[start]} AND _.id <= ${ids[end - 1]}`, end - start + 1);
    if (page.length !== end - start) budget();
    yield page;
  }
}

// Native equality cannot account for NFKC, case and array aliases together.
// Project identity fields only. Publish a complete index or fail closed, since
// any unread row could turn a unique match into an ambiguous one.
function namedIds(db, name, limits, work, check, budget) {
  const generation = entityNameGeneration(db);
  const cached = nameIndexes.get(generation);
  if (cached) {
    if (cached.rows > limits.nameRows || cached.bytes > limits.nameBytes || cached.labels > limits.nameLabels) budget();
    work.nameIndexHits++;
    return cached.byName.get(name) || [];
  }
  const byName = new Map();
  const beforeRows = work.nameRows, beforeBytes = work.nameBytes, beforeLabels = work.nameLabels;
  const add = (value, id) => {
    const label = normalizeName(value);
    if (!label) return;
    if (++work.nameLabels > limits.nameLabels) budget();
    // One-shot snapshot workers and untracked handles cannot reuse the index.
    if (!generation && label !== name) return;
    const matches = byName.get(label);
    if (!matches) byName.set(label, [id]);
    else if (matches.at(-1) !== id) matches.push(id);
  };
  for (const rows of namePages(db, limits.nameRows - beforeRows + 1, work, check, budget)) {
    work.nameRows += rows.length;
    if (work.nameRows > limits.nameRows) budget();
    for (let i = 0; i < rows.length; i++) {
      if (i % 64 === 0) check();
      const row = rows[i];
      const id = Number(row.id);
      if (!Number.isSafeInteger(id) || id <= 0) budget();
      work.nameBytes += Buffer.byteLength(JSON.stringify(row), "utf8");
      if (work.nameBytes > limits.nameBytes) budget();
      add(row.name, id);
      if (Array.isArray(row.aliases)) for (const alias of row.aliases) add(alias, id);
    }
  }
  check();
  if (generation) nameIndexes.set(generation, { byName, rows: work.nameRows - beforeRows,
    bytes: work.nameBytes - beforeBytes, labels: work.nameLabels - beforeLabels });
  return byName.get(name) || [];
}

/** Reuse entity search's complete, budgeted one-hop scope without ranking or embedding. */
export function captureTaskChangeScope(db, selector, options = {}) {
  const target = typeof selector === 'object' ? selector : { entityId: selector };
  return searchEntity(db, { ...target, query: 'task change scope', limit: 1, semantic: false }, { ...options, cache: false, [TASK_SCOPE]: true });
}

function scopeExpiry(scope, now) {
  let expiresAt = now + 60000;
  for (const payload of scope.payloads.values()) {
    const until = Date.parse(payload?.untilAt || resolveUntilAt(payload?.until, payload?.createdAt || scope.at));
    if (Number.isFinite(until) && until >= now) expiresAt = Math.min(expiresAt, until + 1);
  }
  return expiresAt;
}

/** Options are host-owned dependencies. HTTP callers cannot override budgets. */
export async function searchEntity(db, body, options = {}) {
  const query = validateEntitySearch(body);
  const expectedEmbeddingRevision = embeddingRevision();
  const embedding = options.embedding || ((text, context) => entityQueryEmbedding(text, { ...context, expectedRevision: expectedEmbeddingRevision }));
  const clock = options.clock || (() => performance.now());
  const started = clock();
  const limits = Object.fromEntries(Object.entries(ENTITY_SEARCH_LIMITS).map(([key, value]) =>
    [key, Math.min(value, options.limits?.[key] ?? value)]));
  const totalMs = Math.min(limits.totalMs, options.remainingMs ?? limits.totalMs);
  const source = options.source || "live";
  const immutableWorker = source === "snapshot" && options.immutableWorker === true;
  const compactPack = options.compactPack === true;
  const followup = options.followupEvidence;
  const staleFollowup = () => entitySearchError(409, 'ENTITY_SEARCH_FOLLOWUP_STALE', 'The prior scoped evidence is unavailable. Run a fresh explicit search.');
  if (followup && (source !== 'live' || query.semantic || !query.packTokens || !isScopedFollowup(query.query))) throw staleFollowup();
  const cacheAllowed=source==='live'&&!query.semantic&&!followup&&options.cache!==false&&!options.clock;
  const timeBasis = source === "snapshot" ? "snapshot-capture" : "query-time";
  const referenceTime = () => source === "snapshot" ? new Date(options.asOf) : (options.timeNow?.() || new Date());
  const seen = new Set();
  // cpuMs names the cooperative active-read wall window, not OS CPU accounting.
  const work = { examinedNodes: 0, payloadReads: 0, payloadBytes: 0, examinedEdges: 0, cpuMs: 0, embeddingCalls: 0,
    nameQueries: 0, nameRows: 0, nameBytes: 0, nameLabels: 0, nameMs: 0, nameIndexHits: 0, scopeQueries: 0, vectorQueries: 0, evidenceReads:0 };
  const workLimits = { nodes: limits.nodes, edges: limits.edges, payloadBytes: limits.payloadBytes, cpuMs: limits.cpuMs,
    nameRows: limits.nameRows, nameBytes: limits.nameBytes, nameLabels: limits.nameLabels,
    ...(immutableWorker ? { snapshotNameMs: limits.snapshotNameMs } : {}) };
  let paused = 0;
  let namingSince, snapshotIds;
  const check = () => {
    if (options.signal?.aborted) throw abortError();
    if (options.isCurrent && !options.isCurrent()) throw entitySearchError(409, "ENTITY_SEARCH_SOURCE_CHANGED", "The selected database instance changed; retry explicitly.");
    const now = clock(), elapsed = now - started;
    // Live projection shares the original foreground window. Only the killable
    // immutable worker charges projection separately, under the same deadline.
    const nameMs = work.nameMs + (namingSince === undefined ? 0 : now - namingSince);
    work.cpuMs = elapsed - paused - (immutableWorker ? nameMs : 0);
    if (elapsed >= totalMs || work.cpuMs > limits.cpuMs || (immutableWorker && nameMs > limits.snapshotNameMs)) {
      throw entitySearchError(408, "ENTITY_SEARCH_TIMEOUT", "Entity search exceeded its execution window.");
    }
  };
  const budget = () => { throw entitySearchError(422, "ENTITY_SEARCH_WORK_LIMIT", "Entity search exceeded its name, node, edge or payload budget."); };
  const visit = id => {
    if (!Number.isSafeInteger(id) || id <= 0) budget();
    seen.add(id); work.examinedNodes = seen.size;
    if (seen.size > limits.nodes) budget();
  };
  const edgeProbe = () => { if (++work.examinedEdges > limits.edges) budget(); check(); };
  const countBytes = value => {
    work.payloadBytes += Buffer.byteLength(JSON.stringify(value ?? null), "utf8");
    if (work.payloadBytes > limits.payloadBytes) budget();
  };
  const readPayload = id => {
    visit(id); check();
    const payload = db.getPayload(id);
    work.payloadReads++;
    countBytes(payload);
    return payload;
  };
  const resolveName = at => {
    const name = normalizeName(query.entityName);
    let ids = snapshotIds;
    if (ids) work.nameIndexHits++;
    else {
      namingSince = clock();
      try {
        ids = namedIds(db, name, limits, work, check, budget);
        if (immutableWorker) snapshotIds = ids;
      } finally {
        work.nameMs += clock() - namingSince;
        namingSince = undefined;
      }
    }
    const matches = [];
    let anchor;
    for (const id of ids) {
      const payload = readPayload(id);
      if (payload?.type !== "entity" || payload.status === "archived" || isStalePayload(payload, at) || payloadLooksDirty(payload)) continue;
      matches.push({ id, name: String(payload.name || "").slice(0, MAX_ENTITY_NAME) });
      anchor = payload;
    }
    if (!matches.length) throw entitySearchError(404, "ENTITY_SEARCH_NAME_NOT_FOUND", "No current entity matches that name or alias.");
    if (matches.length > 1) {
      matches.sort((a, b) => a.id - b.id);
      throw Object.assign(entitySearchError(409, "ENTITY_SEARCH_NAME_AMBIGUOUS", "Multiple current entities match. Choose an entity ID."),
        { choices: matches.slice(0, MAX_NAME_CHOICES), choiceCount: matches.length });
    }
    return { id: matches[0].id, anchor };
  };
  const build = expectedId => {
    check();
    const at = referenceTime();
    if (!Number.isFinite(at.getTime())) invalid("Invalid snapshot capture time.");
    const payloads = new Map(), revisions = new Map();
    const named = query.entityName ? resolveName(at) : null;
    const entityId = query.entityId ?? named.id;
    if (expectedId !== undefined && entityId !== expectedId) {
      throw entitySearchError(409, "ENTITY_SEARCH_SCOPE_CHANGED", "The named entity changed while waiting; retry explicitly.");
    }
    if (named) payloads.set(entityId, named.anchor);
    const payloadOf = id => {
      if (!payloads.has(id)) payloads.set(id, readPayload(id));
      else check();
      return payloads.get(id);
    };
    const traverse = (id, labels, direction, revision = false) => {
      check();
      const remaining = limits.edges - work.examinedEdges;
      if (remaining <= 0) budget();
      work.scopeQueries++;
      const output = db.reachableDetailed(id, { minDepth: 1, maxDepth: 1, direction, labels,
        maxVisitedNodes: limits.nodes + 1, maxResults: revision ? 2 : limits.nodes, maxEdges: remaining });
      check();
      if (!Array.isArray(output.results) || !Number.isSafeInteger(output.traversedEdges) || output.traversedEdges < 0 || output.traversedEdges > remaining) budget();
      work.examinedEdges += output.traversedEdges;
      if (output.truncated && !(revision && output.results.length >= 2)) budget();
      for (const row of output.results) visit(row.targetId);
      return output.results;
    };
    const links = (id, direction) => {
      const key = id + ":" + direction;
      if (!revisions.has(key)) {
        const ids = traverse(id, [SUPERSEDES], direction, true).map(row => row.targetId);
        edgeProbe();
        work.scopeQueries++;
        if (db.getEdge(id, id, SUPERSEDES)) ids.push(id);
        revisions.set(key, ids);
      }
      return revisions.get(key);
    };
    const revisionDb = {
      get(id) { const payload = payloadOf(id); return payload ? { payload, edges: links(id, "outgoing").map(targetId => ({ targetId, label: SUPERSEDES })) } : null; },
      getIncomingEdges(id) { return links(id, "incoming").map(sourceId => ({ sourceId, targetId: id, label: SUPERSEDES })); },
      allNodeIds() { budget(); },
    };
    const anchor = payloadOf(entityId);
    if (!anchor) throw entitySearchError(404, "ENTITY_SEARCH_ENTITY_NOT_FOUND", "The selected entity does not exist.");
    if (anchor.type !== "entity") invalid("entityId must identify an entity.");
    if (anchor.status === "archived" || isStalePayload(anchor, at) || payloadLooksDirty(anchor)) throw entitySearchError(409, "ENTITY_SEARCH_ENTITY_UNAVAILABLE", "The selected entity is not currently available.");
    const paths = new Map([[entityId, { nodes: [String(entityId)], edges: [] }]]);
    const rows = traverse(entityId, [...BUSINESS_EDGES], "both");
    for (const row of rows) paths.set(row.targetId, { nodes: row.path.map(String), edges: row.steps.map(step => ({ from: String(step.from), to: String(step.to), label: step.label })) });
    const ids = [...paths.keys()].sort((a, b) => a - b);
    const raw = new Set(ids), eligible = new Set(), gaps = [];
    const heads = options[TASK_SCOPE] ? new Map() : null;
    for (const id of ids) {
      const payload = payloadOf(id);
      if (!payload || !TYPES.has(payload.type) || payload.status === "archived" || isStalePayload(payload, at) || payloadLooksDirty(payload)) continue;
      const head = currentHeadOf(revisionDb, id);
      if (!head.ok) throw entitySearchError(422, "ENTITY_SEARCH_REVISION_INVALID", "The scope contains a revision chain requiring integrity review: " + head.reason);
      heads?.set(id, head.id);
      if (!raw.has(head.id)) { gaps.push({ code: "CURRENT_OUTSIDE_SCOPE", matchedId: String(id), currentId: String(head.id) }); continue; }
      const current = payloadOf(head.id);
      if (current && TYPES.has(current.type) && current.status !== "archived" && !isStalePayload(current, at) && !payloadLooksDirty(current)) eligible.add(head.id);
    }
    const fingerprint = createHash("sha256").update(JSON.stringify(canonical({ ids, eligible: [...eligible].sort((a, b) => a - b),
      payloads: [...payloads].sort((a, b) => a[0] - b[0]), paths: [...paths].sort((a, b) => a[0] - b[0]), revisions: [...revisions].sort(), gaps }))).digest("hex");
    check();
    return { entityId, at, anchor, ids, eligible: [...eligible].sort((a, b) => a - b), paths, payloads, gaps, fingerprint, heads };
  };
  try {
    check();
    const cacheKey=JSON.stringify(['entity-v2',source,query,limits,compactPack]);
    const cacheAt=referenceTime().getTime();
    if(cacheAllowed) {
      const cached=readDerived(db,cacheKey,{now:cacheAt});
      if(cached.hit) {
        check();const result=cached.value,avoidedPayloadReads=result.work.payloadReads;
        result.asOf=new Date(cacheAt).toISOString();if(result.memoryPack)result.memoryPack.asOf=result.asOf;
        result.work={...work,limits:workLimits,cache:{status:'hit',avoidedPayloadReads}};
        if(Buffer.byteLength(JSON.stringify(result),'utf8')>limits.responseBytes)throw entitySearchError(413,'ENTITY_SEARCH_RESPONSE_TOO_LARGE','Cached response exceeded its byte budget.');
        check();return result;
      }
    }
    // Dense scopes repeat thousands of one-hop revision checks across questions.
    // Reuse only complete live scopes under identical limits. Store maps as rows
    // so the shared byte cap includes every payload and path. Rank and check
    // document review state afresh. Task captures need their own history map.
    const reuseScope = cacheAllowed && !options[TASK_SCOPE];
    const scopeKey = JSON.stringify(['entity-scope', query.entityId, query.entityName, limits]);
    const saved = reuseScope && readDerived(db, scopeKey, { now: cacheAt });
    let first;
    if (saved?.hit) {
      const scope = saved.value;
      first = { ...scope, at: new Date(cacheAt), paths: new Map(scope.paths), payloads: new Map(scope.payloads) };
      work.scopeCacheHit = true;
    } else {
      first = build();
      if (reuseScope && first.ids.length >= 64) {
        writeDerived(db, scopeKey, { ...first, paths: [...first.paths], payloads: [...first.payloads] },
          { now: cacheAt, expiresAt: scopeExpiry(first, cacheAt) });
      }
    }
    const { entityId } = first;
    if (options[TASK_SCOPE]) return { ...first, work: { ...work, limits: workLimits } };
    let semantic = { status: "not_requested", calls: 0 };
    let waited = false;
    const anchorOnly = first.eligible.length === 1 && first.eligible[0] === entityId;
    const dimensions = query.semantic ? databaseDimension(db) : null;
    if (query.semantic && first.eligible.length && !(anchorOnly && !String(first.anchor.text || "").trim())) {
      const remaining = Math.floor(totalMs - (clock() - started) - 300);
      if (remaining <= 0) throw entitySearchError(408, "ENTITY_SEARCH_TIMEOUT", "Insufficient time remains for a semantic request.");
      const waiting = clock();
      waited = true;
      try { semantic = await boundedEmbedding(embedding, query.query, { signal: options.signal, timeoutMs: remaining, dimensions }); }
      finally { paused += clock() - waiting; }
    } else if (query.semantic) semantic = { status: "skipped", reason: "scope_anchor_only_or_empty", calls: 0 };
    if (!semantic || !["not_requested", "skipped", "disabled", "ran", "failed", "timeout", "configuration_changed"].includes(semantic.status)) semantic = { status: "failed", reason: "invalid_provider_result", calls: 1 };
    check();
    if (semantic.status === "configuration_changed" || (query.semantic && embeddingRevision() !== expectedEmbeddingRevision)) throw configError();
    // Rebuild after every asynchronous boundary; the first read never authorizes
    // late bodies, new relations, a replacement handle, or reused node IDs.
    let current;
    try {
      current = waited ? build(entityId) : first;
    }
    catch (error) {
      if (["ENTITY_SEARCH_ENTITY_NOT_FOUND", "ENTITY_SEARCH_ENTITY_UNAVAILABLE", "ENTITY_SEARCH_INVALID", "ENTITY_SEARCH_NAME_NOT_FOUND", "ENTITY_SEARCH_NAME_AMBIGUOUS"].includes(error.code)) {
        throw entitySearchError(409, "ENTITY_SEARCH_SCOPE_CHANGED", "The selected entity changed while waiting; retry explicitly.");
      }
      throw error;
    }
    if (current.fingerprint !== first.fingerprint) throw entitySearchError(409, "ENTITY_SEARCH_SCOPE_CHANGED", "Entity scope or related content changed; retry explicitly.");
    // Document revisions live outside the business graph. Include their
    // effective review state before accepting evidence from a prior turn.
    const reviews = documentReviews(db,current.eligible,current.payloads,work);
    if (reviews.size) {
      current.fingerprint = createHash('sha256').update(JSON.stringify([current.fingerprint,[...reviews]])).digest('hex');
    }
    check();
    work.embeddingCalls = semantic.calls || 0;
    const score = makePayloadTextScorer(query.query, current.at);
    let lexical;
    if (followup) {
      const eligible = new Set(current.eligible);
      if (followup.entityId !== entityId || followup.fingerprint !== current.fingerprint || !followup.ids.length
        || followup.ids.some(id => id === entityId || !eligible.has(id))) throw staleFollowup();
      lexical = followup.ids.map(id => ({ id, score: 1 }));
    } else {
      const aliases = Array.isArray(current.anchor.aliases) ? current.anchor.aliases.slice(0, MAX_NAME_CHOICES) : [];
      const bilingualScore = makeBilingualBodyScorer(query.query, [current.anchor.name, ...aliases]);
      lexical = rankEntityFacts(current.eligible.map(id => {
        check();
        const payload = current.payloads.get(id);
        return { id, score: score(payload) || (payload.type !== 'entity' ? bilingualScore?.(payload.text) || 0 : 0) };
      }).filter(hit => hit.score > 0), current.payloads, entityId);
    }
    let semanticHits = [];
    if (semantic.status === "ran") {
      const vector = normalizeVector(semantic.vector, dimensions);
      if (!vector) semantic = { status: "failed", reason: "invalid_query_vector", calls: work.embeddingCalls };
      else if (current.eligible.length) {
        check();
        work.vectorQueries++;
        const hits = db.searchGraphFirst(vector, current.eligible, Math.min(query.limit + 1, current.eligible.length), limits.nodes);
        check();
        semanticHits = hits.filter(hit => Number.isFinite(hit.score) && hit.score >= .01);
        if (semanticHits.some(hit => !current.eligible.includes(hit.id))) throw entitySearchError(500, "ENTITY_SEARCH_SCOPE_VIOLATION", "Native results escaped the admitted scope.");
      }
    }
    const summary = (hit, kind) => {
      const payload = current.payloads.get(hit.id);
      return { id: String(hit.id), type: payload.type, name: payload.name || "", text: payload.text || "",
        until: payload.until || payload.untilAt || "", review: reviews.get(hit.id) || payload.review || "", score: hit.score, scoreKind: kind, path: current.paths.get(hit.id) };
    };
    const result = { ok: true, source, asOf: current.at.toISOString(), timeBasis, entityId,
      state: anchorOnly ? "scope_anchor_only" : lexical.length || semanticHits.length ? "candidates" : "no_candidates",
      answerability: "not_assessed", expanded: false,
      scope: { entityId, name: current.anchor.name || "", depth: 1, direction: "both", labels: [...BUSINESS_EDGES],
        rawCount: current.ids.length, eligibleCount: current.eligible.length, complete: true, coverage: "recorded_business_relations", fingerprint: current.fingerprint },
      textCandidates: lexical.slice(0, query.limit).map(hit => summary(hit, "lexical")),
      semanticCandidates: semanticHits.slice(0, query.limit).map(hit => summary(hit, "cosine")),
      channels: { text: { status: "ran", method: followup ? "prior-scoped-evidence" : "payload-lexical", truncated: lexical.length > query.limit },
        semantic: { status: semantic.status, ...(semantic.reason ? { reason: semantic.reason } : {}), truncated: semanticHits.length > query.limit } },
      degraded: query.semantic && ["disabled", "failed", "timeout"].includes(semantic.status),
      warnings: [...current.gaps, ...currentFactAmbiguities(current.eligible, current.payloads)],
      limit: query.limit, work: { ...work, limits: workLimits } };
    if (query.packTokens > 0) {
      const name = normalizeName(query.entityName), question = normalizeName(query.query);
      const aliasLine = (name && entityAliasLine(entityId, current.anchor, label => label === name))
        || entityAliasLine(entityId, current.anchor, label => queryMentionsEntityName(question, label));
      result.memoryPack = buildMemoryPack({
        hits: compactPack ? lexical.filter(hit => hit.id !== entityId).slice(0, query.limit) : lexical,
        payloads: current.payloads, paths: current.paths, eligible: current.eligible, anchorId: entityId,
        budgetTokens: query.packTokens, source, asOf: result.asOf, compact: compactPack, check,
        aliasLine:reviews.has(entityId) ? '' : aliasLine, reviews });
    }
    if(cacheAllowed)result.work.cache={status:'miss',avoidedPayloadReads:0};
    check(); result.work.cpuMs = work.cpuMs;
    if (Buffer.byteLength(JSON.stringify(result), "utf8") > limits.responseBytes) throw entitySearchError(413, "ENTITY_SEARCH_RESPONSE_TOO_LARGE", "Entity search response exceeded its byte budget.");
    check(); result.work.cpuMs = work.cpuMs;
    if(cacheAllowed) {
      writeDerived(db,cacheKey,result,{now:cacheAt,expiresAt:scopeExpiry(current,cacheAt)});
    }
    return result;
  } catch (error) {
    const failure = normalise(error);
    if (["ENTITY_SEARCH_WORK_LIMIT", "ENTITY_SEARCH_TIMEOUT", "ENTITY_SEARCH_RESPONSE_TOO_LARGE"].includes(failure.code)) failure.work = { ...work,
      limits: workLimits };
    throw failure;
  }
}
