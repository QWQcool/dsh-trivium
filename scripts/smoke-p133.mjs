/** Exercise partial extraction through the registered DSH event and startup hooks. */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const root = mkdtempSync(join(tmpdir(), "trivium-extract-resume-"));
process.env.DSH_HOME = join(root, "home");
process.env.DSH_TRIVIUM_SETTINGS = join(root, "settings.json");
const { apply } = await import("../lib/index.js");
const { loadPendingWindows } = await import("../lib/extract.js");
const store = await import("../lib/store.js");

function host(cwd, answer) {
  const handlers = new Map();
  const disposers = [];
  const ctx = {
    llm: {
      async *stream(request) {
        const prompt = request.messages[0].content[0].text;
        yield { type: "text-delta", index: 0, text: await answer(prompt) };
      },
    },
    logger: () => ({ warn() {}, info() {}, debug() {}, error() {} }),
    inject(_deps, fn) { fn(ctx); },
    on(name, fn) { handlers.set(name, fn); return () => {}; },
    effect(fn) {
      const dispose = fn();
      if (typeof dispose === "function") disposers.push(dispose);
    },
    tools: { register() { return () => {}; } },
  };
  apply(ctx, {});
  const session = id => ({
    id, header: { cwd },
    requestHeader: () => ({ config: { provider: "fixture", model: "fixture" } }),
  });
  return {
    async append(id, seq, text) {
      const source = session(id);
      handlers.get("session/event")(source, {
        type: "user/message", seq,
        data: { id: "message-" + seq, content: [{ type: "text", text }] },
      });
      handlers.get("session/event")(source, { type: "turn/end", seq: seq + 1, data: {} });
      handlers.get("session/disposed")(source);
      await until(() => loadPendingWindows(cwd).some(row =>
        row.sessionId === id && row.turns.some(turn => turn.seq === seq)
      ), "host did not persist the new source event");
    },
    start() {
      return handlers.get("agent/created")({ agent: { session: session("reader"), inject() {} } });
    },
    close() {
      for (const dispose of disposers.reverse()) dispose();
    },
  };
}

async function until(done, message) {
  const deadline = Date.now() + 3000;
  while (!done()) {
    assert.ok(Date.now() < deadline, message);
    await delay(10);
  }
}

async function decisions(cwd) {
  const db = await store.openWorkspaceDb(cwd);
  return db.allNodeIds().map(id => db.getPayload(id)).filter(row => row.type === "decision");
}

const decision = (name, text) => ({ type: "decision", name, text, quote: text });
const response = candidates => JSON.stringify({ candidates });

async function overflow(restart) {
  const cwd = join(root, restart ? "reopened" : "uninterrupted");
  const facts = Array.from({ length: 8 }, (_, i) =>
    decision("队列" + i, "队列" + i + "的等待时间为" + (i + 10) + "秒。"));
  let calls = 0;
  const answer = () => {
    calls++;
    return response(facts);
  };
  let active = host(cwd, answer);
  try {
    await active.append("many", 1, facts.map(f => f.text).join(""));
    await active.start();
    if (restart) {
      // Even if the host stopped between local batches, replay needs no second prompt.
      active.close();
      active = host(cwd, answer);
      await active.start();
    }
    await until(() => !loadPendingWindows(cwd).length, "local overflow never drained");
    const rows = await decisions(cwd);
    assert.deepEqual(rows.map(row => row.text).sort(), facts.map(f => f.text).sort());
    assert.ok(rows.every(row => row.source.messageId === "message-1" && row.source.sessionId === "many"));
    assert.equal(calls, 1, "overflow replay requested the same candidates again");
  } finally {
    active.close();
  }
}

async function longMessage() {
  const cwd = join(root, "long");
  const opening = decision("巡检", "巡检间隔为十分钟。");
  const middle = decision("抄送", "报告抄送值班负责人。");
  const ending = decision("汇总", "汇总报告每周三发送。");
  const appended = decision("留存", "报告保留三十天。");
  const facts = [opening, middle, ending, appended];
  const filler = "这里是本轮的背景材料。";
  const text = opening.text + filler.repeat(280) + middle.text + filler.repeat(480) + ending.text;
  const prompts = [];
  let active;
  const answer = async prompt => {
    prompts.push(prompt);
    if (prompts.length === 1) {
      // A newer event can reach the same pending file while the first request is in flight.
      await active.append("long-source", 3, appended.text);
    }
    if (prompts.length === 2) return "{broken";
    return response(facts.filter(fact => prompt.includes(fact.text)));
  };
  for (let restart = 0; restart < 12; restart++) {
    active = host(cwd, answer);
    try {
      if (!restart) await active.append("long-source", 1, text);
      await active.start();
    } finally {
      active.close();
    }
    if (!loadPendingWindows(cwd).length) break;
  }
  assert.equal(loadPendingWindows(cwd).length, 0, "recovery stalled");
  assert.ok(prompts.length >= 4, "the long message did not exercise multiple bounded prompts");
  assert.equal(prompts.filter(p => p.includes(opening.text)).length, 1, "repaid for the completed prefix");
  assert.ok(prompts[1].includes(middle.text), "the malformed response must interrupt a fact-bearing page");
  assert.ok(prompts.slice(2).some(p => p.includes(middle.text)), "failed page was not retried");
  assert.ok(prompts.some(p => p.includes(ending.text)), "last sentence never reached extraction");
  const rows = await decisions(cwd);
  assert.deepEqual(rows.map(row => row.text).sort(), facts.map(fact => fact.text).sort());
  for (const row of rows) {
    assert.equal(row.source.sessionId, "long-source");
    assert.equal(row.source.messageId, row.text === appended.text ? "message-3" : "message-1");
    assert.equal(row.source.quote, row.text);
    assert.equal(row.source.recorded, true);
  }
}

try {
  await overflow(false);
  await overflow(true);
  await longMessage();
  console.log("P133 passed: local overflow, long source, interrupted replay and concurrent append");
} finally {
  store.closeAll();
  rmSync(root, { recursive: true, force: true });
}
