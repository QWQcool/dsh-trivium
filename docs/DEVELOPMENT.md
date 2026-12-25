# 开发与验证

更新于 2026-12-10。功能状态和最近验证见 [CURRENT-STATE](CURRENT-STATE.md)，下一步见 [ROADMAP](ROADMAP.md)。

## 1.0 收口专项入口

- 前端面板源码位于 `src/client/*.js`。修改后运行 `npm run build:client` 组装 `lib/client.js`，用 `npm run check:client` 验证同步。
- `node scripts/memory-eval-agent-v2.mjs` 离线验证 3 会话盲测夹具（主动写入、compaction、超时重试、双跳替代与文档复核结案）；真实模型对照传 `--paid --out 新文件.json [--model deepseek-flash] [--reps 1]`。
- 新增 1.0 收口回归：`npm test -- p150`（续接待复核分层、短地图导航提示与盲测 v2）、`npm test -- p151`（批量复核、Git JSONL 冲突预览与 CAS 采纳、维护向导）、`npm test -- p152`（`dsh-trivium/read` 公共导出与运行态宿主发现）、`npm test -- p153`（手动新增记忆 `POST /nodes`、状态 KPI 计数与 1.0 升级 UI 交互）。

## 0.9.8 专项入口

`node scripts/memory-eval-agent.mjs` 离线检查三组夹具。使用真实模型时显式传 `--paid --out 新文件.json`，在环境中配置官方 API。结果包含合成会话和用量。 [方法与结果](reviews/AGENT-0.9.8.md)

图交换的校验与编号映射集中在 `lib/graph-transfer.js`。预览与写入共用同一计划。文档按内核格式 15 的 v2 结构随原图事务恢复，升级内核时须复验导入后检索、修订、原引用和重复导入。 [专项](../scripts/smoke-p148.mjs)

## 环境与命令

Node 满足 `^22.19.0 || >=24`。源码运行依赖固定 TDB 0.9.5。开发依赖中的 0.9.0、0.9.1 别名用于旧版迁移回归，dsh-llm 和 dsh-tools 固定为 0.2.2-rc.1。依赖从 registry 安装，干净安装会解析 Cordis 等 peer 依赖。格式 15 留存与回退可单独运行 `node scripts/smoke-p120.mjs`。工作区维护专项为 p134 至 p137，可分别用 `npm test -- p134` 等命令运行。 [内核升级](tdb-0.9.5-upgrade.md) · [工作区搬迁](workspace-maintenance.md)

```sh
npm ci
npm test
npm run test:list
npm test -- p93
npm test -- p99
npm test -- p100
npm test -- p101
npm test -- retrieval
npm run test:docs
```

筛选保持子串语义：`p8` 匹配 p8、p84 等，`p93` 只匹配该组；主题名匹配所属集合。`--list` 只列出匹配项。

真实宿主验收另用对应版本 DSH 和独立 `DSH_HOME`。新源码默认将插件设置保存在该目录内。验收 npm 0.9.0 等旧构建时，仍需设置独立的 `DSH_TRIVIUM_SETTINGS`。`node scripts/link-dsh.mjs` 会修改所选 profile、联入源码并对齐宿主 peer 模块，只在准备联调时运行。

桌面 0.2.2-rc.3 随附的 CLI 可启动只绑定回环地址的 Web 宿主。使用 `dsh web --patch <隔离配置> --host 127.0.0.1 --port 0 --no-open`，在补丁中把 `workspace-controller` 的 `documentsDirectory` 指向临时目录。宿主首启可能在系统文档目录建立默认工作区，仅指定 `DSH_HOME` 无法覆盖这个路径。验收前核对已登记的工作区都指向合成数据，再用无界面浏览器操作面板。

用 `npm test -- p141` 检查跨批实体关联恢复，用 `npm test -- p142` 检查大库写入和复核提示。Windows 上的 `verify-memory-evidence-live.mjs` 支持用 `--tarball` 在隔离 Web 安装成品，用 `--roundtrip` 在同一临时工作区往返替换两版插件。宿主路径可通过 `DSH_ACCEPTANCE_APP` 指定。 [命令和验证范围](reviews/RELEASE-CANDIDATE-0.9.7-2026-12-03.md)

## 回归组织

`run-all.mjs` 发现数字 smoke 和主题集合。每个逻辑用例仍在独立子进程中运行，使用独立临时 DSH_HOME 和设置；合并不共享原生句柄、模块状态或测试数据。保留历史 p 编号筛选。

| 集合 | 历史用例 | 覆盖 |
|---|---|---|
| smoke-retrieval | p30/34/35/37/104 | 精确名、廉价门控、业务路径、注入覆盖、记忆包完整事实预算/C4/快照 |
| smoke-extraction | p43/45/46/49/50/66/100/103 | 指令里的事实、推理降级、敏感值、日期、来源、空回答、记忆回显与无来源候选的持久复核和宿主重放 |
| smoke-revisions | p31/48/64/67/69 | 版本链、提案、历史正文、重复事件、拒绝保护 |
| smoke-audit-locks | p53/54/55/56 | 审计、工作区锁、双进程和真实 HTTP |
| smoke-evaluation | p33/39 | 评分、实验隔离、请求前费用预留 |
| smoke-memory-quality | p105/106 | 同轮规则去冗余、来源核对事务/HTTP、幂等/错库/落盘保护、真实模型评分与有界评测桥接（模型替身，不使用账号） |
| smoke-next-memory | p107–116 | 中英检索、候选历史、缓存、持久交接、真实 TDB 片段及 HTTP、按需工具变化、来源归因、数据可靠性、名称和快照定位、跨 Worker 去重和中央复核。零付费调用 |
| smoke-kernel | p99 | 用真实 0.9.0 创建合成库，核对 0.9.1 打开、写入、重开前后的节点、向量和边 |
| 其余 smoke-pN / p2-cases | 原编号 | 较大的端到端、UI、宿主、查询和发布契约 |

