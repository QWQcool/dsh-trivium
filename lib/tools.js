import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { defineTool } from "@deepseek-ai/dsh-tools";
import { assertMemoryNode, EDGE_LABELS, isDocumentNode } from "./schema.js";
import { documentReviews } from "./document-evidence.js";
import { REVIEW_NOTICE } from "./review-marks.js";
import { sanitizeForWrite, writeGateMessage } from "./hygiene.js";
import { TOOL_DEFS } from "./tool-defs.js";
import { makeRevisionResolver, refuseModelRevisionLabel, revisionStateOf } from "./revisions.js";
import { CTX_FIND_OUTPUT_BUDGET, packTextBlocks, projectPayloadForTool } from "./tool-output.js";
import {
  dbPathFor,
  describeDbFailure,
  embedQueryVector,
  findMergeTarget,
  formatHit,
  insertNode,
  listIncomingBusiness,
  mergeInto,
  openWorkspaceDb,
  searchNodes,
  ensureLink,
} from "./store.js";
import { withWorkspaceLock } from "./workspace-lock.js";
import { createTaskMemoryReader, scopedToolRequest } from "./task-memory.js";
import { memoryFactFingerprint } from "./source-events.js";
import { resumeTask } from "./task-changes.js";

const WRITE_TOOLS = new Set(["ctx_remember", "ctx_link"]);
const MAX_READ_OUTPUT_CHARS = 256 * 1024;

const TEXT_OUTPUT = {
  schema: { type: "string" },
  render: (_args, value) => [{ type: "text", text: value }],
};

function textTool(definition) {
  const write = WRITE_TOOLS.has(definition.name);
  return defineTool({
    ...definition,
    output: TEXT_OUTPUT,
    isConcurrencySafe: write ? () => false : () => true,
    presentCall: (args) => ({
      card: "generic",
      kind: write ? "edit" : definition.name === "ctx_find" ? "search" : "read",
      title: definition.name,
      rawInput: args,
    }),
  });
}

/** Definition lookup by name; the array order is the registration order. */
function defOf(name) {
  return TOOL_DEFS.find((def) => def.name === name);
}

export function cwdOf(agentOrExec) {
  const agent = agentOrExec?.agent ?? agentOrExec;
  return (
    agent?.session?.header?.cwd ||
    process.env.DSH_CWD ||
    process.cwd()
  );
}

async function dbOf(exec) {
  return openWorkspaceDb(cwdOf(exec));
}

async function guardedWrite(exec, name, fn) {
  const guarded = await withWorkspaceLock(cwdOf(exec), fn);
  if (guarded.locked) return `${name} unavailable: workspace write busy; retry after the other operation finishes.`;
  return guarded.value;
}

function toolFailure(name, err) {
  const lock = describeDbFailure(err);
  return lock ? `${name} unavailable: ${lock.message}` : `${name} failed: ${err.message}`;
}

function historyPointer(oldId, currentId) {
  return `\nmatched_history=#${oldId} → current=#${currentId}`;
}

function packSearchAnnotations(blocks) {
  const opts = { budget: CTX_FIND_OUTPUT_BUDGET };
  const plain = blocks.map(block => block.text);
  const baseline = packTextBlocks(plain, opts);
  const decorated = [...plain];
  let packed = baseline;
  const addedPointers = new Set();
  // Never displace a result to fit annotations. Prefer optional history
  // pointers (no historical body) over retrieval labels near the budget.
  for (const kind of ["history", "graph"]) {
    for (let i = 0; i < baseline.kept; i += 1) {
      const block = blocks[i];
      const addition = kind === "history"
        ? !block.remapped && block.historyId != null ? historyPointer(block.historyId, block.targetId) : ""
        : (block.fromGraph && !block.remapped ? "\nretrieval=graph_candidate" : "")
          + (block.historyFromGraph && (block.remapped || addedPointers.has(i))
            ? "\nhistory_retrieval=graph_candidate" : "");
      if (!addition) continue;
      decorated[i] += addition;
      const attempt = packTextBlocks(decorated, opts);
      if (attempt.kept === baseline.kept) packed = attempt;
      else decorated[i] = decorated[i].slice(0, -addition.length);
    }
  }
  return packed;
}

