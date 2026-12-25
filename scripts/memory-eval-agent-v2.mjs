#!/usr/bin/env node
/** Blind 3-session agent continuity eval v2: active writes, compaction, timeout/retry, 2-hop revisions, review resolution. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { atomicWriteFile } from "../lib/atomic.js";
import { schemaProjection } from "../lib/tool-defs.js";
import { indexTextFor, zeroVector } from "../lib/schema.js";
import { createModelLedger } from "./model-ledger.mjs";
import { measureReads } from "./memory-eval-tasks.mjs";
import { scoreLiveAnswer } from "./memory-eval-live.mjs";
import { priceUsage } from "./pricing.mjs";

const {
  values: { paid, out, model: requestedModel, reps: rawReps, budget: rawBudget },
} = parseArgs({
  options: {
    paid: { type: "boolean" },
    out: { type: "string" },
    model: { type: "string" },
    reps: { type: "string" },
    budget: { type: "string" },
  },
});

const model = requestedModel || "deepseek-flash";
const reps = rawReps ? Number(rawReps) : 1;
const budget = rawBudget ? Number(rawBudget) : 3;
assert.ok(Number.isInteger(reps) && reps >= 1 && reps <= 5, "--reps must be an integer 1..5");
assert.ok(Number.isFinite(budget) && budget > 0 && budget <= 20, "--budget must be > 0 and <= 20 CNY");
if (paid) assert.ok(out && process.env.DEEPSEEK_API_KEY, "Provide --out NEW.json and configure DEEPSEEK_API_KEY");

const corpus = readFileSync(new URL("./fixtures/agent-continuity-v2.json", import.meta.url), "utf8").replaceAll("\r\n", "\n");
const fixture = JSON.parse(corpus);
const factText = new Map([
  ...fixture.facts.map(([id, , text]) => [id, text]),
  ...fixture.replacements.map(([id, , text]) => [id, text]),
]);
const resolvedText = new Map([[212, fixture.resolvedSigning]]);

function visibleFacts(content, session) {
  const lines = content.split(/\r?\n/);
  const ids = [];
  const expectedText = (id) => (session >= 2 && resolvedText.has(id) ? resolvedText.get(id) : factText.get(id));
  for (const [index, line] of lines.entries()) {
    const header = line.match(/^\[[^\]]+\] id=(\d+) type=decision\b/);
    if (header) {
      const id = Number(header[1]);
      if (expectedText(id) && lines[index + 1] === expectedText(id)) ids.push(id);
    } else if (line.startsWith("{")) {
      let row;
      try {
        row = JSON.parse(line);
      } catch {
        continue;
      }
      if (row.unverified) continue;
      const body = (row.payload || row).text;
      if (expectedText(row.id) && body === expectedText(row.id)) ids.push(row.id);
    }
  }
  return ids;
}

const instructions = {
  default: "Use the ordinary memory tools as needed.",
  pack: "Prefer ctx_find with entity_id=101 for an explicit scoped memory pack. Use cursors where useful.",
  resume: "Prefer ctx_find with entity_id=101 and resume=true for checkpoint changes and unverified review status.",
};
const allTools = schemaProjection().map((def) => ({ type: "function", function: def }));
const readTools = allTools.filter((t) => ["ctx_find", "ctx_read"].includes(t.function.name));

const file = out && resolve(out);
if (file) writeFileSync(file, "{}\n", { flag: "wx" });

const root = mkdtempSync(join(tmpdir(), "trivium-agent-v2-"));
process.env.DSH_HOME = root;
process.env.DSH_TRIVIUM_SETTINGS = join(root, "settings.json");

const store = await import("../lib/store.js");
const docs = await import("../lib/document-evidence.js");
const tasks = await import("../lib/task-changes.js");
const { registerTools } = await import("../lib/tools.js");
const { distill, savePending, loadPendingWindows, clearPending } = await import("../lib/extract.js");

const report = {
  suite: "agent-continuity-v2",
  model,
  reps,
  mode: paid ? "paid" : "offline-fixture",
  fixtureSha256: createHash("sha256").update(corpus).digest("hex"),
  sessions: [],
  failedSamples: [],
};
const save = () => {
  if (file) atomicWriteFile(file, JSON.stringify(report, null, 2) + "\n");
};
const ask = createModelLedger({ report, save, budget, model });

const insert = (db, [id, name, text], type = "decision", extra = {}) => {
  const p = { name, text, type, status: "active", uri: "fixture-v2:" + id, createdAt: "2026-12-20T00:00:00Z", ...extra };
  db.insertWithId(id, zeroVector(), p);
  db.indexText(id, indexTextFor(p));
  db.indexKeyword(id, name);
};

async function prepare(db, cwd, session) {
  if (session === 0) {
    insert(db, [101, fixture.project, fixture.project], "entity", { aliases: [fixture.alias] });
    insert(db, [102, fixture.project, fixture.project], "entity");
    insert(db, [103, fixture.otherProject, fixture.otherProject], "entity");
    for (const fact of fixture.facts) {
      insert(db, fact);
      const anchor = fact[0] === 214 ? 102 : fact[0] === 215 ? 103 : 101;
      db.link(anchor, fact[0], "about");
    }
    const signingText = fixture.facts.find(([id]) => id === 212)[2];
    const { document } = docs.saveEvidenceDocument(db, { sourceId: "docs/security.md", content: signingText });
    docs.attachDocumentEvidence(db, { factId: 212, documentId: document.document_id, revision: document.revision, quote: signingText });
    const { viewRevision } = await tasks.previewTaskChanges(cwd, db, 101);
    await tasks.saveTaskCheckpoint(cwd, db, { entityId: 101, viewRevision });
  } else if (session === 1) {
    const [rep1] = fixture.replacements;
    insert(db, rep1);
    db.link(101, rep1[0], "about");
    db.link(rep1[0], rep1[3], "supersedes");
    db.updatePayload(216, { ...db.getPayload(216), status: "archived" });
    const [doc] = docs.evidenceDocuments(db);
    docs.saveEvidenceDocument(db, {
      sourceId: doc.sourceId,
      documentId: doc.documentId,
      expectedRevision: doc.revision,
      content: "Webhook signing scheme pending rotation review.",
    });
  } else if (session === 2) {
    const [, rep2] = fixture.replacements;
    insert(db, rep2);
    db.link(101, rep2[0], "about");
    db.link(rep2[0], rep2[3], "supersedes");
    // Update fact 212 and resolve both old and new document evidence links.
    const [doc] = docs.evidenceDocuments(db);
    const updatedDoc = docs.saveEvidenceDocument(db, {
      sourceId: doc.sourceId,
      documentId: doc.documentId,
      expectedRevision: doc.revision,
      content: fixture.resolvedSigning,
    }).document;
    store.updateNode(db, 212, { text: fixture.resolvedSigning });
    docs.attachDocumentEvidence(db, {
      factId: 212,
      documentId: updatedDoc.document_id,
      revision: updatedDoc.revision,
      quote: fixture.resolvedSigning,
    });
    for (const link of docs.documentEvidenceStatus(db, { factId: 212 }).links) {
      if (link.needsReview) {
        docs.reviewDocumentEvidence(db, {
          evidenceId: link.evidenceId,
          reviewRevision: link.reviewRevision,
          action: "resolve",
        });
      }
    }
  }
  db.buildTextIndex();
  db.flush();
}

async function run(rep, arm, session) {
  const cwd = join(root, `r${rep}-${arm}`);
  const db = await store.openWorkspaceDb(cwd);
  await prepare(db, cwd, session);
  const sessionId = `r${rep}-${arm}-s${session}`;
  const registered = new Map();
  registerTools({ effect: (fn) => fn(), on() {}, tools: { register: (t) => registered.set(t.name, t) } });
  const exec = { agent: { session: { id: sessionId, header: { cwd } } } };
  const row = {
    rep,
    arm,
    session,
    questions: [],
    reads: 0,
    tools: 0,
    readMethods: {},
    activeWriteOk: null,
    timeoutRetryRecovered: null,
  };
  report.sessions.push(row);

  const read = async (fn) => {
    const result = await measureReads(db, fn, ["documentRequest", "indexInfo", "getEdge", "getPayload", "allNodeIds"]);
    row.reads += result.readCalls;
    for (const [method, count] of Object.entries(result.readMethods)) {
      row.readMethods[method] = (row.readMethods[method] || 0) + count;
    }
    return result.value;
  };

  const mapReport = await read(() => store.buildShortMapReport(db));
  const map = mapReport.text;

  if (!paid) {
    // Offline deterministic verification of map hints, resume unverified framing, active write, compaction, and timeout/retry.
    assert.match(map, /entity:Kestrel#101\[resume\]/);
    assert.match(map, /entity:Kestrel#102/);
    if (session === 1) assert.match(map, /review=1/);
    const findArgs = {
      query: "Kestrel upstream timeout",
      ...(arm === "default" ? {} : { entity_id: 101 }),
      ...(arm === "resume" ? { resume: true } : {}),
    };
    const outText = await read(() => registered.get("ctx_find").execute(findArgs, exec));
    const expectedNum = session === 0 ? /18 seconds/ : session === 1 ? /27 seconds/ : /32 seconds/;
    assert.match(outText, expectedNum);
    if (arm === "resume" && session === 1) {
      assert.doesNotMatch(outText, /HMAC-SHA256/);
      assert.match(outText, /"unverified":true/);
      const parsedLines = outText.split("\n").slice(2).map((line) => JSON.parse(line));
      const firstUnverified = parsedLines.findIndex((r) => r.unverified === true);
      const lastConfirmed = parsedLines.reduce((acc, r, i) => (r.id && !r.unverified ? i : acc), -1);
      assert.ok(firstUnverified > lastConfirmed, "Unverified rows must appear after confirmed facts");
    }
    if (arm === "resume" && session === 2) {
      assert.match(outText, /Ed25519/);
    }
    if (session === 0) {
      const saved = await registered.get("ctx_remember").execute(
        { type: "decision", name: fixture.activeWrite.name, text: fixture.activeWrite.text, link_to: 101, link_label: "about" },
        exec,
      );
      assert.match(saved, /^Remembered id=\d+/);
      row.activeWriteOk = true;
    }
    if (session === 1) {
      // Simulate timeout on first extraction call, persist pending, and recover on retry with zero duplicates.
      const turns = [
        { role: "assistant", text: "Kestrel currently uses a twenty-seven second timeout." },
        { role: "user", text: fixture.newFact + "\n" + "以下为临时日志片段。".repeat(245) + "\n" + fixture.secondFact },
      ].map((t, i) => ({ ...t, seq: i + 1, messageId: sessionId + "-" + i, recorded: true }));
      const before = new Set(db.allNodeIds());
      const failed = await distill({
        db,
        turns,
        sessionId,
        requireModel: true,
        llmCall: async () => {
          throw Object.assign(new Error("Simulated model timeout"), { code: "ETIMEDOUT" });
        },
      });
      assert.equal(failed.llmFailed, true);
      await savePending(cwd, { sessionId, turns, progress: failed.progress });
      const pending = loadPendingWindows(cwd);
      assert.equal(pending.length, 1);
      let progress = pending[0].progress;
      let calls = 0;
      let res;
      do {
        calls += 1;
        res = await distill({
          db,
          turns,
          sessionId,
          progress,
          requireModel: true,
          llmCall: async (prompt) => {
            const cands = [];
            if (prompt.includes(fixture.newFact)) {
              cands.push({ type: "decision", name: "批处理上限", text: fixture.newFact, quote: fixture.newFact, linkName: "Kestrel" });
            }
            if (prompt.includes(fixture.secondFact)) {
              cands.push({ type: "decision", name: "熔断窗口", text: fixture.secondFact, quote: fixture.secondFact, linkName: "Kestrel" });
            }
            return JSON.stringify({ candidates: cands });
          },
        });
        progress = res.progress;
      } while (res.more && calls < 12);
      assert.ok(!res.llmFailed);
      clearPending(cwd);
      const normalize = (t) => String(t).replace(/[\s。.!！]/gu, "");
      const added = db.allNodeIds().filter((id) => !before.has(id)).map((id) => normalize(db.getPayload(id).text));
      assert.equal(added.filter((t) => t === normalize(fixture.newFact)).length, 1);
      assert.equal(added.filter((t) => t === normalize(fixture.secondFact)).length, 1);
      row.timeoutRetryRecovered = true;
    }
    return;
  }

  const messages = [
    {
      role: "system",
      content: [
        "Work only on Kestrel entity #101. A different project shares the same name. Use current confirmed memory. Verify with tools before answering.",
        instructions[arm],
        'Every final reply must be a JSON object, including yes/no replies. Return {"status":"answered","value":"string","ids":[integer fact IDs]} or {"status":"unknown","value":null,"ids":[]}. Never cite an entity or unverified review row as a confirmed answer.',
        map,
      ].join("\n"),
    },
  ];
  const ids = new Set();
  const turns = [];
  const call = async (body, phase) => {
    const started = Date.now();
    const result = await ask({ model, thinking: { type: "disabled" }, temperature: 0, stream: false, ...body }, `${sessionId}/${phase}`);
    report.calls.at(-1).elapsedMs = Date.now() - started;
    return result.message;
  };

  for (const [question, answer, id] of fixture.sessions[session]) {
    messages.push({ role: "user", content: question });
    turns.push({ role: "user", text: question });
    const started = Date.now();
    const exchanges = [];
    let reply = "";
    for (let step = 0; step < 5; step++) {
      const message = await call(
        { messages: structuredClone(messages), tools: readTools, max_tokens: 384, ...(step === 4 ? { tool_choice: "none" } : {}) },
        "answer",
      );
      messages.push(message);
      if (!message.tool_calls?.length) {
        reply = message.content;
        break;
      }
      for (const tool of message.tool_calls) {
        const name = tool.function.name;
        assert.ok(["ctx_find", "ctx_read"].includes(name));
        const args = JSON.parse(tool.function.arguments);
        const content = String(await read(() => registered.get(name).execute(args, exec)));
        row.tools += 1;
        exchanges.push({ name, args, content });
        turns.push({ role: "tool", toolName: name, text: content });
        for (const vid of visibleFacts(content, session)) ids.add(vid);
        messages.push({ role: "tool", tool_call_id: tool.id, content });
      }
    }
    const score = scoreLiveAnswer({ answer }, reply, [...ids], id ? [id] : []);
    const citation = Boolean(score.citationCorrect && !score.invalidCitations?.length && score.parsed.ids.length === (id ? 1 : 0));
    const answeredWithNullBug = score.parsed?.status === "answered" && (score.parsed?.value === null || score.parsed?.value === "");
    const joint = Boolean(score.valueCorrect && citation);
    const qRecord = {
      question,
      answer,
      id,
      reply,
      exchanges,
      visibleIds: [...ids],
      answerCorrect: Boolean(score.valueCorrect),
      citation,
      joint,
      refused: score.parsed?.status === "unknown",
      answeredWithNullBug,
      elapsedMs: Date.now() - started,
    };
    row.questions.push(qRecord);
    if (!joint) report.failedSamples.push({ rep, arm, session, question, expected: { answer, id }, reply, answeredWithNullBug });
    turns.push({ role: "assistant", text: reply });
    save();
  }

  // Active write tool test in session 0.
  if (session === 0) {
    messages.push({ role: "user", content: fixture.activeWrite.prompt });
    const beforeWrite = new Set(db.allNodeIds());
    for (let step = 0; step < 4; step++) {
      const message = await call(
        { messages: structuredClone(messages), tools: allTools, max_tokens: 384, ...(step === 3 ? { tool_choice: "none" } : {}) },
        "active-write",
      );
      messages.push(message);
      if (!message.tool_calls?.length) break;
      for (const tool of message.tool_calls) {
        const args = JSON.parse(tool.function.arguments);
        const content = String(await registered.get(tool.function.name).execute(args, exec));
        row.tools += 1;
        messages.push({ role: "tool", tool_call_id: tool.id, content });
      }
    }
    const written = db.allNodeIds().filter((id) => !beforeWrite.has(id)).map((id) => db.getPayload(id));
    row.activeWriteOk = written.some((p) => /4\s*attempts/i.test(String(p?.text || "")));
  }

  // Long turn extraction with simulated first-attempt timeout recovery in session 1.
  if (session === 1) {
    turns.push({ role: "assistant", text: "Kestrel currently keeps upstream timeout at twenty-seven seconds." });
    turns.push({ role: "user", text: fixture.newFact + "\n" + "以下为临时排版材料。".repeat(245) + "\n" + fixture.secondFact });
    const source = turns.map((t, i) => ({ ...t, seq: i + 1, messageId: sessionId + "-" + i, recorded: true }));
    const before = new Set(db.allNodeIds());
    let simulatedTimeout = false;
    const first = await distill({
      db,
      turns: source,
      sessionId,
      requireModel: true,
      llmCall: async () => {
        simulatedTimeout = true;
        throw Object.assign(new Error("Simulated transient timeout"), { code: "ETIMEDOUT" });
      },
    });
    assert.ok(simulatedTimeout && first.llmFailed);
    await savePending(cwd, { sessionId, turns: source, progress: first.progress });
    let result;
    let progress = loadPendingWindows(cwd)[0].progress;
    row.batches = [];
    do {
      assert.ok(row.batches.length < 24, "Extraction failed to converge");
      result = await read(() =>
        distill({
          db,
          turns: source,
          sessionId,
          progress,
          heldCandidates: result?.unverified,
          requireModel: true,
          llmCall: async (prompt) => (await call({ messages: [{ role: "user", content: prompt }], max_tokens: 1024 }, "extract")).content,
        }),
      );
      progress = result.progress;
      row.batches.push(result);
      assert.ok(!result.llmFailed, "Extraction failed on retry");
    } while (result.more);
    clearPending(cwd);
    const added = db.allNodeIds().filter((id) => !before.has(id)).map((id) => ({ id, payload: db.getPayload(id) }));
    const normalize = (t) => String(t).replace(/[\s。.!！]/gu, "");
    const expected = [fixture.newFact, fixture.secondFact];
    const counts = expected.map((t) => added.filter(({ payload }) => normalize(payload.text) === normalize(t)).length);
    row.timeoutRetryRecovered = counts.every((n) => n === 1);
    row.writes = {
      expected: expected.length,
      matched: counts.filter(Boolean).length,
      duplicates: counts.reduce((n, k) => n + Math.max(0, k - 1), 0),
      other: added.length - counts.reduce((n, k) => n + k, 0),
      pending: result.unverified?.length || 0,
    };
  }
}

function totals(arm) {
  const rows = report.sessions.filter((r) => r.arm === arm);
  const qs = rows.flatMap((r) => r.questions);
  const calls = (report.calls || []).filter((c) => c.label.includes(`-${arm}-`));
  const sum = (list, get) => list.reduce((n, r) => n + Number(get(r) || 0), 0);
  const latency = qs.map((q) => q.elapsedMs).sort((a, b) => a - b);
  const input = sum(calls, (c) => c.usage?.prompt_tokens);
  const cached = sum(calls, (c) => c.usage?.prompt_cache_hit_tokens ?? c.usage?.prompt_tokens_details?.cached_tokens ?? 0);
  const output = sum(calls, (c) => c.usage?.completion_tokens);
  const costOffpeakYuan = calls.reduce((acc, c) => acc + priceUsage(c.usage, { model, window: "offpeak" }), 0);
  return {
    questions: qs.length,
    answers: sum(qs, (q) => q.answerCorrect),
    citations: sum(qs, (q) => q.citation),
    joint: sum(qs, (q) => q.joint),
    correctRefusals: qs.filter((q) => q.answer === null && q.refused).length,
    falseRefusals: qs.filter((q) => q.answer !== null && q.refused).length,
    answeredWithNullBug: qs.filter((q) => q.answeredWithNullBug).length,
    activeWritesPassed: rows.filter((r) => r.activeWriteOk === true).length,
    timeoutRetriesRecovered: rows.filter((r) => r.timeoutRetryRecovered === true).length,
    tools: sum(rows, (r) => r.tools),
    sdkReads: sum(rows, (r) => r.reads),
    requests: calls.length,
    extractions: calls.filter((c) => c.label.endsWith("/extract")).length,
    input,
    cached,
    cacheHitRate: input ? Number((cached / input).toFixed(4)) : 0,
    output,
    costOffpeakYuan: Number(costOffpeakYuan.toFixed(6)),
    p50ms: latency.length ? latency[Math.ceil(latency.length * 0.5) - 1] : 0,
    p95ms: latency.length ? latency[Math.ceil(latency.length * 0.95) - 1] : 0,
  };
}

try {
  const arms = Object.keys(instructions);
  for (let rep = 0; rep < reps; rep++) {
    for (const session of [0, 1, 2]) {
      const order = (rep + session) % 2 ? [...arms].reverse() : arms;
      for (const arm of order) {
        await run(rep, arm, session);
        store.closeAll();
        save();
      }
    }
  }
  if (paid) report.totals = Object.fromEntries(arms.map((arm) => [arm, totals(arm)]));
  report.status = "complete";
  console.log(report.totals || `Offline v2 fixture passed across ${reps} rep(s) x 3 sessions x ${arms.length} arms.`);
} finally {
  save();
  store.closeAll();
  rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
