import { mkdirSync, readFileSync, realpathSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { BUSINESS_EDGES, EDGE_LABELS, clip, looksSecret, nowIso } from "./schema.js";
import { payloadLooksDirty, sanitizeForWrite } from "./hygiene.js";
import { normalizeEntityName } from "./entity-alias.js";
import { findMergeTarget, getOpenWorkspaceDb, hasEdge, isRevisionLinked, supersedesIn, supersedesOut } from "./store.js";
import { SUPERSEDE_PROPOSED } from "./supersede-review.js";
import { supersedeModeOf } from "./settings.js";
// B4: every mutation goes through the write port, not through the store directly.
import { memoryWriterFor } from "./memory-writer.js";
import { createBatchLookup, storedPayload, storedRows } from "./write-lookup.js";
import { readDerived, writeDerived } from "./derived-cache.js";
import { isStalePayload, resolveUntilAt } from "./until.js";
import { buildSource, matchQuote, candidateEvidence, assertionSentences, memoryFactFingerprint, isReadReferenceRequest,
  isMemoryReadTool as memoryReadTool, isMemoryWriteTool as memoryWriteTool } from "./source-events.js";
import { absoluteDates, allowedDateKeys } from "./date-parse.js";
import { acquireWorkspaceLock } from "./workspace-lock.js";
import { describeExtractProviderFailure } from "./extract-provider.js";

export const PREFERENCE_CUES =
  /记住|以后都|别再|不要再|从现在起|always do|from now on|never again|remember (?:this|that|to)\b/i;
export const DECISION_CUES =
  /先别动|下周再|采用方案|就用[这那]个|不要改成|postpone|defer until|go with (?:option|plan|方案)/i;
export const ONESHOT_CUES =
  /把这[个份]?文件|改一下.{0,40}文件|只改这|just (?:change|edit|fix) this (?:file|one)|only this file/i;
export const CHITCHAT_CUES =
  /^(哈哈+|呵呵+|嗯+|哦+|好的|谢谢|天气|吃了吗|在吗)[\s!！.。?？]*$/;
const STANDING_SETTING =
  /^(?:(?:另有一条|还有一条|补充一条|另外)\s*)?(?:已(?:经)?确认的\s*)?长期(?:设置|配置|规则|约定)\s*[:：]\s*|^(?:(?:another|one more)\s+)?(?:confirmed\s+)?(?:standing|long-term)\s+(?:setting|configuration|rule|policy)\s*:\s*/iu;

/*
 * A decision that *replaces* an earlier one. Without this, "先别动方案 A" and
 * "改用方案 B" sit as two independent decisions, both stay in the short map, and
 * the model can answer with the retired one (A-5: 2/5 on the correction case).
 * Only an explicit replacement word may auto-link; everything else is left alone.
 */
const REPLACEMENT_CUES =
  /更正|改走|改为|改成|改用|换成|换掉|不用了?|别用|不要用|不要了|不再(?:使用|采用|用|走)|替换|取代|放弃|弃用|作废|废弃|deprecat|replace(?:d)?|switch(?:ed)? to/i;

/**
 * How close a bare label ("A" for "方案 A") must sit to the replacement word.
 * Twelve characters covers "不用 A 了，改 B" and "把 A 换成 B" while staying too
 * short to catch a letter that merely appears elsewhere in the sentence.
 */
const BARE_LABEL_CUE_DISTANCE = 12;

/** WorkBuddy-style per-batch write cap. Not a file-size limit. */
export const MAX_WRITE_CHARS = 3000;
export const MAX_LINE_CHARS = 240;
export const EXPLICIT_LINE_CHARS = 2000;
export const MAX_WRITE_ITEMS = 24;

const NAME_RE =
  /`([^`]{2,64})`|\b([A-Z][a-z]+[A-Z][A-Za-z0-9]*)\b|\b([A-Z][A-Za-z0-9]*(?:[_-][A-Z][A-Za-z0-9]*)+)\b|\b([a-z][a-z0-9]*(?:-[a-z][a-z0-9]*)+)\b|\b([A-Z]{3,}[A-Z0-9_-]{0,})\b/g;

const NAME_STOP = new Set([
  "GET",
  "PUT",
  "POST",
  "JSON",
  "HTTP",
  "HTTPS",
  "HTML",
  "CSS",
  "TODO",
  "NULL",
  "TRUE",
  "FALSE",
  "AND",
  "THE",
  "THIS",
  "THAT",
  "FOR",
  "CTX_FIND",
  "CTX_READ",
  "CTX_REMEMBER",
  "CTX_LINK",
]);

const TOOL_DRIVE_CUES = /只用 ctx_|贴工具原文|按顺序调用/;
const PATH_NOISE_NAME = /^(about|decided|fixed|broke|same_as|in_workspace)-\d+$/i;
const FOLDERISH_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*-\d+$/i;

const WRITE_TYPES = new Set(["entity", "preference", "decision", "experience"]);

export function pendingPath(cwd) {
  return join(cwd, ".dsh", "trivium-pending.json");
}

export function pendingReviewPath(cwd) {
  return join(cwd, ".dsh", "trivium-pending-reviews.json");
}

function readPendingJson(file) {
  try { return JSON.parse(readFileSync(file, "utf8")); }
  catch (error) { if (error?.code !== "ENOENT") throw error; }
}

function validateReviewRecords(reviews) {
  if (!Array.isArray(reviews) || reviews.some(r => !r || typeof r.sessionId !== 'string'
    || !/^[a-f0-9]{64}$/.test(r.candidateId || '') || !['verify','confirm','dismiss'].includes(r.action)
    || (r.action === 'dismiss' ? r.nodeId !== null : !Number.isSafeInteger(r.nodeId) || r.nodeId <= 0)
    || !Array.isArray(r.sourceKeys) || !r.sourceKeys.length || r.sourceKeys.some(key=>typeof key !== 'string' || !/^[a-f0-9]{64}$/.test(key)))) throw new Error('invalid pending reviews');
  return reviews;
}

function reviewIdentity({ sessionId, candidateId, sourceKeys, action, nodeId, at }) {
  return JSON.stringify([sessionId, candidateId, sourceKeys, action, nodeId, at]);
}

function withoutReviewedCandidates(windows, reviews) {
  if (!reviews.length) return windows;
  const bySession = new Map();
  for (const review of reviews) {
    if (!bySession.has(review.sessionId)) bySession.set(review.sessionId, []);
    bySession.get(review.sessionId).push(review);
  }
  return windows.map(row => {
    if (!row.unverified?.length) return row;
    const sessionReviews = bySession.get(String(row.sessionId || ''));
    if (!sessionReviews) return row;
    const keys = new Set(row.turns.filter(t => t.producer !== 'pending-review').map(turn => sourceReviewKey([turn])));
    const applicable = sessionReviews.filter(r => reviewApplies(r, row.sessionId, keys));
    // The history rename precedes the pending-file rename. Recover the exact
    // review turn too if the process stopped between those commits.
    const receipt = row.reviewIntent && applicable.find(r => r.operation === row.reviewIntent.operation);
    if (receipt) {
      const {reviewIntent, ...rest} = row;
      const turns = [...row.turns, receipt.reviewTurn];
      row = {...rest, turns, sourceReviewKey:row.sourceReviewKey === sourceReviewKey(row.turns) ? sourceReviewKey(turns) : null};
    }
    const done = new Set(applicable.map(r => r.candidateId));
    const unverified = row.unverified.filter(c => !done.has(pendingCandidateId(c)));
    if (unverified.length === row.unverified.length) return row;
    const reviewComplete = !unverified.length && row.sourceReviewKey === sourceReviewKey(row.turns);
    return { ...row, unverified, reviewComplete };
  });
}

function readPendingState(cwd) {
  try {
    const stored = readPendingJson(pendingPath(cwd));
    const data = stored === undefined ? { windows: [] } : stored;
    if (!data || typeof data !== "object") throw new Error("invalid pending data");
    if (Object.hasOwn(data, "windows") && !Array.isArray(data.windows)) throw new Error("invalid pending windows");
    const windows = Array.isArray(data.windows) ? data.windows : [data];
    if (windows.some((row) => !row || typeof row !== "object" || !Array.isArray(row.turns))) throw new Error("invalid pending window");
    for (const row of windows) {
      const progress = row.progress;
      if (progress === undefined) continue;
      const digest = key => typeof key === "string" && /^[a-f0-9]{64}$/.test(key);
      if (progress?.version !== 1 || !progress.offsets || typeof progress.offsets !== "object" || Array.isArray(progress.offsets)
        || !Object.entries(progress.offsets).every(([key, offset]) => digest(key) && Number.isSafeInteger(offset) && offset >= 0)
        || !Array.isArray(progress.rulesDone) || !progress.rulesDone.every(digest)
        || typeof progress.rulesPending !== "boolean" || !Array.isArray(progress.queued)
        || !progress.queued.every(validModelCandidate)
        || (progress.links !== undefined && (!Array.isArray(progress.links) || !progress.links.every(validPendingLink))))
        throw new Error("invalid extraction progress");
    }
    if (Object.hasOwn(data, "acknowledged") && (!Array.isArray(data.acknowledged) || data.acknowledged.some((key) => typeof key !== "string"))) throw new Error("invalid pending acknowledgements");
    const acknowledged = Array.isArray(data.acknowledged) ? data.acknowledged : [];
    const archive = readPendingJson(pendingReviewPath(cwd));
    if (archive !== undefined && archive?.version !== 1) throw new Error('invalid review archive version');
    const archivedReviews = archive === undefined ? [] : validateReviewRecords(archive.reviews);
    const merged = new Map(archivedReviews.map(record => [reviewIdentity(record), record]));
    for (const record of validateReviewRecords(data.reviews === undefined ? [] : data.reviews)) {
      const key = reviewIdentity(record);
      if (!merged.has(key)) merged.set(key, record);
    }
    const reviews = [...merged.values()];
    return { windows: withoutReviewedCandidates(windows, reviews), acknowledged, reviews, archivedReviews };
  } catch {
    throw new Error("pending data unavailable");
  }
}

/** Read legacy single-window data and newer ordered, per-session windows. */
export function loadPendingWindows(cwd) { return readPendingState(cwd).windows; }

/** Original receipts are retained; pagination changes only the read view. */
export function pendingReviewHistory(cwd, {offset=0,limit=20}={}) {
  return reviewHistoryPage(readPendingState(cwd).reviews, offset, limit);
}

function reviewHistoryPage(rows, offset, limit) {
  if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>50)
    throw Object.assign(new Error('Invalid review pagination.'),{status:400,code:'PENDING_REVIEW_PAGE_INVALID'});
  const end = Math.max(0, rows.length - offset);
  return {offset,limit,total:rows.length,entries:rows.slice(Math.max(0, end - limit), end).reverse().map(r=>({
    sessionId:r.sessionId,candidateId:r.candidateId,nodeId:r.nodeId,action:r.action,at:r.at || null,
    ...(r.handoff ? {handoff:r.handoff,reused:r.reused === true} : {}),
    candidate:r.candidate?{type:r.candidate.type,name:sanitizeForWrite(r.candidate.name || '').ok?clip(r.candidate.name,80):'',text:sanitizeForWrite(r.candidate.text || '').ok?clip(r.candidate.text,240):'<redacted>',
      ...(r.candidate.quote?{quote:sanitizeForWrite(r.candidate.quote).ok?clip(r.candidate.quote,2000):'<redacted>'}:{})}:null,
    sourceTurns:(r.sourceTurns || []).slice(-6).map(t=>({role:t.role,text:sanitizeForWrite(String(t.text || '')).ok?clip(t.text,360):'<redacted>',at:t.at || null})),
    evidence:r.evidence?clip(r.evidence,2000):'',
  }))};
}

export function sourceReviewKey(turns) {
  return createHash('sha256').update(JSON.stringify(turns || [])).digest('hex');
}

export function pendingCandidateId(candidate) {
  const fields = ['type','name','text','linkName','linkLabel','supersedes','fail','fix','aliases'];
  return sourceReviewKey(fields.map(key => candidate?.[key] || (key === 'aliases' ? [] : '')));
}

export function pendingReviewEtag(cwd, row) {
  const physical = realpathSync(resolve(cwd));
  return sourceReviewKey([process.platform === 'win32' ? physical.toLowerCase() : physical, row]);
}

function reviewApplies(record, sessionId, keys) {
  return record.sessionId === String(sessionId || '') && record.sourceKeys.every(key => keys.has(key))
    && (record.action !== 'dismiss' || new Set(record.sourceKeys).size === keys.size);
}

/** Receipts apply only when the original source events are still in this window. */
export function reviewedCandidateIds(cwd, sessionId, turns) {
  const keys = new Set((turns || []).filter(t=>t.producer!=='pending-review').map(turn => sourceReviewKey([turn])));
  return readPendingState(cwd).reviews.filter(r => reviewApplies(r, sessionId, keys)).map(r => r.candidateId);
}

/** Unchanged source-review windows need evidence, not another paid extraction. */
export function pendingNeedsExtraction(row) {
  // A manual graph write may already be durable. Let its matching retry
  // settle the receipt before background extraction can consume the window.
  if (row?.reviewIntent) return false;
  if (row?.progress?.queued.length || row?.progress?.rulesPending) return true;
  return !((row?.unverified?.length || row?.reviewComplete === true) && row.sourceReviewKey === sourceReviewKey(row.turns));
}

export function loadPending(cwd) {
  try { return loadPendingWindows(cwd)[0] || null; } catch { return null; }
}

// Only the exact-text hints depend on the graph. Always reread pending files,
// source evidence, review receipts and etags, even when the hint set repeats.
function existingReviewFacts(db, pendingTexts) {
  const existing = new Map();
  if (!db || !pendingTexts.size) return existing;
  const key = 'review-hints:' + sourceReviewKey([...pendingTexts].sort());
  const cached = readDerived(db, key);
  if (cached.hit) return new Map(cached.value);
  for (const type of WRITE_TYPES) {
    for (const { id, payload } of storedRows(db, type)) {
      const text = String(payload.text || "").trim();
      if (payload.status !== "active" || !pendingTexts.has(text) || !sanitizeForWrite(payload.text).ok) continue;
      if (!existing.has(text)) existing.set(text, []);
      // Keep the first eight IDs across types, including late sparse IDs.
      const matches = existing.get(text);
      matches.push({ id, type, name: payload.name || "" });
      matches.sort((a, b) => a.id - b.id);
      if (matches.length > 8) matches.pop();
    }
  }
  writeDerived(db, key, [...existing]);
  return existing;
}

/**
 * What is waiting to be re-written, as counts.
 *
 * A deferred window is invisible today: the extraction was skipped, the turn
 * looks normal, and nothing tells the user that a fact is sitting on disk. The
 * panel needs the shape without the payload — turn text can be long and is not
 * needed to answer "is anything stuck here".
 *
 * `updatedAt` is the file's own mtime: windows carry no timestamp of their own,
 * and inventing one from the turn text would be worse than saying "the file was
 * last touched at".
 */
export function pendingSummary(cwd, {reviewOffset=0,reviewLimit=20,db=getOpenWorkspaceDb(cwd),handoff}={}) {
  const empty = { windows: [], turns: 0, acknowledged: 0, updatedAt: null };
  if (!cwd) return { ...empty, reason: "no-workspace" };
  let state;
  try {
    state = readPendingState(cwd);
  } catch (err) {
    return { ...empty, reason: "unreadable", error: String(err?.message || err).slice(0, 200) };
  }
  let updatedAt = null;
  try {
    updatedAt = statSync(pendingPath(cwd)).mtime.toISOString();
  } catch {
    updatedAt = null;
  }
  const handoffWindows = handoff?.windows || [];
  const pendingTexts=new Set([...state.windows,...handoffWindows].flatMap(row=>(row.unverified || []).map(c=>String(c.text || '').trim())));
  const existing = existingReviewFacts(db, pendingTexts);
  const extractionWindows = state.windows.filter(row => !(row.reviewComplete && !row.unverified?.length && !pendingNeedsExtraction(row)));
  const reviews = handoff?.reviews?.length
    ? [...state.reviews,...handoff.reviews].sort((a,b) => (a.at || '').localeCompare(b.at || '')) : state.reviews;
  return {
    windows: [...extractionWindows.map((row) => ({
      sessionId: String(row.sessionId || ""),
      ...(row.reviewIntent ? {reviewRetry:{candidateId:row.reviewIntent.candidateId, action:row.reviewIntent.action,
        evidence:row.reviewIntent.evidence}} : {}),
      turns: Array.isArray(row.turns) ? row.turns.length : 0,
      ...(row.progress && pendingNeedsExtraction(row) ? {
        resume: row.error === "EXTRACT_INVALID_RESPONSE" ? "invalid-response"
          : row.error === "EXTRACT_MODEL_UNAVAILABLE" ? "model-unavailable"
          : row.progress.queued.length || row.progress.rulesPending ? "local" : "transcript",
        queued: row.progress.queued.length,
        ...(row.progress.links?.length ? { pendingLinks: row.progress.links.length } : {}),
      } : {}),
      unverified: (Array.isArray(row.unverified) ? row.unverified : []).map(candidate => ({ ...candidate, id: pendingCandidateId(candidate),
        existingFacts:existing.get(String(candidate.text || '').trim()) || [] })),
      etag: pendingReviewEtag(cwd, row),
      evidence: (row.unverified?.length ? row.turns || [] : []).filter(turn => ['user','tool'].includes(turn.role)).slice(-6).map(turn => ({
        role: turn.role, text: sanitizeForWrite(String(turn.text || '')).ok ? clip(turn.text, 360) : '<redacted>',
        at: turn.at || null, recorded: turn.recorded === true,
      })),
      // A short preview only: enough to recognise the window, not a transcript.
      preview: String(row.turns?.[0]?.text || "").replace(/\s+/g, " ").slice(0, 80),
    })), ...handoffWindows.map(row => ({...row,unverified:row.unverified.map(candidate => ({...candidate,
      existingFacts:existing.get(candidate.text.trim()) || []}))}))],
    turns: extractionWindows.reduce((sum, row) => sum + (Array.isArray(row.turns) ? row.turns.length : 0), 0)
      + handoffWindows.reduce((sum,row) => sum + row.turns, 0),
    acknowledged: Array.isArray(state.acknowledged) ? state.acknowledged.length : 0,
    updatedAt,
    history:reviewHistoryPage(reviews, reviewOffset, reviewLimit),
    ...(handoff?.page ? {handoffPage:handoff.page} : {}),
    ...(handoff?.capacity ? {handoffCapacity:handoff.capacity} : {}),
    ...(handoff?.error ? {handoffError:handoff.error} : {}),
  };
}

function replacePendingFile(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, text, {encoding:"utf8",mode:0o600,flush:true});
    renameSync(temp, file);
  } finally {
    try { unlinkSync(temp); } catch (err) { if (err?.code !== "ENOENT") throw err; }
  }
}

function replacePendingJson(file, data) {
  replacePendingFile(file, JSON.stringify(data, null, 2));
}

function writePendingState(cwd, { windows, acknowledged, reviews, archivedReviews }) {
  if (reviews.length !== archivedReviews.length || reviews.some((record, index) => record !== archivedReviews[index]))
    replacePendingJson(pendingReviewPath(cwd), { version: 1, reviews });
  const compatible = reviews.filter(r => r.action !== 'dismiss').map(({sessionId,candidateId,sourceKeys,nodeId,action,at}) => (
    {sessionId,candidateId,sourceKeys,nodeId,action,at}
  ));
  const file = pendingPath(cwd);
  if (!windows.length && !acknowledged.length && !compatible.length) {
    try { unlinkSync(file); } catch (err) { if (err?.code !== 'ENOENT') throw err; }
    return;
  }
  replacePendingJson(file, { cwd, savedAt: nowIso(), ...(windows[0] || { sessionId: "", turns: [] }), windows, acknowledged, reviews: compatible });
}

const pendingUpdates = new Map();
async function performPendingUpdate(cwd, update) {
  const file = `${pendingPath(cwd)}.lock`;
  const deadline = Date.now() + 2000;
  for (;;) {
    const lock = acquireWorkspaceLock(cwd, { file });
    if (lock.ok) {
      try {
        const state = readPendingState(cwd);
        // A manual review spans the graph and the pending file. Stage its
        // intent under this same lock. Undo only a known pre-insert failure.
        const stage = windows => {
          const path = pendingPath(cwd);
          const previous = readFileSync(path,"utf8");
          writePendingState(cwd,{...state,windows});
          return () => replacePendingFile(path,previous);
        };
        const next = { ...state, ...await update(state,stage) };
        next.windows = withoutReviewedCandidates(next.windows, next.reviews);
        writePendingState(cwd, next); return;
      }
      finally { lock.release(); }
    }
    if (lock.reason !== "busy" || Date.now() >= deadline) throw new Error("pending write unavailable");
    await new Promise((done) => setTimeout(done, 20));
  }
}

export function updatePendingWindows(cwd, update) {
  const key = pendingPath(cwd);
  const before = pendingUpdates.get(key) || Promise.resolve();
  const next = before.catch(() => {}).then(() => performPendingUpdate(cwd, update));
  pendingUpdates.set(key, next);
  void next.then(() => { if (pendingUpdates.get(key) === next) pendingUpdates.delete(key); }, () => { if (pendingUpdates.get(key) === next) pendingUpdates.delete(key); });
  return next;
}

function acknowledgedKey(sessionId, turn) {
  const locator = turn?.messageId ? `message:${turn.messageId}` : Number.isFinite(turn?.seq) ? `seq:${turn.seq}` : turn?.pendingEventId ? `local:${turn.pendingEventId}` : "";
  if (!locator) return "";
  // A locator can be reused by multiple tool results or corrected events.
  // Include the entire turn so suppressing a stale retry cannot drop changed
  // content with the same locator.
  return createHash("sha256").update(JSON.stringify([sessionId, locator, turn])).digest("hex");
}

/**
 * A recorded host sequence orders events within one session. Unknown or
 * legacy turns are barriers: we cannot place them relative to known events.
 */
function orderRecordedTurns(turns) {
  const result = [];
  let run = [];
  const flush = () => {
    run.sort((a, b) => a.turn.seq - b.turn.seq || a.index - b.index);
    result.push(...run.map((item) => item.turn));
    run = [];
  };
  for (const turn of turns) {
    if (turn?.recorded === true && Number.isSafeInteger(turn.seq) && turn.seq >= 0) run.push({ turn, index: run.length });
    else { flush(); result.push(turn); }
  }
  flush();
  return result;
}

export async function savePending(cwd, payload) {
  const sessionId = String(payload?.sessionId || "");
  if (!Array.isArray(payload?.turns)) throw new Error("invalid pending window");
  await updatePendingWindows(cwd, ({ windows, acknowledged }) => {
    const acknowledgedSet = new Set(acknowledged);
    const turns = payload.turns.filter((turn) => !acknowledgedSet.has(acknowledgedKey(sessionId, turn)));
    const next = { ...payload, sessionId, turns };
    const index = windows.findIndex((row) => String(row.sessionId || "") === sessionId);
    if (index < 0) return { windows: turns.length ? [...windows, { ...next, turns: orderRecordedTurns(turns) }] : windows, acknowledged };
    // Multiple processes may hold snapshots for the same session. Merge the
    // maximum multiplicity of each full turn instead of replacing older data.
    const prior = windows[index];
    const counts = new Map();
    for (const turn of prior.turns) {
      const key = JSON.stringify(turn);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const seen = new Map();
    const merged = prior.turns.slice();
    for (const turn of next.turns) {
      const key = JSON.stringify(turn);
      const count = (seen.get(key) || 0) + 1;
      seen.set(key, count);
      if (count > (counts.get(key) || 0)) merged.push(turn);
    }
    const ordered = orderRecordedTurns(merged);
    // A stale live save may contain only the pre-review turns. It cannot
    // reopen a completed review when it added no independent evidence.
    if (prior.sourceReviewKey === sourceReviewKey(prior.turns) && prior.sourceReviewKey === sourceReviewKey(ordered)) {
      next.sourceReviewKey = prior.sourceReviewKey;
    }
    return { windows: windows.map((row, i) => i === index
      ? { ...prior, ...next, turns: ordered } : row), acknowledged };
  });
}

/** Atomically consume the completed snapshot and preserve newer buffer turns. */
export async function settlePending(cwd, sessionId, consumed, remaining, error, { completedWindow = false } = {}) {
  const id = String(sessionId || "");
  await updatePendingWindows(cwd, ({ windows, acknowledged }) => {
    const acknowledgedSet = new Set(acknowledged);
    const counts = new Map();
    for (const turn of consumed || []) {
      const key = JSON.stringify(turn);
      counts.set(key, (counts.get(key) || 0) + 1);
      const eventKey = acknowledgedKey(id, turn);
      if (eventKey) acknowledgedSet.add(eventKey);
    }
    let index = windows.findIndex((row) => String(row.sessionId || "") === id);
    const row = index < 0 ? { sessionId: id, turns: [] } : windows[index];
    const turns = row.turns.filter((turn) => {
      const key = JSON.stringify(turn), remainingCount = counts.get(key) || 0;
      if (!remainingCount) return true;
      counts.set(key, remainingCount - 1);
      return false;
    });
    // Remaining is a snapshot of the live buffer and may already be on disk.
    const countsOnDisk = new Map(), seen = new Map();
    for (const turn of turns) {
      const key = JSON.stringify(turn);
      countsOnDisk.set(key, (countsOnDisk.get(key) || 0) + 1);
    }
    for (const turn of remaining || []) {
      if (acknowledgedSet.has(acknowledgedKey(id, turn))) continue;
      const key = JSON.stringify(turn), count = (seen.get(key) || 0) + 1;
      seen.set(key, count);
      if (count > (countsOnDisk.get(key) || 0)) turns.push(turn);
    }
    // Concurrent additions start a new window after the old one settles.
    const next = { ...(completedWindow ? {} : row), sessionId: id, turns: orderRecordedTurns(turns), ...(error ? { error } : {}) };
    if (!error) delete next.error;
    const entries = index < 0 ? (turns.length ? [...windows, next] : windows)
      : !turns.length ? windows.filter((_, i) => i !== index)
      : windows.map((old, i) => i === index ? next : old);
    return { windows: entries, acknowledged: [...acknowledgedSet].slice(-4096) };
  });
}

/** Clear pending windows without erasing completed reviews. */
export function clearPending(cwd) {
  const lock = acquireWorkspaceLock(cwd, { file: `${pendingPath(cwd)}.lock` });
  if (!lock.ok) throw new Error("pending write unavailable");
  try { writePendingState(cwd, { ...readPendingState(cwd), windows: [], acknowledged: [] }); } finally { lock.release(); }
}

// One implementation only: the same flattener is used when buffering host events.
export { textFromContent } from "./source-events.js";

/*
 * A tool-driving instruction may share a turn with a fact:
 *   "按顺序调用工具，生产端口是 9443。"
 * The whole turn must NOT be dropped for that (R3 F1: the fact was consumed
 * without any rule extraction, model extraction or pending retention).
 *
 * Only a turn whose every sentence is a *pure* operation instruction may be
 * dropped. "Pure" means: after removing the cue phrases and the ctx_* tool
 * names, nothing but a short list of instruction filler remains. Any digit,
 * Latin identifier, name or extra clause keeps the turn in the normal path.
 * Over-calling costs a few tokens; dropping loses the fact.
 */
const OPERATION_RESIDUE = /^[请先接着然后再次一下把帮麻烦你我们它将用对贴出工具原文查看看试的了吧吗呢。.？?！!，,、；;：:…\s]{0,10}$/u;

function splitSentences(text) {
  return String(text || "")
    .split(/(?<=[。！？!?\n])|(?<=\. )/u)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isPureToolDriveSentence(sentence) {
  const s = String(sentence || "").trim();
  if (!s) return true;
  if (!TOOL_DRIVE_CUES.test(s)) return false;
  const residue = s
    .replace(/只用/g, "")
    .replace(/贴(?:一下)?工具原文/g, "")
    .replace(/按顺序调用/g, "")
    .replace(/\bctx_[a-z_]+\b/gi, "")
    .trim();
  return OPERATION_RESIDUE.test(residue);
}

function isToolDriveTurn(text) {
  const sentences = splitSentences(text);
  return sentences.length > 0 && sentences.every(isPureToolDriveSentence);
}

/** Names a decision can be recognised by when a newer one talks about it. */
function decisionLabels(payload) {
  const labels = new Set();
  const name = String(payload?.name || "").trim();
  if (name.length >= 2 && name.length <= 24) labels.add(name);
  const plan = planNameOf(payload?.text || "");
  if (plan) labels.add(plan);
  return [...labels];
}

/**
 * A sentence that merely mentions a replacement is not a replacement. These are
 * checked on the *user's* sentence, not on the model's paraphrase: discussion,
 * questions, hypotheses, quoted documents and "keep it as is" must never retire
 * a decision that is still in force.
 */
/*
 * Negations and hedges, evaluated **per clause** (see replacementClauses): an
 * unrelated clause such as "日志格式沿用原样" must not veto the correction next
 * to it. "别用 X / 不要用 X" are deliberately NOT here - they are ordinary
 * instructions to stop using something, and treating them as discussion rejected
 * explicit corrections (re-review P1-3).
 */
const NON_REPLACEMENT_CUES =
  /讨论|商量|评估是否|是否(?:要|该)?(?:替换|换掉|更换|改用)|要不要|能不能|可以吗|假如|假设|如果|万一|若是|别替换|不要替换|不必替换|不用替换|不要换|别换|不换|继续保持|继续沿用|保持原样|保持不动|先不动|不动它|暂不|暂时不|先不|翻译|引用|这句|原文|逐字|据(?:说|闻)|听说|文档(?:里|中)?(?:提过|说过|写着)|[?？]/;

/** Everything inside quotation marks, removed: a quotation is not an instruction. */
function stripQuoted(text) {
  return String(text || "").replace(/[“"「『][^”"」』]{0,200}[”"」』]/g, " ");
}

/**
 * A replacement word inside quotation marks is a quotation, not an instruction:
 * "请把「换掉方案 A」翻译成英文" must not retire anything (review R-02).
 */
function cueInsideQuotes(sentence) {
  const text = String(sentence || "");
  const quoted = /[“"「『]([^”"」』]{0,200})[”"」』]/g;
  for (const match of text.matchAll(quoted)) {
    if (REPLACEMENT_CUES.test(match[1])) return true;
  }
  return false;
}

/** A question never instructs. Checked on the whole sentence, quotes removed. */
function isQuestionSentence(sentence) {
  const text = stripQuoted(sentence).trim();
  if (!text) return false;
  if (/[?？]\s*$/.test(text)) return true;
  return /(?:吗|呢)\s*[。.!！]?$/.test(text);
}

/** Asking to translate/explain/quote something is not doing it. */
const META_REQUEST = /翻译|解释|引用|原文|逐字|什么意思|怎么说/;

/** Reporting what someone else said is not issuing an instruction. */
const REPORTED_SPEECH = /(?:^|[，,。；;])\s*(?:他|她|他们|她们|对方|客户|老板|同事|领导|甲方|乙方|朋友|有人)\s*(?:说|说过|表示|要求|提到|问)/;

/** Waiting for a decision that has not been given. */
const UNAPPROVED = /(?:还没有|尚未|没有|没)(?:批准|同意|确认|签字|拍板)/;

/** Split on every statement separator, including the comma (re-review P1-3). */
function clausesOf(sentence) {
  return String(sentence || "")
    // Full-width comma included: "…改用方案 B，日志格式保持原样" must not be one
    // clause, or the keep-as-is half vetoes the correction (re-review P1-A).
    .split(/[。；;！？!?.,、，\n]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/** Plans explicitly said to continue: "方案 A 继续使用" retracts the retirement. */
const KEEP_CUES = /继续使用|继续用|继续沿用|还是用|仍然用|照旧|保持不变|继续保留/;

/**
 * One place that decides whether a user sentence asks for a replacement, and
 * which plans it takes away and which it brings in.
 *
 * The guards run on the whole sentence (a trailing question mark belongs to the
 * sentence), the locality guards run per clause (an unrelated "keep as is" clause
 * must not veto the correction next to it). Getting this wrong in either
 * direction has already cost two reviews: whole-sentence guards let a budget
 * sentence pass, clause-only guards let "…换成方案 B？" through.
 */
function replacementContext(sentence) {
  const raw = String(sentence || "");
  if (!raw.trim()) return { ok: false, skipped: "no-sentence" };
  if (isQuestionSentence(raw)) return { ok: false, skipped: "discussion-or-question" };
  if (META_REQUEST.test(stripQuoted(raw)) && !REPLACEMENT_CUES.test(stripQuoted(raw))) {
    return { ok: false, skipped: "meta-request" };
  }
  /*
   * A question in the middle of the sentence still makes the whole thing a
   * question: "方案 A 换成方案 B 吗，请确认。" asks, it does not instruct
   * (re-review P1-1). Reporting and unapproved plans are not instructions either.
   */
  if (REPORTED_SPEECH.test(stripQuoted(raw))) return { ok: false, skipped: "reported-speech" };
  if (UNAPPROVED.test(stripQuoted(raw))) return { ok: false, skipped: "unapproved" };
  const unquoted = stripQuoted(raw);
  if (!REPLACEMENT_CUES.test(unquoted)) {
    return { ok: false, skipped: cueInsideQuotes(raw) ? "quoted-replacement" : "replacement-not-in-user-sentence" };
  }
  const clauses = clausesOf(raw).filter(
    (clause) => REPLACEMENT_CUES.test(stripQuoted(clause)) && !NON_REPLACEMENT_CUES.test(stripQuoted(clause)),
  );
  if (!clauses.length) return { ok: false, skipped: "discussion-or-question" };
  // A cue clause that ends as a question ("换成方案 B 吗") asks, it does not instruct.
  if (clauses.some((clause) => /[?？]\s*$/.test(clause) || /(?:吗|呢)\s*$/.test(clause))) {
    return { ok: false, skipped: "discussion-or-question" };
  }
  const away = new Set();
  const to = new Set();
  const keep = new Set();
  for (const clause of clauses) {
    const text = stripQuoted(clause);
    for (const match of text.matchAll(AWAY_CUES)) {
      const rest = text.slice(match.index + match[0].length).trim();
      const hit = rest.match(/^(?:方案\s*)?([A-Za-z0-9])/);
      if (hit) away.add(hit[1].toUpperCase());
    }
    for (const match of text.matchAll(SWITCH_CUES)) {
      // "改用方案 B" and "方案 A 换成方案 B" both name the *new* plan after the cue.
      const rest = text.slice(match.index + match[0].length).trim();
      const forward = rest.match(/^(?:方案\s*)?([A-Za-z0-9])/);
      if (forward) to.add(forward[1].toUpperCase());
      // Whatever plan the cue is applied to is the one being replaced.
      const before = text.slice(0, match.index);
      const backward = [...before.matchAll(/(?:方案\s*)?([A-Za-z0-9])(?![A-Za-z0-9])/g)].at(-1);
      if (backward) {
        const token = backward[1].toUpperCase();
        if (!forward || forward[1].toUpperCase() !== token) away.add(token);
      }
    }
  }
  // "别用 A，刚才说错了，A 继续使用": the retraction wins over the instruction.
  for (const clause of clausesOf(raw)) {
    const text = stripQuoted(clause);
    if (!KEEP_CUES.test(text)) continue;
    /*
     * "A 不再继续使用" is the opposite of keeping it: a keep phrase behind a
     * negation must not cancel the retirement (re-review P1-3).
     */
    const keepMatch = KEEP_CUES.exec(text);
    const before = keepMatch ? text.slice(Math.max(0, keepMatch.index - 3), keepMatch.index) : "";
    if (/不再|不|别|未|没/.test(before)) continue;
    for (const match of text.matchAll(/(?:方案\s*)?([A-Za-z0-9])(?![A-Za-z0-9])/g)) keep.add(match[1].toUpperCase());
  }
  for (const token of keep) { away.delete(token); to.delete(token); }
  /*
   * A named plan is optional: "上一个方案不要了" names none, and refusing here
   * would turn a spoken correction into "no replacement wording". Target
   * resolution reports `no-target` when the clause really names nothing.
   */
  return { ok: true, clauses, away, to, keep };
}

/**
 * Retire the decision a replacement replaces.
 *
 * A-6 chained every same-label node; W2 replaces that with the stricter rule the
 * plan asks for: the intent must be backed by a matched *user* sentence, exactly
 * one live decision may answer to the label, and ambiguity is left for review
 * instead of guessing. Two live nodes with one label must both stay current —
 * chaining them would hide a fact that was never replaced.
 */
function cuePositions(sentence) {
  const re = new RegExp(REPLACEMENT_CUES.source, "gi");
  const out = [];
  for (const match of String(sentence || "").matchAll(re)) out.push(match.index);
  return out;
}

/**
 * A user writing "不用 A 了" means the decision labelled 「方案 A」.
 * Accept the bare token only when a replacement word sits within
 * BARE_LABEL_CUE_DISTANCE of it, so an unrelated letter cannot match.
 */
function bareLabelHit(sentence, token, positions) {
  const value = String(token || "").trim();
  if (!value || !positions.length) return false;
  const re = /^[A-Za-z0-9]$/.test(value)
    ? new RegExp(`(^|[^A-Za-z0-9])${value}([^A-Za-z0-9]|$)`, "g")
    : new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g");
  for (const match of String(sentence).matchAll(re)) {
    const at = match.index + (match[1] ? match[1].length : 0);
    if (positions.some((pos) => Math.abs(at - pos) <= BARE_LABEL_CUE_DISTANCE)) return true;
  }
  return false;
}

/** Longest label of a live decision that the sentence actually names. */
function matchedLabel(payload, sentence, positions) {
  for (const label of decisionLabels(payload)) {
    if (sentence.includes(label)) return label;
  }
  for (const label of decisionLabels(payload)) {
    const plan = /^方案\s*(.+)$/.exec(label);
    if (plan && bareLabelHit(sentence, plan[1], positions)) return label;
  }
  return null;
}

/**
 * Does this candidate claim to replace an earlier decision, and does the user's
 * own sentence back that claim?
 *
 * Returns `{replacement:true, sentence, positions}` when it may retire something,
 * `{replacement:false, skipped:<code>}` when the model claims it but the source
 * does not support it (reported, not silently dropped), or `null` when the
 * candidate was never about replacing anything.
 */
export function detectReplacementIntent(cand, sourceTurns = []) {
  if (cand?.type !== "decision") return null;
  const text = `${cand.text || ""} ${cand.quote || ""}`;
  const claimsReplacement = REPLACEMENT_CUES.test(text);
  const quote = String(cand.quote || "").trim();
  if (!quote) return claimsReplacement ? { replacement: false, skipped: "no-quote" } : null;
  // The model writing a quote does not make it evidence: it has to be the user's.
  const hit = matchQuote(quote, sourceTurns, { roles: ["user"] });
  if (!hit) return claimsReplacement ? { replacement: false, skipped: "quote-not-in-source" } : null;
  const sentence = String(hit.turn.text || "");
  /*
   * The wording evidence has to come from the user's sentence, never from the
   * candidate: a model that writes "负责人改为张三" must not thereby authorise
   * retiring "方案 A" from a sentence about who owns the release (re-review P1-1).
   */
  const context = replacementContext(sentence);
  if (!context.ok) return claimsReplacement || context.skipped === "quoted-replacement" ? { replacement: false, skipped: context.skipped, sentence } : null;
  return { replacement: true, sentence, context, clauses: context.clauses, positions: cuePositions(context.clauses.join(" ")) };
}

/** "stop using X" — the plan named *after* the cue is the one being replaced. */
const AWAY_CUES = /不再(?:使用|采用|用|走)|别用|不要用|不用了?|弃用|停用|作废|废弃|放弃|替换|取代/g;
/** "switch to Y" — the plan named *before* the cue is the one being replaced. */
const SWITCH_CUES = /改走|改为|改成|改用|换成|换掉/g;

/**
 * Wording that points at "the one before" instead of naming it. Only usable when
 * exactly one live decision exists, because then there is nothing else it can mean.
 */
const DEICTIC_SUPERSEDE = /^(?:上一个|前一个|之前的?|先前(?:的)?|原先的?|原来的?|旧的?|上一条|之前的那个)\s*(?:方案|决定|决策|计划|安排|那条)?$/;

/**
 * The model's explicit `supersedes` claim, checked before anything is retired.
 *
 * Spoken corrections like "上一个方案不要了" carry neither a replacement word nor
 * a label, so the model is asked which fact it replaces. That claim is still only
 * a proposal: it must be backed by a real user turn, must not come from a
 * discussion, and must name exactly one live decision.
 */
function resolveExplicitSupersede(db, cand, sourceTurns, lookup) {
  const named = String(cand.supersedes || "").trim();
  if (!named) return null;
  const quote = String(cand.quote || "").trim();
  if (!quote) return { ok: false, skipped: "no-quote" };
  const hit = matchQuote(quote, sourceTurns, { roles: ["user"] });
  if (!hit) return { ok: false, skipped: "quote-not-in-source" };
  const sentence = String(hit.turn.text || "");
  /*
   * The explicit field is a claim about what is being replaced, not a licence to
   * retire something: the turn has to sound like a replacement too, judged by the
   * same sentence-level guards the heuristic path uses. A candidate that words
   * itself as a replacement ("负责人改为张三") must not authorise its own claim.
   */
  const context = replacementContext(sentence);
  if (!context.ok) {
    return { ok: false, skipped: context.skipped === "discussion-or-question" ? "discussion-or-question" : "no-replacement-wording" };
  }
  const directionWrong = (token) => Boolean(token) && context.to.has(token) && !context.away.has(token);
  // A plan the user put back is not replaced, even when the model names it.
  const retracted = (token) => Boolean(token) && context.keep.has(token);
  const named_by_id = String(named).trim();
  const deictic = DEICTIC_SUPERSEDE.test(named_by_id);
  const lower = named_by_id.toLowerCase();
  const all = [];
  const liveAll = [];
  for (const { id, payload } of lookup.rows("decision")) {
    if (payload.status === "archived") continue;
    const labels = decisionLabels(payload);
    const byId = String(id) === named_by_id;
    const byPartial = labels.some((label) => label.toLowerCase().includes(lower) || lower.includes(label.toLowerCase()));
    if (!deictic && !byId && !byPartial) continue;
    const isLive = supersedesIn(db, id).length === 0;
    if (deictic && isLive) liveAll.push({ id, label: labels[0] || named_by_id });
    if (byId || byPartial) {
      all.push({ id, label: labels[0] || named_by_id, live: isLive });
    }
  }
  if (!all.length) {
    /*
     * The model often answers with a deictic phrase instead of a label — the live
     * run of 2026-11-02 wrote "上一个方案" for a decision named 「方案 A」. If the
     * workspace has exactly one live decision, that phrase can only mean it; with
     * zero or several, guessing would hide a fact, so it stays unresolved.
     */
    if (deictic && liveAll.length === 1) {
      // "改用方案 B，上一个方案不要了" must not retire the plan being switched *to*.
      if (directionWrong(tokenOfLabel(liveAll[0].label))) {
        return { ok: false, skipped: "supersedes-wrong-direction", candidates: [liveAll[0].id] };
      }
      if (retracted(tokenOfLabel(liveAll[0].label))) {
        return { ok: false, skipped: "supersedes-retracted", candidates: [liveAll[0].id] };
      }
      return { ok: true, id: liveAll[0].id, label: liveAll[0].label, deictic: true };
    }
    if (deictic && liveAll.length > 1) {
      return { ok: false, skipped: "supersedes-ambiguous", candidates: liveAll.map((row) => row.id) };
    }
    return { ok: false, skipped: "supersedes-not-found", deictic };
  }
  const live = all.filter((row) => row.live);
  // Naming a decision that was already replaced is a different mistake from
  // naming a stranger: report it as such so the status says what happened.
  if (!live.length) return { ok: false, skipped: "supersedes-not-live", candidates: all.map((row) => row.id) };
  if (live.length > 1) return { ok: false, skipped: "supersedes-ambiguous", candidates: live.map((row) => row.id) };
  // The model may name the plan that is being switched *to*; that is the opposite
  // of replacing it (re-review P1-B).
  if (directionWrong(tokenOfLabel(live[0].label))) {
    return { ok: false, skipped: "supersedes-wrong-direction", candidates: [live[0].id] };
  }
  if (retracted(tokenOfLabel(live[0].label))) {
    return { ok: false, skipped: "supersedes-retracted", candidates: [live[0].id] };
  }
  return { ok: true, id: live[0].id, label: live[0].label };
}

/** "方案 B" -> "B", for comparing against the away/switch sets. */
function tokenOfLabel(label) {
  return (/^方案\s*(.+)$/.exec(String(label || ""))?.[1] || "").trim().toUpperCase();
}

/**
 * P route: record the intent, do not act on it.
 *
 * The node keeps the target list so the panel can offer a choice without
 * re-running the model, and `review` is what `listSupersedeProposals` scans.
 */
/**
 * Identity of the event that produced a write: a message id when the host has
 * one, otherwise the recorded sequence inside a session. Empty means the host
 * gave us nothing to tell a replay from a new turn.
 */
export function eventKeyOf(source) {
  const messageId = String(source?.messageId || "");
  if (messageId) return `message:${messageId}`;
  const seq = source?.seq;
  if (!Number.isSafeInteger(Number(seq)) || seq == null) return "";
  return `seq:${Number(seq)}:${String(source?.sessionId || "")}`;
}

/** Whether two writes come from the same host event (replay, not a new intent). */
export function isSameEventSource(left, right) {
  const a = eventKeyOf(left);
  if (!a) return false;
  return a === eventKeyOf(right);
}

function proposeSupersede(sink, newId, targetIds, report, { label, source, current } = {}) {
  const ids = targetIds.map(Number).filter((value) => Number.isFinite(value));
  const eventKey = eventKeyOf(source);
  const priorKey = String(current?.supersedeProposedFor || "");
  const rejected = (Array.isArray(current?.rejectedSupersedes) ? current.rejectedSupersedes : []).map(Number);
  /*
   * F87-01: a replay of the *same* event is not a new intent. Without this guard
   * the replay reused the node, cleared the tombstone and put the proposal back
   * on the list — so a rejection could be undone by the host retrying a window,
   * and the old generic request could then write the edge.
   *
   * Only two identified, *different* events establish a new generation. A
   * missing key on either side keeps the previous outcome, including when the
   * first proposal was already unlocated. A locator arriving later cannot prove
   * that the refused event was different.
   */
  const hasPriorOutcome = Boolean(priorKey || rejected.length || current?.review === SUPERSEDE_PROPOSED);
  const newEvent = Boolean(priorKey && eventKey && eventKey !== priorKey);
  const keepPriorOutcome = hasPriorOutcome && !newEvent;
  if (keepPriorOutcome && rejected.length) {
    report({ to: null, skipped: "proposal-rejected-replay", candidates: ids, ...(label ? { label } : {}) });
    return false;
  }
  if (keepPriorOutcome && current?.review === SUPERSEDE_PROPOSED) {
    // A replay or an unidentifiable continuation must not rewrite the proposal.
    report({ to: null, proposed: ids, ...(label ? { label } : {}) });
    return true;
  }
  try {
    sink.update(Number(newId), {
      review: SUPERSEDE_PROPOSED,
      proposedSupersedes: ids,
      // A new generation may re-propose a pair that was refused before; the
      // stale page is held off by the proposal ETag, not by a permanent tombstone.
      rejectedSupersedes: [],
      ...(eventKey ? { supersedeProposedFor: eventKey } : {}),
    });
  } catch (err) {
    /*
     * F87-03: a proposal the panel cannot see is not a proposal. The fact itself
     * is written either way, but claiming "proposed" while the list stays empty is
     * the kind of quiet lie this whole route exists to remove — report the
     * failure on the same counter that carries other refused replacements.
     */
    report({
      to: null,
      skipped: "proposal-failed",
      reason: String(err?.message || err),
      candidates: ids,
      ...(label ? { label } : {}),
    });
    return false;
  }
  report({ to: null, proposed: ids, ...(label ? { label } : {}) });
  return true;
}

function linkReplacementDecision(db, newId, cand, { lookup, intent = null, onSupersede, sink = memoryWriterFor(db), mode = "propose", source = null }) {
  if (cand.type !== "decision") return;
  if (supersedesOut(db, newId).length) return;
  const report = (row) => {
    if (typeof onSupersede === "function") onSupersede({ from: Number(newId), ...row });
  };
  if (!intent) return;
  if (!intent.replacement) {
    // The model said "replacement" but the user's sentence does not back it.
    report({ to: null, skipped: intent.skipped || "not-supported", sentence: intent.sentence || "" });
    return;
  }
  if (intent.explicit) {
    const targetId = Number(intent.explicit.id);
    if (targetId === Number(newId)) {
      report({ to: null, skipped: "supersedes-self" });
      return;
    }
    const target = db.get(targetId)?.payload;
    if (!target || target.status === "archived" || supersedesIn(db, targetId).length) {
      report({ to: null, skipped: "supersedes-not-live", candidates: [targetId] });
      return;
    }
    if (mode !== "auto") {
      // P: the model naming a target is an intent, not an authorisation.
      proposeSupersede(sink, newId, [targetId], report, { label: intent.explicit.label, source, current: db.get(Number(newId))?.payload });
      return;
    }
    try {
      sink.link(newId, targetId, EDGE_LABELS.supersedes);
    } catch {
      markForReview(sink, newId, "supersede-failed");
      report({ to: null, pending: true, reason: "supersede-failed", candidates: [targetId] });
      return;
    }
    report({ to: targetId, label: intent.explicit.label, via: "model", ...(intent.explicit.deictic ? { deictic: true } : {}) });
    return;
  }
  const { sentence } = intent;
  // Labels are matched inside the clause that asks for the replacement, not in the
  // whole sentence: a second clause about budgets must not name the target.
  const clauseText = (intent.clauses || [sentence]).join("；");
  const positions = intent.positions || cuePositions(clauseText);
  const candidateText = String(cand.text || "");
  const candidateIsReplacement = REPLACEMENT_CUES.test(candidateText);
  const context = intent.context || replacementContext(sentence);
  const away = context.ok ? context.away : new Set();
  const to = context.ok ? context.to : new Set();
  const tokenOf = tokenOfLabel;
  const mentionedIn = (text, label) => {
    const token = tokenOf(label);
    return text.includes(label) || (Boolean(token) && new RegExp(`(^|[^A-Za-z0-9])${token}([^A-Za-z0-9]|$)`).test(text));
  };
  /** Is this candidate about the same subject as the decision it would retire? */
  const mentionsNewPlan = [...to].some((token) => new RegExp(`(^|[^A-Za-z0-9])${token}([^A-Za-z0-9]|$)`).test(candidateText));
  const sameSubject = (payload, label) => {
    const targetName = String(payload?.name || "").trim().toLowerCase().replace(/\s+/g, "");
    const candidateName = String(cand.name || "").trim().toLowerCase().replace(/\s+/g, "");
    if (targetName && candidateName && (candidateName.includes(targetName) || targetName.includes(candidateName))) return true;
    // The candidate that states the new plan *is* the replacement, even when it
    // does not restate the old one ("本次上线使用方案 B") - re-review P1-C.
    return candidateIsReplacement || mentionedIn(candidateText, label) || mentionsNewPlan;
  };
  const targets = [];
  for (const { id, payload } of lookup.rows("decision")) {
    if (id === Number(newId) || payload.status === "archived") continue;
    const label = matchedLabel(payload, clauseText, positions);
    if (!label) continue;
    const token = tokenOf(label);
    // A plan the user put back ("刚才说错了，方案 A 继续使用") is not replaced.
    if (token && context.ok && context.keep?.has(token)) continue;
    // The plan being switched *to* is never the one being replaced.
    if (token && to.has(token) && !away.has(token)) continue;
    // When the sentence says which plan to stop using, only that plan may be retired.
    if (away.size && (!token || !away.has(token))) continue;
    /*
     * Sharing a sentence with a correction does not make a candidate a
     * correction: a budget fact about 方案 B names the new plan but replaces
     * nothing. Bind by subject (name, cue, or naming the target) instead.
     */
    if (!sameSubject(payload, label) || supersedesIn(db, id).length) continue;
    targets.push({ id, label });
  }
  if (!targets.length) {
    report({ to: null, skipped: "no-target", sentence });
    return;
  }
  if (targets.length > 1) {
    // More than one live node answers to that label. Do not chain, do not pick:
    // keep every existing fact current and let a person choose (P keeps the
    // candidates on the proposal instead of only naming a reason).
    if (mode !== "auto") {
      proposeSupersede(sink, newId, targets.map((row) => row.id), report, { source, current: db.get(Number(newId))?.payload });
      return;
    }
    markForReview(sink, newId, "ambiguous-supersede");
    report({ to: null, pending: true, reason: "ambiguous-supersede", candidates: targets.map((row) => row.id) });
    return;
  }
  const target = targets[0];
  if (mode !== "auto") {
    proposeSupersede(sink, newId, [target.id], report, { label: target.label, source, current: db.get(Number(newId))?.payload });
    return;
  }
  try {
    sink.link(newId, target.id, EDGE_LABELS.supersedes);
  } catch {
    // A half chain is worse than none: leave both current and ask for review.
    markForReview(sink, newId, "supersede-failed");
    report({ to: null, pending: true, reason: "supersede-failed", candidates: [target.id] });
    return;
  }
  report({ to: target.id, label: target.label });
}

/** Mark a decision as not-yet-confirmed so the short map never offers it. */
function markForReview(sink, id, reason) {
  try {
    sink.update(Number(id), { review: String(reason) });
  } catch {
    // Review marking is advisory; the fact itself is already written.
  }
}

function distillableTurns(turns) {
  return (turns || []).filter((t) => (t.role === "tool" || String(t.text || "").trim()) && (t.role !== "user" || !isToolDriveTurn(t.text)));
}

function isNoiseName(name) {
  const s = String(name || "").trim();
  if (!s) return true;
  if (PATH_NOISE_NAME.test(s) || FOLDERISH_NAME.test(s)) return true;
  if (/^session-[0-9a-f-]+$/i.test(s)) return true;
  if (/^ctx[_-]?(find|read|remember|link)$/i.test(s)) return true;
  return false;
}

function planNameOf(span) {
  const m = String(span || "").match(/方案\s*([A-Za-z0-9甲乙丙丁一二三四五六七八九十])(?![A-Za-z0-9_-])/u);
  return m ? `方案 ${m[1]}` : undefined;
}

function cueSpans(text, re) {
  const parts = String(text || "")
    .split(/(?<=[。！？\n])|(?<=\. )/u)
    .map((s) => s.trim())
    .filter(Boolean);
  const hits = parts.filter((p) => re.test(p));
  return hits.length ? hits : [String(text || "").trim()].filter(Boolean);
}

function cueSpan(text, re) {
  return cueSpans(text, re)[0] || String(text || "").trim();
}

function adjacentLinkName(span, turnText) {
  const parts = String(turnText || "")
    .split(/(?<=[。！？\n])|(?<=\. )/u)
    .map((s) => s.trim())
    .filter(Boolean);
  const idx = parts.indexOf(span);
  if (idx < 0) return undefined;
  for (const neighbor of [parts[idx - 1], parts[idx + 1]]) {
    if (!neighbor || PREFERENCE_CUES.test(neighbor) || DECISION_CUES.test(neighbor)) continue;
    const name = collectNames(neighbor, 1)[0]?.name;
    if (name) return name;
  }
  return undefined;
}

function linkNameOf(span, turnText, uniqueTurn, { inSpanOnly = false } = {}) {
  const inSpan = collectNames(span, 1)[0]?.name;
  if (inSpan) return inSpan;
  if (inSpanOnly) return undefined;
  return (
    adjacentLinkName(span, turnText) ||
    (uniqueTurn ? collectNames(turnText, 1)[0]?.name : undefined)
  );
}

export function firstEntityName(text) {
  return collectNames(text, 1)[0]?.name;
}

function collectNames(text, min = 2) {
  const counts = new Map();
  const s = String(text || "");
  NAME_RE.lastIndex = 0;
  let match;
  while ((match = NAME_RE.exec(s))) {
    const name = (match[1] || match[2] || match[3] || match[4] || match[5] || "").trim();
    if (!name || NAME_STOP.has(name.toUpperCase()) || isNoiseName(name)) continue;
    if (/^E[A-Z]{3,}$/.test(name)) continue;
    if (name.length < 2) continue;
    const key = name.toLowerCase();
    const cur = counts.get(key) || { name, n: 0 };
    cur.n += 1;
    counts.set(key, cur);
  }
  return [...counts.values()].filter((row) => row.n >= min);
}

/**
 * True when one user turn cannot carry a durable fact: short continuation
 * phrasing, no explicit cue, and nothing that looks like a name or code.
 */
// Only complete, content-free utterances qualify. Prefixes, pronouns and
// unrecognised wording are evidence of uncertainty, never proof of emptiness.
const EMPTY_UTTERANCE = /^(?:继续|接着|往下|下一步|开始|动手|推进|好的|好|收到|谢谢|嗯|哦|ok|okay|ack|thanks|thank you|go on|continue|next|carry on)[\s.!！。?？]*$/i;
export function isFillerTurn(text) {
  const value = String(text || "").replace(/\s+/g, " ").trim();
  return !value || EMPTY_UTTERANCE.test(value);
}

/*
 * ---- B1: observational event scoring --------------------------------------
 *
 * Scores are diagnostics, not permission to discard or reorder a window.
 * The original events always reach the existing extraction/content gate.
 * A zero describes a whitelist match; it does not prove the absence of facts.
 */

/*
 * Audit F2, option B (2026-11-04): the shell / slash-command / path / URL / CJK
 * shape rules were removed. "Shaped like a command" never proved "carries no
 * fact", and the zeros they produced could not be recovered.
 */

/**
 * Score one event text: 0 = filler-shaped, 1 = possible content, 2 = explicit cue.
 *
 * `rule` is returned for auditing: every zero can be traced to one complete
 * whitelist entry, never to a prefix or a heuristic score.
 */
export function screenEventDetail(text) {
  const value = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!value) return { score: 0, rule: "empty" };
  // An explicit preference/decision cue has the highest diagnostic score.
  if (PREFERENCE_CUES.test(value) || DECISION_CUES.test(value)) return { score: 2, rule: "cue" };
  if (value.length > 120) return { score: 1, rule: "long" };
  /*
   * The historical command/path/URL shape rules were removed after audit F2.
   * Only narrow filler/greeting/punctuation matches score zero now, and even
   * those scores cannot remove events from extraction.
   */
  /*
   * Punctuation and whitespace only — `\p{P}` / `\p{Z}`, not "anything that is not
   * a letter". The second audit pointed out that ✅ / ❌ / 👍 are symbols (`\p{S}`)
   * and were being scored 0; an emoji reply does carry a verdict.
   */
  if (/^[\p{P}\p{Z}\s]+$/u.test(value)) return { score: 0, rule: "punctuation" };
  if (EMPTY_UTTERANCE.test(value)) return { score: 0, rule: "filler" };
  if (CHITCHAT_CUES.test(value)) return { score: 0, rule: "chitchat" };
  return { score: 1, rule: "content" };
}

/** The public shape promised by the work order. */
export function screenEvent(text) {
  return screenEventDetail(text).score;
}

/**
 * Score a whole extraction window without changing its contents or order.
 *
 * Turns are grouped under their user turn so a reply keeps the message it
 * answers; a group scores the maximum of its user text, and any group holding a
 * tool result is at least 1. `wouldDrop` describes the retired all-zero-window
 * policy only; `dropped` and `promoted` stay empty/zero for compatibility.
 */
export function screenTurns(turns) {
  const groups = [];
  for (const turn of turns || []) {
    const isUser = turn?.role === "user";
    if (isUser || !groups.length) {
      const detail = isUser ? screenEventDetail(turn.text) : { score: 0, rule: "tool-only" };
      groups.push({ turns: [turn], score: detail.score, rule: detail.rule });
      continue;
    }
    groups[groups.length - 1].turns.push(turn);
  }
  for (const group of groups) {
    if (group.turns.some((turn) => turn?.role === "tool") && group.score === 0) {
      group.score = 1;
      group.rule = "tool-evidence";
    }
  }
  const zeros = groups.filter((group) => group.score === 0);
  const wholeWindowZero = groups.length > 0 && zeros.length === groups.length;
  /*
   * F86-05: a group that only survived because it carried a tool result is not
   * visible anywhere else — `counts` reports the score *after* promotion and
   * `audit` only lists the zeros that stayed zero. Without this counter "a zero
   * was kept" can only be reconstructed from the raw text plus the gate reason.
   */
  const keptByToolEvidence = groups.filter((group) => group.rule === "tool-evidence").length;
  return {
    mode: "score-only",
    turns: [...(turns || [])],
    dropped: [],
    promoted: keptByToolEvidence,
    keptByToolEvidence,
    wouldDrop: wholeWindowZero ? zeros.flatMap((group) => group.turns) : [],
    counts: { scored0: zeros.length, scored1: groups.filter((g) => g.score === 1).length, scored2: groups.filter((g) => g.score === 2).length },
    // runExtract keeps at most three rows in the workspace's in-memory status.
    audit: zeros.map((group) => ({
      rule: group.rule,
      score: 0,
      text: String(group.turns[0]?.text || "").replace(/\s+/g, " ").slice(0, 120),
      turns: group.turns.length,
      wouldDrop: wholeWindowZero,
      dropped: false,
    })),
  };
}

export function shouldExtractBatch(turns) {
  const usable = distillableTurns(turns);
  if (!usable.length) return { call: false, reason: "empty" };
  if (usable.some((t) => t.role === "tool")) return { call: true, reason: "tool-evidence" };
  if (usable.some((t) => !isFillerTurn(t.text))) return { call: true, reason: "window-content" };
  return { call: false, reason: "filler-only" };
}

function turnsText(turns) {
  return (turns || [])
    .map((t) => t.role === "tool" && memoryReadTool(t.name)
      ? `tool (${t.name}; existing memory, not independent evidence): ${t.text || ""}`
      : `${t.role}: ${t.text || ""}`)
    .join("\n");
}

const TRANSCRIPT_LIMIT = 2400;

// Track positions by source content, since another process can append or
// reorder recorded turns while the provider is answering. Keep the original
// turns intact for quote matching, tool attribution and manual review.
function nextTranscript(turns, previous = {}) {
  const offsets = { ...previous };
  const page = [];
  let remaining = TRANSCRIPT_LIMIT;
  for (const turn of turns) {
    const key = sourceReviewKey([turn]);
    const text = String(turn.text || "").replace(/\s+/g, " ").trim();
    const offset = offsets[key] ?? 0;
    if (offset === text.length + 1) continue; // Also accounts for empty tool results.
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > text.length) throw new Error("Invalid pending transcript position");
    const label = turnsText([{ ...turn, text: "" }]);
    const room = remaining - label.length - (page.length ? 1 : 0);
    if (page.length && (room < 2 || text.length - offset > room)) return { page, offsets, more: true };
    if (room < 2) throw new Error("Extraction source label exceeds the prompt budget");
    let end = Math.min(text.length, offset + room);
    if (end < text.length) {
      // Prefer a sentence boundary. For unbroken text repeat a quote-sized
      // margin on the next page so a fact crossing the cut can still be read.
      const part = text.slice(offset, end);
      const boundary = Math.max(...["。", "！", "？", "；", ". ", "! ", "? ", "; "].map(mark => part.lastIndexOf(mark))) + 1;
      if (boundary >= room / 2) end = offset + boundary;
      else if (/[\uD800-\uDBFF]/u.test(text[end - 1])) end--;
      let next = boundary >= room / 2 ? end : end - Math.min(MAX_LINE_CHARS, Math.floor((end - offset) / 2));
      if (/[\uDC00-\uDFFF]/u.test(text[next])) next--;
      if (next <= offset) throw new Error("Extraction source exceeds the prompt budget");
      offsets[key] = next;
      page.push({ ...turn, text: text.slice(offset, end) });
      return { page, offsets, more: true };
    }
    page.push({ ...turn, text: text.slice(offset) });
    offsets[key] = text.length + 1;
    remaining = room - (text.length - offset);
  }
  return { page, offsets, more: false };
}

function precedingUserText(usable, toolTurn) {
  const idx = usable.indexOf(toolTurn);
  const end = idx < 0 ? usable.length : idx;
  for (let i = end - 1; i >= 0; i--) {
    if (usable[i].role === "user") return String(usable[i].text || "");
  }
  return "";
}

function withoutQuotedReadRequests(value) {
  const text = String(value || "");
  const quotes = /"[^"]*"|“[^”]*”|「[^」]*」|『[^』]*』|‘[^’]*’/gu;
  let end = 0, kept = "";
  for (const quote of text.matchAll(quotes)) {
    const prefix = text.slice(end, quote.index).split(/[。！？!?；;，,\n]/u).at(-1);
    if (!isReadReferenceRequest(prefix + quote[0])) continue;
    kept += text.slice(end, quote.index - prefix.length);
    end = quote.index + quote[0].length;
    // Leave independent instructions after the quoted memory in the same turn.
    end += text.slice(end).match(/^\s*(?:(?:这条|那条)?(?:现有|旧|已存)?(?:记忆|原文|内容|记录))?\s*[。！？!?；;，,]?\s*/u)[0].length;
  }
  return kept + text.slice(end);
}

function fixedSettingSubject(statement) {
  if (/临时|本次|假设|假如|如果|可能|例如|示例|旧|之前|并非|不要|不是|是否|复述|引用/u.test(statement)) return "";
  const setting = /^([\p{L}\d_.-]{2,64})\s*的\s*[\p{L}\d_-]{2,40}\s*固定为\s*\d+(?:\.\d+)?\s*(?:%|毫秒|秒|分钟|小时|天|次|条|个|字节|ms|MB|GB)?[。.；;]?$/u;
  return setting.exec(statement)?.[1] || "";
}

export function ruleCandidates(turns, { toolRecovery = true } = {}) {
  const out = [];
  const usable = distillableTurns(turns);
  const users = usable.filter(turn => turn.role === "user").map(turn => ({ ...turn, text: withoutQuotedReadRequests(turn.text) }));

  for (const turn of users) {
    const text = String(turn.text || "").trim();
    if (!text || CHITCHAT_CUES.test(text)) continue;
    const prefSpans = PREFERENCE_CUES.test(text) ? cueSpans(text, PREFERENCE_CUES) : [];
    const decisionSpans = DECISION_CUES.test(text) ? cueSpans(text, DECISION_CUES) : [];
    const uniqueTurn = prefSpans.length + decisionSpans.length <= 1;

    // A fixed, numeric project setting can stand alone at the end of a long
    // transcript page. Preserve the user's complete assertion even when the
    // model returns an empty page. Questions, quotations and temporary or
    // hypothetical settings must still go through the ordinary evidence gate.
    for (const statement of assertionSentences(text)) {
      const linkName = fixedSettingSubject(statement);
      if (linkName) out.push({type:"decision", text:statement, quote:statement, linkName, linkLabel:EDGE_LABELS.decided, via:"rule"});
    }

    for (const span of prefSpans) {
      if (looksSecret(span)) continue;
      if (ONESHOT_CUES.test(span) && !PREFERENCE_CUES.test(span)) continue;
      out.push({
        type: "preference",
        text: span,
        quote: span.slice(0, 120),
        linkName: linkNameOf(span, text, uniqueTurn, { inSpanOnly: true }),
        linkLabel: EDGE_LABELS.about,
        via: "rule",
      });
    }

    for (const span of decisionSpans) {
      if (looksSecret(span) || ONESHOT_CUES.test(span)) continue;
      const plan = planNameOf(span);
      if (plan) {
        out.push({
          type: "entity",
          name: plan,
          text: plan,
          via: "rule",
        });
      }
      const object = linkNameOf(span, text, uniqueTurn) || plan;
      out.push({
        type: "decision",
        name: object,
        text: span,
        linkName: object,
        linkLabel: EDGE_LABELS.decided,
        quote: span.slice(0, 120),
        via: "rule",
      });
    }
  }

  for (const row of collectNames(turnsText(users))) {
    out.push({
      type: "entity",
      name: row.name,
      text: row.name,
      via: "rule",
    });
  }

  /*
   * "tool X failed then succeeded" recoveries. Off by request: the rule fires on
   * any failed + succeeded pair in one turn, which in practice is every routine
   * debugging step, and the resulting rows ("grep failed then succeeded") hold no
   * fact anyone can reuse. They are still ordinary candidates when the operator
   * leaves the switch on, so the default keeps the historical behaviour.
   */
  if (toolRecovery) {
    const byTurn = new Map();
    for (const turn of usable) {
      if (turn.role !== "tool" || memoryReadTool(turn.name) || memoryWriteTool(turn.name)) continue;
      const key = `${turn.turn ?? 0}:${turn.name || ""}`;
      const list = byTurn.get(key) || [];
      list.push(turn);
      byTurn.set(key, list);
    }
    for (const list of byTurn.values()) {
      const failed = list.find((t) => t.ok === false);
      const ok = list.find((t) => t.ok === true);
      if (!failed || !ok) continue;
      const around = usable
        .filter((t) => t.role === "user" && (t.turn === failed.turn || t.turn === ok.turn))
        .map((t) => t.text)
        .join(" ");
      const nearby = precedingUserText(usable, failed);
      const linkName =
        collectNames(`${failed.text || ""} ${ok.text || ""}`, 1)[0]?.name ||
        collectNames(around, 1)[0]?.name ||
        collectNames(nearby, 1)[0]?.name;
      out.push({
        type: "experience",
        name: failed.name || "tool",
        text: `${failed.name || "tool"} failed then succeeded`,
        fail: clip(failed.text, 160),
        fix: clip(ok.text, 160),
        linkName,
        linkLabel: EDGE_LABELS.fixed,
        via: "rule",
      });
    }
  }

  return out;
}

/*
 * Absolute dates the model writes must come from the conversation. A-5 caught
 * "On 2026-04-06 (per conversation context), user corrected: ..." in a session
 * that happened on 2026-10-30. The date is dropped and reported; the fact stays,
 * because dropping the whole fact would be a bigger loss than a missing date.
 */
/* Date parsing lives in one place, with an explicit anchor (lib/date-parse.js). */

/*
 * A date is only allowed when the user's own sentence supports it:
 *   - the same calendar date was written in the window, or
 *   - that sentence has exactly one determinate relative expression and the date
 *     equals what it resolves to from *that turn's* timestamp.
 * The old wide-window allowance ("somewhere between now-7d and now+400d") is
 * gone: it let "明天复盘" authorise 2027-03-01 (F-W02).
 */
function scrubUnsupportedDates(text, { windowText = "", sentence = "", anchorMs = null } = {}) {
  const found = absoluteDates(text);
  if (!found.length) return { text, removed: [], adjusted: [] };
  const allowed = allowedDateKeys({ sentence, anchorMs, windowText });
  const bad = found.filter((row) => !row.key || !allowed.has(row.key));
  if (!bad.length) return { text, removed: [], adjusted: [] };
  let out = String(text);
  for (const row of bad) {
    const raw = row.raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // Prefix form: "On 2026-04-06, ..." / "2026-04-06 时，..." / "在 2026-04-06，..."
    // The trailing connector belongs to the date: dropping "2026-07-13 起采用方案 B"
    // without also dropping "起" left "起采用方案 B" in a live run (W7).
    out = out.replace(new RegExp(`(?:^|[。！？\\n])\\s*(?:On\\s+|on\\s+|在\\s*)?${raw}\\s*(?:时|当天|当日|起|开始|起算)?\\s*[,，、]?\\s*`, "g"), (m) => (m.startsWith("\n") ? "\n" : ""));
    // Parenthesised / trailing forms, then the bare token.
    out = out.replace(new RegExp(`[（(]\\s*${raw}\\s*[)）]`, "g"), "");
    out = out.replace(new RegExp(`\\s*[,，、]?\\s*${raw}\\s*(?:时|当天|当日)?`, "g"), "");
  }
  // A removed prefix date can also leave a leading connector behind.
  out = out.replace(/\s{2,}/g, " ").replace(/^[\s,，、。;；:：]*(?:起|开始|起算)(?=[^\s])?/, "").replace(/^[\s,，、。;；:：]+/, "").replace(/[\s,，、]+$/g, "").trim();
  return {
    text: out,
    removed: bad.map((row) => row.key || row.raw),
    adjusted: bad.map((row) => ({
      raw: row.raw,
      key: row.key,
      // "not a real date" and "no source supports it" are different defects.
      reason: row.key ? "unsupported-date" : "invalid-date",
    })),
  };
}

function hasStandingSettingEvidence(candidate, text) {
  const turn = candidate.evidenceTurn;
  if (candidate.via !== "model" || turn?.role !== "user") return false;
  const normalize = value => exactWords(value).replace(/[。.!！]+$/u, "").trim();
  const body = normalize(text);
  const quote = normalize(candidate.quote);
  if (!body || !quote) return false;
  return splitSentences(turn.text).flatMap(sentence => sentence.split(/[；;]/u)).some(value => {
    const clause = value.trim();
    const heading = clause.match(STANDING_SETTING)?.[0];
    // Match the actual setting after the declaration. A standing setting in
    // another clause cannot authorize a temporary or paraphrased candidate.
    return heading && normalize(clause.slice(heading.length)) === body && normalize(clause).includes(quote);
  });
}

export function filterCandidates(candidates, { importFile = false, explicit = false, onSkip, onAdjust, requireSource = false, onUnverified, reuseRead, sourceText = "", sourceTurns = [], onDeferred, originals } = {}) {
  const skip = (reason, raw) => {
    if (typeof onSkip !== "function") return;
    // A secret's own text must not travel into logs or status: report the shape
    // ("type=decision, 40 chars") and nothing else.
    const text = String(raw?.text || raw?.name || "");
    onSkip({
      reason,
      type: String(raw?.type || ""),
      length: text.length,
      preview: reason === "secret" || reason === "source-unverified" ? "<redacted>" : clip(text, 40),
    });
  };
  const seen = new Set();
  const out = [];
  const caps = importFile || explicit
    ? { entity: 24, preference: 24, decision: 12, experience: 8 }
    : { entity: 8, preference: 8, decision: 6, experience: 4 };
  const used = { entity: 0, preference: 0, decision: 0, experience: 0 };
  for (const input of candidates || []) {
    let raw = input;
    if (!raw || !WRITE_TYPES.has(raw.type)) continue;
    let text = String(raw.text || raw.name || "").trim();
    if (!text) continue;
    if (raw.type === "entity" && isNoiseName(raw.name || text)) continue;
    /*
     * The credential gate runs FIRST, before anything can quote this text back.
     * It used to run after the date scrub, and an adjusted.preview built from a
     * secret-looking candidate was then served by /status (review R-05).
     */
    const preGate = sanitizeForWrite(`${text}\n${raw.fail || ""}\n${raw.fix || ""}\n${raw.quote || ""}`);
    if (!preGate.ok && preGate.reason !== "empty") { skip(preGate.reason, raw); continue; }
    /*
     * Anchor the date check on the sentence that supports this candidate: the
     * matched user turn gives both the wording ("明天") and its own timestamp.
     * Another sentence's relative expression cannot authorise this candidate.
     */
    const sourceHit = raw.quote ? matchQuote(String(raw.quote), sourceTurns, { roles: ["user"] }) : null;
    const sentence = sourceHit ? String(sourceHit.turn.text || "") : "";
    const anchorMs = sourceHit?.turn?.at ? Date.parse(sourceHit.turn.at) : null;
    const scrubbed = scrubUnsupportedDates(text, { windowText: sourceText, sentence, anchorMs });
    if (scrubbed.removed.length) {
      // Nothing left once the invented date is gone: refuse rather than store a stub.
      if (scrubbed.text.length < 6) {
        skip(scrubbed.adjusted[0]?.reason || "unsupported-date", { ...raw, text });
        continue;
      }
      text = scrubbed.text;
      if (typeof onAdjust === "function") {
        // The preview is diagnostics, and diagnostics must not become the leak:
        // a value that would be refused today is reported as redacted instead.
        const previewGate = sanitizeForWrite(String(text || ""));
        onAdjust({
          reason: scrubbed.adjusted[0]?.reason || "unsupported-date",
          type: String(raw.type || ""),
          removed: scrubbed.removed,
          details: scrubbed.adjusted,
          preview: previewGate.ok ? clip(text, 40) : "<redacted>",
        });
      }
    }
    const blob = `${text}\n${raw.fail || ""}\n${raw.fix || ""}\n${raw.quote || ""}`;
    const gate = sanitizeForWrite(blob);
    if (!gate.ok && gate.reason !== "empty") { skip(gate.reason, raw); continue; }
    if (requireSource && (raw.via === "model" || text.length > MAX_LINE_CHARS)) {
      const proof = candidateEvidence({ ...raw, text }, sourceTurns);
      const evidence = proof.supported ? proof : reuseRead?.({...raw,text}) || proof;
      // A shared prefix can hide two different decisions at the end. Preserve
      // the full candidate for explicit review instead of indexing a fragment.
      const reason = text.length > MAX_LINE_CHARS ? "candidate-too-long" : evidence.reason;
      if (!evidence.supported || reason === "candidate-too-long") {
        const held = { type: raw.type, name: clip(raw.name || "", 80), text, quote: clip(raw.quote || "", 160),
          linkName: clip(raw.linkName || '', 80), linkLabel: clip(raw.linkLabel || '', 32), supersedes: clip(raw.supersedes || '', 80),
          fail: clip(raw.fail || '', 200), fix: clip(raw.fix || '', 200), aliases: (Array.isArray(raw.aliases) ? raw.aliases : []).slice(0, 8).map(value => clip(value, 80)), reason };
        if (!sanitizeForWrite(JSON.stringify(held)).ok) { skip('secret', raw); continue; }
        onUnverified?.(held);
        skip(reason, raw);
        continue;
      }
      raw = { ...raw, quote: evidence.quote, evidenceTurn: evidence.turn, reusedReadId:evidence.reusedReadId };
      if (raw.type === "decision" && !raw.linkName && evidence.turn?.text?.includes(text)) {
        raw.linkName = fixedSettingSubject(text);
      }
    }
    if (raw.type === "preference" && !explicit) {
      const blob = `${raw.text || ""} ${raw.quote || ""}`;
      const cue = PREFERENCE_CUES.test(blob);
      if (CHITCHAT_CUES.test(String(raw.text || "").trim())) continue;
      if (ONESHOT_CUES.test(blob) && !cue) continue;
      if (!importFile && !cue && !(requireSource && hasStandingSettingEvidence(raw, text))) continue;
    }
    // A rule may already have supplied the subject explicitly named in the
    // same sentence. An otherwise identical model copy without a link must
    // not create a second live target for a later replacement.
    if (!raw.linkName && raw.via === "model" && raw.evidenceTurn) {
      const matches = out.filter(other => other.via === "rule" && other.type === raw.type
        && other.text === text && other.evidenceTurn === raw.evidenceTurn
        && other.linkName && text.includes(other.linkName));
      if (matches.length === 1) {
        raw = {...raw,linkName:matches[0].linkName,linkLabel:matches[0].linkLabel};
      }
    }
    const key = JSON.stringify([raw.type, (raw.name || "").toLowerCase(), text,
      normalizeEntityName(raw.linkName), relationFor(raw)]);
    if (seen.has(key)) continue;
    seen.add(key);
    if (used[raw.type] >= caps[raw.type]) {
      onDeferred?.(input);
      continue;
    }
    used[raw.type] = (used[raw.type] || 0) + 1;
    const evidenceTurn = raw.evidenceTurn || (raw.via === "rule" ? sourceHit?.turn : undefined);
    out.push({
      via: raw.via,
      type: raw.type,
      name: raw.name ? String(raw.name).slice(0, 80) : undefined,
      text: clip(text, explicit ? EXPLICIT_LINE_CHARS : MAX_LINE_CHARS),
      linkName: raw.linkName ? String(raw.linkName).slice(0, 80) : undefined,
      linkLabel: raw.linkLabel || undefined,
      fail: raw.fail ? clip(raw.fail, 200) : undefined,
      fix: raw.fix ? clip(raw.fix, 200) : undefined,
      until: raw.until ? String(raw.until).slice(0, 40) : undefined,
      // A display ellipsis would break literal matching against the source.
      quote: raw.quote ? String(raw.quote).replace(/\s+/g, " ").trim().slice(0, 160).trimEnd() : undefined,
      ...(evidenceTurn ? { evidenceTurn } : {}),
      ...(raw.reusedReadId ? {reusedReadId:raw.reusedReadId} : {}),
      // Which earlier decision this one replaces, as named by the model.
      supersedes: raw.supersedes ? String(raw.supersedes).slice(0, 80) : undefined,
      aliases: Array.isArray(raw.aliases) ? raw.aliases.map(String).slice(0, 8) : undefined,
    });
    originals?.set(out.at(-1), input);
  }
  return out;
}

/** Only discard a same-window instruction wrapper after its fact survived all gates and caps. */
export function coalesceRuleCopies(candidates, onSkip) {
  const normalized = value => String(value || '').trim().replace(/[。.!！；;]+$/u, '').trim();
  const replacements = new Map();
  const kept = candidates.filter(rule => {
    if (rule.via !== 'rule' || rule.type !== 'preference' || rule.fail || rule.fix || rule.until || rule.supersedes || rule.aliases?.length) return true;
    let body = String(rule.text || '').trim();
    body = body.replace(/^请(?:读一下|读取)[^。！？\n；;]{1,60}[这那]条记忆[；;]\s*/u, '');
    const stripped = body.replace(/^(?:另外\s*)?(?:请\s*)?(?:记住|remember (?:this|that|to)\b)\s*[:：,，]?\s*/iu, '');
    if (stripped === body || !normalized(stripped)) return true;
    const covered = candidates.find(other => other !== rule && other.via === 'model' && (other.type !== 'entity' || normalized(other.name) !== normalized(other.text))
      && normalized(other.text) === normalized(stripped)
      && (!rule.linkName || rule.linkName === other.linkName || rule.linkName === other.name));
    if (covered) {
      // An explicit remember instruction already supplies the preference type.
      // A model's full setting sentence is not a second, separately named entity.
      if (covered.type === 'entity') replacements.set(covered,{...covered,type:'preference'});
      onSkip?.({reason:'rule-model-redundant',type:rule.type,length:rule.text.length,preview:'<covered-by-admitted-fact>'});
    }
    return !covered;
  });
  return kept.map(candidate=>replacements.get(candidate) || candidate);
}

const MODEL_TEXT_FIELDS = ["name", "text", "quote", "linkName", "linkLabel", "fail", "fix", "supersedes"];

function validModelCandidate(item) {
  return WRITE_TYPES.has(item?.type)
    && MODEL_TEXT_FIELDS.every(key => item[key] == null || typeof item[key] === "string")
    && Boolean(item.text?.trim() || (item.type === "entity" && item.name?.trim()))
    && (item.aliases == null || (Array.isArray(item.aliases) && item.aliases.every(alias => typeof alias === "string")));
}

function decodeModelAnswer(raw) {
  const text = String(raw || "").trim();
  // Tolerate surrounding prose, but never strip unmatched JSON delimiters
  // from a truncated response and acknowledge only its first complete object.
  const body = text.match(/[{}[\]][\s\S]*[{}[\]]/)?.[0];
  if (!body) return { candidates: [], invalid: true };
  let parsed;
  try {
    parsed = JSON.parse(body);
  } catch {
    return { candidates: [], invalid: true };
  }
  const list = Array.isArray(parsed) ? parsed : parsed?.candidates;
  if (!Array.isArray(list)) return { candidates: [], invalid: true };
  const candidates = list.filter(validModelCandidate).map(item => ({ ...item, via: "model" }));
  return { candidates, invalid: candidates.length !== list.length };
}

export function parseModelJson(raw) {
  return decodeModelAnswer(raw).candidates;
}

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

function relationFor(candidate) {
  if (!candidate.linkName || candidate.type === "entity") return "";
  return candidate.linkLabel || (candidate.type === "decision" ? EDGE_LABELS.decided
    : candidate.type === "experience" ? EDGE_LABELS.fixed : EDGE_LABELS.about);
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

function validPendingLink(link) {
  return Number.isSafeInteger(link?.factId) && link.factId > 0
    && typeof link.fingerprint === "string" && /^[a-f0-9]{64}$/.test(link.fingerprint)
    && BUSINESS_EDGES.includes(link.label)
    && typeof link.name === "string" && link.name.length <= 80 && !!normalizeEntityName(link.name)
    && sanitizeForWrite(link.name).ok;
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

// Only first-party reads are known to contain already-stored memory. Unknown or
// third-party tools remain independent evidence, including on pending replay.
function exactWords(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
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
