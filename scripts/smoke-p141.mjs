/** Keep business links when entity writes span batches or transcript pages. */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = mkdtempSync(join(tmpdir(), "trivium-batch-links-"));
process.env.DSH_HOME = join(root, "profile");
process.env.DSH_TRIVIUM_SETTINGS = join(root, "settings.json");
const store = await import("../lib/store.js");
const { distill, extractOutcome, savePending, loadPendingWindows, pendingSummary } = await import("../lib/extract.js");
const { resumeTask } = await import("../lib/task-changes.js");
const { localMemoryWriter } = await import("../lib/memory-writer.js");
const { rowsForExtract } = await import("../lib/change-log.js");
const { writeUiSettings } = await import("../lib/settings.js");
writeUiSettings({embeddingDimensions:8});

const names = ["蓬莱","昆仑","北斗","山海","九州","伏羲","银河","中原","白鹭"];
const entity = name => ({ type:"entity", name, text:name, quote:name });
const text = "白鹭的日志保留30天";
const decision = { type:"decision", name:"日志保留", text, quote:text, linkName:"白鹭", linkLabel:"decided" };
const user = text => ({role:"user", text, seq:1, recorded:true});
const turns = [user("项目有" + names.join("、") + "。" + text + "。")];
const base = { sessionId:"batch", turns };
const answer = candidates => async () => JSON.stringify({candidates});
const noModel = () => assert.fail("A local retry must not call the model");
const resume = (cwd,db) => resumeTask(cwd,db,{entityName:"白鹭",query:"日志保留"});
const latest = cwd => loadPendingWindows(cwd)[0];
const retry = (cwd,db,writer) => distill({...latest(cwd),db,writer,llmCall:noModel});

async function seed(name) {
  const cwd = join(root,name);
  const db = await store.openWorkspaceDb(cwd);
  const first = await distill({...base,db,llmCall:answer([...names.map(entity),decision]),
    checkpoint:progress=>savePending(cwd,{...base,progress})});
  assert.equal(first.more,true);
  assert.equal(first.progress.queued.length,1);
  assert.equal(first.progress.links.length,1);
  const factId = store.findByType(db,"decision")[0].id;
  assert.deepEqual(first.unresolvedLinks,[{factId,reason:"pending",name:"白鹭"}]);
  assert.deepEqual(rowsForExtract({result:first}).filter(row=>row.reason==="unlinked"),[]);
  await savePending(cwd,{...base,progress:first.progress});
  assert.equal(pendingSummary(cwd).windows[0].pendingLinks,1);
  store.closeAll();
  return {cwd,factId,db:await store.openWorkspaceDb(cwd)};
}

try {
  {
    const {cwd,db,factId} = await seed("restart");
    const second = await retry(cwd,db);
    assert.ok(extractOutcome(second).consume);
    assert.equal(second.unresolvedLinks,undefined);
    assert.deepEqual((await resume(cwd,db)).facts.map(row=>row.id),[factId]);
    // Replay the same durable cursor, simulating a lost final acknowledgement.
    await retry(cwd,db);
    assert.equal(store.findByType(db,"decision").length,1);
    assert.equal(db.get(factId).edges.filter(edge=>edge.label==="decided").length,1);
    console.log("ok ninth entity survives restart and repeated delivery with one linked decision");
  }
  {
    const {cwd,db,factId} = await seed("interrupted");
    const writer = localMemoryWriter(db);
    await assert.rejects(retry(cwd,db,{...writer,link:()=>false}),{code:"EXTRACT_LINK_FAILED"});
    await assert.rejects(retry(cwd,db,{...writer,link(){throw new Error("before commit");}}),{code:"EXTRACT_LINK_FAILED"});
    assert.deepEqual((await resume(cwd,db)).facts,[]);
    await assert.rejects(retry(cwd,db,{...writer,link(...args){
      writer.link(...args);
      throw new Error("after commit");
    }}),{code:"EXTRACT_LINK_FAILED"});
    store.closeAll();
    const reopened = await store.openWorkspaceDb(cwd);
    assert.ok(extractOutcome(await retry(cwd,reopened)).consume);
    assert.deepEqual((await resume(cwd,reopened)).facts.map(row=>row.id),[factId]);
    assert.equal(reopened.get(factId).edges.filter(edge=>edge.label==="decided").length,1);
    console.log("ok write failures before and after commit retry locally");
  }
  {
    const {cwd,db,factId} = await seed("edited");
    db.updatePayload(factId,{...db.getPayload(factId),text:"Different project."});
    const result = await retry(cwd,db);
    assert.equal(result.unresolvedLinks[0].reason,"changed");
    assert.deepEqual((await resume(cwd,db)).facts,[]);
    assert.equal(rowsForExtract({result}).find(row=>row.reason==="unlinked").nodeId,factId);
    console.log("ok changed facts lose stale link authority and receive an audit entry");
  }
  {
    const cwd = join(root,"ambiguous");
    const db = await store.openWorkspaceDb(cwd);
    const missing = await distill({...base,db,llmCall:answer([decision])});
    assert.equal(missing.unresolvedLinks[0].reason,"missing");
    assert.ok(extractOutcome(missing).consume);
    for (const name of ["North","South"]) store.insertNode(db,{type:"entity",name,aliases:["白鹭"],text:name});
    const ambiguous = await distill({...base,db,llmCall:answer([decision])});
    const [{factId,reason}] = ambiguous.unresolvedLinks;
    assert.equal(reason,"ambiguous");
    assert.equal(db.get(factId).edges.some(edge=>edge.label==="decided"),false);
    const invalid = await distill({...base,db,llmCall:answer([{...decision,linkLabel:"supersedes"}])});
    assert.equal(invalid.unresolvedLinks[0].reason,"invalid");
    assert.equal(db.get(factId).edges.some(edge=>edge.label==="supersedes"),false);
    console.log("ok missing, ambiguous and invalid links are explicit and preserve the fact");
  }
  {
    const cwd = join(root,"pages");
    const db = await store.openWorkspaceDb(cwd);
    const long = {...base,db,turns:[user(text+"。" + "背景材料。".repeat(510) + "白鹭。")]};
    const first = await distill({...long,llmCall:answer([decision])});
    assert.ok(first.more && !first.localPending && first.progress.links.length===1);
    const last = await distill({...long,progress:first.progress,llmCall:answer([entity("白鹭")])});
    assert.ok(extractOutcome(last).consume);
    assert.equal((await resume(cwd,db)).facts[0].text,text);
    console.log("ok an entity arriving on a later transcript page completes the original link");
  }
  {
    const cwd = join(root,"rules");
    const db = await store.openWorkspaceDb(cwd);
    const projects = names.map((_,i)=>'AtlasQueue'+i);
    const rule = {...base,db,turns:[user([...projects,...projects].join(" ")+"。以后都在 AtlasQueue8 保留日志。")]};
    const first = await distill({...rule,llmCall:answer([])});
    assert.ok(first.progress.rulesPending && first.progress.links.length);
    const last = await distill({...rule,progress:first.progress,llmCall:noModel});
    assert.ok(extractOutcome(last).consume);
    const result = await resumeTask(cwd,db,{entityName:"AtlasQueue8",query:"日志"});
    assert.equal(result.facts[0].type,"preference");
    console.log("ok local rules share the same durable association path");
  }
} finally {
  store.closeAll();
  rmSync(root,{recursive:true,force:true,maxRetries:3});
}
