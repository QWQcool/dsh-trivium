# 截至 0.9.7 的开发与验证记录

以下状态、安装记录和计划按原日期理解。最新进度见 [当前状态](CURRENT-STATE.md)。

| 范围 | 记录 |
|---|---|
| 0.9.7 成品验收 | 完整回归 129/129，成品隔离 Web 通过 85 次 HTTP 检查，含 0.9.6 往返升级。桌面更新提示、跨批补关联、大库批量写入和复核提示另有包内专项。 [验收记录](reviews/RELEASE-CANDIDATE-0.9.7-2026-12-03.md) |
| 长任务续接 | 面板和 `ctx_find(resume:true)` 共用实体范围、检查点比较与文档核对。隔离 Web 重启验证通过。固定五题的答案和数字引用两组均为 5/5，每题逻辑读取 5→1，TDB 读调用 67→34，五题实际输入 1,588→1,464 token。 [用法](read-api.md#跨会话续接) · [对照和中间失败](reviews/TASK-RESUME-2026-12-03.md) |
| 大库读写 | 5 千和 2 万实体的名称、别名及快照检索通过。文档 ID 分配按需读取最大值，已在超过 1.2 万节点的库验证导入、修订、失败重试和旧引用。 [规模、预算与专项命令](reviews/TASK-RESUME-2026-12-03.md#大库读写) |
| 工作区维护 | 状态、完整性和替代提案查询可只读检查关闭的库。设置写入在锁内合并。离线工具支持搬迁续跑和按目录重绑来源。隔离专项覆盖四进程配置竞争、两次搬迁、写入中断、回退和旧引用。 [操作与恢复](workspace-maintenance.md) |
| 自动抽取 | 分开记录同轮事实，超额候选本地续写，长消息分段，损坏响应保留待重试。受控模型的一次响应可写入 8 条决定，重开后继续处理中断片段和并发追加的消息。 [开发记录与回退边界](UNRELEASED.md) |
| 0.9.5 功能基线 | 修复 [#10](https://github.com/QWQcool/dsh-trivium/issues/10)、[#9](https://github.com/QWQcool/dsh-trivium/issues/9) 与 [PR #8](https://github.com/QWQcool/dsh-trivium/pull/8)，内核与默认开关不变。功能已合入 [main@725f340](https://github.com/QWQcool/dsh-trivium/commit/725f34042e969e99bb0b751d06e72f272f675b44)，保留 PR #8 原始提交。 [中文](release-0.9.5.md) · [English](release-0.9.5.en.md) |
| 0.9.4 功能基线 | `1a66a30`：任务记忆变更、选定来源文档检索、重复引用分组及两处读取边界修复。 [验证记录](reviews/NPM-RELEASE-0.9.4-2026-11-24.json) |
| 0.9.3 功能基线 | `1fe3c6e` 交付已有库首次可写打开保护、双语证据检索、目录导入和交接读写分权。 [版本说明](release-0.9.3.md) |
| 0.9.2 功能基线 | `ad3499b` 补齐离线迁移、跨语言追问、全量包数字引用、文档定向复核和自动召回防回显。历史实验的执行版本见各自的结果文件。 |
| 0.9.0 质量基线 | `10e09ac` 交付真实模型对照、3 条规则冗余清零和来源核对入口。[0.9.0 发布说明](release-0.9.0.md) |
| 本机桌面安装 | 2026-11-20 直接更新为 npm `0.9.2`：profile `dependencies`、`node_modules/dsh-trivium` 与 `node_modules/triviumdb` 均为 0.9.2，插件目录 70 个文件与 npm 包一致；升级前后两个注册工作区的 38 个记忆文件（含 .tdb、.vec 与快照）逐字节不变，升级时桌面进程未运行，升级后未启动 GUI。此前 0.9.1 的 48 文件/4 数据库核对见[历史安装回执](reviews/DESKTOP-NPM-UPDATE-2026-11-17.json) |
| 五项功能首版验收 | `main@44d5460` 对应这一批功能。首版完整回归 **98/98**，交付收尾包括回退演练、隔离桌面操作和真实回答对照，两组均 **8/8**。[交付记录](reviews/NEXT-DELIVERY-2026-11-18.md) |
| 数据可靠性改进 | 设置随 `DSH_HOME` 隔离并保留旧默认路径，设置或旁路替换失败保留原文件，损坏库可识别和切换，文档证据按事实或来源读取并分页。 |
| 11 月 19 日专项验收 | `p114` 6/6、文档证据 `p111` 7/7、面板 `p101` 39/39、设置页 `p78` 56/56、文档检查 13/13。真实 TDB 用 4,096 条无关事实复现原先的预算瓶颈，作用域读取不取这些正文。官方 `0.2.2-rc.3` Web 宿主和无界面 Chromium 中，两个合成库验证了损坏提示、切换后原事实可读、来源和关联独立翻页及交集筛选。未发起模型或 embedding 请求。 |
| 名称查找和多轮对照 | 面板及 `ctx_find` 可按名称或别名精确定位，同名提供候选 ID。在隔离 Web 校验 live、快照和切库。早期 TDB 0.9.1 对照的 36 次真实模型调用中三组回答均 11/12，引用分别 11/12、9/12、12/12，紧凑组实际输入 4,774 token。[结果和失分样例](reviews/MEMORY-MULTITURN-2026-11-19.md) |
| 交接读写分权（11 月 20 日） | `assignments` 新增 `canRead` / `canWrite`：写-only Worker 提交成功但回读被拒（`HANDOFF_READ_NOT_AUTHORIZED`），读-only Worker 提交被拒（`HANDOFF_WRITE_NOT_AUTHORIZED`）且不产生队列项与节点；两者都为 false 在登记时拒绝；无标志的旧配置保持双向。`p118` 7/7，`p110`/`p116`/`p105` 仍通过。 | 仍未接入宿主 Executor 生命周期（等稳定扩展点）；分权只在提交/回读两个入口生效，面板复核沿用中央库写句柄。 |
| 本机交接与中央复核 | 隔离 DeepSeek Harness 0.2.2-rc.3 Web 中，两条自动交接新增一个节点并保留两份回执。人工确认和补充依据共用一个节点，不采纳生成记录且未新增节点。两个合成库均保留原记忆，原抽取队列不变，切库后复核记录按范围显示。专项 `p116`、旧交接 `p110`、复核 `p105`/`p108` 和面板 `p101` 通过。模型和 embedding 请求均为 0。[协议](handoff-protocol.md) |
| 0.9.2 发布范围 | 沿用隔离 Web 的迁移回退、跨语言与数字引用和记忆回显验收。发布包的核对范围见回执。[回执](release-0.9.2.md#发布回执) |
| 面板错误态实机（11 月 20 日） | 官方 `dsh web` + npm 0.9.2 + 隔离 `DSH_HOME`，1202 节点合成库实测 `422 WORK_LIMIT`（27 ms）、`409 WORKSPACE_NOT_OPEN`（1 ms）、`404 ENTITY_NOT_FOUND`（22 ms）、`404 SNAPSHOT_NOT_FOUND`（2 ms）；8 个并发检索全部 422，未出现 429 | 429/408/409 SCOPE_CHANGED 与迟到应答**未复现**：同步执行 + 1000 节点预算先于 150 ms 窗口触发，需要异步等待点或故障注入才能产生。界面层本轮未驱动（Chromium 构建缺 `icudtl.dat`，Edge 会挂到用户会话）。[记录](reviews/PANEL-ERROR-STATES-2026-11-20.md) |
| 主线内核 | 固定 `triviumdb@0.9.5`。隔离 Web 验证 0.9.4 格式 15 直开、首次写入前留存、写入重启、中断恢复与回退。已发布 npm 0.9.7 使用 TDB 0.9.4。 [升级、恢复与回退](tdb-0.9.5-upgrade.md) · [English](tdb-0.9.5-upgrade.en.md) · [专项记录](reviews/TDB-0.9.5-UPGRADE-2026-12-08.md) |
| 0.9.3 成品验收 | 发布的 tarball 已在隔离 Web 通过干净安装、拦截未留存格式 15 旧库、留存后写入及回退。17 个原文件逐字节恢复，升级后 27 个文件留在 `after`。 [包校验与验收](kernel-upgrade.md#093-候选包验收) |
| TDB 0.9.3 升级专项 | 隔离 Web 验证了格式 15 原位打开、格式 13→15 官方迁移，以及首个可写检查点后的中断恢复和回退。原库各 17、23 个文件逐字节恢复，两个工作区均保留原文档引用、只读快照和四份交接回执。 [验收范围](kernel-upgrade.md#隔离-web-验收) |
| 跨语言追问、文档定向复核 | 20 次真实模型配对中，两路有支持证据却回答 `unknown` 均从 1 次降到 0 次。文档修订只提醒 22 条关联中受影响的 5 条，原引用在隔离 Web 重开后仍可读。 [用量、格式失分与原始结果](reviews/FOLLOWUP-DOCUMENT-REVIEW-2026-11-19.md) |
| 双语正文与省略式追问 | 同一 35 题漏召回 7→0，禁用证据泄漏、数字 ID 格式错误和预算超限均为 0。隔离 Web 的 8 次真实调用中事实与拒答判定全对，数字引用 8/8，答案字符串逐字评分 7/8。 [严格对照与实际用量](reviews/MEMORY-CITATIONS-2026-11-20.md#2026-11-23-漏召回复验) |
| 全量包数字引用 | 同一题集在隔离 Web 实跑三轮，答案和数字引用均 15/15。有证据误答 `unknown` 及字符串引用均为 0。 [严格复验与原回复](reviews/FOLLOWUP-DOCUMENT-REVIEW-2026-11-19.md#全量包数字引用复验) |
| 记忆回声补强（11 月 20 日） | 长 `ctx_read`、普通及紧凑 `ctx_find` 按成功送出的节点保存校验摘要。D3 的旧原文待核对从 1 条降到 0 条，同主题新事实仍写入。D1–D4 原题三轮一致，应记 2/2、回显漏写 0/3、原事实保留。专项 `p100` 25/25，含实机候选回放，`p103` 验证宿主事件与持久缓冲。此处专项使用合成库、受控抽取结果和离线回放。 |
| 大库读取实测（11 月 20 日） | 合成 5k / 20k 库、900 条一跳范围：检索 p50 50.7 / 50.2 ms、p95 62.7 / 54.4 ms；加 `packTokens:300` p50 56.1 / 55.1 ms；节点数 0.27 / 1.04 ms；预算拒绝 0。库总量翻四倍，检索耗时不变。 | 结论是**暂不做分页/异步**：瓶颈是 1000 节点预算的 422，不是延迟；未测多跳、并发读、慢盘。 [记录](reviews/LARGE-DB-2026-11-20.md) |
| 文档目录导入（11 月 23 日） | 「上下文 → 文档依据 → 目录导入」支持选定工作区内的路径、只读预览、确认导入和定位待复核事实。不同目录的同名文件独立保存，已有来源和旧引用原样保留。 | 隔离 Web 验证同名来源、过期预览、定向复核及工作区切换，`p119` 9/9。 [记录](reviews/DOCUMENT-IMPORT-2026-11-20.md#2026-11-23-面板与同名来源验收) |
| 引用与词面覆盖（11 月 20 日） | 新增 32 用例 / 35 问的冻结题集与离线检查：35/35 建包、禁止证据（同名旁支、外部工作区、已替代旧值）泄漏 0、超预算 0、已入包事实全部为未加引号的数字 id；开发 24 / 留出 11。 | 词面缺失 7 题（4 题中英跨语言、2 题纯追问措辞、1 题混合），未测最终回答；语义通道未请求。 [记录](reviews/MEMORY-CITATIONS-2026-11-20.md) |
| 来源归因第二版（11 月 20 日） | 新增 `p117` 7/7：改写候选不写入有效记忆，带 read id 进 pending；用户原句复述与改值仍写入；跨类型复制同样只进 pending；无读取证据的改值等待来源。生产代码零改动，回归全部通过。 | 判定仍依赖用户原句支撑，不做语义等价；历史重复不自动合并。 [记录](reviews/SOURCE-ATTRIBUTION-V2-2026-11-20.md) |
| 自动召回真实模型复验（11 月 20 日） | 隔离 Web 的实际模型请求均带旧事实。原样复述和改写各新增 0 条。同轮明确声明的 13 小时长期设置在修复后只写 1 条，来源为用户原句，三个库重开后原节点和关系保持。 [验收及用量](reviews/TASK-RETRIEVAL-WRITE-DOCS-2026-11-18.md#2026-11-20-自动召回实机复验) |
| 宿主基线 | Web `0.2.2-rc.1`；桌面 `0.2.2-rc.3` 已实际打开面板并完成合成检索和模型工具调用；开发回归固定 dsh-llm/dsh-tools `0.2.2-rc.1` |
| 本地 Git | 2026-11-16 恢复 main、release/0.8.4、release/0.8.5、codex/issue-5-read-path 和远端 tags；整理前 main 与 origin/main 一致 |

0.8.9 已有在线只读 TQL、独立快照和查询 CLI。0.9.0 加入事实查询、实体范围检索和显式任务记忆包。0.9.1 可在 `ctx_find` 中显式指定实体并获取紧凑包，面板记忆包预算默认仍为 0。 [读接口](read-api.md)

## 验证记录与缺口

| 对象 | 记录中的验证 | 边界 |
|---|---|---|
| 0.9.5 发布验收 | Windows 源码回归 115/115（含 P125–P128），文档 14/14，干净消费 13/13，CLI 帮助 5/5；封存 tarball 在隔离官方 DeepSeek Harness 0.2.2-rc.5 验证地图独立步骤 1→0、1024/1536 库及 Web API、受控接口拒绝 `off` 后重试 | 未覆盖 GUI、真实外部模型或 embedding 服务和非 Windows 平台。[验证边界](release-0.9.5.md#验证边界) |
| 0.8.9 成品 | 回归 86/86，585/5000 节点负载 148/148，成品安装与真实宿主验收 | [记录](reviews/0.8.9-RESULTS-2026-11-12.md) |
| 后续本地 embedding / 查询 | 85/85；5000 条真实本地向量回填与重开；32 问对照；真实宿主三类卡片 | 合成候选命中不等于通用回答准确率。[结果](reviews/LOCAL-EMBEDDING-READ-RESULTS-2026-11-12.md) |
| 实体范围后端 | 新协议/并发段 35/35；新题 live/snapshot 语义 Top-1 各 24/24；真实宿主 HTTP | 无答案仍有近邻；未选融合排序、未接工具/自动召回。[结果](reviews/ENTITY-SEARCH-BACKEND-2026-11-12.md) |
| 实体范围面板 | 2026-11-16 第二轮：新增受控组件测试 `p101` 21/21，覆盖默认零 embedding、双通道与 answerability、`no_candidates`/`scope_anchor_only`、降级、工作区切换清空、迟到成功/迟到错误、同库乱序应答、A→B→A 往返、快照来源与缺快照不回退、400/404/409/422/429/408 各一条状态且不重试、非法输入不发请求；隔离 `DSH_HOME` 的真实桌面再次实际操作：同一实体/事实 ID 的 A、B 双工作区检索结果不串库、切换后面板输入与结果清空、live 编辑后返回新正文而快照保留旧正文 | 当时桌面未触发 409/422/429/408、乱序应答、空结果与语义降级。11 月 16 日发现的设置路径串用问题已由本轮源码修复。[当时的记录](reviews/ENTITY-SEARCH-PANEL-2026-11-13.md) |
| 本轮维护（2026-11-16） | 干净 npm ci 成功；整理前后回归各 85/85；文档检查 13/13；原始证据校验 9/9；打包预览 60 文件；154 个 JS 文件语法通过 | Markdown 152→83、顶层 mjs 脚本 120→103；85 个逻辑用例保留在 69 个文件中。运行时代码、夹具、原始 JSON 和截图未改 |
| 0.9.1 升级（2026-11-16） | 全部回归 86/86、文档检查 13/13；使用 0.9.0 创建的合成库比较完整节点、向量、边和元数据，经 0.9.1 打开、写入并重开一致；已适配新原生超时错误 | 合成验证不能覆盖全部历史库；升级后旧内核拒绝 v13，0.9.1 新文档/命名图能力尚未接入插件 |
| 桌面源码包（2026-11-16） | 修复版已装入本机桌面 profile；重启后测试库仍能读写并执行实体检索。模型在合成工作区调用 `ctx_remember`，新会话通过 `ctx_find` / `ctx_read` 找回 | 首轮发现后台抽取又创建了一条跨类型重复内容；后续修复及验收见下一行 |
| 默认保留记忆（2026-11-16） | 源码移除卸载生命周期脚本，普通卸载不再自动清理记忆；隔离桌面 profile 实际升级再卸载，15 个合成数据库、旁路、快照、待处理数据和设置文件逐字节不变，旧记忆可重开；全回归 86/86 | 本版已包含修复；旧 npm 0.8.9 仍有卸载脚本，必须先直接替换，不能先卸载旧包 |
| 记忆回显（2026-11-16） | 离线专项 17/17；桌面合成库中，真实模型查找并读取旧记忆后后台抽取写入 0，节点数仍为 2；另一会话同时给出新事实，后台写入该事实且旧节点无重复。补强版重启后再次查找并提供另一新事实，后台成功写入、原有节点保留，最终共 4 个节点；完整回归 87/87，文档 13/13 | 仅拦截经节点身份、正文、名称和读取结果核对的明确回显；不确定、改写或含新证据的候选保留，不能保证所有语义重复都能识别。全量首跑的 p93 子进程异常退出，单独和全量重跑均通过，异常原因未确定；npm 尚未发布修复 |
| 记忆离线基线（2026-11-16） | 新增 26 个冻结合成场景（18 开发 + 8 留出，6 类）与零模型调用评测入口：写入正确 9/9、漏记 0、重复 0、回显漏写 0/3、旧事实保留 6/6；无来源新增 1/1；检索 Top-1 5/12、Top-5 10/12、排除锚点后 Top-1 9/12；无答案 5 场景返回 3 个候选（只列不判）；禁止 id 命中 0；真实模型/embedding 调用 0；评分器自测 `p102` 14/14；同版本两次全量运行判定一致 | 候选由夹具提供，**不代表模型抽取质量**；不生成回答，最终回答正确率未测；token/账单未测；单库小规模，只测词面通道。[结果](reviews/MEMORY-EVAL-BASELINE-2026-11-16.md) |

## 已有能力，不再重复立项

2026-11-17 正式桌面更新：隔离测试实例已完全退出；通过宿主官方 CLI 将正式 `desktop` profile 更新到 `3b78709` 对应本地构建（包名版本仍为 `0.8.9`，sha1 `8f397e7fc899ab81deeabf1d631ccb3158c61f36`，TDB `0.9.1`）。61 个安装文件与验收包一致；安装前后、正式桌面重启前，两个注册工作区与用户数据目录中纳入核对的 54 个文件（含 3 个数据库）大小和 sha256 全部不变。正式桌面重启后保留原账号，原工作区 4 个节点可正常读取，新预算入口显示且默认 0；超限预算收到 400，模型/embedding 请求为 0。[更新回执](reviews/DESKTOP-UPDATE-2026-11-17.json) · [部署记录](reviews/MEMORY-EVAL-2026-11-17.md#正式桌面更新回执)。

2026-11-17 源码补强：评测器拒绝覆盖结果文件，核对类型及同 ID 正文，保存源码/夹具哈希；无来源模型候选保存在 pending，尚未写入有效记忆，原来源不变时不重复付费重放，也不阻挡其他窗口；实体检索新增显式预算的只读任务记忆包。C4 同分时较新记录优先，两条有效事实均保留并标记未解决歧义。冻结 26 场景中写入正确 9/9、无来源新增 0/1、旧事实保留 6/6、Top-1/Top-5 均 10/12；完整回归 91/91，面板专项 24/24，评分器 18/18。桌面隔离环境实际显示 C4 的 90/30 天两条事实、158/300 预算、0 embedding 及来源待核对提示。模型抽取质量和最终回答仍未测，npm 未发布。[本轮结果与边界](reviews/MEMORY-EVAL-2026-11-17.md)。

- 已有短地图热度、版本指纹、差异/全量/跳过注入及卡住/恢复诊断。快筛作为观察信号，不按旧计划激进丢弃。
- 已有来源定位、敏感值保护、日期守卫、pending 重放、同轮预算、人工替代提案和相应回归。
- 已有 MemoryWriter、scope、父库只读继承和集中写 Router 原型；继承默认关，常驻宿主集成未完成。
- F-EMB-01/02 已修；同维度不保证同模型，身份合并继续默认关。

## 下一步

同日后续已完成[真实模型对照与写入质量收尾](reviews/MEMORY-QUALITY-2026-11-17.md)：36 次有效账号调用，现有检索上下文回答 12/12，实体任务记忆包 10/12（英文/跨语言两题未命中）；另记录全部作废调用与用量。固定基线 3 条冗余→0，9/9 应记事实、6/6 旧事实和来源守卫保持。运行记录已有补充依据/人工确认入口，确认只插入内容并保留旧记忆、来源与幂等回执；回归 93/93、组件专项 30/30。上文“仍未测”描述的是较早一轮，不代表本轮；新结果不构成通用 Agent 准确率或省费结论。

正式桌面安装和原记忆可读性已由用户确认。`main@44d5460` 包含 `ctx_find` 按需包和变更游标、超时保留与回显归因、Markdown/文本证据片段，默认自动召回保持关闭。[回退兼容和隔离桌面](reviews/NEXT-DELIVERY-2026-11-18.md) · [专项与实测](reviews/TASK-RETRIEVAL-WRITE-DOCS-2026-11-18.md)

1. 持续观察真实使用中的记忆回显和漏记。原样工具回显可按投递记录核对，改写、来源不确定和历史重复继续通过现有复核入口处理。
2. 扩大实体面板真实使用题和异常场景，收集实际使用问题；两轮合成桌面操作与受控组件测试已完成，异常态仍只有受控层级证据。
3. 已有真实多轮和跨语言别名对照。继续用同一计量方法覆盖更长任务及引用格式稳定性。
4. 独立工单交接已有持久队列、跨 Worker 去重和面板复核；后续在稳定宿主扩展点接入 Executor 生命周期，读权限与写入授权各自处理。
5. 文档依据支持单文件和工作区内目录导入，能定位片段并按受影响事实提示修订对照。后续按实际使用评估来源通知、大库成本和命名图。

此前真实模型测试中，`ctx_remember` 写入合成 preference，新会话读出后自动抽取又将同正文写成 entity，来源为 tool。修复在抽取提示中标明自有记忆读取，并在写入预算之前核对精确回显。2026-11-17 又补充自动模型候选的来源检查：新事实仍保留，无法核对的放入 pending 等待来源，不直接写入有效记忆。历史重复节点没有自动合并或删除。

验收、代价、外部条件与未决缺陷统一见 [路线图](ROADMAP.md)。


## 1. 已经完成的基础

| 能力 | 当前状态 | 后续工作 |
|---|---|---|
| 快筛、地图热度、增量地图、卡住诊断 | 已有实现；0.8.6 收尾将快筛降为观察信号 | 测真实收益与漏记，不能按旧工单恢复低分丢弃 |
| 向量验证、旧响应保护、16 条批量回填 | 已实现并做过本地真实向量验证 | 保留兼容性；本阶段不建设本地模型或优化远程 embedding |
| 实体范围检索 | 双向业务一跳，词面/语义分别返回，语义默认关；桌面已做首轮合成数据的实际操作 | 扩大真实题、无答案处理和错误场景 |
| MemoryWriter、scope、父库只读继承、单写者 Router | 接口与原型存在；继承默认关，Router 未常驻集成 | 显式作用域、持久候选和提交回执 |
| 相似度身份合并 | 默认关；同/异事实分数重叠 | 数值、否定、主体守卫不能靠相似度阈值代替 |

旧 B1–B6、“升级 0.9.0”“先做继承”等已经不是待开工清单。修订过程见 [HISTORY](HISTORY.md)。

## 2. 开发顺序与验收

先用小实验选择实现；相同数据、预算和判据下比较。减少调用却漏掉事实不能算降本。

| 顺序 | 工作与最小交付 | 主要代价 | 放行条件 |
|---|---|---|---|
| 发布收尾 | **插件 0.9.2 已发布**，随包提供 TDB 0.9.2 的离线迁移与回退 | 沿用隔离 Web 验收并核对成品包 | 版本、双语升级说明、迁移入口与 registry 一致。[发布说明](release-0.9.2.md) |
| P0 | 扩大桌面实体面板验收：实际工作区切换、409/422/429 等错误和真实使用问题；两轮合成 live/快照、404 与受控错误态已通过 | 优先零付费，不安装本地模型 | 无错库或迟到响应覆盖；错误和空结果清楚区分 |
| P0-B | 已完成首轮：防止自动抽取把可核对的记忆工具原文回显再次写成不同类型节点 | 不增加模型或 embedding 请求 | 专项 17/17；桌面合成场景中只读后写入 0，同轮新事实被保存；持续观察改写和来源不明的边界 |
| P0-C | **已完成并补强**：26 个冻结场景（18 开发 + 8 留出）；评分核对类型与实际正文、结果禁止覆盖、记录源码哈希，并评测记忆包预算和内容 | 0 模型调用、0 embedding 调用 | 评分器 18/18；保持冻结期望，报告来源待核对项与未测指标 |
| P0-D | **已完成首版**：无来源自动模型候选留在持久 pending；已有内容保留，未知改写不直接当事实，来源不变不重复付费重放 | 不增加判断模型或 embedding | A3 无来源新增由 1→0；真实宿主入口的受控测试证明候选不因模型遗漏丢失、不阻塞其他窗口，来源补全后可写入 |
| P0-E | **已完成**：同轮规则副本去冗余；运行记录中补充依据或明确人工确认；保留原始来源与写入回执 | 核对 0 模型/embedding；不清理历史节点 | 原冻结 3 条冗余→0、9/9 应记事实；错库/过期/中断重试保护；旧记忆不覆盖。[结果](reviews/MEMORY-QUALITY-2026-11-17.md) |
| P0-F | **已完成两轮真实对照**：首轮含抽取与回答；本轮复测两道旧漏题及六道新题，只测回答 | 本轮 16 次真实回答，0 embedding | 两组 8/8、旧通道四题送入禁止证据而记忆包为 0；后者总输入增加 471 token。[结果](reviews/NEXT-DELIVERY-2026-11-18.md) |
| P1-A | **已补第二版来源归因**：改写候选不写入有效记忆，带 read id 进 pending；用户原句复述与改值仍写入。生产代码零改动，由 `p117` 固化（7/7）；冻结检索 Top-1/Top-5 仍为 10/12 | 不新增模型或 embedding 请求 | 改写 0 写入、跨类型复制 0 写入、用户复述 1 写入；历史重复不自动合并。[归因记录](reviews/SOURCE-ATTRIBUTION-V2-2026-11-20.md) |
| P1-G | **首版已合入主线**：中英词组、英文问句及所有格；保留旧题并冻结独立 16 题 | 不新增 embedding 或生成模型调用 | 已知 L11/L12、F2/F5 恢复；新题开发/留出分开计分，保护标识符、数字、否定和作用域 |
| P1-H | **首版已合入主线**：不采纳保留原文/回执、相同正文提示、复核历史分页 | 本地规则和界面，零判断模型 | 旧页面/重试/重启不能复活旧候选；新独立来源不会被旧的不采纳记录永久阻止 |
| P1-B | **已交付显式工具与变化游标**。当前源码补齐双语正文和同任务的省略式追问，`ctx_find` 通过 `followup_cursor` 复用仍有效的上一轮证据 | 零新增 embedding，保留现有预算 | 冻结 35 题漏召回 7→0，禁用证据泄漏、非数字 ID 和超预算均为 0。隔离 Web 复验 8 道，数字引用 8/8。 [多轮成本对照](reviews/MEMORY-MULTITURN-2026-11-19.md) · [漏召回复验](reviews/MEMORY-CITATIONS-2026-11-20.md#2026-11-23-漏召回复验) |
| P1-C | **首版已合入主线**：跟踪活句柄的原生变更，缓存实体词面/地图；原投递账本继续控制注入 | 有界进程缓存，不新增 flush | 改文、关系、删除/ID 复用、到期和重开失效；实际查库和注入分开计量 |
| P2-A | **已实现独立本机交接与读写分权**：`canRead`/`canWrite` 分别授权，写-only 不能回读、读-only 不能提交，拒绝不落节点；同来源同事实共享节点，各 Worker 保留回执 | 本机处理，零新增模型请求 | `p118` 7/7；旧配置无标志仍双向可用。[协议](handoff-protocol.md) |
| P2-B | **目录导入已接入面板**。预览并确认工作区内的 `.md`/`.txt` 目录，按目录区分同名来源，保留已有来源和引用，更新后可定位待复核事实 | 本地解析，0 模型调用。默认最多 32 文件，每个 64 KiB，向下 3 层 | `p119` 9/9。隔离 Web 验证旧引用保留、预览失效拦截、定向复核和工作区切换。 [记录](reviews/DOCUMENT-IMPORT-2026-11-20.md#2026-11-23-面板与同名来源验收) |
| P3 | 已优化按名称查实体、重复范围读取和文档 ID 分配。密集范围仍受图预算限制 | 继续按实测决定是否引入通用分页或异步查询 | [早期 900 条范围实测](reviews/LARGE-DB-2026-11-20.md) · [本轮名称和文档实测](reviews/TASK-RESUME-2026-12-03.md#大库读写) |

插件 0.9.1 发布的功能基线为 `main@11ee0aa`，包含数据可靠性修复、实体名称查找和本机交接复核。现有正式桌面的安装记录见当前状态。 [当前状态](CURRENT-STATE.md)

### 插件 0.9.2 已交付

1. TDB 0.9.2 和迁移命令随 npm 包交付。迁移调用官方工具，保留整组旧库并记录切换和回退状态。 [0.9.2 的升级与回退](release-0.9.2.md#升级与数据保留)
2. 已接入跨语言追问的别名说明。新冻结题集覆盖证据已送达、无答案和当前事实冲突，记录回答、引用和实际输入 token。 [配对对照](reviews/FOLLOWUP-DOCUMENT-REVIEW-2026-11-19.md)
3. 已接入文档修订后的定向复核。来源修订时按原文、所在行和标题路径比对，保留旧引用及其来源版本。 [依据接口](read-api.md#文档依据接口091)
4. 全量包以数字呈现模型引用 ID。固定题集三轮严格复验，回答和引用均为 15/15。 [数字引用复验](reviews/FOLLOWUP-DOCUMENT-REVIEW-2026-11-19.md#全量包数字引用复验)
5. 自动召回回显按投递记录核对，隔离 Web 的混合场景保留了有来源的新设置。 [真实模型验收](reviews/TASK-RETRIEVAL-WRITE-DOCS-2026-11-18.md#2026-11-20-自动召回实机复验)

### 共同测量协议

- 语料含同名不同实体、跨语言改写、精确标识符、数值变化、否定、过期/替代、关系缺口和无答案题；开发题与后续留出题分开。
- 分开计量写入准确性、候选 Top-1/Top-5、错误注入、最终回答、请求数、输入/输出 token、p50/p95 和预算拒绝率。候选命中不等于回答正确。
- 首先做合成语料和确定性离线对照；不要求安装 Ollama，也暂缓远程 embedding 优化。保留失败和跳过样本。
- 缓存键绑定作用域和相关事实/关系版本；取消、范围变化、预算失败不缓存为空结果。既有 embedding 路径继续绑定模型身份。

2026-11-16 起，上面前四项已经有可执行入口：[离线基线](reviews/MEMORY-EVAL-BASELINE-2026-11-16.md)（`node scripts/memory-eval.mjs`，26 个冻结场景，零模型/零 embedding 调用）。它量的是"冻结候选 + 真实写入守卫 + 真实范围检索"，**模型抽取质量与最终回答仍为未测**；后续实验必须在同一夹具上对照，不能改冻结期望。

## 3. Super Agent 的适配与借鉴

2026-11-17 已新增独立[真实模型入口与回答对照](reviews/MEMORY-QUALITY-2026-11-17.md)。原离线入口继续不测模型、token 或回答，二者分开记账；实际结果未支持记忆包在当前题集上普遍胜出。

2026-11-16 核对的公开原型仍为 `8c32a9dc`。它是研究参考代码，与文章和内部系统并不完全相同。公开实现使用 Main Session / Executor Session、Ticket、Trigger、Subscription、Mandate；文章里的 Router/Worker 概念不能当作稳定的通用宿主插件 API。

依据：[原型说明](https://github.com/deepseek-ai/dsh-superagent-prototype/blob/8c32a9dc5d72c033816c6a8110b37f40cf94fba4/README.md)、[领域模型](https://github.com/deepseek-ai/dsh-superagent-prototype/blob/8c32a9dc5d72c033816c6a8110b37f40cf94fba4/docs/001-domain.md)、[执行与恢复](https://github.com/deepseek-ai/dsh-superagent-prototype/blob/8c32a9dc5d72c033816c6a8110b37f40cf94fba4/docs/003-execution.md)、[架构](https://github.com/deepseek-ai/dsh-superagent-prototype/blob/8c32a9dc5d72c033816c6a8110b37f40cf94fba4/docs/007-architecture.md)。

| 可借鉴机制 | 本插件的具体改进 | 已有基础与限制 |
|---|---|---|
| Gate + Assessment | 程序检查授权和事件身份，复用抽取判断事实；先去重复事件，不额外加筛选模型 | 有 screenTurns；“像命令”不能作为删事实理由 |
| Subscription 扇出 | 任务只订阅相关实体/事实的版本变化，送变更和事实 ID | 有差异地图和投递账本；需限制范围、上限和取消 |
| 上下文与授权分离 | Worker 读到的事实只是上下文；共享写入和替代仍单独确认 | 有人工提案；不能从工单文本/图关系推断权限 |
| 单一 Engine 写者 + 提交后 Effects | 抽取先产候选，主作用域集中写，收到持久化回执后才消费 pending | 有 MemoryWriter/Router；socket 顺序执行不等于持久队列 |
| 稳定 Ticket 身份和恢复 | 保留 source/thread/ticket/assignment/event 标识，按稳定事件键去重 | 临时目录、会话 ID 不能充当长期事实身份 |
| 结构化 Attention 和恢复状态 | 人处理冲突、缺证据和失败；普通进度合并记录 | 复用提案、变更记录和现有页面，避免另造工作台 |

### 三步适配

1. **独立本机协议已实现**，包括显式 `projectScopeId → workspace/ticket` 映射、候选信封和回执、跨 Worker 去重与中央复核。现有 `dirname(cwd)` 继承仅是原型，git worktree 的父目录不一定是仓库。
2. **出现真实扩展点后接入**：创建/恢复 Executor 时传作用域和预算，复用主进程句柄或固定快照供读，候选经集中写者回流。[Source 扩展教程](https://github.com/deepseek-ai/dsh-superagent-prototype/blob/8c32a9dc5d72c033816c6a8110b37f40cf94fba4/docs/008-cookbook.md)可参考事件映射，但不等于记忆生命周期接口。
3. **可靠后优化**：批量提交、实体订阅、优先读取变更。不采用多个进程直接同时写同一 `.tdb`；保留四工具显式读取，不给每个 Worker 自动注入全库。

## 4. TDB 的能力与产品候选

npm 0.9.3 固定 `triviumdb@0.9.3`。隔离 Web 已验格式 15 留存后原位打开、未留存时拦截和首个可写检查点后的回退。格式 13 沿用已验的官方离线迁移。下表有关上游 0.9.1 能力的核对基线为 `46f767f8`。 [升级说明](kernel-upgrade.md)

| 基础 | 可以开发/改进的功能 | 可能节省的成本 | 必须验证的边界 |
|---|---|---|---|
| 0.9.0：payload、图和 ID 限定向量 | 实体问答候选、关系路径、当前决定与历史解释 | 先缩小范围，少噪声和上下文 | 后端已存在；缺边会漏事实，范围完整不等于有答案 |
| 0.9.0：属性索引、参数化 TQL、payload 轻读 | 类型/期限/来源筛选，只取必要字段，用 EXPLAIN 核对访问路径 | 少扫描、少搬向量、少 JS 中间对象 | LIMIT 不等于输入有界，索引收益须测实际访问量 |
| 0.9.0：代际快照与单句柄读取 | 主写者供 Worker 做稳定只读检查、复现实验 | 避免复制对话和争用写锁 | 捕获有磁盘成本，落后时点须明确 |
| 0.9.1：文档根/片段、来源修订和原文范围 | “为什么记住”证据包、项目文档增量导入、只取命中附近原文 | 少做生成式摘要，直接引用局部证据 | PDF/Office 外部解析仍由宿主提供 |
| 0.9.1：分组 BM25、短语/邻近、来源条件、分量分数 | 范围内证据检索、同来源片段合并、去重复引用 | 减少通用词噪声和重复片段 token | GRAPH 只限定图算子；文本/文档/向量来源各自加条件 |
| 0.9.1：命名图与修订条件 | 项目共享事实 + 任务局部关系；共享节点、独立任务边、显式联合读 | 少复制事实和 ID 映射 | 逻辑图不是权限隔离；全局删节点影响所有图，单写锁仍在 |
| 图算法、DPP/PPR、压缩重排 | 有界预算下选择互补事实、依赖/影响分析、大库内存优化 | 去冗余、少读无关数据 | 先与简单规则对照；热度不代表重要，近似分数须校准 |

依据：[0.9.0](https://github.com/YoKONCy/TriviumDB/blob/v0.9.0/docs/changes/0.9.0.md)、[0.9.1 说明](https://github.com/YoKONCy/TriviumDB/blob/46f767f8c5befeb7da091267f2b19052f3cba8d9/docs/changes/0.9.1.md)、[文档模型](https://github.com/YoKONCy/TriviumDB/blob/46f767f8c5befeb7da091267f2b19052f3cba8d9/docs/documents.md)、[命名图](https://github.com/YoKONCy/TriviumDB/blob/46f767f8c5befeb7da091267f2b19052f3cba8d9/docs/named-graphs.md)。表中是从能力推导的产品候选，尚不是本插件的实测收益。

任务记忆包已提供按需读取；0.9.4 已交付显式保存基线后查看净变化，以及按选定来源找原文、重复引用分组展示。事实变更订阅、自动导入、命名图和会话抽取接入仍是后续评估项，不计为已交付。 [发布边界](release-0.9.4.md)

## 5. 仍开放的问题

- 记忆回声已补强对完整工具结果、同主题新陈述和引用旧偏好的归因。隔离 Web 已验证一次自动召回原样复述、一次改写及同轮新事实保存。继续评估实际抽取模型产生的改写候选及历史重复。无法从当前事实及来源核对的候选继续留待复核。 [专项状态](CURRENT-STATE.md)
- F-EMB-03：原始 Ollama 模型包加载暂停，当前环境已删除 Ollama；不以重新安装为后续前提。此前证明的是同权重独立运行器。
- F-EMB-04：远程 embedding 与语义融合优化暂缓；无答案近邻及同实体文本噪声优先从词面与图范围处理。[归因](reviews/F-EMB-04-ATTRIBUTION-2026-11-12.md) · [后端结果](reviews/ENTITY-SEARCH-BACKEND-2026-11-12.md)
- F-READ-01 / F-LAT-01：完整大范围扫描可能超预算，单次同步 flush 仍有阻塞；批处理不代表内核尖峰已消失。[测量边界](reviews/LOCAL-EMBEDDING-READ-RESULTS-2026-11-12.md#剩余事项)
- 写入超时已在注册的宿主事件中验证 8 秒与 30 秒边界、重试和迟到结果，模型延迟受控。原生桌面现场超时、R3 同质量净费用边级证据、REFERENCE 人工复判仍未完成。B 站 E1-B 等外部扩展点保持低优先级。

## 6. 投入边界

先做好小库、正确性和低成本路径；内核升级与排序、自动召回分开验收。保留四工具、人工替代确认、显式作用域。下一版在范围与验收明确后定版本；源码变更不代表 npm 已发布。

## 0.9.7 收尾

- 自动抽取保留跨批次的关联意图，目标实体延后到达时核对原事实并补边。最终仍缺目标、同名歧义或原事实已变化时记录原因。旧版已完成且缺少关联意图的记录需要手动核对。 [重启与重试](../scripts/smoke-p141.mjs)
- 大库写入在同批候选间复用按类型读取的字段，对可能匹配的事实核对来源和版本边。复核提示可查到第一万个节点以外的已有事实。 [大库专项](../scripts/smoke-p142.mjs)
- 更新面板改用桌面应用内指引，Web 保留固定版本安装命令。

Deferred entity links survive extraction batches. The writer rechecks the original fact and reports unresolved targets. Older completed windows without saved link intent require manual review. Batch writes reuse projected fields and review hints reach beyond the first 10,000 nodes. Desktop updates follow the app’s plugin workflow.

## 长任务续接和大库读写

- 「上下文 → 任务记忆变更」新增「续接任务」。模型可按需调用 `ctx_find(resume:true)`，按实体读取当前决定、上次手动基线以来的变化、替代指针和待核对依据。面板保留待核对正文，模型续接文本只携带这些项的标识和复核信息。 [入口与边界](read-api.md#跨会话续接)
- 按名称和别名查找可复用当前库的名称索引。同步词面查询只构建一次范围。快照在原生投影超限时可分批读取。文档和引用分配 ID 改用最大值，连续导入可复用上界及来源目录。
- 兼容现有库、引用和手动基线。新增缓存仅驻留内存。回退到 0.9.6 时可继续使用原有检查点功能，调用方应去掉 `resume` 并改用分步读取。四个工具均保留。
- 隔离 Web 完成重启和跨库验证。真实模型固定五题两组均答对并给出正确数字引用，续接每题少 4 次逻辑读取。 [实测、成本和限制](reviews/TASK-RESUME-2026-12-03.md)

## Task resume and large libraries

Choose **Resume task** under **Context → Task memory changes**, or request `ctx_find` with an entity and `resume:true`. A single read combines current facts, changes since the saved checkpoint and document review flags. Inspect disputed wording in the panel. Saving a checkpoint remains explicit.

Name and alias lookup reuses a per-library index. Synchronous lexical reads reuse the first scope. Snapshot workers can page through large name projections. Document imports reuse the highest allocated ID and the source catalog between writes. Existing libraries, checkpoints and citations remain compatible. When reverting to 0.9.6, remove the optional flag and use separate reads. [Results and limits](reviews/TASK-RESUME-2026-12-03.md)

## 工作区维护

- 状态、完整性和替代提案查询借用现有句柄或短暂只读检查。面板区分缺失、占用、格式、留存和搬迁状态，检查更新时分别给出 Desktop 和 Web 的操作方式。
- 设置写入在跨进程锁内重读合并。面板按顺序提交改过的字段。旧配置仍可读取。
- 升级工具新增 `relocate`、`sources`、`rebind`。移动完整项目后可预览、确认和续跑登记变更。重绑目录后，再显式导入文档修订，旧引用继续可查。使用旧版插件前需恢复其识别的路径并完成当前操作。 [操作和回退](workspace-maintenance.md)

隔离专项覆盖[只读 HTTP 检查](../scripts/smoke-p134.mjs)、[四进程配置写入](../scripts/smoke-p135.mjs)、[来源重绑](../scripts/smoke-p136.mjs)和[搬迁中断及回退](../scripts/smoke-p137.mjs)。本轮使用合成库和真实 TDB，面板使用受控渲染。2026-12-03 在隔离 DSH Web 0.2.2-rc.3 中另通过 13 次 HTTP 检查，覆盖关闭库探测、搬迁、重启、重绑后导入、受影响事实和原引用。复验命令为 `node scripts/verify-memory-evidence-live.mjs --workspace-maintenance`。

## Workspace maintenance

Diagnostics reuse a live handle or briefly open an existing library read-only. Settings writes merge under a shared lock. The update panel gives instructions for each host profile. After moving a project, preview and confirm `relocate`, list `sources`, then `rebind` each moved directory before importing revisions. Historical citations and the retained rollback group survive. Finish pending moves and restore compatible paths before downgrading. [Instructions and recovery](workspace-maintenance.md#english)

## 自动抽取与断点续写

- **修复误合并。** 同一条消息可以给同一个项目定下多项决定。抽取按具体陈述和来源识别重放，分别保留各项决定、数字、否定和引用。无法可靠判为同一事实的改写可能分别保留。已有历史节点保留原样。
- **超额续写。** 一批最多处理 6 条决定，全部类型合计最多 24 条、3,000 字符。其余候选先留在工作区，本地分批续写并重新核对来源。模型或本地规则提取的单条事实超过 240 字符时，全文进入人工核对，避免相同开头掩盖不同结论。超过 2,000 字符时可先分条记住，再不采纳原候选。
- **长消息分段。** 用户消息从宿主事件保留到待处理窗口，每次送入最多 2,400 字符的对话片段。优先按句切分，必要时让相邻片段重叠。助手和工具仍沿用摘要长度。后续片段可以增加模型请求，正常后台续跑沿用冷却时间。已完成片段按原事件内容识别。
- **失败可见。** 合法空列表表示本段没有模型候选。损坏响应保留原文供后续事件或重启重试，部分有效的候选仍可处理。运行记录的待补写列表区分本地续写、剩余对话、响应损坏和模型不可用。已经保存的有效模型候选在写入中断后可本地恢复。若进程在响应保存之前退出，仍可能需要重发该段。
- **兼容与回退。** 进度和候选随原有 `.dsh/trivium-pending.json` 保存，旧窗口可直接读取。较长的用户原文会增加待处理文件大小，人工核对记录也可保留原始来源。TDB 仍为 0.9.4。本次无需转换数据库。回退到旧插件前应先处理完待续写窗口并留存整组工作区文件，旧插件无法识别分段进度。此前已被旧版截掉的内容需要从原对话补录。

隔离专项见 [同轮事实](../scripts/smoke-p130.mjs)、[响应解析](../scripts/smoke-p131.mjs)、[预算和中断](../scripts/smoke-p132.mjs)、[宿主事件重放](../scripts/smoke-p133.mjs)。测试使用合成数据、真实 TDB 和受控模型响应。

2026-12-03 用 `node scripts/memory-eval.mjs --reps 1` 复跑 26 个冻结场景。预期事实写入 9/9，旧事实保留 6/6，3 个工具回显均被拦住，1 条缺来源候选进入复核。可回答题的首位检索和记忆包均命中 12/12，禁用证据命中和预算超限均为 0。真实模型回答质量和长对话 token 成本仍待实测。

## Automatic extraction and recovery

- Separate decisions from one message retain their own evidence. Exact retries reuse the recorded fact. Ambiguous paraphrases may remain separate. Existing history is preserved.
- Overflow resumes in local batches with source checks. Candidates longer than 240 characters go to review with their full text. Split entries over 2,000 characters before dismissing the original.
- Long user messages are processed in segments of up to 2,400 transcript characters. Additional segments can require additional model calls. A malformed response leaves the segment pending. Saved candidates can resume locally after a failed write. A crash before the response is saved can require another request.
- The existing pending file accepts older windows and now stores progress. Longer source text can increase pending and review storage. TDB stays at 0.9.4. Before downgrading, finish outstanding batches and retain the full workspace file group. Older plugins cannot resume the new checkpoints.
