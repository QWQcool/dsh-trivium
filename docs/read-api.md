# Read queries while the host owns the writer

The TQL, snapshot and CLI APIs shipped in dsh-trivium 0.8.9 for issue #5.
The current-fact selector, named snapshot queries and Context-page query card
below are newer source changes, pending a subsequent release.

The host remains the single writer. Live queries borrow its already-open
instance; external analysis uses an independently captured snapshot. Both paths
report their source. TQL, named fact queries and snapshot capture do not invoke
a model or an embedding service. The independent entity-search endpoint below
can explicitly request query embeddings; it is never called by those APIs.

## Live HTTP queries

Use the existing host port and a URL-encoded workspace path. The workspace must
already be open in this host; an unknown or unopened path returns
`409 WORKSPACE_NOT_OPEN` without creating or synchronizing a database. The
existing loopback and write-request origin checks also apply to these endpoints.

```http
POST /api/dsh-trivium/query?cwd=<URL-encoded-workspace>
Content-Type: application/json

{"tql":"MATCH (n)-[:about]->(hub) RETURN n, hub","params":{},"limit":200}
```

The host runs read TQL against its current writer handle through a query-only,
read-only Console session. Bind scalar parameters (strings, finite numbers,
booleans or null) by name, for example
`{"tql":"MATCH (n) WHERE n.name == $name RETURN n.id AS id","params":{"name":"AuthGateway"}}`.
The native parser accepts supported read syntax, including joins, aggregation,
sorting, paging and graph algorithms. Results carry `ok`, `source: "live"`,
`kind: "tql"`, native `columns`, `rows`, the returned `rowCount` and `truncated`.
Each call sees the state at execution time. Use a snapshot ID to pin a series of
queries to a specific generation.

The client row limit defaults to 200 and accepts 1–1000. For an eligible read,
the native parser validates an outer page of up to `limit + 1` rows. The extra
row establishes truncation. If wide rows exceed the encoded byte budget, the
host can fetch a smaller page within the original deadline. It marks the returned
prefix with `truncated: true` and `truncationReason: "response-byte-budget"`.
Queries with existing pagination or plan inspection use their original TQL.
Every successful response contains at most `limit` rows. The native working-set
budget is 1000 rows for operators that enforce it.
Wide rows include vectors when the query selects whole nodes. Project required
properties in TQL to fit the response byte budget.

Live TQL accepts `timeoutMs` from 1–50, default 25. The native engine checks
its deadline cooperatively. The adapter also checks elapsed time before returning
the result. Node executes the native call synchronously, so other host callbacks
can wait during that interval. A deadline yields HTTP 408, an exhausted working
budget yields 422, and an oversized encoded result yields 413. An explicit TQL
`LIMIT` can override the engine's default row budget for some operators.

### Named live queries

```http
POST /api/dsh-trivium/query?cwd=<URL-encoded-workspace>
Content-Type: application/json

{"kind":"nodes","type":"entity","limit":200}
```

Other named queries:

```json
{"kind":"currentFacts","type":"decision","name":"Release window","limit":50}
```

```json
{"kind":"nodes","name":"AuthGateway","limit":20}
```

```json
{"kind":"neighbors","id":42,"direction":"both","label":"about","limit":100}
```

```json
{"kind":"orphanEntities","currentOnly":true,"name":"AuthGateway","limit":200}
```

`currentFacts` excludes workspace/session metadata, archived and expired facts,
and superseded decision history. It reuses the plugin's current-head validation;
a malformed revision chain returns `422 READ_QUERY_REVISION_INVALID`, including
self-loops. Pending replacement proposals do not retire either fact. Optional
`type` (entity/preference/decision/experience) and `name` filters are exact.

`nodes` retains its raw-list semantics and exact `type`/`name` filters.
`neighbors` examines one hop;
`direction` is `both` (default), `incoming` or `outgoing`. Its optional `label`
is one of `about`, `decided`, `broke`, `fixed`. Each returned neighbour also
contains `relationships: [{from,to,label}]` for matching business edges between
the anchor and that neighbour; endpoint IDs are decimal strings.
`orphanEntities` finds entities
without a business edge in either direction; workspace/session bookkeeping
edges do not prevent an entity from being reported as an orphan. Its optional
exact `name` filter narrows the scan; `currentOnly: true` applies the same current
fact rules. The panel sets it to true. Omitting it preserves the older raw-entity
query. `completeScan: true` means all entities in that name scope were checked,
even if the returned orphan list is truncated.

Named queries take a `kind` field. Node IDs are positive safe integers on
input. Rows contain node summaries, with decimal-string IDs; they omit vectors.
Success returns `ok`, `source`, `asOf`, `timeBasis`, `kind`, `rows`, `limit`, and `truncated`.
The default result limit is 200, maximum 1000. A result limit is separate from
execution work limits. Raw `nodes` retains its whole-workspace 1000-node gate.
The three business selectors use bounded candidates, payload-only projections
and native one-hop traversal: a small neighbourhood or exact-name lookup can
therefore succeed in a 5000-node workspace. The adapter admits at most 1000
distinct node payloads and 10000 edge/probe work units. This accounting does not
measure native internal scan work; Console queries retain a 50ms native deadline
and a 150ms total selector window. An excessive orphan candidate set, incomplete
traversal or exhausted budget returns 422 without partial rows. A truncated
output is distinct from an incomplete scan. `work` reports the adapter counters.

