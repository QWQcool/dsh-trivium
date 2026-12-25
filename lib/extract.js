/** Extraction pipeline orchestrator: prompts, echo attribution, write batching and distillation. */
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { BUSINESS_EDGES, EDGE_LABELS, clip, nowIso } from "./schema.js";
import { payloadLooksDirty, sanitizeForWrite } from "./hygiene.js";
import { normalizeEntityName } from "./entity-alias.js";
import { findMergeTarget, hasEdge, isRevisionLinked, supersedesIn } from "./store.js";
import { supersedeModeOf } from "./settings.js";
// B4: every mutation goes through the write port, not through the store directly.
import { memoryWriterFor } from "./memory-writer.js";
import { createBatchLookup, storedPayload } from "./write-lookup.js";
import { isStalePayload, resolveUntilAt } from "./until.js";
import {
  buildSource, matchQuote, candidateEvidence, memoryFactFingerprint, isReadReferenceRequest,
  isMemoryReadTool as memoryReadTool, isMemoryWriteTool as memoryWriteTool,
} from "./source-events.js";
import { describeExtractProviderFailure } from "./extract-provider.js";
import {
  EXPLICIT_LINE_CHARS, MAX_LINE_CHARS, MAX_WRITE_CHARS, MAX_WRITE_ITEMS,
  MODEL_TEXT_FIELDS, REPLACEMENT_CUES, exactWords, relationFor, validPendingLink,
} from "./extract-shared.js";
import { pendingCandidateId, sourceReviewKey } from "./extract-pending.js";
import {
  clausesOf, detectReplacementIntent, eventKeyOf, isSameEventSource,
  linkReplacementDecision, resolveExplicitSupersede,
} from "./extract-supersede.js";
import {
  TRANSCRIPT_LIMIT, coalesceRuleCopies, decodeModelAnswer, distillableTurns,
  filterCandidates, nextTranscript, ruleCandidates, screenTurns, shouldExtractBatch, turnsText,
} from "./extract-rules.js";

// Preserve the full public surface of lib/extract.js for all existing callers.
export { textFromContent } from "./source-events.js";
export {
  PREFERENCE_CUES, DECISION_CUES, ONESHOT_CUES, CHITCHAT_CUES,
  MAX_WRITE_CHARS, MAX_LINE_CHARS, EXPLICIT_LINE_CHARS, MAX_WRITE_ITEMS,
} from "./extract-shared.js";
export {
  pendingPath, pendingReviewPath, loadPendingWindows, pendingReviewHistory,
  sourceReviewKey, pendingCandidateId, pendingReviewEtag, reviewedCandidateIds,
  pendingNeedsExtraction, loadPending, pendingSummary, updatePendingWindows,
  savePending, settlePending, clearPending,
} from "./extract-pending.js";
export { detectReplacementIntent, eventKeyOf, isSameEventSource } from "./extract-supersede.js";
export {
  firstEntityName, isFillerTurn, screenEventDetail, screenEvent, screenTurns,
  shouldExtractBatch, ruleCandidates, filterCandidates, coalesceRuleCopies, parseModelJson,
} from "./extract-rules.js";

/**
 * Does the window plainly state a decision? Used only to decide whether an empty
 * answer deserves one more question, so it is deliberately narrow: a plan label,
 * or an explicit decision verb followed by an action.
 */
const DECISION_SHAPE =
  /方案\s*[A-Za-z0-9一二三四五六七八九十]|(?:决定|确定|采用|改用|改成|敲定|定下来)[^。！？\n]{0,12}(?:走|执行|上线|发布|办|用|吧)|按[^。！？\n]{0,10}走|不再使用|作废|放弃/;

function looksLikeDecision(turns) {
  return (turns || []).some((t) => t.role === "user" && DECISION_SHAPE.test(String(t.text || "").replace(/\s+/g, "")));
}

export function buildExtractPrompt(turns, { strictRetry = false } = {}) {
  const transcript = clip(turnsText(turns), TRANSCRIPT_LIMIT);
  return [
    "Extract durable memory candidates as JSON only. Keep each fact within 240 characters. Return independent decisions as separate candidates.",
    'Shape: {"candidates":[{"type":"preference|entity|decision|experience","name":"","text":"","linkName":"","linkLabel":"about|decided|broke|fixed","fail":"","fix":"","quote":"","supersedes":""}]}',
    "Whitelist: 记住/以后都/别再 → preference; repeated proper names → entity; decision with an object (先别动/下周再/采用方案) → decision; tool fail then success in the same turn → experience.",
    "Read each independent sentence, including the last one. Explicitly fixed project settings are decisions even next to unrelated temporary material.",
    "Do not write chitchat or one-off file edits as preference. Do not store secrets, tool dumps, or whole conversations.",
    "ctx_find and ctx_read return existing memory, not independent evidence. Do not create a new fact solely by repeating their results, even under a different type. Preserve genuinely new user facts, other tool evidence and explicit requests to record a fact.",
    "Keep dates in the fact text. Do not infer expiry or emit until/untilAt; expiry is set explicitly through the memory tools or settings.",
    "Store the durable fact itself, without instruction wrappers such as 记住/另外记住/remember that or requests to read existing memory. Preserve actual long-term preferences (以后都/from now on). quote must be verbatim supporting user wording or independent successful tool evidence; never invent support. Questions and hypotheses are not confirmed facts.",
    "An entity candidate names the entity itself; do not classify its port, policy, interval or other setting as an entity. Such facts belong in preference/decision with the supporting quote.",
    /*
     * Spoken corrections often contain no replacement word and no label
     * ("上一个方案不要了"). The model is the only party that can say which fact is
     * being replaced, so ask it directly; the write path still verifies that the
     * named decision is live and unique before retiring anything.
     */
    'supersedes: the name or label of the earlier decision this one replaces (for example "方案 A"). Leave it empty when nothing is replaced, and never guess.',
    "If nothing matches, return {\"candidates\":[]}.",
    ...(strictRetry
      ? ['A previous attempt on this exact text returned no candidates. Re-read it: if any sentence fixes, changes or retires a decision, return that decision with its quote; if there really is nothing durable, return {"candidates":[]} again.']
      : []),
    "",
    transcript,
  ].join("\n");
}

