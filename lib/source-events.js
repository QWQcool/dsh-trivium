/**
 * Source events: keep the host's own locators on every buffered turn, and decide
 * what a candidate's quote is allowed to prove.
 *
 * Only fields the host actually emits are recorded (`event.seq`, `event.time`,
 * `message.id`, role, source kind). Nothing here reconstructs a session, invents
 * a message id, or re-reads the original conversation: when a locator is missing
 * the record says `null` and `recorded: false` instead of guessing.
 *
 * Three separate facts, never merged:
 *   - `recorded`  : did we capture a real event locator?
 *   - `quoteMatch`: does the candidate quote match an allowed source turn?
 *   - `hostText`  : can the original still be read from the host? (no host API,
 *                   so this is always "unavailable" today)
 */

import { createHash } from "node:crypto";

/** Roles a buffered turn can have. */
export const SOURCE_ROLES = Object.freeze(["user", "assistant", "tool"]);

/** Quote text kept on a node. Bounded: the plugin does not archive conversations. */
export const SOURCE_QUOTE_MAX = 240;

/** Minimum length before a substring match is trusted as "same wording". */
const MIN_PARTIAL_QUOTE = 8;

function sourceLines(value) {
  return String(value || "").replace(/\r\n?/g,"\n").replace(/[^\S\n]+/g," ").trim();
}