Live selectors use `timeBasis: "query-time"`. Named snapshot selectors use the
same implementation and budgets with `timeBasis: "snapshot-capture"` and
`asOf` equal to the publication's capture time. Expiry is assessed at that time;
viewing an old snapshot later does not silently change its historical results.
Snapshot capture does not bypass work limits.

```json
{"snapshotId":"latest","kind":"currentFacts","limit":50}
```

In the newer source UI, open **Context → Fact queries**, choose one of the three
selectors and live/snapshot source, then run. **Create and select snapshot** is
explicit capture; subsequent queries pin the returned ID. The card shows source,
reference time, generation ID, row count and truncation. Failures show the HTTP
status and code, rather than an empty result. Changing workspaces discards late
responses and the previous workspace's snapshot/node/name selection.

Request bodies are limited to 16 KiB and a 2-second body-read deadline.
Admission allows at most two requests globally and one per workspace; excess
work receives `429 READ_BUSY`. Native live-query deadlines are cooperative:
they do not provide hard real-time interruption of Node's synchronous binding.
Replies are bounded to 512 KiB. Invalid fields and operations are rejected.

<a id="explicit-entity-search-unreleased-source"></a>

## Explicit entity search (0.9.0)

```http
POST /api/dsh-trivium/entity-search?cwd=<URL-encoded-workspace>
Content-Type: application/json

{"entityId":104,"query":"How long can a report cursor be reused?","limit":5}
```

`cwd` is required explicitly and must already be open in the host. The request
does not open or synchronize a database and does not follow `activeCwd` after
admission. `entityId` is a positive safe integer; `query` is nonempty, at most
4096 UTF-8 bytes. `limit` defaults to 5 and accepts 1–20 **per channel**. Unknown
fields, execution-budget overrides, traversal depth overrides and arbitrary TQL are rejected.

Alternatively supply `entityName` (up to 160 characters) in place of `entityId`.
Exact normalized names and aliases must identify a single current entity.
An ambiguous request returns 409 with up to eight choices and the total count.
The source build projects IDs, names and aliases and reuses the complete index
on the same tracked handle until a write. It checks current eligibility on lookup.
The projection allows 50,000 rows, 8 MiB and 200,000 labels. On exhaustion,
use an explicit ID. The graph limits below still apply to matches and neighbours.

Optional `packTokens` is an integer in 0–2000, default 0 (disabled). A positive
value adds `memoryPack` to this same read; it does not enable semantic search.
The pack uses the admitted lexical candidates and their actual one-hop paths,
without additional model/provider calls or changes to tools and automatic recall.
It may include more facts than the candidate display `limit`: that limit is per
channel, while the pack has its own context budget within the same work limits.

`memoryPack.context` contains whole facts, IDs, paths, recorded time, expiry,
review state and bounded stored source locators (`null` for missing provenance).
In full packs each fact occupies one JSON line. Cite the numeric top-level `id`.
Path IDs inside those lines are also numbers. The structured response keeps
the existing string IDs in `facts`, paths and candidate lists.
`facts`, `omittedIds`, `ambiguities`, `source` and `asOf` explain the selection.
`estimatedTokens` uses the existing CJK/ASCII estimate over **context only**;
it is neither a tokenizer measurement nor a bound on the entire JSON response
or a provider bill. Facts are omitted whole rather than cut through numbers or
negation. Same-name current alternatives enter or leave the pack together.
With a budget too small for the header, context is empty and its estimate is 0.
The existing response-byte and execution limits still apply, without partial
results on failure. A pack's `answerability` remains `not_assessed`.

The default is `semantic: false`: no provider call. To use the configured,
enabled embedding service, add `"semantic":true`. Only the question and existing
query instruction prefix go to that service. No generation model is called.
An optional `snapshotId` selects an existing generation; `"latest"` is pinned at
request start. No failure silently switches sources or broadens the scope.

Scope is the entity and both-direction business one-hop neighbours through
`about`, `decided`, `broke`, `fixed`. Workspace/session bookkeeping edges do not
expand it. Archived, expired, dirty and replaced history are filtered. Pending
replacement proposals remain eligible and marked. A current version without a
direct scope path is omitted with `CURRENT_OUTSIDE_SCOPE` metadata, never shown
using the historical node's path. Broken revision chains fail closed.