// A message (even a single quote) can support several independent facts.
// Keep the established retry for a reworded plan switch, but only when the
// subject and new plan match and any suffix just retires the same old plan.
function planSwitch(text) {
  const [choice, ...rest] = clausesOf(text);
  const match = choice?.match(/^(.*)改(?:走|按|用|为)方案\s*([A-Za-z0-9]+)\s*(?:走|执行)?$/u);
  if (!match) return null;
  const suffix = rest.join("").replace(/\s/g, "");
  const retired = suffix.match(/^(?:(?:之前|原来|先前)(?:定)?的|上一个方案[（(])?方案([A-Za-z0-9]+)[）)]?已?(?:作废|弃用|废弃|停用)(?:不再沿用)?$/u);
  if (suffix && !retired) return null;
  return { subject: match[1], plan: match[2], retired: retired?.[1] };
}

function sameExtractionSource(left, right) {
  if (isSameEventSource(left, right)) return true;
  return Boolean(left?.localTurn && left.localTurn === right?.localTurn && left.sessionId === right.sessionId);
}

function sameReplayWording(cand, payload) {
  const body = value => exactWords(value).replace(/[。.!！]+$/u, "");
  if (body(cand.text) === body(payload.text)) return true;
  if (cand.type !== "decision") return false;
  const incoming = planSwitch(cand.text);
  const stored = planSwitch(payload.text);
  if (!incoming || !stored || incoming.subject !== stored.subject || incoming.plan !== stored.plan) return false;
  return !incoming.retired || !stored.retired || incoming.retired === stored.retired;
}

// Edges may still be waiting for the entity batch. Persist the requested
// relationship on the source so two unlinked siblings stay distinct on retry.
// For older libraries (and aliases), compare the actual target of the edge.
function sameWriteScope(db, id, source, targets) {
  const node = db.get(id);
  if (node.payload.type === "entity") return true;
  const prior = node.payload.source;
  const edges = (node.edges || []).filter(edge => BUSINESS_EDGES.includes(edge.label));
  if (!source.linkName) return !prior?.linkName && !edges.length;
  const name = normalizeEntityName(source.linkName);
  const sameIntent = normalizeEntityName(prior?.linkName) === name && prior?.linkLabel === source.linkLabel;
  const matches = targets.get(name) || [];
  if (!edges.length) {
    if (sameIntent) return true;
    const aliases = targets.get(normalizeEntityName(prior?.linkName)) || [];
    return prior?.linkLabel === source.linkLabel && matches.length === 1 && aliases.length === 1 && matches[0] === aliases[0];
  }
  if (sameIntent && sameExtractionSource(source,prior)) return true;
  return matches.length === 1 && edges.length === 1 && edges[0].label === source.linkLabel
    && Number(edges[0].targetId ?? edges[0].target_id) === matches[0];
}

function findDuplicateWrite(db, cand, source, lookup, targets, now) {
  const type = String(cand?.type || "");
  const name = String(cand?.name || "").trim().toLowerCase();
  const text = String(cand?.text || "").trim();
  if (!type || !text) return null;
  let match = null;
  for (const { id, payload } of lookup.rows(type)) {
    const priorName = String(payload.name || "").trim().toLowerCase();
    if (priorName !== name && (priorName && name || type === "entity")) continue;
    const exact = String(payload.text || "").trim() === text;
    if (!exact && !(source.quote && sameReplayWording(cand, payload))) continue;
    if (!sameWriteScope(db,id,source,targets)) continue;
    const stored = storedPayload(db,id);
    const replay = sameExtractionSource(source,stored.source);
    if (priorName !== name && !replay) continue;
    if (!exact && !(replay && stored.source.quote === source.quote)) continue;
    const retired = stored.status === "archived" || isStalePayload(stored,now) || supersedesIn(db,id).length > 0;
    if (replay) return {id, retired};
    if (!retired && !match) match = {id, retired:false};
  }
  return match;
}