自调用 worker、路径敏感用例和冻结 UI 测试本轮保留原文件。以后按职责合并，不为每次修复新建脚本，也不为文件数把所有测试塞进一个模块。

## 实验与维护

| 目的 | 入口 |
|---|---|
| 回归与文档 | `npm test -- <selector>`、`npm run test:docs` |
| 成品干净消费 | `node scripts/verify-package.mjs <installed-directory>` |
| 本地向量、范围检索、缓存重放 | `verify-local-embedding.mjs`，参数见[结果](reviews/LOCAL-EMBEDDING-READ-RESULTS-2026-11-12.md) |
| 记忆离线基线（零模型调用） | `node scripts/memory-eval.mjs --out FILE --reps N`（`--split dev` 或 `--split holdout` 可只跑一组），夹具 `scripts/fixtures/memory-eval-v1.json`，见[基线](reviews/MEMORY-EVAL-BASELINE-2026-11-16.md) |
| 真实模型对照 / 捕获响应离线回放 | `node scripts/memory-eval-live.mjs --help`；付费入口须显式提供本地宿主桥接及一次性 token，见[方法与失败运行](reviews/MEMORY-QUALITY-2026-11-17.md) |
| 多轮记忆对照 | `node scripts/memory-eval-tasks.mjs --plan-only --out NEW.json` 先离线核对证据。实跑使用同一回环桥接，见[固定题集和真实结果](reviews/MEMORY-MULTITURN-2026-11-19.md) |
| 跨语言追问配对 | `node scripts/memory-eval-tasks.mjs --followup-contexts WEB_CAPTURE.json --bridge LOCAL_URL --token-file LOCAL_FILE --out NEW.json`。基于隔离 Web 捕获的实际证据，有上限地对照别名说明，见[题集与验收](reviews/FOLLOWUP-DOCUMENT-REVIEW-2026-11-19.md) |
| 全量包严格引用复验 | 跨语言追问命令追加 `--followup-full-pack`，捕获只需 `pack` 通道。带别名的全量包按原题集连续跑三轮，字符串引用 ID 继续判错。 [复验记录](reviews/FOLLOWUP-DOCUMENT-REVIEW-2026-11-19.md#全量包数字引用复验) |
| TQL 负载、写延迟 | `bench-live-tql.mjs`，见[方法](reviews/WRITE-LATENCY-RESULTS-2026-11-12.md) |
| 原始证据完整性 | `node scripts/verify-evidence.mjs` |
| Router / 并发 | `bench-router-queue.mjs`、`bench-lock-contention.mjs` |
| 随包维护 CLI | check-integrity、query-snapshot、upgrade-kernel |

bench-c3/c4/d1、成本归一和评分工具仍被实验回归调用，继续保留。旧实验结论按 [HISTORY](HISTORY.md) 理解。先核对离线/联网参数，不批量运行带 `--run` 的历史实验。

记忆评测须在独立进程运行，`--out` 选择不存在的新文件；`--reps` 为 1–20 整数。v2 同时记录源码/依赖哈希、冻结夹具哈希、待核对候选、同 ID 正文不符与记忆包预算违规。离线入口替换 `fetch` 拒绝意外 provider 请求，结束时恢复环境；token/账单和最终回答仍为未测。来源检查与只读记忆包的结果见 [2026-11-17 记录](reviews/MEMORY-EVAL-2026-11-17.md)。

只做真实回答对照时，先以 `--answers-only --plan-only` 核对送入的上下文，再在仅有评测适配器的宿主中用 `--answers-only` 跑固定的 16 个请求。[命令、结果和判据](reviews/NEXT-DELIVERY-2026-11-18.md#真实模型配对对照)。

## 文档维护

- 用户操作在双语 README；源码契约在 PLAN/read-api；状态在 CURRENT-STATE；任务在 ROADMAP；发布动作在[检查清单](release-checklist.md)。
- 完成工作更新已有状态和结果入口；有独立测量/复现才新增报告，不再复制提示词、回交模板和“下一轮”清单。
- 旧阶段资料已合并到 HISTORY，通过固定提交链接查原文。保留报告更新状态提示和链接，原日期、失败结果、发布回执和原始 JSON 不改成今天的结果。
- 文档校验检查 Markdown 本地链接目标，不验证外链可用性及全部标题锚点。外部能力判断记录来源、版本和核对日期。

## 发布

开发中功能统一维护 [UNRELEASED](UNRELEASED.md)，发版时按新增、改进、删除、兼容与数据影响整理为双语说明。当前五项按用户要求全部实现后集中运行测试，不在逐项实现之间反复跑回归；失败修正只重跑相关项，必要时再确认最终全量结果。

发布须有单独明确授权，按 [release-checklist](release-checklist.md)冻结范围、同步版本、回归、审查最终 tarball、标准干净安装和隔离宿主验收，再发布同一产物。历史交接稿不构成今天的发布任务。

格式变更单独验收。成品消费验证用实际宿主 peer 依赖，已有发布 tag 保留原指向。本地候选和 npm 已发布版本分别记录。 [发布检查清单](release-checklist.md)