Success has `textCandidates` and `semanticCandidates`, each separately limited
and carrying decimal-string IDs, summaries, actual relation paths, `score` and
`scoreKind` (`lexical` or `cosine`). These score scales are not interchangeable
and neither is an answer probability. There is no merged ranking. `channels`
reports execution/degradation and separate `truncated` flags. `state` is
`candidates`, `no_candidates` or `scope_anchor_only`; `answerability` is always
`not_assessed`. Nearest neighbours do not establish that a question is answerable.

The lexical list puts the anchor itself after matching neighbours, then orders
by lexical score, recorded creation time (newer first for equal scores), and ID.
Creation time falls back to update time only when creation time is absent.
This is a presentation rule, not a decision about truth or supersession.
Different active bodies with the same type/name produce
`MULTIPLE_CURRENT_FACTS` with `resolution: "not_resolved"`; both remain current.

`scope.complete` means the recorded one-hop scope was fully examined. It does
not claim all real-world associations are recorded; inspect `warnings` for
current-version association gaps. `scope.fingerprint` is a read-set digest,
not a global identity or a write authorization token. Cache keys must also bind
the workspace, source/generation, entity, question and channel options.

Synchronous reads build the scope once. When waiting for a provider, live queries
release control and recheck the relevant read set before returning. Relevant body, membership,
path or current-state changes yield `409 ENTITY_SEARCH_SCOPE_CHANGED`; close or
reopen yields `409 ENTITY_SEARCH_SOURCE_CHANGED`. Embedding configuration changes
yield `409 ENTITY_SEARCH_EMBEDDING_CHANGED`. There is no automatic retry/model
call. Unrelated changes outside the read set do not invalidate it. Snapshot
queries use an immutable verified generation and assess expiry at capture time.

Budgets are shared across both validation passes and channels: 1000 distinct
examined IDs (including revision validation), 10000 edge/probe units, 512 KiB of
hydrated payload JSON, a 150ms cooperative CPU window excluding provider wait,
and a 512 KiB encoded response. `work.cpuMs` measures the active-read wall window.
Only the isolated immutable snapshot worker has a separate 500 ms window for
name projection (`work.nameMs`), including fallback pages. Live name work counts
towards the same 150 ms as graph reads. The HTTP
handler has a 15s deadline from admission, including body/worker/provider time;
it cannot account for client waiting before the host dispatches the handler.
Provider wait reserves time for the final
scope check and reads at most 64 KiB of embedding response. An embedding-only
timeout, provider failure, invalid query vector or disabled configuration can
return current lexical results with `degraded:true`. It does not change the scope.

Execution/work/response exhaustion returns 408/422/413 without partial candidate
lists. Invalid or unavailable anchors return 400/404/409. Request body limits and
loopback/origin checks are the same as the other read APIs. Shared admission is
two active read requests globally, one per workspace; an explicit semantic wait
can therefore make other read-API requests return `429 READ_BUSY`. Writers are
not held behind a workspace lock during this wait. Client disconnect cancels
the provider and waits for snapshot worker exit before releasing admission.

The live native call is synchronous, so its CPU deadline rejects late output
cooperatively. Snapshot verification and scoring run in a killable child with a
parent wall-clock deadline. Provider calls are brokered by the host; connection
configuration/keys are not sent through the worker protocol and common provider
credential environment variables are stripped. This endpoint writes no facts,
vectors, links, indexes, heat or delivery ledgers. It does not modify `ctx_find`,
automatic recall or existing fixed-query semantics.

A read-only card in Settings → Context is a separate client of this endpoint: it
sends the explicit workspace, shows the two candidate channels side by side with
their own truncation flags and score kinds, and surfaces the endpoint's error
codes. It adds no caching, retry, merged ranking or answer confidence, and clears
its state when the workspace changes. The HTTP contract above is unchanged by
that entry.

Stored-vector model compatibility is still the operator's responsibility after
a model change/backfill; this endpoint does not infer a model from dimension or
invent calibrated relevance thresholds. Acceptance and remaining limits are in
the [backend report](reviews/ENTITY-SEARCH-BACKEND-2026-11-12.md); the panel
entry and its verification are in the
[panel report](reviews/ENTITY-SEARCH-PANEL-2026-11-13.md).

## Capturing a stable snapshot

```http
POST /api/dsh-trivium/snapshots?cwd=<URL-encoded-workspace>
Content-Type: application/json

{}
```

The host generates the destination and generation ID, takes the workspace
operation lock, calls `createSnapshot()`, verifies the result, and publishes its
metadata and latest pointer. A busy writer operation returns
`409 WORKSPACE_WRITE_BUSY`; retry later. Capture is synchronous maintenance work
and may briefly pause host requests while it copies the file group.

Success identifies `snapshotId`, `generationId`, `directory`, `createdAt`,
`nodeCount`, `dim` and `dtype`. Files live under
`<workspace>/.dsh/read-snapshots/`. `GET /api/dsh-trivium/snapshots?cwd=...`
returns the latest publication; add `snapshotId=...` for a specific generation.
The HTTP path still requires this workspace to be open in the host.
This GET reads publication metadata, with `integrity: "verified-at-capture"`;
it does not recompute file CRCs or certify that external tools have left the
files intact. Each actual snapshot query verifies the file group in its worker
and rejects a missing, incomplete or damaged artifact before executing TQL.