// A crash can leave the node committed before its link or proposal. Reuse an
// unchanged write without changing its timestamp, expiry or evidence hash.
function unchangedReplay(stored, incoming) {
  if (!sameExtractionSource(stored.source, incoming.source)) return false;
  const sameSource = Object.entries(incoming.source).every(([key, value]) =>
    key === "capturedAt" || stored.source[key] === value);
  return sameSource && ["type", "name", "text", "until", "fail", "fix"].every(key => stored[key] === incoming[key])
    && (incoming.aliases || []).every(alias => stored.aliases?.includes(alias));
}
// A deferred edge belongs to one stored fact. Reusing its numeric ID after a
// delete, editing the statement or archiving it invalidates the intent.
function linkFingerprint(payload) {
  if (!payload || payload.status === "archived" || payload.type === "entity") return null;
  return sourceReviewKey([payload.uri, payload.createdAt, payload.type, payload.name, payload.text,
    payload.fail, payload.fix, payload.until, payload.untilAt]);
}

function entityLabels(row) {
  return [row.name, ...(Array.isArray(row.aliases) ? row.aliases : [])].map(normalizeEntityName).filter(Boolean);
}

function entityTargets(db, lookup, names, deferredNames, now) {
  const targets = new Map(names.map(name => [normalizeEntityName(name), []]));
  if (!targets.size) return targets;
  for (const { id, payload } of lookup.rows("entity")) {
    const labels = [...new Set(entityLabels(payload))].filter(name => targets.has(name) && !deferredNames.has(name));
    if (!labels.length) continue;
    const current = storedPayload(db, id);
    if (!current || current.status === "archived" || isStalePayload(current, now)
        || payloadLooksDirty(current) || isRevisionLinked(db, id)) continue;
    for (const name of labels) targets.get(name).push(id);
  }
  return targets;
}

// Resolve all requested names against the same post-write view. Never choose
// the first match of an ambiguous name or attach to a deferred alias.
function applyEntityLinks(db, sink, targets, links, now, unresolved) {
  for (const link of links) {
    const name = normalizeEntityName(link.name);
    const matches = targets.get(name);
    const fact = storedPayload(db, link.factId);
    if (!validPendingLink(link)) {
      unresolved?.(link, "invalid");
    } else if (linkFingerprint(fact) !== link.fingerprint || isStalePayload(fact, now)) {
      unresolved?.(link, "changed");
    } else if (!matches.length) {
      unresolved?.(link, "missing");
    } else if (matches.length > 1) {
      unresolved?.(link, "ambiguous");
    } else {
      try {
        const created = sink.link(link.factId, matches[0], link.label);
        if (created === false && !hasEdge(db, link.factId, matches[0], link.label)) {
          throw new Error("The writer declined the requested edge.");
        }
      } catch (cause) {
        // The caller retains the pre-write checkpoint on failure. Replaying
        // an already committed edge is idempotent through ensureLink.
        throw Object.assign(new Error("Entity link write failed.", { cause }), { code: "EXTRACT_LINK_FAILED" });
      }
    }
  }
}

/** Drop the tail once the WorkBuddy-style char/item budget is spent. */
export function capWriteBatch(candidates, { maxChars = MAX_WRITE_CHARS, maxItems = MAX_WRITE_ITEMS } = {}) {
  const kept = [];
  let used = 0;
  for (const cand of candidates || []) {
    if (kept.length >= maxItems) break;
    const n = String(cand.text || cand.name || "").length;
    if (used + n > maxChars && kept.length) break;
    if (n > maxChars && !kept.length) {
      kept.push({ ...cand, text: clip(cand.text || cand.name || "", MAX_LINE_CHARS) });
      used += Math.min(n, MAX_LINE_CHARS);
      break;
    }
    kept.push(cand);
    used += n;
  }
  return { kept, used, dropped: Math.max(0, (candidates || []).length - kept.length) };
}

