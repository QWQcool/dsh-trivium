/** Turn screening, transcript paging, rule-based candidate extraction, hygiene/source guards and JSON decoding. */
import { EDGE_LABELS, clip, looksSecret } from "./schema.js";
import { sanitizeForWrite } from "./hygiene.js";
import { normalizeEntityName } from "./entity-alias.js";
import { absoluteDates, allowedDateKeys } from "./date-parse.js";
import {
  assertionSentences,
  candidateEvidence,
  isMemoryReadTool as memoryReadTool,
  isMemoryWriteTool as memoryWriteTool,
  isReadReferenceRequest,
  matchQuote,
} from "./source-events.js";
import { sourceReviewKey } from "./extract-pending.js";
import {
  CHITCHAT_CUES, DECISION_CUES, EXPLICIT_LINE_CHARS, FOLDERISH_NAME, MAX_LINE_CHARS,
  NAME_RE, NAME_STOP, ONESHOT_CUES, PATH_NOISE_NAME, PREFERENCE_CUES, STANDING_SETTING,
  WRITE_TYPES, exactWords, isToolDriveTurn, planNameOf, relationFor, splitSentences, validModelCandidate,
} from "./extract-shared.js";

export function distillableTurns(turns) {
  return (turns || []).filter((t) => (t.role === "tool" || String(t.text || "").trim()) && (t.role !== "user" || !isToolDriveTurn(t.text)));
}

export function isNoiseName(name) {
  const s = String(name || "").trim();
  if (!s) return true;
  if (PATH_NOISE_NAME.test(s) || FOLDERISH_NAME.test(s)) return true;
  if (/^session-[0-9a-f-]+$/i.test(s)) return true;
  if (/^ctx[_-]?(find|read|remember|link)$/i.test(s)) return true;
  return false;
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

export function turnsText(turns) {
  return (turns || [])
    .map((t) => t.role === "tool" && memoryReadTool(t.name)
      ? `tool (${t.name}; existing memory, not independent evidence): ${t.text || ""}`
      : `${t.role}: ${t.text || ""}`)
    .join("\n");
}

export const TRANSCRIPT_LIMIT = 2400;

// Track positions by source content, since another process can append or
// reorder recorded turns while the provider is answering. Keep the original
// turns intact for quote matching, tool attribution and manual review.
export function nextTranscript(turns, previous = {}) {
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
export function decodeModelAnswer(raw) {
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
