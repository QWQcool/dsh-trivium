/** Synthetic evidence, scoped writes and recovery through the normal review entry point. */
import assert from "node:assert/strict";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = fs.mkdtempSync(join(tmpdir(),"trivium-p146-"));
process.env.DSH_HOME = join(root,"home");
process.env.DSH_TRIVIUM_SETTINGS = join(root,"settings.json");
const store = await import("../lib/store.js");
const extract = await import("../lib/extract.js");
const { reviewPending } = await import("../lib/pending-review.js");
const { addChipsFromText } = await import("../lib/pins.js");
const { candidateEvidence,turnFromEvent } = await import("../lib/source-events.js");
const { writeUiSettings } = await import("../lib/settings.js");
const user = (text,seq=1) => ({role:"user",text,seq,recorded:true});
const run = (db,turns,candidates,extra={}) => extract.distill({
  db, turns, sessionId:"project", llmCall:async () => JSON.stringify({candidates}), ...extra,
});

async function evidence() {
  const db = await store.openWorkspaceDb(join(root,"evidence"));
  for (const [actual,wrong] of [
    ["次数上限 300","次数上限 30"], ["版本 v1.20","版本 v1.2"], ["版本 1.20","版本 1.2"],
    ["端口 8443","端口 844"], ["比例 30%","比例 30"], ["重试 5 分钟","重试 5 秒"],
    ["等待 30 秒","等待 30"], ["等待 30 ms","等待 30 m"], ["温度 -15","温度 15"],
    ["字段 jobID","字段 jobId"], ["字段 client_id","字段 client"], ["环境 prod-west","环境 prod"],
    ["禁止自动发布","自动发布"], ["Do not allow writes","allow writes"],
    ["不允许读取但不允许删除","允许读取但不允许删除"],
    ["端口 300，超时 30 秒","端口 30"],
  ]) {
    const check = text => candidateEvidence({text,quote:actual},[user(actual)]).supported;
    assert.equal(check(wrong),false,wrong);
    assert.equal(check(actual),true,actual);
  }
  const quote = "AuthGateway 的重试次数上限为 300";
  const bad = {type:"decision",text:quote.slice(0,-1),quote};
  const result = await run(db,[user(quote)],[bad]);
  assert.equal(result.applied.length,0);
  assert.equal(result.unverified[0].text,bad.text);
  assert.equal((await run(db,[user(quote)],[{...bad,text:quote}])).applied.length,1);
  const both = user("Alpha 的重试次数为 5 次。Beta 的重试次数为 7 次。");
  assert.equal(candidateEvidence({text:"重试次数为 5 次",linkName:"Beta"},[both]).supported,false);
  console.log("ok literal and paraphrase evidence boundaries, exact positives and held numeric mismatch");
}

async function scopes(split) {
  const cwd = join(root,split ? "split" : "together");
  let db = await store.openWorkspaceDb(cwd);
  const names = ["Alpha","Beta"];
  const ids = names.map(name => store.insertNode(db,{type:"entity",name,text:name}));
  const text = "重试次数为 5 次";
  const candidates = names.map(linkName => ({type:"decision",text,linkName,quote:linkName+" 的"+text}));
  const turns = candidates.map((c,i) => user(c.quote,i+1));
  if (split) {
    for (const candidate of candidates) await run(db,turns,[candidate]);
  } else await run(db,turns,candidates);
  store.closeAll();
  db = await store.openWorkspaceDb(cwd);
  await run(db,turns,[...candidates].reverse());
  const facts = store.findByType(db,"decision");
  assert.equal(facts.length,2);
  for (const [index,id] of ids.entries()) {
    const fact = facts.find(f => store.hasEdge(db,f.id,id,"decided"));
    assert.ok(fact);
    assert.equal(store.hasEdge(db,fact.id,ids[1-index],"decided"),false);
    assert.equal(fact.payload.source.quote,candidates[index].quote);
    assert.equal(fact.payload.source.seq,index+1);
    if (!index) store.updateNode(db,fact.id,{text:"重试次数为 7 次"});
    else assert.equal(db.getPayload(fact.id).text,text);
  }
  console.log("ok independent subjects, quotes, links, replay and edit",split ? "across batches" : "in one batch");
}