/** Legacy channel name → the stable provenance kind the UI reports. */
function sourceKindOfVia(via) {
  const value = String(via || "");
  if (value === "chip-add") return "chip";
  if (value === "workbuddy-import" || value === "external-import") return "import";
  if (value === "tool") return "tool";
  if (value === "manual") return "manual";
  return "extract";
}
/** Recover only complete, individually identified facts actually shown by our read tools. */
function memoryReadViews(turns) {
  const views = [];
  for (const turn of turns || []) {
    if (turn?.role !== "tool" || turn.ok !== true || !memoryReadTool(turn.name)) continue;
    if (Array.isArray(turn.memoryReads)) {
      for (const read of turn.memoryReads.slice(0, 32)) {
        if (read && typeof read.fingerprint === "string" && /^[a-f0-9]{64}$/.test(read.fingerprint)) views.push(read);
      }
      continue;
    }
    const text = String(turn.text || "").slice(0, 4096);
    if (/ctx_find$/i.test(turn.name)) {
      // Buffered turns flatten newlines, so split on the next native hit header.
      const hits = [...text.matchAll(/(?:^|\s)\[[^\]\s]{1,32}\]\s+id=(\d+)\s+type=([a-z_]+)\s+/gi)];
      for (let index = 0; index < hits.length; index++) {
        const hit = hits[index];
        const end = index + 1 < hits.length ? hits[index + 1].index : text.length;
        views.push({ id: Number(hit[1]), type: hit[2], text: exactWords(text.slice(hit.index + hit[0].length, end)), kind: "find" });
      }
    } else {
      // ctx_read JSON may be clipped after 200 characters. A complete JSON
      // string field is still parseable, but an incomplete one proves nothing.
      const head = /^\s*\{\s*"id"\s*:\s*(\d+)\s*,\s*"payload"\s*:\s*\{/.exec(text);
      if (!head) continue;
      const payload = text.slice(head[0].length);
      const property = name => {
        const match = new RegExp(`(?:^|,)\\s*"${name}"\\s*:\\s*("(?:\\\\.|[^"\\\\])*")`).exec(payload);
        if (!match) return null;
        try { return JSON.parse(match[1]); } catch { return null; }
      };
      const body = property("text"), name = property("name"), type = property("type");
      if (body !== null && name !== null && type !== null) {
        views.push({ id: Number(head[1]), type, name, text: exactWords(body), kind: "read" });
      }
    }
  }
  return views.filter(view => Number.isSafeInteger(view.id) && view.id > 0);
}

function matchesReadView(view, payload) {
  if (view.fingerprint) return view.fingerprint === memoryFactFingerprint(payload);
  const text = exactWords(payload.text);
  if (!text || payload.type !== view.type) return false;
  if (view.kind === "read") return view.text === text && exactWords(view.name) === exactWords(payload.name);
  return view.kind === "find" && (view.text === text || view.text.startsWith(text + " "));
}

/**
 * Fail open on uncertainty: never delete/merge existing nodes, and suppress only
 * an exact model-produced copy whose node identity, body, name and source are
 * all independently verified. Extra relations, revisions and changes survive.
 */
function exactReadMemory(db, candidate, views) {
  if (candidate?.via !== "model" || !candidate.name || !candidate.text) return null;
  if (candidate.supersedes || candidate.until || candidate.untilAt || candidate.linkName || candidate.fail || candidate.fix
      || (Array.isArray(candidate.aliases) && candidate.aliases.length)) return null;
  // A whitespace change may itself be meaningful (e.g. code or identifiers).
  // Flattening is only safe when matching the host's already-flattened display.
  const body = String(candidate.text), name = String(candidate.name), quote = exactWords(candidate.quote);
  const displayBody = exactWords(body);
  if (!body.trim() || !name.trim()) return null;
  for (const view of views) {
    try {
      const node = db.get(view.id), payload = node?.payload;
      if (!payload || payload.status !== "active" || payload.until || payload.untilAt || payload.review
          || String(payload.name || "") !== name || String(payload.text || "") !== body
          || !matchesReadView(view, payload) || isRevisionLinked(db, view.id)) continue;
      if (quote && !(displayBody.includes(quote) || quote.includes(displayBody))) continue;
      return view.id;
    } catch {
      // Unavailable or ambiguous state is not proof that a candidate is an echo.
    }
  }
  return null;
}

function requestedReadAction(turns) {
  const target=/这条|那条|该(?:内容|条)|它|上一条|上面内容|上述|\b(?:it|this|that)\b/iu;
  const reclassify=/(?:归类为|归为|当作|作为|创建为|存为|保存为)(?:一[个项条])?实体|建一[项条个](?:记忆|实体)|\b(?:classify|make|treat)\b.{0,40}\bentity\b/iu;
  const saveFirst=/^(?:请|帮我|麻烦|并|再|先|直接|\s)*(?:保存|记住|记下|记录|写入|另存|复制)(?:一下|下|\s)*(?:它|(?:这条|那条|该|上述|上面)(?:记忆|内容|事实|记录))\s*(?:下来|到记忆库)?$/u;
  const saveAfter=/^(?:请|帮我|麻烦|并|再|先|直接|\s)*(?:把|将)\s*(?:它|(?:这条|那条|该|上述|上面)(?:记忆|内容|事实|记录))\s*(?:单独|另行)?(?:保存|记住|记下|记录|写入|另存|复制)\s*(?:下来|到记忆库)?$/u;
  const saveEnglish=/^(?:please\s+)?(?:save|remember|store|record|copy)\s+(?:it|(?:this|that|the retrieved)\s+(?:memory|fact|record))$/iu;
  const uncertain=/不(?:要|必|用|能)|别|禁止|如果|假如|是否|可能|[?？]|\b(?:not|never|if|maybe|whether)\b|don['’]t/iu;
  let saveRequest;
  for(const turn of turns) if(turn.role==='user') {
    for(const clause of String(turn.text).split(/(?<=[。！!？?；;，,\n])/u)) {
      const quote=clause.trim();
      if(uncertain.test(quote))continue;
      if(target.test(quote)&&reclassify.test(quote))return {quote,turn,reclassify:true};
      const command=quote.replace(/[。！.!；;，,]+$/u,"").trim();
      if(!saveRequest&&(saveFirst.test(command)||saveAfter.test(command)||saveEnglish.test(command)))saveRequest={quote,turn,reclassify:false};
    }
  }
  return saveRequest;
}

function requestedReadReuse(db,candidate,request,views) {
  if(!request?.reclassify||candidate.type!=='entity'||new Set(views.map(view=>view.id)).size!==1)return null;
  const reusedReadId=exactReadMemory(db,candidate,views);
  return reusedReadId ? {supported:true,quote:request.quote,turn:request.turn,reusedReadId} : null;
}

function possibleReadOrigins(db, candidate, views) {
  const ids = new Set();
  for (const view of views) {
    if (ids.size >= 4) break;
    try {
      const payload = db.get(view.id)?.payload;
      if (!payload || payload.status !== 'active' || !sanitizeForWrite(payload.text).ok || !matchesReadView(view,payload)) continue;
      const text = exactWords(payload.text), name = exactWords(payload.name), quote = exactWords(candidate.quote);
      if ((name && exactWords(candidate.name) === name) || (quote.length >= 8 && text.includes(quote))) ids.add(view.id);
    } catch { continue; }
  }
  return [...ids];
}

export function applyCandidates(db, candidates, { sessionId, via, onSkip, onSupersede, onAdjust, requireSource = false, onUnverified, onDeferred, pendingLinks = [], onUnresolvedLink, sourceText = "", sourceTurns = [], now = new Date(), writer, supersedeMode = supersedeModeOf() } = {}) {
  /*
   * B4: the four mutations below go through the write port. `db` stays for the
   * reads (duplicate detection, merge targets, replacement candidates) — the
   * port is a write boundary, not a database abstraction.
   */
  const sink = memoryWriterFor(db, writer);
  const views = !via || via === "extract" ? memoryReadViews(sourceTurns) : [];
  const readRequest = views.length ? requestedReadAction(sourceTurns) : null;
  const unechoed = (candidates || []).filter(candidate => {
    if (readRequest || !views.length || !exactReadMemory(db,candidate,views)
        || candidateEvidence(candidate,sourceTurns).supported) return true;
    onSkip?.({ reason: "memory-read-echo", type: String(candidate.type || ""), length: String(candidate.text || "").length, preview: "<existing-memory>" });
    return false;
  });
  const originals = onDeferred ? new Map() : null;
  const deferredNames = new Set();
  const defer = candidate => {
    if (candidate.type === "entity") {
      for (const name of entityLabels(candidate)) deferredNames.add(name);
    }
    onDeferred(candidate);
  };
  const admitted = filterCandidates(unechoed, {
    onDeferred: onDeferred && defer,
    originals,
    importFile: via === "workbuddy-import" || via === "external-import",
    explicit: via === "chip-add",
    onSkip,
    onAdjust,
    requireSource,
    reuseRead: held => requestedReadReuse(db, held, readRequest, views),
    onUnverified: onUnverified && (held => {
      const readIds = possibleReadOrigins(db, held, views);
      const reason = held.reason === "candidate-too-long" ? held.reason : "memory-read-unverified";
      onUnverified(readIds.length ? { ...held, reason, readIds } : held);
    }),
    sourceText,
    sourceTurns,
  });
  const { kept } = capWriteBatch(admitted);
  if (onDeferred) {
    for (const item of admitted.slice(kept.length)) defer(originals.get(item));
  }
  const list = coalesceRuleCopies(kept, onSkip);
  /*
   * Which candidate owns the retirement must not depend on the order the model
   * happened to list them: a budget fact listed first used to become the chain
   * head and hide the plan (re-review P1-4). Replacements go first, stably.
   */
  const replacementRank = (candidate) =>
    String(candidate.supersedes || "").trim() ? 0 : REPLACEMENT_CUES.test(String(candidate.text || "")) ? 1 : 2;
  const ordered = [
    ...list.filter((c) => c.type === "entity"),
    ...list.filter((c) => c.type !== "entity").sort((a, b) => replacementRank(a) - replacementRank(b)),
  ];
  const links = [...pendingLinks];
  const lookup = createBatchLookup(db);
  const applied = [];
  let reused = false;
  // Entities are written first. Resolve their names only after all of them
  // have committed, and share that resolution between matching and linking.
  const names = [...links.map(link => link.name), ...ordered.filter(relationFor).map(c => c.linkName)];
  let targets;
  for (const cand of ordered) {
    if (cand.type !== "entity") targets ??= entityTargets(db,lookup,names,deferredNames,now);
    /*
     * A replacement must not be folded into the node it replaces.
     *
     * store.findMergeTarget merges on body-substring containment, so a model that
     * restates the old decision and appends the correction ("先按 A，随后改 B")
     * overwrote the old body in place: one node, old text gone, and no edge was
     * possible because the new id *was* the old id. When the user's own sentence
     * backs a replacement, insert a new node instead and let the link decide.
     */
    const explicit = resolveExplicitSupersede(db, cand, sourceTurns, lookup);
    /*
     * A wrong explicit target is not a reason to do nothing: the model named the
     * plan being switched *to*, while the sentence still says which one it drops.
     * Fall back to the sentence-level path instead of losing the retirement.
     */
    const intent = explicit?.ok
      ? { replacement: true, explicit }
      : explicit?.skipped === "supersedes-wrong-direction"
        ? detectReplacementIntent(cand, sourceTurns) || { replacement: false, skipped: explicit.skipped }
        : explicit
          ? { replacement: false, skipped: explicit.skipped }
          : detectReplacementIntent(cand, sourceTurns);
    /*
     * `kind` stays the legacy channel name; the rest is what the host really
     * emitted (sequence, message id, source time, role). A candidate's quote
     * only becomes user evidence when it matches a buffered user turn — the
     * model writing a quote does not create that evidence. Locators we do not
     * have stay null instead of being filled in from the node id or today.
     */
    const source = {
      ...buildSource({
        quote: cand.quote || "",
        turns: cand.evidenceTurn ? [cand.evidenceTurn] : sourceTurns,
        sessionId,
        via: via || cand.via || "extract",
      }),
      kind: sourceKindOfVia(via || cand.via),
      ...(relationFor(cand) ? {linkName:cand.linkName, linkLabel:relationFor(cand)} : {}),
      ...(cand.reusedReadId ? {readMemoryId:cand.reusedReadId,evidenceKind:'user-reclassification'} : {}),
      capturedAt: nowIso(),
    };
    // Unlocated legacy turns need a stable local identity across separate
    // write batches. It grants no host provenance or replacement authority.
    if (!eventKeyOf(source) && cand.evidenceTurn) source.localTurn = sourceReviewKey([cand.evidenceTurn]);
    // A replacement may already have retired its target on a previous pass.
    // Check replays first. A sibling that failed that test must not slip back
    // in through substring containment or opt-in similarity matching.
    const duplicate = findDuplicateWrite(db, cand, source, lookup, targets, now);
    if (duplicate?.retired) {
      onSkip?.({reason:"retired-replay", type:cand.type, length:cand.text.length, preview:"<retired-memory>"});
      continue;
    }
    const duplicateId = duplicate?.id;
    const existing = duplicateId ?? (intent?.replacement ? null : findMergeTarget(db, cand, {
      rows: lookup.rows(cand.type),
      excludeFact: (payload, id) => {
        if (cand.type === "entity") return isStalePayload(payload,now);
        if (isStalePayload(payload,now) || !sameWriteScope(db,id,source,targets)) return true;
        // A rule and the model can give the identical sentence a name on only one pass.
        if (payload.text === cand.text && (!payload.name || !cand.name)) return false;
        return sameExtractionSource(source, payload.source) || applied.some(row => row.id === id);
      },
    }));
    const payload = {
      type: cand.type,
      name: cand.name,
      text: cand.text,
      aliases: cand.aliases,
      fail: cand.fail,
      fix: cand.fix,
      until: cand.until,
      source,
    };
    const untilAt = cand.until ? resolveUntilAt(cand.until) : undefined;
    if (untilAt) payload.untilAt = untilAt;
    let id;
    let action = "insert";
    if (existing != null) {
      try {
        if (duplicateId != null && unchangedReplay(db.get(existing).payload, payload)) {
          id = existing;
          reused = true;
        } else {
          id = sink.merge(existing, payload);
        }
        action = "merge";
      } catch (err) {
        /*
         * A node inside a revision chain refuses a body change. That refusal is
         * correct, but it must not take the write down with it: the new text is a
         * separate fact, so store it as one (review R-04).
         */
        if (err?.code !== "REVISION_PROTECTED") throw err;
        id = sink.insert({ ...payload, uri: `ctx://${cand.type}/${randomUUID()}` });
        action = "insert";
      }
    } else {
      id = sink.insert({ ...payload, uri: `ctx://${cand.type}/${randomUUID()}` });
    }
    if (source.linkName) {
      const label = source.linkLabel;
      const fact = storedPayload(db, id);
      links.push({ factId: id, fingerprint: linkFingerprint(fact), name: cand.linkName, label });
    }
    linkReplacementDecision(db, id, cand, { lookup, intent, onSupersede, sink, mode: supersedeMode, source: payload.source });
    lookup.refresh(id, cand.type);
    applied.push({ id, action, type: cand.type, text: cand.text });
  }
  if (links.length) {
    targets ??= entityTargets(db,lookup,names,deferredNames,now);
    applyEntityLinks(db, sink, targets, links, now, onUnresolvedLink);
  }
  // A previous flush may have failed after changing the live handle. Confirm
  // reused rows are durable before acknowledging their saved candidate batch.
  if ((reused || pendingLinks.length) && !writer) db.flush();
  return applied;
}

async function extractModelAnswer(llmCall, prompt, signal) {
  if (!signal) return llmCall(prompt);
  signal.throwIfAborted();
  let abort;
  const stopped = new Promise((_,reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener('abort',abort,{once:true});
  });
  try { return await Promise.race([Promise.resolve().then(() => { signal.throwIfAborted(); return llmCall(prompt,{signal}); }),stopped]); }
  finally { signal.removeEventListener('abort',abort); }
}

// A deferred model result must pass attribution again after reopening. Never
// persist a model-supplied source, write mode, or other unrecognised field.
function queuedModelCandidate(candidate) {
  const fields = ["type", ...MODEL_TEXT_FIELDS, "aliases"];
  return Object.fromEntries(fields.filter(key => candidate[key] != null).map(key => [key, candidate[key]]));
}

export async function distill({ db, writer, turns, sessionId, llmCall, log, signal, progress, checkpoint, requireModel = false, heldCandidates = [], reviewedIds = [], now = new Date(), supersedeMode = supersedeModeOf(), toolRecovery = true }) {
  signal?.throwIfAborted();
  const usable = distillableTurns(turns);
  if (!usable.length) return { applied: [], llmFailed: false };
  // Human review supplements can support held facts, but must never start
  // another round of rule extraction or become a fresh model prompt.
  const originals = usable.filter(turn => turn.producer !== "pending-review");
  const transcript = nextTranscript(originals, progress?.offsets);
  const queued = progress?.queued || [];
  const draining = queued.length > 0 || progress?.rulesPending === true;
  const page = draining ? [] : transcript.page;
  // Rules use the whole source window (e.g. a failed tool followed by a
  // success on another page). Rebuild local candidates instead of trusting
  // a stored flag that could turn model output into a rule.
  const done = new Set(progress?.rulesDone || []);
  const rules = ruleCandidates(originals, { toolRecovery }).filter(rule => !done.has(sourceReviewKey([rule])));
  let model = queued.map(item => ({ ...queuedModelCandidate(item), via: "model" }));
  let llmFailed = false;
  let llmFailure;
  // Exact acknowledgements contain no durable facts; all other text still reaches the model.
  const acknowledgementsOnly = page.every((t) => t.role !== "tool" && /^(?:好的|谢谢|收到|嗯|哦|ok|okay|thanks|thank you)[\s!！.。]*$/i.test(String(t.text).trim()));
  /*
   * Content gate (D2 §5.1). Skipping the call also skips paying for it, so the
   * decision has to be conservative and visible: `gate.reason` is reported in
   * the run status, and rules still run and still write their candidates.
   * A skipped window is consumed like a successful one — which is only safe
   * because every utterance must match the complete content-free whitelist.
   */
  const gate = shouldExtractBatch(page);
  const callModel = typeof llmCall === "function" && !acknowledgementsOnly && gate.call;
  // Preserve rule-only hosts for verbatim instructions. A missing provider
  // cannot acknowledge other prose or a failed request on a prior page.
  const coveredByRules = !progress && page.every(turn => turn.role === "user"
    && rules.some(rule => rule.text === turn.text && rule.quote === turn.text));
  if (requireModel && !llmCall && !acknowledgementsOnly && gate.call && !coveredByRules) {
    llmFailed = true;
    llmFailure = { code: "EXTRACT_MODEL_UNAVAILABLE", message: "No extraction model is available for this session." };
  }
  let emptySuspicious = false;
  if (callModel) {
    /*
     * "Nothing worth storing" is the model's judgement, not a fact. A live run
     * (W8, 2026-11-02) answered `{"candidates":[]}` to
     * "这次上线按方案 A 走。" and to "上一个方案不要了，走新的，用方案 B。", the
     * window was consumed, and both decisions were gone. When the window plainly
     * contains a decision and no rule already wrote one, ask once more; the second
     * answer goes through the same gates, and the retry is bounded to one call.
     */
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const raw = await extractModelAnswer(llmCall, buildExtractPrompt(page, { strictRetry: attempt > 0 }), signal);
        // An empty answer means the call produced nothing (a reasoning model can
        // spend the whole maxTokens budget thinking). Treat it as a failure so the
        // caller keeps the window pending; `{"candidates":[]}` is the real no-op.
        if (!String(raw ?? "").trim()) throw Object.assign(new Error("extraction returned no text"), { code: "EXTRACT_EMPTY_RESPONSE" });
        // Automatic extraction cannot silently turn an event date into expiry,
        // even when the model emits fields outside the requested schema.
        const decoded = decodeModelAnswer(raw);
        model = decoded.candidates.map(candidate => ({ ...queuedModelCandidate(candidate), via: "model" }));
        // Keep usable rows and rule fallback, but leave the source pending if
        // any part of the response could not be interpreted.
        if (decoded.invalid) throw Object.assign(new Error("Invalid extraction response"), { code: "EXTRACT_INVALID_RESPONSE" });
        llmFailed = false;
        // A retry that produced something is a recovered window, not a loss.
        if (model.length) emptySuspicious = false;
        if (model.length || attempt > 0 || rules.length || !looksLikeDecision(page)) break;
        emptySuspicious = true;
        log?.warn?.("[dsh-trivium] extraction returned no candidates for a window that states a decision; asking once more");
      } catch (err) {
        signal?.throwIfAborted();
        llmFailed = true;
        llmFailure = describeExtractProviderFailure(err);
        log?.warn?.(`[dsh-trivium] extract prompt failed (${llmFailure.code}): ${llmFailure.message}`);
        break;
      }
    }
  }
  signal?.throwIfAborted();
  const skipped = [];
  const superseded = [];
  const adjusted = [];
  const held = (Array.isArray(heldCandidates) ? heldCandidates : []).map(candidate => ({ ...candidate, via: 'model', until: undefined, untilAt: undefined }));
  const unverifiedByKey = new Map();
  const reviewed = new Set(reviewedIds);
  const deferred = [];
  const deferredRules = new Set();
  const unresolved = new Map();
  const pendingLinks = progress?.links || [];
  const hold = row => unverifiedByKey.set(pendingCandidateId(row), row);
  const advance = !draining && !llmFailed;
  const offsets = advance ? transcript.offsets : progress?.offsets || {};
  model = model.filter(candidate => {
    const fields = [...MODEL_TEXT_FIELDS.map(key => candidate[key]), ...(candidate.aliases || [])];
    const check = fields.filter(value => value?.trim()).map(value => sanitizeForWrite(value)).find(result => !result.ok);
    if (!check) return true;
    skipped.push({ reason: check.reason, type: candidate.type, length: (candidate.text || candidate.name || "").length, preview: "<redacted>" });
    return false;
  });
  // Persist a paid response before the first graph mutation. If a write,
  // proposal or final acknowledgement fails, replay validates the same
  // candidates against their sources and can finish locally.
  const prepared = {
    version: 1, offsets, rulesDone: [...done], rulesPending: rules.length > 0,
    queued: model.map(queuedModelCandidate),
    ...(pendingLinks.length ? { links: pendingLinks } : {}),
  };
  if (checkpoint && !draining && (model.length || pendingLinks.length || rules.some(rule => rule.linkName))) {
    await checkpoint(prepared);
    signal?.throwIfAborted();
  }
  const inputs = [...rules, ...held, ...model];
  const applied = applyCandidates(db, inputs.filter(c => !reviewed.has(pendingCandidateId(c))), {
    writer,
    sessionId,
    // Raw window text, not the clipped prompt transcript: a date that really
    // appeared must count as supported even if the prompt copy was shortened.
    sourceText: usable.map((t) => String(t.text || "")).join("\n"),
    // Same window, with the host locators each turn carries.
    sourceTurns: usable,
    now,
    supersedeMode,
    onSkip: (row) => skipped.push(row),
    onSupersede: (row) => superseded.push(row),
    onAdjust: (row) => adjusted.push(row),
    requireSource: true,
    onUnverified: hold,
    pendingLinks,
    onUnresolvedLink: (link, reason) => unresolved.set(sourceReviewKey(link), { link, reason }),
    onDeferred: candidate => {
      if (candidate.via === "rule") {
        deferredRules.add(sourceReviewKey([candidate]));
        return;
      }
      deferred.push(queuedModelCandidate(candidate));
    },
  });
  const proposalFailed = superseded.some(row => row.skipped === "proposal-failed");
  if (!proposalFailed) {
    for (const rule of rules) {
      const key = sourceReviewKey([rule]);
      if (!deferredRules.has(key)) done.add(key);
    }
  }
  const next = proposalFailed ? prepared : {
    version: 1,
    offsets,
    rulesDone: [...done],
    rulesPending: deferredRules.size > 0,
    queued: deferred,
  };
  const localPending = next.rulesPending || next.queued.length > 0;
  const more = localPending || (advance ? transcript.more : transcript.page.length > 0);
  // Missing targets can arrive in a later local batch or transcript segment.
  // A missing/ambiguous target alone must never spin a new extraction request.
  const unresolvedLinks = [];
  for (const { link, reason } of unresolved.values()) {
    const retry = reason === "missing" && more;
    if (retry && !proposalFailed) {
      (next.links ??= []).push(link);
    }
    unresolvedLinks.push({ factId: link.factId, reason: retry ? "pending" : reason,
      ...(validPendingLink(link) ? { name: link.name } : {}) });
  }
  return {
    applied,
    ...(unresolvedLinks.length ? { unresolvedLinks } : {}),
    skipped,
    superseded,
    adjusted,
    unverified: [...unverifiedByKey.values()],
    ...(more || unverifiedByKey.size ? { progress: next } : {}),
    more,
    localPending,
    llmFailed,
    ...(llmFailure ? { llmFailure } : {}),
    // The model said "nothing" for a window that states a decision and still said
    // it after one more question: the window is consumed, so this has to be
    // visible instead of looking like an ordinary empty extraction.
    emptySuspicious,
    ruleCount: rules.length,
    modelCount: model.length,
    gate: { skipped: typeof llmCall === "function" && !acknowledgementsOnly && !gate.call, reason: gate.reason },
  };
}

/**
 * What a completed run means for the window it came from.
 *
 * `llmFailed` is not the only failure. A replacement whose proposal could not be
 * stored leaves a fact with no way to confirm it; treating that as success would
 * consume the window and lose the intent (F87-03). Keeping the window means the
 * replay re-writes the same facts (merged, not duplicated) and stores the
 * proposal once the sink is healthy again.
 *
 * Exported so the decision can be tested without a host.
 */
export function extractOutcome(result) {
  const proposalFailed = (result?.superseded || []).some((row) => row?.skipped === "proposal-failed");
  const llmFailed = result?.llmFailed === true;
  const sourceUnverified = (result?.unverified || []).length > 0;
  const healthy = !llmFailed && !proposalFailed && !sourceUnverified && !result?.more;
  return { proposalFailed, llmFailed, sourceUnverified, consume: healthy, recovered: healthy };
}
