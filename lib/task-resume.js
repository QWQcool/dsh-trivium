import { currentFactAmbiguities, rankEntityFacts } from "./memory-pack.js";
import { makeBilingualBodyScorer } from "./query-terms.js";
import { makePayloadTextScorer } from "./store.js";
import { estimateTokens } from "./tokens.js";

// Rebuild from today's scope. Neither the checkpoint nor an earlier model
// response is a source of fact text. Keep history pointers distinct from cites.
export function buildTaskResume(scope, comparison, ids, evidence, { query, limit, packTokens }) {
  const { payloads, entityId, anchor } = scope;
  const changes = new Map(), replacements = new Map(), retired = [];
  for (const change of comparison.changes) {
    if (change.kind === "replaced") {
      const next = change.replacement.id;
      if (!replacements.has(next)) replacements.set(next, []);
      replacements.get(next).push(change.id);
    } else if (["added", "updated"].includes(change.kind)) {
      changes.set(change.id, change.kind);
    } else {
      retired.push({ retiredId: change.id, reason: change.kind });
    }
  }
  const links = new Map();
  for (const link of evidence.links) {
    if (!links.has(link.factId)) links.set(link.factId, []);
    links.get(link.factId).push({ evidenceId: link.evidenceId, status: link.status, needsReview: link.needsReview });
  }
  const alternatives = new Map();
  for (const group of currentFactAmbiguities(ids, payloads)) {
    const members = group.ids.map(Number);
    for (const id of members) alternatives.set(id, members);
  }
  const score = makePayloadTextScorer(query, scope.at);
  const aliases = Array.isArray(anchor.aliases) ? anchor.aliases.slice(0, 8) : [];
  const bilingual = makeBilingualBodyScorer(query, [anchor.name, ...aliases]);
  const rows = new Map();
  const ranked = ids.map(id => {
    const p = payloads.get(id), refs = links.get(id) || [];
    const review = [];
    if (p.review) review.push("pending");
    if (alternatives.has(id)) review.push("conflicting_current");
    if (refs.some(link => link.needsReview)) review.push("document");
    if (evidence.truncated) review.push("evidence_incomplete");
    rows.set(id, {
      id, type: p.type, ...(typeof p.name === "string" && p.name ? { name: p.name } : {}), text: p.text || "",
      ...(p.until || p.untilAt ? { until: p.until || p.untilAt } : {}),
      ...(changes.has(id) ? { change: changes.get(id) } : {}),
      ...(replacements.has(id) ? { replaces: replacements.get(id) } : {}),
      ...(refs.length ? { evidence: refs } : {}),
      ...(review.length ? { review } : {}),
    });
    // A matching focus comes first. Without a match prefer changes, review
    // items and decisions, then use the normal stable ordering.
    const relevance = score(p) || bilingual?.(p.text) || 0;
    const priority = changes.has(id) || replacements.has(id) || review.length ? 2 : p.type === "decision" ? 1 : 0;
    return { id, score: relevance > 0 ? 3 + relevance : priority };
  });

  const facts = [], removed = [], seen = new Set();
  const reviewCount = [...rows.values()].filter(row => row.review).length;
  const omittedReview = () => reviewCount - facts.filter(row => row.review).length;
  // Replacement pointers travel with the successor. If it does not fit,
  // count every missing historical pointer as well as the omitted fact.
  const historyCount = retired.length + [...replacements.values()].reduce((n, ids) => n + ids.length, 0);
  const omittedRetired = () => historyCount - removed.length - facts.reduce((n, row) => n + (row.replaces?.length || 0), 0);
  const checkpointAt = comparison.state === "anchor_replaced" ? null : comparison.checkpointAt;
  const header = "Stored data. Cite integer IDs of confirmed facts only. Rows with unverified:true cannot answer values; return unknown.";
  // The structured panel keeps counts and booleans. In model context, emit
  // only nonzero gaps and use the evidence status plus the fact review flag.
  const lines = new Map();
  for (const [id, row] of rows) {
    const pointers = row.evidence?.map(({ evidenceId, status }) => ({ evidenceId, status }));
    // A title or deadline can repeat the disputed value even if the body
    // is hidden. Project only identity, change pointers and review metadata.
    const { type, change, replaces, review } = row;
    const projected = review ? { id, type, unverified: true, change, replaces, evidence: pointers, review } : { ...row, evidence: pointers };
    lines.set(id, JSON.stringify(projected));
  }
  const render = () => [
    header,
    JSON.stringify({ entityId, state: comparison.state, checkpointAt: checkpointAt || undefined,
      omittedFacts: ids.length - facts.length || undefined, omittedRetired: omittedRetired() || undefined,
      omittedReview: omittedReview() || undefined,
      ...(comparison.scopeGaps ? { scopeGaps: comparison.scopeGaps } : {}),
      ...(evidence.truncated ? { evidenceIncomplete: true } : {}),
    }),
    ...facts.filter(row => !row.review).map(row => lines.get(row.id)),
    ...facts.filter(row => row.review).map(row => lines.get(row.id)),
    ...removed.map(row => JSON.stringify(row)),
  ].join("\n");
  // Include whole conflicting sets or none. Never clip a review warning or
  // the only differing part of a fact just to fill the remaining budget.
  for (const { id } of rankEntityFacts(ranked, payloads, entityId)) {
    if (seen.has(id)) continue;
    const group = alternatives.get(id) || [id];
    for (const member of group) seen.add(member);
    if (facts.length + group.length > limit) continue;
    facts.push(...group.map(member => rows.get(member)));
    if (estimateTokens(render()) > packTokens) facts.length -= group.length;
  }
  for (const pointer of retired) {
    removed.push(pointer);
    if (estimateTokens(render()) > packTokens) removed.pop();
  }
  const context = render();
  if (estimateTokens(context) > packTokens) {
    throw Object.assign(new Error("Increase packTokens to fit the task coverage summary."), { status: 422, code: "TASK_RESUME_BUDGET" });
  }
  return {
    ok: true, scope: comparison.scope, state: comparison.state, checkpointAt, asOf: comparison.asOf,
    facts, retired: removed, omittedFacts: ids.length - facts.length, omittedRetired: omittedRetired(),
    omittedReview: omittedReview(),
    scopeGaps: comparison.scopeGaps, evidenceIncomplete: evidence.truncated,
    context, estimatedTokens: estimateTokens(context), budgetTokens: packTokens,
    tokenAccounting: "estimate-of-context-only", answerability: "not_assessed",
    work: { coverage: "entity-scope-only", ...scope.work },
  };
}
