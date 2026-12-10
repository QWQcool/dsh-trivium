/** Run two independent submitters and restart the one-shot owner on synthetic data. */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const assignments = ["east","west"].map(workerId => ({
  ticketId:"OPS-17", assignmentId:"task-"+workerId, workerId, canWrite:true, canRead:true,
}));
const projectScopeId = "demo-project";
const text = "服务端口是 7431。";
function delivery({ticketId,assignmentId,workerId}) {
  return {
    version:1,projectScopeId,ticketId,assignmentId,workerId,eventId:"event-"+workerId,sessionId:"session-"+workerId,
    sourceTurns:[{role:"user",text,sourceSessionId:"original",messageId:"message-42",recorded:true}],
    candidates:[{type:"decision",name:"端口",text,quote:text}],
  };
}

async function example() {
  const root = mkdtempSync(join(tmpdir(),"trivium-two-workers-"));
  const cwd = join(root,"central");
  process.env.DSH_HOME = join(root,"profile");
  process.env.DSH_TRIVIUM_SETTINGS = join(root,"settings.json");
  try {
    const h = await import("dsh-trivium/handoff");
    await h.configureHandoff(cwd,{projectScopeId,assignments});
    const child = async role => {
      const args = [fileURLToPath(import.meta.url),role,cwd];
      const {stdout} = await promisify(execFile)(process.execPath,args,{windowsHide:true});
      return JSON.parse(stdout);
    };
    const deliveries = await Promise.all(assignments.map(a => child(a.workerId)));
    assert.ok(deliveries.every(row => row.status === "queued"));
    assert.equal((await child("owner")).processed,2);
    const receipts = assignments.map(a => h.handoffReceipt(cwd,delivery(a)));
    const ids = receipts.map(r => r.outcomes[0].nodeId);
    assert.ok(Number.isSafeInteger(ids[0]) && ids[0] === ids[1]);
    assert.notEqual(receipts[0].key,receipts[1].key);
    assert.deepEqual(receipts.map(r => r.outcomes[0].reused).sort(),[false,true]);
    const preview = h.handoffCapacity(cwd);
    const result = await h.archiveHandoff(cwd,{etag:preview.etag});
    assert.equal(result.archived,2);
    assert.deepEqual(await child("east"),{...receipts[0],replayed:true});
    assert.equal((await child("owner")).processed,0);
    console.log(JSON.stringify({receipts,capacity:result.capacity,restarted:true,replayed:true},null,2));
  } finally {
    rmSync(root,{recursive:true,force:true,maxRetries:3});
  }
}

const [role,cwd] = process.argv.slice(2);
if (!role) {
  await example();
} else {
  const h = await import("dsh-trivium/handoff");
  const result = role === "owner" ? await h.drainHandoffOnce(cwd)
    : await h.submitHandoff(cwd,delivery(assignments.find(a => a.workerId === role)));
  console.log(JSON.stringify(result));
}
