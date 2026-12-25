/** Explicit source review. Insert-only: confirmation never retires, merges or deletes existing facts. */
import { createHash } from 'node:crypto';
import { EXPLICIT_LINE_CHARS, MAX_LINE_CHARS, loadPendingWindows, pendingCandidateId, pendingReviewEtag, sourceReviewKey, updatePendingWindows } from './extract.js';
import { candidateEvidence, buildSource } from './source-events.js';
import { sanitizeForWrite } from './hygiene.js';
import { findByUri } from './store.js';
import { memoryWriterFor } from './memory-writer.js';

const fail = (status, code, message) => { throw Object.assign(new Error(message), {status, code}); };
export function validatePendingReviewRequest(request) {
  if (!request || Array.isArray(request) || Object.keys(request).some(k=>!['action','sessionId','candidateId','etag','evidence'].includes(k))
    || !['verify','confirm','dismiss'].includes(request.action) || typeof request.sessionId !== 'string'
    || request.sessionId.length > 200 || !/^[a-f0-9]{64}$/.test(request.candidateId || '') || !/^[a-f0-9]{64}$/.test(request.etag || ''))
    fail(400,'PENDING_REVIEW_INVALID','Invalid review request.');
  const evidence = request.evidence === undefined ? '' : request.evidence;
  if (typeof evidence !== 'string' || evidence.length > 2000 || (request.action === 'verify' && !evidence.trim()))
    fail(400,'PENDING_REVIEW_EVIDENCE_REQUIRED','Add supporting evidence before checking.');
  if (evidence && !sanitizeForWrite(evidence).ok) fail(422,'PENDING_REVIEW_SECRET','Evidence contains a secret or unsupported content.');
  return evidence;
}