The snapshot reflects the capture time and remains readable after source writes
and host shutdown. It copies files and consumes disk space. Capture is explicit;
there is no background timer or automatic deletion. Keep published generation
directories immutable, retain snapshots while readers use them, and remove
unneeded generations only after those readers exit. Removing a latest snapshot
requires capturing another generation or removing its now-stale latest pointer.
A missing, incomplete or invalid artifact is an error when queried or checked,
never a silent fallback to the live database. Publishing a manifest on mutable
live files is not used.

## Arbitrary read TQL on a snapshot

```http
POST /api/dsh-trivium/query?cwd=<URL-encoded-workspace>
Content-Type: application/json

{"snapshotId":"latest","tql":"MATCH (n) WHERE n.name == $name RETURN n","params":{"name":"AuthGateway"},"limit":200,"timeoutMs":2000}
```

Use a returned snapshot ID to pin a generation; `latest` resolves the pointer at
request start. Snapshot query rows retain the native TQL column structure.
Success reports `source: "snapshot"`, the generation, rows, columns, limit and
truncation. `params` is a JSON object and is passed as native bound parameters.

Arbitrary TQL runs in a separate process against an `immutable` reader with a
read-only Console session. Mutation syntax is rejected by the engine. The worker
has native resource/response budgets and a parent-enforced wall-clock timeout
that includes startup, verification and execution. Output is capped at 512 KiB;
`limit` defaults to 200 (maximum 1000), and `timeoutMs` defaults to 2000 (maximum
10000). A large result can exceed the native response budget before the output
row cap is applied; that returns an explicit error instead of a partial success.
Node and native memory budgets are not an OS process sandbox or a complete RSS
limit. Snapshot TQL executes on the worker's event loop.

TriviumDB 0.9.0 lets explicit TQL `LIMIT` override its default row budget. The
separate process, native budgets and bounded output remain necessary; slicing
rows after execution alone is not a work budget.

## CLI and integrity checks

The CLI can run after the host stops, without knowing its HTTP port:

```sh
dsh-trivium-query --snapshot /path/to/read-snapshots/snapshot-ID \
  --tql 'MATCH (n) WHERE n.name == $name RETURN n' \
  --params '{"name":"AuthGateway"}' --limit 200 --timeout-ms 2000
dsh-trivium-check --snapshot /path/to/read-snapshots/snapshot-ID --json
```

Before installation, use `node scripts/query-snapshot.mjs ...` and
`node scripts/check-integrity.mjs ...`. `dsh-trivium-query` outputs JSON and exits
1 on failure. Integrity checking retains exit codes 0 (clean), 2 (issues), and 1
(invalid input or unable to open). The existing workspace check remains a
`readOnly` open and can still conflict with an active writer; select a captured
snapshot explicitly for concurrent checking. Help commands do not open a store.

## 来源候选核对（管理写入）

`GET /api/dsh-trivium/pending?cwd=...` 返回待核对候选的 `id`、窗口 `etag` 和最多 6 条、每条 360 字符的脱敏来源片段。普通失败窗口返回计数与短预览。0.9.1 增加 `history:{offset,limit,total,entries}`，用 `reviewOffset`（非负整数）和 `reviewLimit`（1–50）翻页。`existingFacts` 是相同正文的提示，供人工核对。

`POST /api/dsh-trivium/pending/review?cwd=...` 使用 `sessionId`、`candidateId`、`etag`、`action` 和可选的 `evidence` 处理已落盘的候选。`verify` 需要提供最多 2000 字符的依据，`confirm` 代表明确确认。0.9.1 增加 `dismiss`，保留记录并返回 `nodeId:null`。必须显式指定已知工作区并取得工作区锁。过期返回 409，非法输入 400，过大请求体 413，疑似敏感值或无效候选 422。依据不足返回 200、`settled:false`、`SOURCE_STILL_UNVERIFIED`，候选继续待核对。三种操作均在本地执行。

确认新增节点的来源为 `manual`，`evidenceKind` 区分 `user-supplement` 和 `user-confirmation`。已有节点保留。中断重试按稳定 URI 复用同一次写入，节点已更改或归档时返回 409。审计写入失败会单独返回 `warning`。0.9.1 保留完整回执，先保存历史，再更新与 0.9.0 兼容的待补写文件。换回 0.9.0 时保留 `trivium-pending.json` 和 `trivium-pending-reviews.json`，完整历史在回到 0.9.1 后可查。[验收](reviews/MEMORY-QUALITY-2026-11-17.md)

若人工复核在数据库提交和历史文件保存之间中断，窗口中的 `reviewRetry` 给出原候选、动作和补证内容。面板可按原操作重试。追加消息后刷新再试仍只补同一回执，改动作或改依据会返回 409。先完成中断操作，再处理同窗口其他候选。

