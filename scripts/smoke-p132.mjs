/** Bounded local batches, durable page receipts, and the boundaries between them. */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = mkdtempSync(join(tmpdir(), "trivium-batches-"));
process.env.DSH_HOME = join(root, "home");
process.env.DSH_TRIVIUM_SETTINGS = join(root, "settings.json");
const store = await import("../lib/store.js");
const extract = await import("../lib/extract.js");
const { localMemoryWriter } = await import("../lib/memory-writer.js");
const user = text => ({ role: "user", text, messageId: "original", recorded: true });
const decision = (text, i) => ({ type: "decision", name: "policy " + i, text, quote: text });
const answer = candidates => JSON.stringify({ candidates });
const unexpectedCall = () => { throw new Error("Unexpected paid retry"); };

try {
  const cwd = join(root, "interrupted");
  const facts = Array.from({ length: 8 }, (_, i) => decision("Queue " + i + " waits " + (10 + i) + " seconds.", i));
  const turns = [user(facts.map(row => row.text).join(" "))];
  const db = await store.openWorkspaceDb(cwd);
  const writer = localMemoryWriter(db);
  let writes = 0;
  const sessionId = "original";
  const checkpoint = progress => extract.savePending(cwd, { sessionId, turns, progress });
  await assert.rejects(extract.distill({
    db, turns, sessionId, checkpoint, llmCall: () => answer(facts),
    writer: { ...writer, insert(payload) {
      if (++writes === 3) throw new Error("interrupted write");
      return writer.insert(payload);
    } },
  }), /interrupted write/);
  const saved = extract.loadPendingWindows(cwd)[0];
  assert.equal(saved.progress.queued.length, 8);
  assert.equal(extract.pendingSummary(cwd).windows[0].resume, "local");
  const initial = store.findByType(db, "decision").map(({ id, payload }) => [id, payload.updatedAt]);
  assert.equal(initial.length, 2);
  store.closeAll();
  const reopened = await store.openWorkspaceDb(cwd);
  const batch = await extract.distill({ ...saved, db: reopened, llmCall: unexpectedCall });
  assert.equal(batch.applied.length, 6);
  assert.equal(batch.progress.queued.length, 2);
  assert.equal(extract.extractOutcome(batch).consume, false);
  const tail = await extract.distill({ db: reopened, turns, sessionId, progress: batch.progress, llmCall: unexpectedCall });
  assert.equal(extract.extractOutcome(tail).consume, true);
  assert.equal(tail.applied.length, 2);
  assert.equal(store.findByType(reopened, "decision").length, 8);
  for (const [id, at] of initial) assert.equal(reopened.getPayload(id).updatedAt, at);
  console.log("ok interrupted writes resume from saved candidates, six then two");

  const flushDb = await store.openWorkspaceDb(join(root, "flush"));
  const flush = flushDb.flush;
  let receipt;
  const retry = () => extract.distill({ db: flushDb, turns, sessionId, progress: receipt, llmCall: unexpectedCall });
  flushDb.flush = () => { throw new Error("synthetic flush failure"); };
  try {
    await assert.rejects(extract.distill({
      db: flushDb, turns, sessionId, llmCall: () => answer([facts[0]]),
      checkpoint: progress => { receipt = progress; },
    }), /synthetic flush failure/);
    assert.equal(store.findByType(flushDb, "decision").length, 1);
    await assert.rejects(retry(), /synthetic flush failure/);
  } finally {
    flushDb.flush = flush;
  }
  assert.equal(extract.extractOutcome(await retry()).consume, true);
  assert.equal(store.findByType(flushDb, "decision").length, 1);
  console.log("ok a live row cannot settle a failed flush until persistence succeeds");

  const ruleDb = await store.openWorkspaceDb(join(root, "rules"));
  // A legacy turn has no host locator. The last, more specific instruction
  // contains the first one verbatim but belongs to the next write batch.
  const instructions = Array.from({ length: 10 }, (_, i) => "以后都在项目" + i + "使用独立目录。");
  instructions.push("离线环境" + instructions[0]);
  const preferences = [{ role: "user", text: instructions.join("") }];
  const first = await extract.distill({ db: ruleDb, turns: preferences, llmCall: () => answer([]) });
  assert.equal(first.applied.length, 8);
  assert.equal(first.progress.rulesPending, true);
  const last = await extract.distill({ db: ruleDb, turns: preferences, progress: first.progress, llmCall: unexpectedCall });
  assert.equal(extract.extractOutcome(last).consume, true);
  assert.equal(last.applied.length, 3);
  assert.deepEqual(store.findByType(ruleDb, "preference").map(row => row.payload.text).sort(), [...instructions].sort());
  console.log("ok local rules also resume without starving the tail");

  // Separate from the per-type cap, the combined text can fill a batch.
  const budgetDb = await store.openWorkspaceDb(join(root, "characters"));
  const paragraph = "每周由项目负责人检查交付记录并核实变更依据。".repeat(10);
  const many = Array.from({ length: 14 }, (_, i) => {
    const text = paragraph.slice(0, 215 + i);
    return { type: i < 8 ? "entity" : "decision", name: "条目" + i, text, quote: text };
  });
  const source = [user(paragraph + paragraph)];
  const capped = await extract.distill({ db: budgetDb, turns: source, llmCall: () => answer(many) });
  assert.ok(capped.applied.length < many.length);
  assert.ok(capped.applied.reduce((sum, row) => sum + row.text.length, 0) <= extract.MAX_WRITE_CHARS);
  const rest = await extract.distill({ db: budgetDb, turns: source, progress: capped.progress, llmCall: unexpectedCall });
  assert.equal(extract.extractOutcome(rest).consume, true);
  const ids = new Set([...capped.applied, ...rest.applied].map(row => row.id));
  assert.equal(ids.size, many.length);
  for (const id of ids) assert.equal(budgetDb.getPayload(id).source.messageId, "original");
  console.log("ok total character budget preserves remaining rows and literal source locators");

  const reviewCwd = join(root, "long-candidates");
  const reviewDb = await store.openWorkspaceDb(reviewCwd);
  const prefix = "The project handbook records the following decision for the monthly review. ".repeat(4);
  const longFacts = ["Keep audit logs for 30 days.", "Replace access cards every 90 days."]
    .map(quote => ({ type: "decision", name: "Atlas", text: prefix + quote, quote }));
  const longTurns = [user(longFacts.map(item => item.text).join(" "))];
  const review = await extract.distill({ db: reviewDb, turns: longTurns, llmCall: () => answer(longFacts) });
  assert.equal(review.applied.length, 0);
  assert.deepEqual(review.unverified.map(row => row.text), longFacts.map(row => row.text));
  assert.ok(review.unverified.every(row => row.reason === "candidate-too-long"));
  await extract.savePending(reviewCwd, { sessionId, turns: longTurns, unverified: review.unverified,
    progress: review.progress, sourceReviewKey: extract.sourceReviewKey(longTurns) });
  const { reviewPending } = await import("../lib/pending-review.js");
  for (const fact of longFacts) {
    const window = extract.pendingSummary(reviewCwd).windows[0];
    const candidateId = window.unverified.find(row => row.text === fact.text).id;
    const confirmed = await reviewPending(reviewCwd, reviewDb, { sessionId, candidateId, etag: window.etag, action: "confirm" });
    assert.equal(reviewDb.getPayload(confirmed.nodeId).text, fact.text);
  }
  assert.equal(store.findByType(reviewDb, "decision").length, 2);
  console.log("ok oversized decisions sharing a prefix keep both endings for manual review");

  const instruction = "以后都在项目中使用" + "单独保存的归档目录和".repeat(30) + "最终审核目录。";
  const manual = { ...user("以后都在项目中使用临时目录。"), producer: "pending-review" };
  const ruleReview = await extract.distill({
    db: reviewDb, turns: [user(instruction), manual],
    llmCall: prompt => {
      assert.ok(!prompt.includes(manual.text));
      return answer([]);
    },
  });
  assert.equal(ruleReview.llmFailed, false);
  assert.deepEqual(ruleReview.unverified.map(row => [row.text, row.reason]), [[instruction, "candidate-too-long"]]);
  assert.equal(store.findByType(reviewDb, "preference").length, 0);
  console.log("ok long rule facts keep their endings and review supplements do not generate new preferences");

  const longDb = await store.openWorkspaceDb(join(root, "boundary"));
  const crossing = "巡检负责人每周一核对服务目录和变更记录";
  const text = "背景".repeat(1192) + crossing + "。";
  const prompted = [];
  const page = progress => extract.distill({
    db: longDb, turns: [user(text)], progress,
    llmCall: prompt => {
      prompted.push(prompt.split("\n\n").at(-1));
      return answer(prompt.includes(crossing) ? [decision(crossing, 1)] : []);
    },
  });
  const start = await page();
  assert.equal(start.more, true);
  const unavailable = await extract.distill({ db: longDb, turns: [user(text)], progress: start.progress, requireModel: true });
  assert.equal(unavailable.llmFailure.code, "EXTRACT_MODEL_UNAVAILABLE");
  assert.equal(extract.extractOutcome(unavailable).consume, false);
  const finish = await page(unavailable.progress);
  assert.equal(extract.extractOutcome(finish).consume, true);
  assert.equal(prompted.length, 2);
  assert.ok(prompted.every(part => part.length <= 2400 && part.startsWith("user: ")));
  assert.equal(store.findByType(longDb, "decision")[0].payload.source.quote, crossing);
  console.log("ok hard cuts retain crossing evidence and an unavailable model cannot advance the page");

  const changed = structuredClone(batch.progress);
  changed.queued[0].text = "A different unsupported fact.";
  changed.queued[0].via = "rule";
  const checked = await extract.distill({ db: reopened, turns, sessionId, progress: changed, llmCall: unexpectedCall });
  assert.equal(checked.unverified.length, 1);
  assert.equal(checked.unverified[0].text, changed.queued[0].text);
  assert.equal(store.findByType(reopened, "decision").length, 8);
  console.log("ok saved candidates still pass the source guard");
} finally {
  store.closeAll();
  rmSync(root, { recursive: true, force: true });
}