export async function reviewPending(cwd, db, request, {writer} = {}) {
  const evidence = validatePendingReviewRequest(request);
  let result;
  await updatePendingWindows(cwd, async (state,stage) => {
    const prior=state.reviews.find(r=>r.sessionId===request.sessionId&&r.candidateId===request.candidateId
      && (r.requestEtag===request.etag || r.retryEtag===request.etag)
      &&r.action===request.action&&r.evidenceHash===sourceReviewKey([evidence]));
    if(prior) {result={ok:true,settled:true,nodeId:prior.nodeId,action:prior.action,replayed:true};return state;}
    const row = state.windows.find(w => String(w.sessionId || '') === request.sessionId);
    if (!row || (pendingReviewEtag(cwd,row) !== request.etag && row.reviewIntent?.requestEtag !== request.etag))
      fail(409,'PENDING_REVIEW_STALE','This source window changed. Refresh before reviewing.');
    const intent = row.reviewIntent;
    const evidenceHash = sourceReviewKey([evidence]);
    if (intent && (intent.candidateId !== request.candidateId || intent.action !== request.action || intent.evidenceHash !== evidenceHash))
      fail(409,'PENDING_REVIEW_CONFLICT','Retry the interrupted review with its original action and evidence first.');
    const candidate = row.unverified?.find(c => pendingCandidateId(c) === request.candidateId);
    if (!candidate) fail(409,'PENDING_REVIEW_STALE','This candidate is no longer pending.');
    if (!row.turns.some(turn=>turn.producer !== 'pending-review')) fail(422,'PENDING_REVIEW_SOURCE_MISSING','The original source window is missing; inspect it before confirming.');
    if (!['preference','entity','decision','experience'].includes(candidate.type) || !String(candidate.text || '').trim()
      || !sanitizeForWrite(JSON.stringify(candidate)).ok)
      fail(422,'PENDING_REVIEW_INVALID_CANDIDATE','The stored candidate cannot be confirmed safely.');
    const limit = candidate.reason === 'candidate-too-long' ? EXPLICIT_LINE_CHARS : MAX_LINE_CHARS;
    if (request.action !== 'dismiss' && candidate.text.length > limit)
      fail(422,'PENDING_REVIEW_INVALID_CANDIDATE','Save the individual facts separately before dismissing this oversized candidate.');
    const at = intent?.at || new Date().toISOString();
    const previouslyChecked = row.sourceReviewKey === sourceReviewKey(row.turns);
    const turn = {role:'user',text:request.action === 'verify' ? evidence.trim() : candidate.text, at, recorded:false,
      pendingEventId:`review-${request.candidateId}-${sourceReviewKey([evidence])}`, producer:'pending-review'};
    const turns = request.action === 'dismiss' ? row.turns : [...row.turns, turn];
    const checked = request.action === 'verify' ? candidateEvidence({...candidate,quote:evidence.trim()},[turn]) : null;
    if (checked && !checked.supported) {
      result={ok:true,settled:false,code:'SOURCE_STILL_UNVERIFIED'};
      return {...state,windows:state.windows.map(w => w === row ? {...row,turns,sourceReviewKey:previouslyChecked ? sourceReviewKey(turns) : null,reviewComplete:false} : w)};
    }
    // Keep the legacy URI for existing pending windows. Freeze its source
    // identity before the first insert so appended turns cannot change it.
    const originals = row.turns.filter(t => t.producer !== 'pending-review');
    const byKey = new Map(originals.map(t => [sourceReviewKey([t]),t]));
    const sourceTurns = intent ? intent.sourceKeys.map(key => byKey.get(key)) : originals;
    if (!sourceTurns.length || sourceTurns.some(t => !t))
      fail(409,'PENDING_REVIEW_SOURCE_CHANGED','The original review sources changed.');
    const sourceKeys = sourceTurns.map(t => sourceReviewKey([t]));
    const op = createHash('sha256').update(JSON.stringify([request.sessionId,request.candidateId,sourceReviewKey(sourceTurns)])).digest('hex');
    if (intent && op !== intent.operation) fail(409,'PENDING_REVIEW_SOURCE_CHANGED','The review identity changed.');
    const uri=`trivium:pending-review:${op}`;
    const existing = findByUri(db,uri);
    let nodeId=existing;
    const replace = value => state.windows.map(w => w === row ? value : w);
    const requestEtag = intent?.requestEtag || request.etag;
    if(request.action==='dismiss') {
      if(existing!==null)fail(409,'PENDING_REVIEW_ALREADY_WRITTEN','An earlier confirmation already created a memory. Inspect it before dismissing.');
      nodeId=null;
    } else {
      const source={...buildSource({quote:turn.text,turns:[turn],sessionId:request.sessionId,via:'manual',kind:'manual'}),
        capturedAt:at,reviewAction:request.action,reviewOperation:op,reviewEvidenceHash:evidenceHash,
        evidenceKind:request.action === 'confirm' ? 'user-confirmation' : 'user-supplement'};
      if (nodeId === null) {
        const reviewIntent = {operation:op, candidateId:request.candidateId, sourceKeys, at, requestEtag,
          action:request.action, evidenceHash, evidence};
        const undo = intent ? null : stage(replace({...row,reviewIntent}));
        try {
          nodeId=await memoryWriterFor(db,writer).insert({type:candidate.type,name:candidate.name || undefined,text:candidate.text,
            fail:candidate.fail || undefined,fix:candidate.fix || undefined,source,uri});
        } catch (error) {
          if (undo && findByUri(db,uri) === null) undo();
          throw error;
        }
      }
      const payload=db.get(nodeId)?.payload;
      if (!payload || payload.type !== candidate.type || payload.text !== candidate.text || payload.status !== 'active')
        fail(409,'PENDING_REVIEW_NODE_CHANGED','A previously confirmed node changed; manual inspection is needed.');
      const saved = payload.source;
      if (saved?.reviewOperation !== op || saved.reviewAction !== request.action || saved.quote !== source.quote
          || (saved.reviewEvidenceHash ? saved.reviewEvidenceHash !== evidenceHash
            : request.action === 'verify' && saved.quote !== evidence.trim().replace(/\s+/g,' ')))
        fail(409,'PENDING_REVIEW_CONFLICT','The stored review has a different action or evidence.');
    }
    // A prior flush may have failed after inserting in the live engine. Never
    // acknowledge a URI found only in that engine until it is durable again.
    if(request.action!=='dismiss')db.flush();
    const unverified=row.unverified.filter(c => pendingCandidateId(c) !== request.candidateId);
    const receipt={sessionId:request.sessionId,candidateId:request.candidateId,sourceKeys,nodeId,action:request.action,at,
      candidate:structuredClone(candidate),sourceTurns:sourceTurns.map(t=>sanitizeForWrite(String(t.text||'')).ok?structuredClone(t):{role:t.role,text:'<redacted>'}),
      operation:op,reviewTurn:turn,requestEtag,retryEtag:request.etag,evidenceHash,evidence:evidence.trim()};
    result={ok:true,settled:true,nodeId,action:request.action,reused:existing !== null};
    const {reviewIntent, ...settled} = row;
    return {...state,reviews:[...state.reviews,receipt],windows:replace({...settled,turns,unverified,
      sourceReviewKey:previouslyChecked ? sourceReviewKey(turns) : null,reviewComplete:previouslyChecked && !unverified.length,error:unverified.length ? 'source-unverified' : undefined})};
  });
  return result;
}