export function registerTools(ctx, optionsOrFn) {
  const optionsOf = typeof optionsOrFn === "function" ? optionsOrFn : () => optionsOrFn || {};
  const writeApprovalOf = () => optionsOf().writeApproval === true;
  const taskMemory = createTaskMemoryReader();
  // Correlate tool output with the host's successful result event. Keep only
  // identities and digests, independent of the truncated transcript preview.
  const reads = new Map();
  const sessionIdOf = session => String(session?.id || session?.header?.id || "");
  const readKey = (sessionId, callId) => sessionId && typeof callId === "string" && callId && JSON.stringify([sessionId, callId]);
  const digest = text => createHash("sha256").update(text).digest("hex");
  const noteRead = (exec, output, facts) => {
    const sessionId = sessionIdOf(exec?.agent?.session);
    const key = readKey(sessionId, exec?.callId);
    if (key) {
      while (reads.size >= 256) reads.delete(reads.keys().next().value);
      const observed = facts.slice(0, 32).filter(fact => Number.isSafeInteger(Number(fact.id)) && Number(fact.id) > 0)
        .map(fact => ({ id: Number(fact.id), fingerprint: memoryFactFingerprint(fact) }));
      reads.set(key, { sessionId, cwd: resolve(cwdOf(exec)), output: output.length <= MAX_READ_OUTPUT_CHARS ? digest(output) : null, observed });
    }
    return output;
  };
  const takeRead = (session, callId, output) => {
    const key = readKey(sessionIdOf(session), callId);
    const read = reads.get(key);
    if (!read) return undefined;
    reads.delete(key);
    if (!read.output || output.length > MAX_READ_OUTPUT_CHARS || read.cwd !== resolve(cwdOf({ session }))) return [];
    return read.output === digest(output) ? read.observed : [];
  };

  ctx.effect(
    () =>
      ctx.tools.register(
        textTool({
          ...defOf("ctx_find"),
          async execute(args, exec) {
            try {
              const options = optionsOf();
              const k = Math.max(1, Math.min(20, args.top_k || options.topK || 8));
              if (args.resume) {
                if (args.since !== undefined || args.followup_cursor !== undefined || args.include_stale === true) {
                  throw new Error("Resume uses current facts and the saved checkpoint. Omit cursors and stale history.");
                }
                const request = {
                  query: args.query, limit: args.top_k ?? k, packTokens: args.pack_tokens,
                  ...(args.entity_id !== undefined ? { entityId: args.entity_id } : {}),
                  ...(args.entity_name !== undefined ? { entityName: args.entity_name } : {}),
                };
                const result = await resumeTask(cwdOf(exec), await dbOf(exec), request, { signal: exec?.signal });
                return noteRead(exec, result.context, result.facts.filter(row => !row.review));
              }
              const scoped = scopedToolRequest(args,k);
              const db = await dbOf(exec);
              if (scoped) {
                const session = exec?.agent?.session;
                return await taskMemory.read(db, scoped, { sessionId: sessionIdOf(session), signal: exec?.signal,
                  onRead: (output, facts) => noteRead(exec, output, facts) });
              }
              const queryVector = await embedQueryVector(args.query, db);
              const hits = searchNodes(db, args.query, {
                topK: k,
                expandDepth: options.expandDepth ?? 1,
                queryVector: queryVector || undefined,
                // `include_stale` stays a deadline-only switch: revision history
                // is a separate axis and is never expanded by this flag.
                includeStale: args.include_stale !== false,
              });
              if (!hits.length) return "No memory hits.";
              /*
               * A keyword hit on an old version is answered with the current
               * head: mapped, de-duplicated, and carrying one short pointer so
               * the model knows a newer decision exists. The old body stays
               * readable through ctx_read(id).
               */
              const resolveCurrent = makeRevisionResolver(db);
              const byTarget = new Map();
              const blocks = [];
              for (const hit of hits) {
                const row = formatHit(db, hit, { includeWorkspace: false });
                const resolved = resolveCurrent(row.id);
                if (!resolved) continue;
                const targetId = Number(resolved.currentId);
                const remapped = targetId !== row.id;
                // A superseded chain whose head is archived or expired is not
                // resurrected as its old version either.
                if (remapped && (resolved.archived || resolved.stale)) continue;
                const existing = byTarget.get(targetId);
                if (existing) {
                  // Preserve one historical match even when the current head ranked first.
                  if (remapped && existing.historyId == null) {
                    existing.historyId = row.id;
                    existing.historyFromGraph = Boolean(hit.fromExpand);
                  }
                  continue;
                }
                /*
                 * Same projection as automatic recall: id, body, deadline and
                 * state come from the node that will be shown. Only the search
                 * score (and the path, for an unmapped hit) belongs to the
                 * candidate. Swapping only the id was REVIEW P1-2.
                 */
                const pointer = remapped ? historyPointer(row.id, targetId) : "";
                const path = remapped || resolved.review ? [] : row.path;
                const text = `[${row.score.toFixed(3)}] id=${targetId} type=${resolved.type}${resolved.until ? ` until=${resolved.until}` : ""}${resolved.stale ? " stale" : ""}\n${resolved.l0}${path.length ? `\npath: ${path.slice(0, 2).join(" | ")}` : ""}${pointer}`;
                const payload = hit.payload;
                const fullBody = typeof payload?.text === "string" && payload.text.replace(/\s+/g, " ").trim();
                const block = {
                  text, targetId, remapped, fromGraph: Boolean(hit.fromExpand),
                  historyId: remapped ? row.id : null, historyFromGraph: remapped && Boolean(hit.fromExpand),
                  fact: !remapped && !resolved.review && fullBody && fullBody === resolved.l0 ? { ...payload, id: targetId } : null,
                };
                byTarget.set(targetId, block);
                blocks.push(block);
              }
              if (!blocks.length) return "No memory hits.";
              const packed = packSearchAnnotations(blocks);
              return noteRead(exec, packed.text, blocks.slice(0, packed.kept).map(block => block.fact).filter(Boolean));
            } catch (err) {
              const choices = err.choices ? ` Entity choices (${err.choiceCount}): ${JSON.stringify(err.choices)}` : "";
              return `ctx_find unavailable: ${err.message}${choices}`;
            }
          },
        }),
      ),
    "dsh-trivium.ctx_find",
  );

  ctx.effect(
    () =>
      ctx.tools.register(
        textTool({
          ...defOf("ctx_read"),
          async execute(args, exec) {
            try {
              const db = await dbOf(exec);
              const node = db.get(Number(args.id));
              if (!node || isDocumentNode(node.payload)) return `Not found: ${args.id}`;
              const review = documentReviews(db,[node.id]).get(node.id);
              if (review) return noteRead(exec, JSON.stringify({id:node.id,review,message:REVIEW_NOTICE}), []);
              /*
               * Explicit full read: the body is never truncated. Only the
               * payload projection is narrow. A compact computed revision
               * marker is separate from the persisted payload status. Other
               * provenance and history details stay in the management UI.
               */
              const payload = projectPayloadForTool(node.payload);
              const state = payload.type === "decision" ? revisionStateOf(db, node.id) : null;
              const revision = !state ? undefined
                : !state.ok ? { state: "unresolved" }
                : state.superseded ? { state: "superseded", currentId: state.currentId }
                : undefined;
              const output = JSON.stringify(
                {
                  id: node.id,
                  payload,
                  ...(revision ? { revision } : {}),
                  edges: node.edges,
                  incoming: listIncomingBusiness(db, node.id, {model:true}),
                },
              );
              return noteRead(exec, output, [{ ...payload, id: node.id }]);
            } catch (err) {
              return `ctx_read unavailable: ${err.message}`;
            }
          },
        }),
      ),
    "dsh-trivium.ctx_read",
  );

  ctx.effect(
    () =>
      ctx.tools.register(
        textTool({
          ...defOf("ctx_remember"),
          async execute(args, exec) {
            try {
              const gate = sanitizeForWrite(args.text);
              if (!gate.ok) return writeGateMessage(gate.reason);
              if (args.link_to) {
                const refused = refuseModelRevisionLabel(args.link_label || EDGE_LABELS.about);
                if (refused) return refused;
              }
              const type = ["entity", "preference", "decision", "experience"].includes(
                args.type,
              )
                ? args.type
                : "preference";
              return await guardedWrite(exec, "ctx_remember", async () => {
                const db = await dbOf(exec);
                if (args.link_to) assertMemoryNode(db.getPayload(Number(args.link_to)));
                const incoming = {
                  type,
                  name: args.name || undefined,
                  text: args.text,
                  ...(args.until !== undefined ? { until: args.until } : {}),
                  uri: `ctx://${type}/${Date.now()}`,
                  source: {
                    kind: "tool",
                    sessionId: String(exec?.agent?.session?.header?.id || exec?.agent?.id || ""),
                  },
                };
                const existing = findMergeTarget(db, incoming);
                const id =
                  existing != null ? mergeInto(db, existing, incoming) : insertNode(db, incoming);
                if (args.link_to) {
                  const label = args.link_label || EDGE_LABELS.about;
                  ensureLink(db, id, Number(args.link_to), label);
                }
                return `Remembered id=${id} type=${type} db=${dbPathFor(cwdOf(exec))}`;
              });
            } catch (err) {
              return toolFailure("ctx_remember", err);
            }
          },
        }),
      ),
    "dsh-trivium.ctx_remember",
  );

  ctx.effect(
    () =>
      ctx.tools.register(
        textTool({
          ...defOf("ctx_link"),
          async execute(args, exec) {
            try {
              const label = args.label || EDGE_LABELS.about;
              // Revision relations are confirmed in the management UI only, so
              // a model cannot invent a supersedes chain here.
              const refused = refuseModelRevisionLabel(label);
              if (refused) return refused;
              return await guardedWrite(exec, "ctx_link", async () => {
                const db = await dbOf(exec);
                ensureLink(db, Number(args.from), Number(args.to), label);
                return `Linked ${args.from} -[${label}]-> ${args.to}`;
              });
            } catch (err) {
              return toolFailure("ctx_link", err);
            }
          },
        }),
      ),
    "dsh-trivium.ctx_link",
  );

  ctx.on("tools/pre-execute", async (exec, next) => {
    if (!writeApprovalOf() || !WRITE_TOOLS.has(exec.name)) return next();
    return {
      kind: "ask",
      reason: `dsh-trivium wants to persist ${exec.name}`,
    };
  });
  return { ...taskMemory, takeRead, dropSession(sessionId) {
    taskMemory.dropSession(sessionId);
    for (const [key, read] of reads) if (read.sessionId === sessionId) reads.delete(key);
  } };
}