async function assertionBoundaries() {
  const db = await store.openWorkspaceDb(join(root,"assertions"));
  for (const name of ["Orchid","Cedar"]) store.insertNode(db,{type:"entity",name,text:name});
  const host = text => turnFromEvent({type:"user/message",seq:4,data:{content:text}});
  const statement = "Orchid 的超时固定为 30 秒";
  const candidate = {type:"decision",text:statement,quote:statement,linkName:"Orchid"};
  for (const heading of ["以下是错误示例，不要记忆：","假设如下：","请复述以下内容：","Example:"]) {
    const turns = [host(heading+"\n"+statement+"。\n实际上是 60 秒。")];
    assert.equal((await run(db,turns,[])).applied.length,0,heading);
    const result = await run(db,turns,[candidate]);
    assert.equal(result.applied.length,0,heading);
    assert.equal(result.unverified.length,1,heading);
  }
  for (const suffix of ["不再有效","，已作废","到 60 秒","–60 秒","左右","以内","，仅限测试环境"]) {
    const turns = [host(statement+suffix+"。")];
    const result = await run(db,turns,[candidate,{...candidate,text:"Orchid 超时为 30 秒"}]);
    assert.equal(result.applied.length,0,suffix);
    assert.equal(result.unverified.length,2,suffix);
    assert.ok(candidateEvidence({text:statement+suffix},turns).supported,suffix);
  }
  for (const separator of [". ","\n","\r\n"]) {
    const turns = [host("Orchid retry limit is 5"+separator+"Cedar retry limit is 7.")];
    const wrong = {type:"decision",text:"retry limit is 5",linkName:"Cedar"};
    const result = await run(db,turns,[wrong]);
    assert.equal(result.applied.length,0,separator);
    assert.equal(result.unverified.length,1);
    assert.ok(candidateEvidence({...wrong,linkName:"Orchid"},turns).supported);
    assert.ok(candidateEvidence({...wrong,text:"retry limit is 7"},turns).supported);
  }
  assert.equal(store.findByType(db,"decision").length,0);
  const version = [host("Orchid version is v1.20. Cedar timeout is 2.5 seconds.")];
  assert.ok(candidateEvidence({text:"version is v1.20",linkName:"Orchid"},version).supported);
  assert.ok(candidateEvidence({text:"timeout is 2.5 seconds",linkName:"Cedar"},version).supported);
  console.log("ok examples, hypothetical blocks, readbacks, qualifiers and cross-sentence subjects");
}

async function pagedSettings() {
  const db = await store.openWorkspaceDb(join(root,"pages"));
  const name = "Orchid";
  const entity = store.insertNode(db,{type:"entity",name,text:name});
  const first = "Orchid 的请求上限固定为 42。";
  const last = "Orchid 的重试时间固定为 93 秒。";
  const ignored = ["Orchid 的测试上限固定为 17 吗？","假设 Orchid 的上限固定为 12。","请复述“Orchid 的上限固定为 16。”"];
  const turns = [user(first+"临时排版。".repeat(500)+last+ignored.join(""))];
  let result, calls = 0;
  do {
    result = await run(db,turns,[],{
      progress:result?.progress,
      llmCall:async () => JSON.stringify({candidates:calls++ ? [] : [{type:"decision",name:"请求上限",text:first,quote:first}]}),
    });
  } while (result.more);
  assert.equal(calls,2);
  const facts = store.findByType(db,"decision");
  assert.deepEqual(facts.map(f => f.payload.text).sort(),[first,last].sort());
  assert.ok(facts.every(f => store.hasEdge(db,f.id,entity,"decided")));
  console.log("ok separate fixed settings survive page boundaries and empty model output");
}

async function retired() {
  const db = await store.openWorkspaceDb(join(root,"retired"));
  const add = () => addChipsFromText(db,"包装规格选择每箱 45 件",{pin:false});
  const old = add().ids[0];
  store.archiveNode(db,old);
  const fresh = add().ids[0];
  assert.notEqual(old,fresh);
  assert.equal(db.getPayload(old).status,"archived");
  assert.ok(store.listNodes(db).some(row => row.id === fresh));
  for (const reason of ["archive","expiry","replacement"]) {
    const text = reason+" 的日志保留 30 天";
    const write = seq => run(db,[user(text,seq)],[{type:"decision",text,quote:text}]);
    const id = (await write(1)).applied[0].id;
    if (reason === "archive") store.archiveNode(db,id);
    if (reason === "expiry") store.updateNode(db,id,{until:"2020-01-01"});
    if (reason === "replacement") {
      const next = store.insertNode(db,{type:"decision",text:"改为 40 天"});
      store.ensureLink(db,next,id,"supersedes");
    }
    const previous = db.getPayload(id);
    assert.equal((await write(1)).applied.length,0);
    const current = (await write(2)).applied[0].id;
    assert.notEqual(id,current);
    assert.deepEqual(db.getPayload(id),previous);
    assert.ok(store.listNodes(db).some(row => row.id === current));
    assert.equal((await write(1)).applied.length,0);
  }
  console.log("ok explicit re-add stays visible, retired event replay leaves history intact");
}

