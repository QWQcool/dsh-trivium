/** Replacement intent detection, explicit supersede resolution and human proposal linkage. */
import { EDGE_LABELS, nowIso } from "./schema.js";
import { payloadLooksDirty } from "./hygiene.js";
import { isRevisionLinked, supersedesIn, supersedesOut } from "./store.js";
import { SUPERSEDE_PROPOSED } from "./supersede-review.js";
import { memoryWriterFor } from "./memory-writer.js";
import { isStalePayload } from "./until.js";
import { matchQuote } from "./source-events.js";
import { storedPayload, storedRows } from "./write-lookup.js";
import { BARE_LABEL_CUE_DISTANCE, REPLACEMENT_CUES, planNameOf, splitSentences } from "./extract-shared.js";

/** Names a decision can be recognised by when a newer one talks about it. */
export function decisionLabels(payload) {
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
export function clausesOf(sentence) {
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
export function resolveExplicitSupersede(db, cand, sourceTurns, lookup) {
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

export function proposeSupersede(sink, newId, targetIds, report, { label, source, current } = {}) {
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

export function linkReplacementDecision(db, newId, cand, { lookup, intent = null, onSupersede, sink = memoryWriterFor(db), mode = "propose", source = null }) {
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
export function markForReview(sink, id, reason) {
  try {
    sink.update(Number(id), { review: String(reason) });
  } catch {
    // Review marking is advisory; the fact itself is already written.
  }
}