export async function reviewPendingBatch(cwd, db, request, { writer } = {}) {
  if (!request || Array.isArray(request)
      || Object.keys(request).some(k => !['action', 'sessionId', 'etag', 'candidateIds'].includes(k))
      || !['confirm', 'dismiss'].includes(request.action)
      || typeof request.sessionId !== 'string' || request.sessionId.length > 200
      || !/^[a-f0-9]{64}$/.test(request.etag || '')
      || !Array.isArray(request.candidateIds) || !request.candidateIds.length || request.candidateIds.length > 24) {
    fail(400, 'PENDING_REVIEW_INVALID', 'Invalid batch review request.');
  }
  const seen = new Set();
  for (const id of request.candidateIds) {
    if (!/^[a-f0-9]{64}$/.test(id || '') || seen.has(id)) {
      fail(400, 'PENDING_REVIEW_INVALID', 'Batch candidateIds must be unique 64-hex IDs.');
    }
    seen.add(id);
  }
  const initialRow = loadPendingWindows(cwd).find(w => String(w.sessionId || '') === request.sessionId);
  if (!initialRow || pendingReviewEtag(cwd, initialRow) !== request.etag) {
    fail(409, 'PENDING_REVIEW_STALE', 'This source window changed. Refresh before batch reviewing.');
  }
  if (initialRow.reviewIntent) {
    fail(409, 'PENDING_REVIEW_CONFLICT', 'Retry the interrupted review before running a batch action.');
  }
  for (const id of request.candidateIds) {
    const candidate = initialRow.unverified?.find(c => pendingCandidateId(c) === id);
    if (!candidate) fail(409, 'PENDING_REVIEW_STALE', 'One or more candidates are no longer pending.');
    const limit = candidate.reason === 'candidate-too-long' ? EXPLICIT_LINE_CHARS : MAX_LINE_CHARS;
    if (request.action === 'confirm' && String(candidate.text || '').length > limit) {
      fail(422, 'PENDING_REVIEW_INVALID_CANDIDATE', 'Oversized candidates must be split manually before confirming.');
    }
  }
  const results = [];
  let currentEtag = request.etag;
  for (const candidateId of request.candidateIds) {
    const step = await reviewPending(cwd, db, {
      action: request.action,
      sessionId: request.sessionId,
      candidateId,
      etag: currentEtag,
    }, { writer });
    results.push({ candidateId, ...step });
    const nextRow = loadPendingWindows(cwd).find(w => String(w.sessionId || '') === request.sessionId);
    if (nextRow) currentEtag = pendingReviewEtag(cwd, nextRow);
  }
  return {
    ok: true,
    action: request.action,
    total: request.candidateIds.length,
    settledCount: results.filter(r => r.settled).length,
    results,
  };
}
