/** Pending extraction windows, source-review history, ETags and atomic state persistence. */
import { mkdirSync, readFileSync, realpathSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { clip, nowIso } from "./schema.js";
import { sanitizeForWrite } from "./hygiene.js";
import { getOpenWorkspaceDb } from "./store.js";
import { storedPayload, storedRows } from "./write-lookup.js";
import { readDerived, writeDerived } from "./derived-cache.js";
import { acquireWorkspaceLock } from "./workspace-lock.js";
import { WRITE_TYPES, validModelCandidate, validPendingLink } from "./extract-shared.js";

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
