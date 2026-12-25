# dsh-trivium 1.0.0 发布说明

[English](release-1.0.0.en.md)

`dsh-trivium@1.0.0` 是首个 1.0 稳定版，继续固定最新稳定内核 `triviumdb@0.9.5`（格式 15）。从 `0.9.8` 升级无需更改 `.tdb` 存储格式；从 `0.9.7` 或更早版本升级请按包内 [TDB 0.9.5 升级与回退](tdb-0.9.5-upgrade.md) 流程留存并检查旧库。

本版通过 132 项离线回归、文档链接与版本门禁、打包产物审计以及独立干净消费目录验证（本机 Windows / Node 24 与真实 DSH peer 依赖）。真实模型盲测 v2 已随源码提供，未在本版离线发布流程中计入付费模型实测结果。

## 新增

- **记忆库手动新增能力**：新增受工作区写锁、敏感值卫生守卫与变更日志保护的 `POST /api/dsh-trivium/nodes` 接口，以及「记忆库」页内联「+ 新增记忆」表单（支持 `preference` / `decision` / `entity` / `experience`、实体别名与决策期限）。
- **批量待复核与 Git JSONL 冲突处置**：新增 `POST /api/dsh-trivium/pending/review-batch`（支持同窗口批量「确认记住」或「不采纳」，保留逐条 ETag、工作区锁与审计回执）、`GET /api/dsh-trivium/sidecar/conflict` 与 `POST /api/dsh-trivium/sidecar/adopt`（基于 `expectedFileHash` 做 CAS 校验），并在升级/搬迁告警中内嵌按当前路径生成的维护命令向导与一键复制按钮。
- **1.0 稳定只读导出与宿主发现底座**：新增零 `@deepseek-ai/*` 运行时依赖的子路径导出 `dsh-trivium/read`（`READ_CONTRACT_VERSION = 1`）与运行态宿主发现模块 `lib/host-discovery.js`（写入设置文件同级 `trivium-hosts/`，不触碰工作区 `.dsh/` 文件组），为后续 1.1.0 单包 MCP 演进奠定契约。
- **多会话盲测评测套件 v2**：新增独立冻结题集与离线验证入口 `scripts/memory-eval-agent-v2.mjs`（覆盖 3 会话、主动 `ctx_remember`、compaction 边界、超时重试、双跳替代链与文档复核结案，并统计 Prompt Cache 命中率）。

## 修复与改进

- **1.0 前端 UI 全面升级**：引入组件级 Scoped CSS 与统一深浅主题令牌（补齐 `:hover` / `:focus-visible` 焦点环、卡片阴影、柔和告警横幅、统一弹窗背景）；新增顶部 KPI 状态概览栏（库健康灯、节点数、地图预算条、自动注入状态及待复核/提案直达提醒）与可见 `Ctrl+K` 快捷跳转按钮；记忆库新增类型快筛胶囊、彩色类型与状态徽章、选中高亮、一键复制 `#ID` 与关联邻接节点可点击跳转；轻量芯片面板同步接入深浅主题。
- **续接待复核分层与短地图导航提示**：`ctx_find(resume:true)` 面向模型将待复核行排在已确认事实之后并显式标记 `unverified: true`，收紧头提示以消除待复核题误答空值；开场短地图在存在同名实体、任务检查点或隐藏待复核项时补充紧凑导航提示（`#id`、`#id[resume]`、`review=N`），普通工作区零额外 token。
- **架构模块化**：将前端 `lib/client.js` 拆分为 `src/client/*.js`（10 个源码模块）并由确定性构建脚本组装为单一宿主 bundle；将 `lib/extract.js` 拆分为 5 个无环 ES 模块，保持全部原有导出兼容。

## 精简与移除