交接窗口和复核历史行带 `handoff` 作用域信息。交接窗口可用 `handoffOffset` 翻页，每页至多 12 个。处理这类窗口时，请求需加 `origin:"handoff"`。原信封和独立回执保存在 `trivium-handoff.json`。已登记的中央工作区还返回 `handoffCapacity`，包括活动名额、剩余名额、预警、已归档和可归档数量。用预览中的 `etag` 作为唯一 JSON 字段提交到 `POST /api/dsh-trivium/handoff/archive?cwd=...`，仅归档已完成的交接。预览失效返回 409。 [本机交接协议](handoff-protocol.md)

## 中文速览

- 发送 `tql`、`params` 和 `limit` 可以查询宿主已有句柄上的最新数据，支持引擎的只读查询语法。
  返回行数默认 200、最多 1000。原生截止时间默认 25ms、最多 50ms，按检查点取消。
  超时、工作集和响应字节超限均返回明确错误。节点、一跳邻居、孤立实体仍支持 `kind` 快捷查询。
- 快照由宿主按需捕获并校验，目录在 `.dsh/read-snapshots/`；源库继续写入时，
  旧快照保持捕获时刻的事实。没有每次 flush 发布 manifest 或自动刷新机制。
- 带 `snapshotId` 的 TQL 查询在独立进程中执行。任意 TQL 的工作量不会由
  最终返回行数自动约束，因此还设置原生预算、响应字节上限和父进程超时。
- `dsh-trivium-query --snapshot <目录> --tql <查询>` 用于外部分析；
  `dsh-trivium-check --snapshot <目录> --json` 用于只读体检。
- 快照占用磁盘且不自动清理。使用者退出后再清理对应代际，不要修改快照内容。

<a id="开发中的按需任务记忆"></a>

## 按需任务记忆（0.9.1）

`ctx_find` 给出 `entity_id` 或 `entity_name` 时启用当前工作区的实体范围包。可用名称或别名，最多 160 字符。`pack_tokens` 默认 300，范围 96–1200（估算，含工具正文和游标）。例如 `{"query":"AtlasWorker retry count","entity_name":"AtlasWorker","pack_tokens":300}`。只读词面及当前事实。

`POST /api/dsh-trivium/entity-search` 也接受 `entityName`，与 `entityId` 二选一。名称做 Unicode NFKC 归一和不分大小写的精确匹配，可用别名。没有命中时为 404 `ENTITY_SEARCH_NAME_NOT_FOUND`。多个当前实体命中时为 409 `ENTITY_SEARCH_NAME_AMBIGUOUS`，返回 `choiceCount` 及最多八个 `choices`（ID 和名称）。面板可选 ID 后重查。快照请求使用快照中的名称和别名。

当前源码会随已选事实附上匹配的已存别名和规范名。自动召回从当前事实的业务关系取名称，实体包从已解析的实体取名称。此行只说明实体身份；回答仍引用支持问题的事实 ID。预算优先保留事实和完整冲突组，剩余预算不足时省略别名行。游标所见别名失效时重新取完整包。 [隔离 Web 对照](reviews/FOLLOWUP-DOCUMENT-REVIEW-2026-11-19.md)

同会话拿到 `Cursor` 后，在相同问题、实体、`top_k` 和预算下将它传为 `since`。结果只发送变化的已选事实和退出选择的 ID；退出选择不表示删除原记忆。游标在进程内保留最多 5 分钟，重开库、压缩会话或换作用域后重新完整请求。对照冲突组一起呈现，超预算或游标无效不静默退回全域检索。没有新增工具或默认注入。

### 双语正文与省略式追问（当前源码）

实体范围词面检索对原规则未命中的正文补做有限的中英词组匹配。先去掉已经解析的实体名和别名，再要求至少两组不同概念在正文中匹配。显式数字和完整标识符仍须对应。正文保持原样，补充匹配遵守原有实体范围、版本和预算约束。

同一任务需要重述或确认上一轮结果时，在 `ctx_find` 传 `followup_cursor`，取该任务最近一次已返回的 `Cursor`。保留同一工作区、会话、实体、`top_k` 和 `pack_tokens`。例如上一轮用 `entity_id: 101` 检索分片数，下一轮可传 `query: "Confirm the shard count after the change."`，并带上该游标。`since` 继续用于同一问题的增量读取，两者分开使用。