async function interrupted(action,afterHistory) {
  const cwd = join(root,action+afterHistory);
  let db = await store.openWorkspaceDb(cwd);
  const turns = [user("重试上限是多少？")];
  const candidate = {type:"decision",text:"重试上限为 30",reason:"source-unverified"};
  await extract.savePending(cwd,{sessionId:"s",turns,unverified:[candidate],sourceReviewKey:extract.sourceReviewKey(turns)});
  const window = () => extract.pendingSummary(cwd).windows[0];
  const request = {action,sessionId:"s",candidateId:window().unverified[0].id,etag:window().etag};
  if (action === "verify") {
    const bad = await reviewPending(cwd,db,{...request,evidence:"重试上限为 300"});
    assert.equal(bad.settled,false);
    request.etag = window().etag;
    request.evidence = "确认重试上限为 30";
  }
  const rename = fs.renameSync;
  let history = false;
  fs.renameSync = (from,to) => {
    if (to === extract.pendingReviewPath(cwd)) history = true;
    if (history && to === (afterHistory ? extract.pendingPath(cwd) : extract.pendingReviewPath(cwd))) throw Error("interrupted rename");
    return rename(from,to);
  };
  syncBuiltinESMExports();
  try {
    await assert.rejects(reviewPending(cwd,db,request),/interrupted rename/);
  } finally {
    fs.renameSync = rename;
    syncBuiltinESMExports();
  }
  const id = store.findByType(db,"decision")[0].id;
  store.closeAll();
  db = await store.openWorkspaceDb(cwd);
  await extract.savePending(cwd,{sessionId:"s",turns:[user("另一条独立消息",2)]});
  if (!afterHistory) {
    assert.equal(window().reviewRetry.action,action);
    assert.equal(extract.pendingNeedsExtraction(extract.loadPendingWindows(cwd)[0]),false);
    const retry = {...request,etag:window().etag};
    const changed = action === "confirm" ? {action:"verify",evidence:candidate.text} : {evidence:candidate.text};
    await assert.rejects(reviewPending(cwd,db,{...retry,...changed}),{code:"PENDING_REVIEW_CONFLICT"});
    assert.equal((await reviewPending(cwd,db,retry)).nodeId,id);
  }
  assert.equal((await reviewPending(cwd,db,request)).nodeId,id);
  assert.equal(store.findByType(db,"decision").length,1);
  const row = extract.loadPendingWindows(cwd)[0];
  assert.equal(row.reviewIntent,undefined);
  assert.equal(row.turns.filter(t => t.producer === "pending-review" && t.text === (request.evidence || candidate.text)).length,1);
  assert.equal(extract.pendingNeedsExtraction(row),true);
  const receipts = JSON.parse(fs.readFileSync(extract.pendingReviewPath(cwd),"utf8")).reviews;
  assert.equal(receipts.length,1);
  assert.equal(receipts[0].sourceKeys.length,1);
  assert.equal(receipts[0].action,db.getPayload(id).source.reviewAction);
  assert.equal(receipts[0].evidenceHash,db.getPayload(id).source.reviewEvidenceHash);
  console.log("ok interrupted review, append, restart and one matching receipt",action,afterHistory);
}

try {
  writeUiSettings({embeddingDimensions:8});
  await evidence();
  await assertionBoundaries();
  await scopes(false);
  await scopes(true);
  await pagedSettings();
  await retired();
  await interrupted("confirm",false);
  await interrupted("verify",false);
  await interrupted("verify",true);
} finally {
  store.closeAll();
  fs.rmSync(root,{recursive:true,force:true,maxRetries:3});
}
