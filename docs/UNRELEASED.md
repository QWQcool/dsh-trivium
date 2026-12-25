# 开发中改动（1.0.0 收口候选）

当前已发布 npm 正式版仍为 `0.9.8`（[中文说明](release-0.9.8.md) · [English](release-0.9.8.en.md)）。以下改动已合入主线，用于 1.0.0 稳定收口与 1.1.0 本地记忆中枢（单包演进）底座定型，尚未发布到 npm。

## 模型侧与盲测基线

- **续接待复核行显式分层**：`ctx_find(resume:true)` 面向模型的输出把待复核行排在已确认事实之后并显式标记 `unverified: true`，收紧头提示，消除 0.9.8 中待复核题返回 `status: "answered"` 与空值的问题。 [p150](../scripts/smoke-p150.mjs)
- **开场短地图导航提示**：仅在存在同名实体、已保存任务检查点或隐藏待复核项时输出紧凑提示（`#id`、`#id[resume]`、`review=N`），普通工作区零额外 token，检查点变更同步刷新派生缓存。
- **盲测多会话评测套件 v2**：新增独立冻结题集 [agent-continuity-v2.json](../scripts/fixtures/agent-continuity-v2.json) 与 [memory-eval-agent-v2.mjs](../scripts/memory-eval-agent-v2.mjs)，覆盖 3 会话、主动 `ctx_remember`、宿主 compaction 边界、抽取超时重试、双跳 `supersedes` 链与文档复核结案重开，并同时统计 Prompt Cache 命中率与 `answeredWithNullBug`。

## 面板减负与维护体验

- **批量待复核**：新增 `POST /api/dsh-trivium/pending/review-batch`，支持对同一来源窗口批量「确认记住」或「不采纳」（沿用逐条 ETag、工作区锁、超长拦截与审计回执），并在运行记录页展示待核对计数与批量操作条。 [p151](../scripts/smoke-p151.mjs)
- **Git JSONL 冲突预览与采纳**：新增 `GET /api/dsh-trivium/sidecar/conflict` 与 `POST /api/dsh-trivium/sidecar/adopt`（按预览 `expectedFileHash` 做 CAS 校验），冲突告警条直接提供「查看冲突差异 / 保留本地并覆盖文件 / 采纳外部文件覆盖本地」。
- **维护命令向导**：升级或搬迁告警中内嵌按当前工作区路径与版本生成的精确命令折叠面板和一键复制按钮。
- **1.0 前端 UI 升级与记忆库手动新增**：新增受工作区锁与敏感值卫生守卫保护的 `POST /api/dsh-trivium/nodes` 接口与「记忆库」页内联「+ 新增记忆」表单；补齐顶部 KPI 状态概览栏（健康灯、地图预算条、自动注入状态、待复核/待确认提案直达按钮）与可见 `Ctrl+K` 快捷跳转按钮；引入 Scoped CSS、深浅主题统一弹窗、彩色类型与状态徽章、类型快筛胶囊、节点邻接关系可点击跳转、一键复制 `#ID`，以及深浅主题同步的轻量芯片面板。 [p153](../scripts/smoke-p153.mjs)

## 架构清债与 1.0 契约底座

- **前端模块化**：将原 8,402 行单文件 `lib/client.js` 拆为 11 个 `src/client/*.js` 模块，并通过零外部依赖的确定性脚本 [build-client.mjs](../scripts/build-client.mjs) 组装输出单一 `lib/client.js`（`npm run build:client` / `npm run check:client`），完整保持宿主 `window.__ModuleLoader__.load` 契约。
- **抽取管线模块化**：将 `lib/extract.js` 拆分为 `extract-shared.js`、`extract-pending.js`、`extract-supersede.js`、`extract-rules.js` 与核心编排 `extract.js` 五个无环 ES 模块，保持全部原有导出兼容。
- **1.0 只读导出与宿主发现钩子**：新增稳定子路径导出 `dsh-trivium/read`（[read-public.js](../lib/read-public.js)，零 `@deepseek-ai/*` 运行时依赖）与运行态宿主发现模块 [host-discovery.js](../lib/host-discovery.js)（落在设置文件同级 `trivium-hosts/`，不触碰工作区 `.dsh/` 文件组），为 1.1.0 单包 `dsh-trivium-mcp` 自动规避单写者锁奠定契约。 [p152](../scripts/smoke-p152.mjs)

## 1.0 精简与移除（减负收口）

- **A. 随包 CLI 从 6 个精简为 3 个**：移除实验性/过渡期 CLI `dsh-trivium-pelorus`（`scripts/pelorus-experiment.mjs`）、`dsh-trivium-prefs`（`scripts/prefs-export.mjs` 与 `lib/consumer-preferences.js`）及 `dsh-trivium-clear-until`（`scripts/clear-expired-until.mjs`）。仅保留 3 个核心运维命令：`dsh-trivium-check`、`dsh-trivium-query`、`dsh-trivium-upgrade`。
- **B. 移除未上线原型与重复旧入口**：删除从未常驻启用的目录继承原型 `lib/inherit.js`（`inherit` / `parent` 作用域统一返回 `SCOPE_NOT_IMPLEMENTED`）、已被事实语料证伪的 `identityMerge` 相似度自动合并开关（旧配置中的 `identityMerge: true` 自动忽略），以及已被统一外部导入取代的旧 HTTP 端点 `/api/dsh-trivium/workbuddy` 与 `/api/dsh-trivium/import-workbuddy`。
- **C. 退场会话层情节画布，保留轻量芯片白名单**：移除 `lib/episode.js`、`/api/dsh-trivium/map*`、`/api/dsh-trivium/episodes/:id`、`sessionLayerEnabled` 开关及原 1,700+ 行 SVG 缩放画布（`05-session-map.js`），以轻量芯片面板（`05-chips-view.js`）承接标题栏「芯片」白名单。旧 `.tdb` 库中已存在的历史 `episode` 节点继续安全隔离，不破坏开库且不进入默认召回或短地图。
- **D. 折叠上下文页的高级查询区**：将面向排查的 TQL / 具名查询 / 快照卡片折叠进上下文页底部的 `<details data-advanced-queries="true">`（「高级查询与快照」），保持后端只读接口与命令行工具全部不变。
- **E. 自动注入策略收敛为二选一**：移除第三种「命名实体锚点」注入模式（`anchor` / `anchorRecall`、`namedRecallHits`），设置页收敛为「关闭（默认）/ 自动」二选一；旧配置中的 `recallMode: "anchor"` 或 `anchorRecall: true` 在读/写时优雅降级为 `off`。 [p5](../scripts/smoke-p5.mjs) · [p151](../scripts/smoke-p151.mjs)

[当前状态](CURRENT-STATE.md) · [后续开发](ROADMAP.md) · [读与维护接口](read-api.md) · [截至 0.9.7 的开发记录](HISTORY-through-0.9.7.md)