续接只重新呈现上一轮实际送出的证据。后续按当前实体范围和事实指纹重新校验。事实改动、过期、归档、脱离范围或出现新的独立查询时，应重新发起显式检索。没有游标时照常独立检索。HTTP 实体检索仍按单次请求处理。 [35 题严格对照与实机复验](reviews/MEMORY-CITATIONS-2026-11-20.md#2026-11-23-漏召回复验)

In the current source, `ctx_find` accepts `followup_cursor` for a brief repeat or confirmation. Use the latest cursor in the same explicit task, with the same workspace, session, entity, hit limit and budget. A fresh query starts a new task. The host revalidates the scope and only sends the facts delivered on the preceding read. For the same query's changes, use `since`.

派生缓存用于插件跟踪的活句柄和确定性词面、地图结果。实体 `work.cache` 报告命中及避免的 payload 读取量，查询预算、取消和来源变更仍需校验。差异地图和投递账本决定是否注入。缓存命中是查库工作量指标。

<a id="开发中的文档依据接口"></a>

## 文档依据接口（0.9.1）

请求继续受 loopback、Origin、显式已知 `cwd` 和工作区写锁保护。

`GET /api/dsh-trivium/status` 返回当前或选定工作区的 `dbHealth.state`。0.9.7 借用已打开的句柄或短暂只读探测。查询成功后，调用要求活动句柄的接口前仍需在宿主打开工作区。库无法读取时状态仍返回 HTTP 200，`nodeCount` 为 `null`，工作区列表仍可用。`prepareRequired` 下可读的库仍显示数量和维度，可写打开返回 409 `WORKSPACE_UPGRADE_PREPARE_REQUIRED`。按包内的内核版本选择对应流程。 [主线 0.9.5](tdb-0.9.5-upgrade.md) · [内核 0.9.4](release-tdb-0.9.4-candidate.md) · [工作区维护](workspace-maintenance.md)

- `GET /api/dsh-trivium/document-evidence?cwd=...` 按节点 ID 返回来源元数据和关联，每类每页最多 20 条。指定 `sourceId` 时只读取该来源及关联，指定 `factId` 时只查对应的关联。两个参数同时传入时按交集筛选关联。
- 分别传递 `nextDocumentAfter` 或 `nextEvidenceAfter` 作为下一次请求的 `documentAfter` 或 `evidenceAfter`。前者只续读未筛选的来源列表，后者在相同筛选条件下只续读关联。`null` 表示该列表已结束。`needsReview` 为本页待复核关联数，`reviewFactIds` 是本页去重后的待复核事实 ID。每次续页仅返回所请求的列表字段。
- 来源列表在 TDB 内投影文档元数据并缓存目录，关联用已有类型、事实 ID 和来源 ID 索引。匹配范围仍有工作和响应预算，无关业务节点的正文不计入证据读取预算。已保存的事实与文档格式兼容。
- `POST` 同一路径保存来源：`{action:"save",sourceId,content,documentId?,expectedRevision?}`。原文上限 64 KiB；初次保存分配来源身份，相同内容重试复用，更新必须传当前修订。来源标识是逻辑键，不触发文件读取。
- `GET` 同一路径带 `documentId`、`revision`、`query` 检索保存的来源。可选 `limit`（1–8，默认 4）与 `budgetTokens`（64–1200，默认 300）。使用原生分组 BM25、明确来源过滤和查询工作上限。返回原文片段、字节范围、起止行列和预算内的 `context`；不返回全文。修订失配为 409。
- `POST` 建立关联：`{action:"attach",factId,documentId,revision,quote,reference?}`。最多 2000 字符。手输的片段需唯一；从检索结果选中的 `reference` 按原字节范围定位，即使正文重复。TDB 核对该范围的实际原文，事务保存关联与身份边，flush 后应答。重试不重复创建。
- `current` 表示来源修订和事实未变。`source_unchanged` 表示来源修订变化后，旧引用仍唯一匹配，覆盖的整行及 Markdown `#` 标题路径一致。这两种状态无需复核。`source_changed`、`source_missing`、`fact_changed`、`fact_missing`、`reference_unavailable` 需要复核。旧链接在原修订仍可核对时补录上下文摘要，早已失去原修订或无法唯一定位的引用继续待复核。
- 关联始终保留原修订号、原字节范围、位置及摘录。比较结果可显示新修订中的对应位置；引用与事实更新仍由人确认。状态比较限于引用覆盖的整行和标题路径，对跨段落含义的判断仍需人工复核。
- UI 在「上下文 → 文档依据」选择 UTF-8 Markdown 或文本，也可粘贴原文。保存前只改草稿。修订不同时可对照旧引用和新原文。重复或找不到旧片段时，“旧位置附近”不表示原文等价。选择和检索保持本地，范围限于用户选中的来源。

### 逐条复核旧引用（0.9.8）

在「上下文 → 文档依据」按事实 ID 或来源读取关联。对照当前事实、旧摘录和新原文。需要改值时，先编辑事实并关联新摘录。确认旧引用已处理后，点「将此引用标为已复核」。误操作可点「重新打开复核」。每次操作都在原关联上追加记录，保留原引用、修订和位置。

- GET 返回可操作关联的 `reviewRevision`、当前事实 `factText` 和 `closed`。POST 同一路径发送 `{action:"resolve",evidenceId,reviewRevision}`，撤销时改用 `reopen`。操作只适用于事实和来源均可读取的变更。版本过期返回 409 `DOCUMENT_REVIEW_CHANGED`，重新读取后再确认。
- 结案仅适用于这一条引用和当前事实、文档版本。原状态仍在 `status`，当前是否需要处理以 `needsReview` 为准。其他未结案引用继续提醒。再次修改事实或来源会重新检查。续接中已处理的历史引用显示为 `reviewed_history`。
- 文档根、片段和关联由文档依据管理。普通记忆列表、搜索和 `ctx_read` 排除这些内部节点，直接通过普通编辑、合并、归档或删除操作触及它们会返回 409 `DOCUMENT_NODE_PROTECTED`。
- 文档待复核事实在管理面板保留正文。面向模型的普通工具、实体记忆包、续接、芯片和自动召回隐藏相关值，短地图略过该项。复核状态变化会更新变化游标的输出，并使旧追问依据失效。实体检索的 `work.evidenceReads` 单列核对文档的原生读取次数。

专项覆盖见 `node scripts/smoke-p145.mjs` 和 `node scripts/smoke-p101.mjs`。

### 目录导入（0.9.3）

- `GET /api/dsh-trivium/document-evidence/directory?cwd=…&dir=…` 生成只读预览。显式选择已打开的工作区，并填写工作区内的相对目录，如 `docs/runbooks`。扫描 UTF-8 `.md` 和 `.txt`，最多检查 512 个条目，向下 3 层，计划最多 32 个文件，每个最多 64 KiB。隐藏目录、依赖目录及链接不会纳入导入。结果返回 `previewId`、`files`（相对路径、来源 ID 和 `add` / `update` / `unchanged`）、`counts` 和 `skipped`。
- `POST /api/dsh-trivium/document-evidence/directory?cwd=…` 接收 `{dir,previewId}`。确认时重新核对该目录的文件和现有来源修订，有变化返回 409 `DOCUMENT_DIRECTORY_CHANGED`，需重新预览。已成功逐项保存的来源列于 `added`、`updated`，其余查看 `unchanged`、`skipped`。
- 来源按规范化导入根目录与文件相对路径区分。已有未分目录的来源和旧引用保留原 ID，首次用新入口导入会单独建立来源。从磁盘移除文件不会删除库中的来源。
- 移动导入目录后，先用离线工具重绑原来源，再生成新的导入预览。已停用的旧目录会返回 409 `DOCUMENT_DIRECTORY_REBOUND`。 [搬迁与重绑](workspace-maintenance.md)
- `updated` 中的 `affectedFactIds` 是该来源首个关联页内待复核的事实 ID。`moreLinks` 表示还有后续关联，`reviewUnavailable` 表示已保存修订但需重新读取复核状态。面板可按来源和事实打开原引用与新修订对照。

## 任务记忆变更

在「上下文 → 任务记忆变更」选择明确的当前实体，点击「查看变化」。第一次没有基线；只有点击「保存当前为基线」，才会原子保存此次展示的比较位置。再次查看会列出**净变化**：新增/进入范围、正文或关系更新、替代、归档、到期、离开范围。离开范围不表示已删除；既发生又撤回的中间事件也不保证出现。可从「已保存的基线」忘记不再可查的实体基线。

- `GET /api/dsh-trivium/task-changes?cwd=…&entityId=123` 预览，返回 `viewRevision`、当前范围、上一次基线及变化。省略 `entityId` 列出基线，包括各自的 `forgetRevision`。
- `POST /api/dsh-trivium/task-changes?cwd=…` 接收 `{entityId,viewRevision,action:"remember"}`。忘记用 `action:"forget"`，将展示出的 `forgetRevision` 作为请求的 `viewRevision`。两者均以单独回执为准，旧标记及预览后发生的变更会被拒为 409。
- 只使用明确、已打开的工作区和一跳当前事实；保留已有工作预算，单个比较最多 128 个当前事实（含实体），每工作区最多 32 个基线。超限、读文件异常或身份无法验证时不会当作“没有变化”，也不会自动清除。
- 比较位置在工作区本地的 `.dsh/trivium.task-checkpoints.json`，只保存身份和版本哈希，不复制原文。它不是 TDB 事实、备份或完整审计，不会进入模型上下文；不改变 `ctx_find` 的短时追问 Cursor、自动召回、工具或默认开关。

## 跨会话续接

0.9.7 在同一张卡片提供「续接任务」。输入实体 ID 或精确名称、别名，可选填这次关注的问题。遇到重名先选 ID。续接只读，切换工作区后需重新请求。需要推进基线时，仍由用户查看变化并确认保存。

```http
POST /api/dsh-trivium/task-resume?cwd=<URL-encoded-workspace>
Content-Type: application/json

{"entityName":"Atlas","query":"发布前还要核对什么","limit":8,"packTokens":300}
```

- 工作区须已打开。选择 `entityId` 或 `entityName` 之一。接口要求非空 `query`，最多 4096 UTF-8 字节。面板留空时使用通用续接查询。问题用于排序，范围仍由实体决定。
- 模型调用 `ctx_find({query:"发布前还要核对什么",entity_name:"Atlas",resume:true,top_k:8,pack_tokens:300})`，也可改用 `entity_id`。续接按请求即时生成，不能与 `since`、`followup_cursor` 或 `include_stale:true` 混用。默认召回沿用原行为。生成续接文本的模型和 embedding 调用均为零。
- 范围为当前工作区的实体及一跳，沿用 128 条检查点上限。只列当前决定、偏好和经验。优先匹配问题，缺少匹配时优先变化、待核对项和决定。替代关系给出旧 ID，归档、过期或离开范围的记录只给 ID 和原因。只有仍在范围内的当前事实 ID 可作引用。
- `state` 表示与手动基线相比的净变化。首次为 `no_checkpoint`。实体身份改变为 `anchor_replaced`，旧数据缺少稳定标识为 `identity_unavailable`，这两种情况只显示当前信息。即使 `unchanged` 也会核对最新文档依据。检查点由同一工作区、同一实体的会话共享。
- 每次批量检查最多 128 条依据关联。超出时标记 `evidenceIncomplete`，所有返回项均需核对。文档变更、待处理提案、同名冲突等均标记 `review`。面板的 `facts` 保留核对正文，模型读取的 `context` 对这些行只提供编号、类型、状态和指针。相同类型和名称的不同表述成组保留或省略。
- `limit` 为 1–20 条当前事实，默认 8。文本预算为 96–1200，默认 300。`estimatedTokens` 只估算 `context`。`omittedFacts`、`omittedReview`（前者的子集）、`omittedRetired` 和 `scopeGaps` 指明覆盖缺口，文本省略零值。空结果或部分覆盖时仍需按问题判断。`work` 记录实体范围读取，完整 TDB 调用次数含依据检查，见[对照评测](reviews/TASK-RESUME-2026-12-03.md)。

## 在选定文档来源内查找原文

「上下文 → 文档依据 → 按已保存来源找原文」可同时选择 1–8 个已导入来源。相同文件名在不同目录仍分别显示，结果呈现各自的来源、修订和原文位置。选择过程中来源若已修订，应刷新列表再查，不会悄悄改读当前版本。

- `GET /api/dsh-trivium/document-evidence?cwd=…&sourcesOnly=1` 分页读取来源目录，无需扫描引用；续页可带 `documentAfter`。
- `POST /api/dsh-trivium/document-evidence/search-sources?cwd=…` 接收 `{sources:[{sourceId,documentId,revision}],query,limit,budgetTokens}`。默认 8 条片段、600 估算 token。查找只针对列出的精确修订；返回 UTF-8 字节区间和可定位原文、覆盖范围和截断提示。不会判断候选能否回答问题，不调用模型或 embedding。
- 现有依据入口带 `groupCitations=1` 时，增加紧凑的 `citationGroups`（组键和原各 `evidenceIds`）。同来源、同文档、同修订、同字节区间和完全相同原文才合并展示；每份事实引用、ID、待复核状态和修订对照均保留。面板在已加载窗口内跨页合并，不删除持久化引用。

## 批量待复核与 Git JSONL 冲突处理（1.0 主线）

- `POST /api/dsh-trivium/pending/review-batch?cwd=…` 接收 `{action:"confirm"|"dismiss",sessionId,etag,candidateIds}`（1–24 个唯一候选 ID）。批前校验窗口 `etag`、是否存在未完成中断复核与单条正文长度上限；按序复核每条候选并保留各自独立回执与审计记录。
- `GET /api/dsh-trivium/sidecar/conflict?cwd=…` 只读比较当前库与 `.dsh/trivium.jsonl`，返回 `fileHash`、`localNodes`、`fileNodes`、`onlyLocal`、`onlyFile` 与 `modified`。
- `POST /api/dsh-trivium/sidecar/adopt?cwd=…` 接收 `{expectedFileHash}`，在工作区写锁内核对磁盘哈希未变（否则返回 409 `SIDECAR_CHANGED`）后事务导入 JSONL 并刷新同步基线。

## `dsh-trivium/read` 公共只读导出与宿主发现（1.0 主线）

- 包子路径 `dsh-trivium/read`（`lib/read-public.js`，`READ_CONTRACT_VERSION = 1`）提供零宿主依赖的稳定只读入口，包含 `openWorkspaceDbReadOnly`、`buildShortMapReport`、`searchNodes`、`searchEntity`、`resumeTask`、`previewTaskChanges`、`listTaskCheckpoints`、只读快照查询、`checkRevisionIntegrity` 与宿主运行态发现接口。
- 宿主进程打开或关闭工作区时，在当前设置文件同级的 `trivium-hosts/<workspace-sha256>.json` 原子维护本进程的回环运行态记录，不向工作区 `.dsh/` 目录写入临时文件。外部只读消费者通过 `readHostDiscovery(cwd)` 判断宿主是否存活（PID 探测）以及是否存在可用的本机回环读端点。