function clipText(value, max, preserveLines = false) {
  const flat = preserveLines ? sourceLines(value) : String(value || "").replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, Math.max(0, max - 1))}…` : flat;
}

export function memoryFactFingerprint(payload) {
  const fields = [payload?.type ?? "", payload?.name ?? "", payload?.text ?? ""];
  return createHash("sha256").update(JSON.stringify(fields)).digest("hex");
}

/** Flatten message content blocks to plain text. Shared with extract.js. */
export function textFromContent(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts = [];
  for (const block of content) {
    if (!block) continue;
    if (block.type === "text" && block.text) parts.push(String(block.text));
    else if (block.type === "tool-result" && Array.isArray(block.content)) parts.push(textFromContent(block.content));
    else if (typeof block.text === "string") parts.push(block.text);
  }
  return parts.join("\n");
}

function locatorOf(event, data, msg) {
  const seq = Number(event?.seq ?? data?.seq);
  const at = Number(event?.time ?? data?.time);
  const messageId = msg?.id ?? data?.id ?? data?.messageId;
  const hasSeq = Number.isFinite(seq) && seq >= 0;
  const hasId = typeof messageId === "string" && messageId.trim() !== "";
  const hasAt = Number.isFinite(at) && at > 0;
  return {
    seq: hasSeq ? seq : null,
    at: hasAt ? new Date(at).toISOString() : null,
    messageId: hasId ? String(messageId) : null,
    recorded: hasSeq || hasId,
  };
}

/**
 * Shape one host event into a buffered turn, or null when it must not be buffered.
 * Our own injected map arrives as a user message with `source.kind` = plugin:*;
 * treating it as user wording would let the plugin quote itself as evidence.
 */
export function turnFromEvent(event, { name = "", readObservations } = {}) {
  if (!event || !event.type) return null;
  if (event.type === "user/message") {
    const data = event.data || {};
    const kind = data.source?.kind;
    if (kind && kind !== "user") return null;
    // The pending window owns the original wording until all prompt pages
    // settle. Only the quote stored on a memory is length-limited.
    const text = sourceLines(textFromContent(data.content));
    if (!text) return null;
    return { role: "user", text, turn: data.turn ?? null, step: null, name: null, ok: null, ...locatorOf(event, data, data) };
  }
  if (event.type === "assistant/message") {
    const data = event.data || {};
    const msg = data.message || data;
    const text = clipText(textFromContent(msg?.content), 400);
    if (!text) return null;
    return { role: "assistant", text, turn: data.turn ?? null, step: data.step ?? null, name: null, ok: null, ...locatorOf(event, data, msg) };
  }
  if (event.type === "tool/result") {
    const data = event.data || {};
    const msg = data.message || data;
    const content0 = Array.isArray(msg?.content) ? msg.content[0] : null;
    const isError =
      Boolean(data.error || msg?.error) ||
      msg?.isError === true ||
      content0?.isError === true ||
      data.ok === false ||
      msg?.ok === false;
    const output = textFromContent(msg?.content);
    const observed = isMemoryReadTool(name) ? readObservations?.(output) : undefined;
    return {
      role: "tool",
      name: name || "tool",
      ok: !isError,
      text: clipText(output, 200, true),
      ...(!isError && Array.isArray(observed) ? { memoryReads: observed } : {}),
      turn: data.turn ?? null,
      step: data.step ?? null,
      ...locatorOf(event, data, msg),
    };
  }
  return null;
}

/** What we know about a turn's locator, without inventing anything. */
export function turnLocator(turn) {
  // `Number(null)` is 0, which would silently turn "no sequence" into sequence 0
  // and make every legacy turn look like the same event.
  const rawSeq = turn?.seq;
  const seq = rawSeq === null || rawSeq === undefined || rawSeq === "" ? null : Number(rawSeq);
  const validSeq = Number.isFinite(seq) && seq >= 0 ? seq : null;
  const messageId = typeof turn?.messageId === "string" && turn.messageId ? turn.messageId : null;
  const at = typeof turn?.at === "string" && turn.at ? turn.at : null;
  return { known: validSeq !== null || Boolean(messageId), seq: validSeq, messageId, at };
}

/** Append a turn once. A replayed event is the same event, not a new one. */
export function appendSourceTurn(list, turn) {
  if (!turn) return false;
  const target = Array.isArray(list) ? list : null;
  if (!target) return false;
  const locator = turnLocator(turn);
  const duplicate = target.findIndex((row) => {
    if (!row) return false;
    const prior = turnLocator(row);
    const sameLocator = locator.messageId && prior.messageId
      ? locator.messageId === prior.messageId
      : locator.seq !== null && prior.seq !== null && locator.seq === prior.seq;
    if (!sameLocator) return false;
    // Host locators can be reused for updated content or different tool
    // results. Deduplicate only the same effective event, never its siblings.
    return ["role", "text", "name", "ok", "turn", "step"].every((key) => (row[key] ?? null) === (turn[key] ?? null))
      && (!row.memoryReads || !turn.memoryReads || JSON.stringify(row.memoryReads) === JSON.stringify(turn.memoryReads));
  });
  if (duplicate >= 0) {
    if (target[duplicate].memoryReads || !turn.memoryReads) return false;
    target[duplicate] = turn;
    return true;
  }
  target.push(turn);
  return true;
}

/** Find the buffered turn a quote came from. Only the allowed roles are searched. */
export function matchQuote(quote, turns, { roles = ["user"] } = {}) {
  const wanted = clipText(quote, SOURCE_QUOTE_MAX);
  if (!wanted) return null;
  const pool = (turns || []).filter((turn) => turn && roles.includes(turn.role) && String(turn.text || "").trim());
  for (const turn of pool) {
    if (String(turn.text).replace(/\s+/g," ").trim() === wanted) return { turn, quoteMatch: "exact" };
  }
  if (wanted.length >= MIN_PARTIAL_QUOTE) {
    for (const turn of pool) {
      const text = String(turn.text).replace(/\s+/g," ").trim();
      if (text.includes(wanted) || (text.length >= MIN_PARTIAL_QUOTE && wanted.includes(text))) {
        return { turn, quoteMatch: "partial" };
      }
    }
  }
  return null;
}

/**
 * Build the provenance record written onto a node.
 *
 * `quoteMatch: "none"` still keeps the quote for display, but it is not evidence:
 * a model that writes its own quote must not thereby create user confirmation.
 */
export function buildSource({ quote = "", turns = [], sessionId = "", via = "extract", kind = "" } = {}) {
  const keptQuote = clipText(quote, SOURCE_QUOTE_MAX);
  // Prefer user wording; otherwise still label what the quote actually matched
  // (assistant/tool) so the record cannot be mistaken for user confirmation.
  const hit = keptQuote
    ? matchQuote(keptQuote, turns, { roles: ["user"] }) || matchQuote(keptQuote, turns, { roles: ["assistant", "tool"] })
    : null;
  const turn = hit?.turn || null;
  const locator = turnLocator(turn);
  const kindOf = kind || (via === "chip-add" ? "chip" : via === "tool" ? "tool" : via === "manual" ? "manual" : "extract");
  return {
    kind: kindOf,
    via: String(via || "extract"),
    sessionId: String(sessionId || ""),
    messageId: locator.messageId,
    seq: locator.seq,
    at: locator.at,
    role: turn?.role || "unknown",
    quote: keptQuote,
    quoteMatch: hit?.quoteMatch || "none",
    recorded: locator.known,
    // No host API can re-open the original message; say so instead of faking a link.
    hostText: "unavailable",
  };
}

/** Whether a source record may be treated as something the user actually said. */
export function isUserEvidence(source) {
  return Boolean(source) && source.role === "user" && source.quoteMatch !== "none";
}

import { absoluteDates, resolveRelative } from './date-parse.js';

function evidenceDates(value, turn) {
  let text = value;
  const marker = key => `date_${key.replaceAll('-', '_')}`;
  for (const row of absoluteDates(value)) if (row.key) text = text.replace(row.raw, marker(row.key));
  if (turn?.at) for (const row of resolveRelative(value, Date.parse(turn.at))) text = text.replace(row.expr, marker(row.key));
  return text;
}

export function isMemoryReadTool(name) {
  return /^(?:dsh-trivium[.:/])?ctx_(?:find|read)$/i.test(String(name || ''));
}

export function isMemoryWriteTool(name) {
  return /^(?:dsh-trivium[.:/])?ctx_(?:remember|link)$/i.test(String(name || ''));
}

export function independentCandidateTurn(turn) {
  return turn?.role === 'user' || (turn?.role === 'tool' && turn.ok === true && Boolean(turn.name) && turn.name !== 'tool'
    && !isMemoryReadTool(turn.name) && !isMemoryWriteTool(turn.name));
}

const CHINESE_READ_REFERENCE = /^\s*(?:(?:请|帮我|麻烦|先|再|只|仅)\s*)*(?:查看|复述|重述|引用|核对|读出|列出|展示|回顾|回忆)\s*(?:[:："'“‘「『]|(?:刚才|上面|现有|旧|这条|那条|已存)(?:的)?(?:记忆|原文|内容|记录))/u;
const ENGLISH_READ_REFERENCE = /^\s*(?:please\s+)?(?:repeat|quote|recall|read back|look up|restate|verify|show me)\b\s*(?:[:："'“‘]|(?:the|this|that)\s+(?:(?:stored|retrieved|existing)\s+)?(?:memory|note|quotation)\b)/iu;

export function isReadReferenceRequest(text) {
  return CHINESE_READ_REFERENCE.test(text) || ENGLISH_READ_REFERENCE.test(text);
}

// Treat identifiers (including versions and ports) and measured values as
// indivisible evidence. Keep identifier case and significant trailing zeros.
const EVIDENCE_ATOM = /[+-]?\p{N}+(?:[.,:/-]\p{N}+)*(?:\s*(?:[%％]|毫秒|微秒|秒钟?|分钟|小时|天|周|个月|次|条|个|件|字节|米|元|倍|ms|seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|bytes?|[kmgt]i?b|[smh])(?![a-z0-9_])|[a-z_][a-z0-9_.-]*)?|[a-z_][a-z0-9_]*(?:[./@-][a-z0-9_]+)*/giu;

function evidenceAtoms(text) {
  return (text.match(EVIDENCE_ATOM) || []).map(value => value.replace(/\s+/g, ""));
}

function literalPositions(text, body) {
  if (!body || !text.includes(body)) return [];
  const starts = [];
  const insideAtom = new Uint8Array(text.length+1);
  for (const match of text.matchAll(EVIDENCE_ATOM)) {
    insideAtom.fill(1,match.index+1,match.index+match[0].length);
  }
  for (let start = text.indexOf(body); start >= 0; start = text.indexOf(body,start+1)) {
    if (!insideAtom[start] && !insideAtom[start+body.length]) starts.push(start);
  }
  return starts;
}

// A heading governs the following examples until the user explicitly returns
// to real settings. Split *before* flattening whitespace. A dot inside a version
// or a decimal belongs to the value, while a final English period ends a claim.
export function assertionSentences(text) {
  const result = [];
  let excluded = false;
  for (const part of String(text || "").split(/(?<=[。！？!?；;\n])|(?<=\.)(?=\s)/u)) {
    const sentence = part.trim();
    if (!sentence) continue;
    if (/^(?:实际|真实|正式|正确|更正|另外记住|另有一条|已确认|示例结束|假设结束|(?:actually|in fact|confirmed|end of example)\b)/iu.test(sentence)) excluded = false;
    if (/(?:示例|例子|举例|假设|假如|假想|复述|引用|不要记忆|不要记住|不要保存|\b(?:example|hypothetical|suppose|repeat|quote|do not remember)\b)/iu.test(sentence)
        && /[:：]|以下|下面|如下|^(?:假设|假如|(?:请)?(?:复述|引用)|不要记忆|(?:example|hypothetical|suppose|please repeat)\b)/iu.test(sentence)) excluded = true;
    if (!excluded) result.push(sentence);
  }
  return result;
}

// If removing part of the assertion changes its validity or turns a range
// into a point value, the shorter statement needs review. Apply this to
// paraphrases as well, including suffixes after a comma.
const QUALIFIER = /不再|无效|作废|取消|废弃|过期|失效|已撤销|不适用|不成立|不正确|错误|仅限|仅在|只在|暂时|临时|至多|至少|最多|最少|大约|约为|左右|上下|以上|以下|以内|以外|前后|范围|之间|[~～–—]|(?:到|至|-)(?=\s*\p{N})|\b(?:not|never|invalid|obsolete|expired|revoked|deprecated|cancelled|only|unless|except|temporarily|approximately|about|between|at least|at most|up to|to(?=\s*\d))\b/giu;

function preservesQualifiers(body, assertion) {
  const markers = value => (value.match(QUALIFIER) || []).join("|").toLowerCase();
  return markers(body) === markers(assertion);
}

// “，已作废” qualifies the preceding value. “，方案 A 作废” starts a
// separate claim about A and must not invalidate a statement about B.
const CLAUSE_BREAK = /(?:，|,(?!\d))(?!(?:\s|但|且|已经|已|现|现在)*(?:不|无效|失效|撤销|作废|废弃|过期|仅|只|暂|至|到|最多|最少|限制|not\b|only\b|invalid\b|expired\b|unless\b))/iu;
const RETIRED = /(?:作废|废弃|失效|撤销|停用|不再(?:采用|使用|有效|生效))$/u;
const REPEATED_RETIREMENT = /^[，,]\s*(?:已|已经)?(?:作废|废弃|失效|撤销|停用|不再(?:采用|使用|有效|生效))$/u;

/** Attribution is not semantic entailment. Unknown paraphrases stay pending. */
export function candidateEvidence(candidate, turns = []) {
  const flat = value => String(value || "").replace(/\s+/g, " ").trim().replace(/[。.!！]+$/, "");
  const body = flat(candidate.text || candidate.name);
  const quote = flat(candidate.quote);
  const pool = turns.filter(independentCandidateTurn);
  if (quote) pool.sort((a,b) => Number(flat(b.text).includes(quote)) - Number(flat(a.text).includes(quote)));
  const negatives = value => (value.match(/不|未|无|别|禁止|并非|没有|取消|禁用|勿|\b(?:no|not|never|false|disabled|without|cannot|forbidden)\b|n['’]t\b/gi) || []).join("|");
  const content = value => value.replace(EVIDENCE_ATOM, '')
    .replace(/记住|以后|从现在起|更正|调整为|改为|改成|可以|作为|有效期|复用|现在|我们定于|定于|使用|采用|固定|的|是|为|用|都|请/g, "").replace(/[^\p{Script=Han}]/gu, "");
  const ordered = (wanted, actual) => {
    let cursor = 0;
    for (const char of actual) if (char === wanted[cursor]) cursor++;
    return cursor === wanted.length;
  };
  const question = /什么|多少|多久|是否|能否|是不是|查找|查询|读一下|假设|假如|如果|也许|可能|[?？]|\b(?:what|which|how|whether|if|perhaps|maybe)\b/i;
  // “允许读取但不允许删除” asserts permissions; “请读取…” requests a read.
  // Keep bare/read-request wording conservative without rejecting every fact
  // that happens to describe read access.
  const isQuestion = value => question.test(value) || isReadReferenceRequest(value)
    || /(?:^|请|帮我|麻烦|先|再|现在|需要|想要)\s*读取/u.test(value);
  for (const turn of pool) {
    const whole = flat(turn.text);
    const labels = [candidate.linkName, ...(Array.isArray(candidate.aliases) ? candidate.aliases : [])].filter(Boolean);
    if (labels.some(value => !literalPositions(whole,value).length)) continue;
    const mentionsSubject = text => !candidate.linkName || literalPositions(text,candidate.linkName).length > 0;
    const needsSubject = !mentionsSubject(body);
    const eligible = assertionSentences(turn.text);
    const sentences = eligible.filter(sentence => turn.role !== 'user' || !isQuestion(sentence));
    // A candidate may itself quote several adjacent sentences. Only accept
    // that literal span if no heading or question was filtered out and the
    // candidate did not need to borrow a subject from another sentence.
    const spans = [...sentences];
    if (!candidate.linkName && sentences.length > 1 && /[。！？!?；;]|\.\s/u.test(body)
        && flat(sentences.join("")).replace(/\s/g,"") === whole.replace(/\s/g,"")) spans.push(whole);
    for (const sentence of spans) {
      const assertion = flat(sentence);
      for (const start of literalPositions(assertion,body)) {
        const prefix = assertion.slice(0,start).split(/[。！？!?；;]/u).at(-1).split(CLAUSE_BREAK).at(-1) || '';
        let tail = assertion.slice(start+body.length).split(/[。！？!?；;]/u)[0].split(CLAUSE_BREAK)[0];
        // An equivalent second retirement marker adds no new constraint.
        if (RETIRED.test(body) && REPEATED_RETIREMENT.test(tail)) tail = "";
        const clause = prefix + body + tail;
        if (!mentionsSubject(clause) || negatives(prefix+tail) || !preservesQualifiers(body,clause)) continue;
        const matchedQuote = quote && whole.includes(quote) && mentionsSubject(quote) && quote.includes(body);
        return { supported:true, quote:matchedQuote ? candidate.quote : needsSubject ? clause : body, reason:'body-in-source', turn };
      }
    }
    if (quote && (!whole.includes(quote) || quote.length < 6)) continue;
    for (const clause of sentences.flatMap(sentence => sentence.split(CLAUSE_BREAK))) {
      const text = flat(clause);
      if (!text || !mentionsSubject(text) || !preservesQualifiers(body,text)) continue;
      const normalizedBody = evidenceDates(body, turn), normalizedText = evidenceDates(text, turn);
      const values = evidenceAtoms(normalizedBody), evidence = evidenceAtoms(normalizedText);
      if (values.some(value => !evidence.includes(value)) || negatives(body) !== negatives(text)) continue;
      // Do not infer associations between multiple independent numeric values.
      if (evidence.filter(value => /^[+-]?\p{N}/u.test(value)).length > 1) continue;
      const required = content(normalizedBody);
      // Preserve subject order; a bag of characters would accept reversed
      // owner/subject relations. A narrow continuation can reuse a named subject.
      const continuation = /^(?:然后|再|现在)?(?:把[^。！？?，,]{1,40})?(?:改成|改为|设为|调整为)/u.test(text)
        && candidate.name && whole.includes(candidate.name) && ordered(required, content(evidenceDates(whole, turn)));
      if (required.length < 2 || (!ordered(required, content(normalizedText)) && !continuation)) continue;
      return { supported: true, quote: candidate.quote || text, reason: "quote-and-values-in-source", turn };
    }
  }
  return { supported: false, reason: "source-unverified" };
}
