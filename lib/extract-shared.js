/** Shared constants and pure helpers for the extraction pipeline. */
import { BUSINESS_EDGES, EDGE_LABELS } from "./schema.js";
import { sanitizeForWrite } from "./hygiene.js";
import { normalizeEntityName } from "./entity-alias.js";

export const PREFERENCE_CUES =
  /记住|以后都|别再|不要再|从现在起|always do|from now on|never again|remember (?:this|that|to)\b/i;
export const DECISION_CUES =
  /先别动|下周再|采用方案|就用[这那]个|不要改成|postpone|defer until|go with (?:option|plan|方案)/i;
export const ONESHOT_CUES =
  /把这[个份]?文件|改一下.{0,40}文件|只改这|just (?:change|edit|fix) this (?:file|one)|only this file/i;
export const CHITCHAT_CUES =
  /^(哈哈+|呵呵+|嗯+|哦+|好的|谢谢|天气|吃了吗|在吗)[\s!！.。?？]*$/;
export const STANDING_SETTING =
  /^(?:(?:另有一条|还有一条|补充一条|另外)\s*)?(?:已(?:经)?确认的\s*)?长期(?:设置|配置|规则|约定)\s*[:：]\s*|^(?:(?:another|one more)\s+)?(?:confirmed\s+)?(?:standing|long-term)\s+(?:setting|configuration|rule|policy)\s*:\s*/iu;

/*
 * A decision that *replaces* an earlier one. Without this, "先别动方案 A" and
 * "改用方案 B" sit as two independent decisions, both stay in the short map, and
 * the model can answer with the retired one (A-5: 2/5 on the correction case).
 * Only an explicit replacement word may auto-link; everything else is left alone.
 */
export const REPLACEMENT_CUES =
  /更正|改走|改为|改成|改用|换成|换掉|不用了?|别用|不要用|不要了|不再(?:使用|采用|用|走)|替换|取代|放弃|弃用|作废|废弃|deprecat|replace(?:d)?|switch(?:ed)? to/i;

/**
 * How close a bare label ("A" for "方案 A") must sit to the replacement word.
 * Twelve characters covers "不用 A 了，改 B" and "把 A 换成 B" while staying too
 * short to catch a letter that merely appears elsewhere in the sentence.
 */
export const BARE_LABEL_CUE_DISTANCE = 12;

/** WorkBuddy-style per-batch write cap. Not a file-size limit. */
export const MAX_WRITE_CHARS = 3000;
export const MAX_LINE_CHARS = 240;
export const EXPLICIT_LINE_CHARS = 2000;
export const MAX_WRITE_ITEMS = 24;

export const NAME_RE =
  /`([^`]{2,64})`|\b([A-Z][a-z]+[A-Z][A-Za-z0-9]*)\b|\b([A-Z][A-Za-z0-9]*(?:[_-][A-Z][A-Za-z0-9]*)+)\b|\b([a-z][a-z0-9]*(?:-[a-z][a-z0-9]*)+)\b|\b([A-Z]{3,}[A-Z0-9_-]{0,})\b/g;

export const NAME_STOP = new Set([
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

export const TOOL_DRIVE_CUES = /只用 ctx_|贴工具原文|按顺序调用/;
export const PATH_NOISE_NAME = /^(about|decided|fixed|broke|same_as|in_workspace)-\d+$/i;
export const FOLDERISH_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*-\d+$/i;

export const WRITE_TYPES = new Set(["entity", "preference", "decision", "experience"]);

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

export function splitSentences(text) {
  return String(text || "")
    .split(/(?<=[。！？!?\n])|(?<=\. )/u)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isPureToolDriveSentence(sentence) {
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

export function isToolDriveTurn(text) {
  const sentences = splitSentences(text);
  return sentences.length > 0 && sentences.every(isPureToolDriveSentence);
}

export function planNameOf(span) {
  const m = String(span || "").match(/方案\s*([A-Za-z0-9甲乙丙丁一二三四五六七八九十])(?![A-Za-z0-9_-])/u);
  return m ? `方案 ${m[1]}` : undefined;
}

export const MODEL_TEXT_FIELDS = ["name", "text", "quote", "linkName", "linkLabel", "fail", "fix", "supersedes"];

export function validModelCandidate(item) {
  return WRITE_TYPES.has(item?.type)
    && MODEL_TEXT_FIELDS.every(key => item[key] == null || typeof item[key] === "string")
    && Boolean(item.text?.trim() || (item.type === "entity" && item.name?.trim()))
    && (item.aliases == null || (Array.isArray(item.aliases) && item.aliases.every(alias => typeof alias === "string")));
}

export function relationFor(candidate) {
  if (!candidate.linkName || candidate.type === "entity") return "";
  return candidate.linkLabel || (candidate.type === "decision" ? EDGE_LABELS.decided
    : candidate.type === "experience" ? EDGE_LABELS.fixed : EDGE_LABELS.about);
}

export function validPendingLink(link) {
  return Number.isSafeInteger(link?.factId) && link.factId > 0
    && typeof link.fingerprint === "string" && /^[a-f0-9]{64}$/.test(link.fingerprint)
    && BUSINESS_EDGES.includes(link.label)
    && typeof link.name === "string" && link.name.length <= 80 && !!normalizeEntityName(link.name)
    && sanitizeForWrite(link.name).ok;
}

// Only first-party reads are known to contain already-stored memory. Unknown or
// third-party tools remain independent evidence, including on pending replay.
export function exactWords(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}