- **随包 CLI 从 6 个精简为 3 个**：移除实验性/过渡期命令 `dsh-trivium-pelorus`、`dsh-trivium-prefs`（及 `lib/consumer-preferences.js`）与 `dsh-trivium-clear-until`；保留 `dsh-trivium-check`、`dsh-trivium-query` 与 `dsh-trivium-upgrade`。
- **移除未上线原型与旧路由**：移除未常驻启用的目录继承原型 `lib/inherit.js`（`inherit` / `parent` 统一返回 `SCOPE_NOT_IMPLEMENTED`）、已被语料证伪的 `identityMerge` 相似度自动合并开关（旧配置中的 `identityMerge: true` 自动忽略），以及已被统一外部导入取代的旧端点 `/api/dsh-trivium/workbuddy` 与 `/api/dsh-trivium/import-workbuddy`。
- **退场会话层情节画布，保留轻量芯片白名单**：移除 `lib/episode.js`、`/api/dsh-trivium/map*`、`/api/dsh-trivium/episodes/:id`、`sessionLayerEnabled` 及原 SVG 情节画布；标题栏保留轻量芯片白名单（`05-chips-view.js`）。
- **折叠高级查询并收敛自动注入策略**：将「上下文」页的 TQL / 具名查询 / 快照卡片折叠进底部「高级查询与快照」区（后端只读接口与 CLI 均保持不变）；自动注入模式从三选一收敛为「关闭（默认）/ 自动」二选一，移除 `anchor` / `anchorRecall`。

## 兼容、升级与回退

- **无缝数据兼容**：`1.0.0` 与 `0.9.8` 使用同一内核 `triviumdb@0.9.5`（格式 15）。旧 `.tdb` 中的历史 `episode` 节点不会被删除，且继续默认隔离在 `ctx_find`、短地图、芯片与 JSONL 旁路之外；旧设置文件中的 `recallMode: "anchor"` / `anchorRecall: true` 会自动降级为 `off`，`identityMerge: true` 与 `sessionLayerEnabled` 会被静默忽略。
- **新工作区安装**：运行 `dsh plugin --profile web add dsh-trivium@1.0.0 --ignore-scripts` 后重启宿主。
- **已有工作区升级**：退出所有使用该工作区的宿主与 Worker，完整备份 `.dsh` 与设置文件；若从 `0.9.7` 或更早版本升级，先按 [升级与回退](tdb-0.9.5-upgrade.md) 执行 `status` / `check` / `prepare`，再在原 profile 原位替换（跳过卸载）。若已在 `0.9.8`（同为 TDB 0.9.5），做好备份后即可原位替换。
- **回退**：如需从 `1.0.0` 退回 `0.9.8`，停止宿主后恢复升级前保存的完整 `.dsh` 与设置副本并换回 `dsh-trivium@0.9.8`；如需从格式 15 回退到 `0.9.7`（TDB 0.9.4），请使用包内 `dsh-trivium-upgrade rollback` 流程。

## 发布回执

npm 于 `2026-12-25T08:16:51.027Z` 将 `1.0.0` 发布到 `latest`。本地标签 `v1.0.0` 指向已验收源码提交 `e54826f5eed8ac8898ed611cf62ef60e1ad234ce`。

已验成品与 npm 下载包逐字节一致。成品共 83 个文件，压缩后 434,136 字节。包内 README 保留封包时的候选说明，仓库 README 已同步正式版状态。

| 校验项 | 校验值 |
|---|---|
| SHA-256 | `dd949f20261938fa8bf83b608d8f36291d972823b05f21cb70624d8b24b64e1a` |
| SHA-1 | `70d80a1107a80d35246af195269b2f99b9867f03` |
| npm integrity | `sha512-2PRBTjDpws9Afi9ofcm1F/LvGmnccDOSJfDu+m7kMkdPqhhEFQgmboF1V6fYIUzPdg/3BQKC1Y+mdz4HCgvt9w==` |

[npm](https://www.npmjs.com/package/dsh-trivium/v/1.0.0) · [结构化回执](reviews/NPM-RELEASE-1.0.0-2026-12-25.json)
