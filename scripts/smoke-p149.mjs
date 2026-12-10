/** Capacity, durable history and Web maintenance. Only synthetic workspaces. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = mkdtempSync(join(tmpdir(),"trivium-p149-"));
const cwd = join(root,"central");
process.env.DSH_HOME = join(root,"home");
process.env.DSH_TRIVIUM_SETTINGS = join(root,"settings.json");
const h = await import("dsh-trivium/handoff");
const store = await import("../lib/store.js");
const { registerMemoryApi } = await import("../lib/server.js");
const projectScopeId = "demo";
const assignments = ["one","two"].map(workerId => ({ticketId:"ticket",assignmentId:workerId,workerId}));
const text = "固定端口是 7431。";
const delivery = (eventId,i=0) => ({
  version:1,projectScopeId,...assignments[i],eventId,sessionId:"source",
  sourceTurns:[{role:"user",text,messageId:"original",recorded:true}],
  candidates:[{type:"decision",text,quote:text}],
});
const file = h.handoffPath(cwd);

// Construct valid v1 waiting records without rewriting an increasingly
// large JSON file thousands of times. Production admission exercises both
// sides of the boundary, replay at capacity and a subsequent new delivery.
function fill() {
  const canonical = value => Array.isArray(value) ? value.map(canonical)
    : value && typeof value === "object"
      ? Object.fromEntries(Object.keys(value).sort().map(k => [k,canonical(value[k])])) : value;
  const hash = value => createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
  const state = JSON.parse(readFileSync(file,"utf8"));
  while (state.entries.length < 4095) {
    const envelope = delivery("waiting-"+state.entries.length);
    const key = hash([projectScopeId,envelope.ticketId,envelope.assignmentId,envelope.eventId]);
    state.entries.push({key,digest:hash(envelope),envelope,status:"queued",acceptedAt:new Date().toISOString(),outcomes:[]});
  }
  writeFileSync(file,JSON.stringify(state));
}

let server;
try {
  const demo = fileURLToPath(new URL("./example-handoff.mjs",import.meta.url));
  const result = JSON.parse(execFileSync(process.execPath,[demo],{encoding:"utf8",windowsHide:true}));
  assert.equal(result.restarted && result.replayed,true);
  console.log("ok two Worker processes, separate receipts and fresh owner restart");

  await h.configureHandoff(cwd,{projectScopeId,assignments});
  const db = await store.openWorkspaceDb(cwd);
  const original = delivery("first");
  const unsupported = eventId => ({...delivery(eventId),candidates:[{type:"decision",text:"固定端口是 743。"}]});
  for (const entry of [original,unsupported("review"),unsupported("waiting")]) await h.submitHandoff(cwd,entry);
  await h.drainHandoff(cwd,db);
  const receipt = h.handoffReceipt(cwd,original);
  const before = h.handoffCapacity(cwd);
  const win = h.handoffReviewSummary(cwd).windows[0];
  const request = {action:"dismiss",sessionId:win.sessionId,etag:win.etag,candidateId:win.unverified[0].id};
  await h.reviewHandoff(cwd,db,request);
  fill();
  assert.equal(h.handoffCapacity(cwd).warning,true);
  await h.submitHandoff(cwd,delivery("last"));
  const extra = delivery("extra",1);
  await assert.rejects(h.submitHandoff(cwd,extra),{code:"HANDOFF_CAPACITY"});
  assert.equal((await h.submitHandoff(cwd,original)).replayed,true);
  console.log("ok 4096 live slots, warning and replay at capacity");

  let handler;
  registerMemoryApi({webServer:{register(entry){handler=entry.handler;return ()=>{};}}},{liveOptions:()=>({}),status:{}});
  server = createServer((req,res) => handler(req,res));
  await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
  const base = "http://127.0.0.1:"+server.address().port+"/api/dsh-trivium/";
  const query = "?cwd="+encodeURIComponent(cwd);
  const pending = async () => (await fetch(base+"pending"+query)).json();
  const archive = etag => fetch(base+"handoff/archive"+query,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({etag})});
  const preview = (await pending()).handoffCapacity;
  assert.equal(preview.archivable,2);
  assert.equal(preview.remaining,0);
  const unchanged = readFileSync(file);
  assert.equal((await archive(before.etag)).status,409);
  assert.deepEqual(readFileSync(file),unchanged);
  const response = await archive(preview.etag);
  assert.equal(response.status,200);
  assert.equal((await response.json()).capacity.remaining,2);
  const current = await pending();
  assert.equal(current.handoffPage.total,1);
  assert.equal(current.history.total,1);
  assert.equal(current.handoffCapacity.archived,2);
  const saved = JSON.parse(readFileSync(file,"utf8"));
  assert.equal(saved.version,1);
  assert.equal(saved.entries.length,4096);
  assert.ok(saved.entries.filter(e => e.archivedAt).every(e => ["reviewed","committed"].includes(e.status)));
  assert.equal((await h.reviewHandoff(cwd,db,request)).replayed,true);
  console.log("ok stale preview refused, only completed history archived, v1 envelopes and manual review replay retained");

  store.closeAll();
  assert.deepEqual(h.handoffReceipt(cwd,original),receipt);
  await assert.rejects(h.submitHandoff(cwd,{...original,sessionId:"changed"}),{code:"HANDOFF_EVENT_CONFLICT"});
  await h.submitHandoff(cwd,extra);
  assert.equal(h.handoffCapacity(cwd).remaining,1);
  // The oldest unprocessed envelope comes from the same source as the archived one.
  store.archiveNode(await store.openWorkspaceDb(cwd),receipt.outcomes[0].nodeId);
  store.closeAll();
  const next = await h.drainHandoffOnce(cwd,{limit:1});
  assert.equal(next.receipts[0].outcomes[0].reason,"previous-memory-changed");
  assert.equal(store.getOpenWorkspaceDb(cwd),null);
  console.log("ok archive frees slots, changed node stays protected, owner releases its handle");
} finally {
  if (server) await new Promise(resolve => server.close(resolve));
  store.closeAll();
  rmSync(root,{recursive:true,force:true,maxRetries:3});
}
