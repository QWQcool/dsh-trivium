# dsh-trivium — DeepSeek Harness 进程内图记忆

<p align="center">
  <img width="820" alt="dsh-trivium 封面" src="docs/cover.png">
</p>

基于 **TriviumDB** 的 DeepSeek Harness 进程内图记忆插件。每个工作区一个 `.dsh/trivium.tdb`，不另起服务、默认安静少注入、人类全程可查可改。

> **新工作区快速安装**：`dsh plugin --profile web add dsh-trivium@1.0.0 --ignore-scripts` → 重启 **dsh web** → 打开工作区（设置页立即可见「Trivium 记忆」；标题栏「芯片」白名单默认关闭，按需开启）。
>
> **升级已有库？** 请先停止所有宿主、完整备份 `.dsh` 与设置文件，并按升级指南核验。 [1.0.0 与 TDB 0.9.5](docs/tdb-0.9.5-upgrade.md) · [0.9.7 与 TDB 0.9.4](https://github.com/QWQcool/dsh-trivium/blob/main/docs/release-tdb-0.9.4-candidate.md)

[**English**](README.md) | [中文版](README.zh-CN.md)

当前 npm 发布版是 **1.0.0**。内核稳守最新稳定版 `triviumdb@0.9.5`（格式 15），交付全面升级的 1.0 前端 UI 与记忆库内联「+ 新增记忆」、批量待复核、Git JSONL 冲突预览与采纳、续接待复核显式分层、零 DSH 依赖的 `dsh-trivium/read` 公开只读导出，并完成全面瘦身（3 个核心 CLI、2 选 1 注入模式、轻量芯片白名单）。 [发布说明、升级与回退](docs/release-1.0.0.md)

---

## 为什么选择 dsh-trivium

Trivium 是**图记忆内核**，不是日记、日历或聊天伴侣。它按结构化的**节点与关系边**沉淀项目事实，默认极少注入上下文，并把纠错、版本替代与冲突裁决的最终控制权交给人类。

- **默认安静，始终只有四个工具** — 新会话仅在首次被接纳的人类输入步骤注入一张紧凑开场短地图（≤400 估算 token）。模型按需调用 `ctx_find`、`ctx_read`、`ctx_remember`、`ctx_link` 展开细节；不增加第五个工具，不另起后台进程，默认不在标题栏多加标签。
- **全面升级的 1.0 面板** — 组件级 Scoped CSS 与统一深浅主题体系、顶部实时 KPI 状态概览栏（健康灯、节点数、地图预算条、自动注入徽章、可直达运行的待核对/提案提醒）、标题栏可见 **Ctrl/Cmd+K** 快捷跳转、内联 **+ 新增记忆**、类型快筛胶囊、彩色类型/状态徽章以及**关联邻接节点可点击直达跳转**。
- **可核验、可回滚的可靠性** — 来源核验抽取与批量待复核、受工作区锁与双端 ETag 保护的线性决策替代链（`supersedes`）、支持逐条结案的文档依据引用，以及拒绝乱码与规则可识别疑似凭据的写入卫生闸门。
- **团队协作与外部集成就绪** — 可选 `.dsh/trivium.jsonl` Git 旁路（两端冲突支持差异预览与保留本地/采纳外部文件）、实时只读 TQL 与独立快照、3 个精简运维 CLI，以及稳定子路径导出 `dsh-trivium/read`。

---

## 安装

先安装 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 并初始化所用 profile。Node 需满足 `^22.19.0 || >=24`，`dsh-trivium@1.0.0` 固定稳定内核 `triviumdb@0.9.5`。 [宿主验收范围与文档入口](docs/README.md)

```sh
dsh plugin --profile web add dsh-trivium@1.0.0 --ignore-scripts
```

重启 **dsh web** 后生效。记忆文件保存在各自工作区下：

```text
<workspace>/.dsh/trivium.tdb      # 本地二进制库（建议 gitignore）
<workspace>/.dsh/trivium.jsonl    # 可选 Git 交换快照（仅业务事实与关系）
```

启用 Git 旁路时可提交 `trivium.jsonl`，二进制库与本地运行态文件请加入 `.gitignore`：

```gitignore
.dsh/trivium.tdb
.dsh/trivium.tdb*
.dsh/trivium-kernel
.dsh/trivium-pending.json
.dsh/trivium-pending-reviews.json
.dsh/trivium-handoff.json
.dsh/trivium.task-checkpoints.json
.dsh-trivium-upgrade/
.dsh/trivium-changes.jsonl*
```

> 若通过 [Dsh_BatStart](https://github.com/QWQcool/Dsh_BatStart) 启动 DSH，插件会自动安装，无需重复执行上述命令。

### AI 时代快速安装

直接把下面这段复制给你的助手即可：

```text
请在 DeepSeek Harness 上执行：dsh plugin --profile web add dsh-trivium@1.0.0 --ignore-scripts
然后重启 dsh web。设置页会出现「Trivium 记忆」。标题栏标签叫「芯片」，默认关；如需使用，在设置「Trivium 记忆 → 设置」里打开「芯片（记忆白名单）」即可，拨一下立即保存，不必二次重启。
```

### 源码本地开发与联调

```sh
npm ci
npm run build:client   # 从 src/client/*.js 组装单一 lib/client.js
node scripts/link-dsh.mjs
npm test               # 在独立临时子进程中运行全部 132 项离线回归
```

`npm test` 无需 DSH 宿主，也不会触碰真实的 `~/.dsh/trivium.json`。支持按编号或主题筛选：`npm test -- p153` 或 `npm test -- retrieval`，详见 [DEVELOPMENT.md](docs/DEVELOPMENT.md)。

---

## 更新与回退

`1.0.0` 与 `0.9.8` 均固定 **TriviumDB 0.9.5（格式 15）**。从 `0.9.8` 升级无需更改数据库格式（备份后即可原位替换）；从 `0.9.7`（TDB 0.9.4）或更早版本升级请按 [TDB 0.9.5 升级与回退](docs/tdb-0.9.5-upgrade.md) 执行。

1. 停止所有访问目标工作区的宿主（含桌面托盘与 Worker），将完整 `.dsh` 目录、已有 `.dsh-trivium-upgrade` 目录及对应设置文件一并备份到工作区之外。
2. 若从 `0.9.7` 或更早版本升级，沿用宿主设置运行 `1.0.0` 升级工具核验：
   ```sh
   npm exec --yes --package=dsh-trivium@1.0.0 -- dsh-trivium-upgrade status "D:/projects/Atlas"
   npm exec --yes --package=dsh-trivium@1.0.0 -- dsh-trivium-upgrade check "D:/projects/Atlas"
   ```
   格式 15 按提示执行 `prepare`，更早格式按[旧格式迁移](docs/kernel-upgrade.md)处理。
3. 在原 profile **直接原位替换**（跳过卸载，因旧版 `0.8.9` 卸载钩子可能删除记忆）：
   - **Web**：`dsh plugin --profile web add dsh-trivium@1.0.0 --ignore-scripts`
   - **Desktop**：在桌面端「插件」页更新至 `1.0.0`；若用命令行替换，请完全退出桌面端后在 `~/.dsh/profiles/desktop` 中用应用自带 pnpm 执行 `pnpm add dsh-trivium@1.0.0 --save-exact --ignore-scripts`。
4. 重启宿主并核对版本号与原工作区记忆。

**1.0.0 历史配置与数据兼容**：
- 旧 `.tdb` 中遗留的历史 `episode` 节点不会被删除，且继续默认隔离在 `ctx_find`、开场短地图、芯片与 Git JSONL 旁路之外。
- 旧设置中的 `recallMode: "anchor"` / `anchorRecall: true` 会自动降级为 `off`；`identityMerge` 与 `sessionLayerEnabled` 会被静默忽略。

### 卸载

> **0.9.2 起卸载默认保留全部记忆数据。** 若仍在 `0.8.9`，请先原位替换为新版再卸载。

```sh
dsh plugin --profile web remove dsh-trivium
```

重启 **dsh web** 后设置页与四个工具均会移除，而 `.dsh/trivium.*` 与设置文件会保留供日后重装复用；如需彻底清空请人工确认后删除对应文件。仅停用不卸载可在 `cordis.patch.yml` 中配置：

```yaml
- id: dsh-trivium
  disabled: true
```

---

## 权限与数据

插件运行在 DSH 进程内部，不另开独立端口或常驻守护服务。

| 位置 / 能力 | 访问方式 | 说明 |
|---|---|---|
| `<workspace>/.dsh/trivium.tdb*` | 读写 | TriviumDB 二进制文件组（单工作区单写者，不可多 Node 进程并发直开）。 |
| `<workspace>/.dsh/trivium.jsonl` | 按需读写（默认关） | Git 交换旁路，仅含业务节点与关系边，不含向量、历史情节与本机来源。 |
| 当前设置文件 | 读写 | 路径依次为 `DSH_TRIVIUM_SETTINGS`、`$DSH_HOME/trivium.json`、`~/.dsh/trivium.json`，保存开关、芯片钉选与可选 embedding API key。 |
| `<settingsDir>/trivium-hosts/` | 读写 | 回环宿主运行态发现文件（落在工作区 `.dsh/` 之外，不干扰升级整组摘要校验）。 |
| `.dsh/trivium-pending*.json`、`trivium-changes.jsonl`、`trivium.task-checkpoints.json`、`trivium-handoff.json` | 读写 | 待重试抽取窗口、复核回执、有界变更日志、任务基线与本机多 Worker 交接队列。 |
| 模型抽取 | 默认开启 | 宿主模型服务可用时通过 DSH 发送限长对话片段给当前会话模型（可能产生联网与费用）；无模型服务时退回本地规则抽取。 |
| 远程 embedding | 默认关闭 | 显式开启并填写 OpenAI 兼容 URL 后才调用；官方 DeepSeek 对话接口不含 embeddings，不开也能用关键词 + 图检索。 |
| 检查更新 | 手动触发 | 仅查询 npm registry 元数据，不上传对话或工作区内容。 |

> 在设置页关闭「抽取」和「Embedding」即可完全停止插件主动发起的模型与向量请求。

---

## 核心能力

### 1. 跨会话图记忆与四个工具

节点分为 `entity`（实体）、`preference`（偏好）、`decision`（决策）、`experience`（经验）；业务边为 `about`、`decided`、`broke`、`fixed`。

| 工具 | 作用 |
|---|---|
| `ctx_find` | 关键词 / 可选向量 / 图关系检索，返回 L0 摘要与路径（入边写成 `<-label-id`）。支持 `entity_name` / `entity_id`、紧凑任务记忆包、变化游标、`include_stale`，以及 `resume: true`（待复核行排在已确认事实之后并显式标 `unverified: true`）。 |
| `ctx_read` | 按整数 ID 读取节点全文、元数据与入边。 |
| `ctx_remember` | 手动写入事实；可用独立 `until` 字段声明有效期（`YYYY-MM-DD`、`Friday` / `周五`、`周末`、`下周`），绝不从正文日期盲猜过期时间。 |
| `ctx_link` | 在两个节点间建立有向业务边。 |

**开场短地图与单轮预算**：
- 开场短地图（≤400 估算 token）附在首次被接纳的人类输入步骤。`1.0.0` 在存在同名实体、任务检查点或隐藏待复核项时补充紧凑导航提示（`#id`、`#id[resume]`、`review=N`），普通工作区零额外 token。
- 开启芯片或 `autoRecall` 时，已送达事实更正、勾选芯片和召回共用同一单轮预算（默认 **300** 估算 token，可设 **0–2000**；设为 `0` 暂停这三类注入而不影响开场短地图）。预算均为输出长度估算，不代表真实账单上限。

### 2. 全面升级的 1.0 设置面板（`设置 → Trivium 记忆`）

在一个宿主入口内按四页清晰组织，顶部配实时 **KPI 状态概览栏**（健康灯、节点数、地图预算条、自动注入状态、可一键跳转「运行记录」的待复核/提案提醒）及可见 **Ctrl/Cmd+K** 快捷跳转按钮：

| 页面 | 覆盖能力 |
|---|---|
| **记忆库**（默认） | 全文搜索、**类型快筛胶囊**、过期/已替代独立筛选、内联 **+ 新增记忆**（`POST /api/dsh-trivium/nodes`）、彩色类型与状态徽章、响应式详情编辑（`<720` 行内 / `720–999` 弹窗 / `≥1000 px` 右侧并列）、一键 **复制 `#ID`**、**关联邻接节点可点击跳转**、同类型合并、归档、删除与决策替代（`替代…`）。 |
| **上下文** | **任务记忆变更与续接**、**实体范围检索**（词面与可选语义双通道独立展示 + 显式记忆包）、**文档依据与确切修订原文检索**、**本轮实际送达账本**、**只读召回试算**，以及底部折叠的**高级查询与快照（TQL）**。 |
| **运行记录** | **待确认替代提案**（带 ETag 校验的人工确认/拒绝）、**运行诊断**（上次抽取、卡住/自愈、上次地图注入，未观测一律显示「没有记录」）、**待补写队列与批量来源复核**（补充依据核对、整窗批量确认/不采纳、复核历史）、版本链体检、待送达更正、恢复状态、有界变更日志与召回轨迹。 |
| **设置** | **二选一注入策略**（`关（默认）` / `autoRecall`）、单轮预算、抽取与工具恢复开关、**芯片**开关、**Git 旁路**（两端冲突支持**差异预览**与**保留本地 / 采纳外部文件**，升级/搬迁告警内嵌可一键复制的**维护命令向导**）、插件语言（`跟随宿主` / `中文` / `English`）、JSON 完整导入导出与 Markdown 只读投影、`MEMORY.md` / `CLAUDE.md` / `AGENTS.md` 一次性严导入、可选 embedding 配置（`embeddingDimensions` 默认 `1536`，老库保持原维数打开）及检查更新。 |

### 3. 轻量芯片白名单

默认关闭。在设置中打开 **芯片（记忆白名单）** 后，会话标题栏立即出现同步深浅主题的轻量 **芯片** 面板：
- 列出活跃的 `preference` / `decision` / `entity` 条目；勾选即可在下一轮按共享预算注入 L0 摘要。
- 支持关键词筛选、整段一键新增以及批量归档/删除。
- 钉选按会话隔离，新会话与分叉子会话默认不勾。（旧版会话层 SVG 情节画布已于 `1.0.0` 退场。）

### 4. 线性决策替代链（`supersedes`）

新决策替代旧决策，而不是静默覆盖历史：
- 线性链约束（最多 32 跳、禁止环与分叉/汇入），在工作区写锁内按双端 ETag 校验提交。
- 链上正文作为已确认历史受保护（`REVISION_PROTECTED` / `REVISION_LINKED`）；名称、别名、期限与来源补充仍可编辑。
- 自动抽取默认仅生成**替代提案**（`supersedeMode: "propose"`），交由人类在「运行记录」显式确认或拒绝；自动召回始终前向映射到当前版本，且不会复活已归档或已过期的链。

### 5. 实时 TQL、独立快照与 `dsh-trivium/read` 公开只读导出

- **实时只读 HTTP**：`POST /api/dsh-trivium/query?cwd=...` 支持参数化只读 TQL 与具名查询；`POST /api/dsh-trivium/snapshots?cwd=...` 可捕获独立只读快照。详见 [docs/read-api.md](docs/read-api.md)。
- **可编程只读导出（`dsh-trivium/read`）**：`1.0.0` 新增，零 `@deepseek-ai/*` 运行时依赖（`READ_CONTRACT_VERSION = 1`），供外部脚本、工具及后续 `1.1.0` 单包 MCP 复用：

```js
import { READ_CONTRACT_VERSION, listNodes, findHostForWorkspace } from "dsh-trivium/read";

const host = findHostForWorkspace("/path/to/workspace");
console.log({ READ_CONTRACT_VERSION, runningHost: host?.baseUrl || null });
```

### 6. 随包维护命令（3 个核心 CLI）

| 命令 | 用途 |
|---|---|
| `npx dsh-trivium-check <工作区\|--snapshot 目录> [--json]` | 只读体检 `supersedes` 环、分叉、重复 URI 与悬空端点（退出码 `0` 干净、`2` 有问题、`1` 无法打开）。 |
| `npx dsh-trivium-query --snapshot <目录> --tql '<查询>'` | 在独立子进程中对快照执行有界只读 TQL 并输出 JSON。 |
| `npx dsh-trivium-upgrade <status\|check\|prepare\|migrate\|rollback\|relocate\|sources> <工作区>` | 检查格式兼容、留存升级前完整备份、内核迁移与回退、维护项目搬迁记录。 |

---

## 界面导览

> 下方截图采集于 DSH Web（`0.8.4` / `0.7.1`），展示四页信息架构与对话链路。`1.0.0` 在此基础上全面升级了深浅主题令牌与视觉层次，新增顶部 KPI 概览栏、类型快筛胶囊、内联「+ 新增记忆」与邻接可点击跳转，并将芯片标签精简为轻量白名单（退场原情节画布）。

### 会话（`ctx_find`）与轨迹

<img width="560" alt="ctx_find 鉴权" src="docs/screenshots/02-ctx-find.png">
<img width="560" alt="轨迹" src="docs/screenshots/03-trajectory.png">

### 设置 — 记忆库 / 上下文 / 运行记录 / 设置

<img width="560" alt="记忆库" src="docs/screenshots/10-settings-memory.png">
<img width="560" alt="上下文" src="docs/screenshots/11-settings-context.png">
<img width="560" alt="运行记录" src="docs/screenshots/12-settings-activity.png">
<img width="560" alt="设置页" src="docs/screenshots/13-settings-page.png">

### 命令面板（`Ctrl/Cmd+K`）与芯片标签

<img width="560" alt="命令面板" src="docs/screenshots/14-command-palette.png">
<img width="560" alt="芯片标签" src="docs/screenshots/07-chips.png">

---

## 验证与边界

| 验证层 | 结果 | 记录入口 |
|---|---|---|
| 离线全量回归（`npm test`） | **132/132 passed**（独立子进程，Windows / Node 24） | [CURRENT-STATE.md](docs/CURRENT-STATE.md) |
| 文档与链接门禁（`npm run test:docs`） | **14/14 passed** | [smoke-p91.mjs](scripts/smoke-p91.mjs) |
| 独立消费目录成品验证 | **13/13 passed**（真实 DSH peers `0.2.2-rc.1`、3 个 CLI、`dsh-trivium/read`） | [NPM-RELEASE-1.0.0](docs/reviews/NPM-RELEASE-1.0.0-2026-12-25.json) |
| 隔离 DSH Web 实机验收（`0.9.8` 基线） | 官方 DSH `0.2.2-rc.5` 干净安装、图交换、交接归档与 TDB 0.9.5 往返升级 | [RC-0.9.8.md](docs/reviews/RC-0.9.8.md) |
| 历史模型 / 写延迟 / 向量评测 | 保留原日期、适用边界与勘误说明 | [docs/README.md](docs/README.md) · [HISTORY.md](docs/HISTORY.md) |

**已知边界**：
- **`.tdb` 单写者**：不要用两个 Node 进程同时直开同一工作区的 `.dsh/trivium.tdb`；并发只读请走快照或宿主 HTTP 接口。
- **窗口宽度**：面向 **900 px 及以上**宽度设计（窄屏下宿主固定设置侧栏会挤压插件区域）。
- **写入卫生**：基于规则的疑似凭据过滤无法覆盖无上下文的任意密钥，不应将其视为唯一密钥防护边界。
- **Git 旁路**：版本库只跟踪 `trivium.jsonl`，忽略 `.tdb`。两端同时修改时会自动暂停覆盖，并在设置页提供差异预览与保留本地/采纳外部文件操作。
- **不做相似度自动合并**：语料实测证明同事实与冲突事实的向量分数重叠（[IDENTITY-CORPUS.md](docs/IDENTITY-CORPUS.md)），`1.0.0` 已彻底移除相似度自动合并开关。

---

## 更新说明

- [1.0.0](docs/release-1.0.0.md) — 1.0 前端 UI 全面升级与记忆库内联「+ 新增记忆」（`POST /nodes`）、KPI 概览栏、邻接节点直达跳转、批量待复核、Git JSONL 冲突预览与采纳、维护命令向导、续接待复核分层、`dsh-trivium/read` 公开只读导出，并完成全面瘦身（3 个核心 CLI、退场会话层画布与旧原型、注入策略二选一），稳守 TDB `0.9.5`。
- [0.9.8](docs/release-0.9.8.md) — 升级至 TDB `0.9.5`，支持逐条复核文档依据、v2 文档图交换与 Git JSONL 冲突保护。
- [0.9.7](docs/release-0.9.7.md) — 跨会话续接、抽取跨批补实体关联与项目搬迁续跑。
- [0.9.6](docs/release-0.9.6.md) — 升级至 TDB `0.9.4` 并新增当前版本指引。
- [0.9.5](docs/release-0.9.5.md) — 适配拒绝推理档位 `off` 的接口、短地图仅随确认人类步骤投递、老向量库按原维数打开。
- [0.9.4](docs/release-0.9.4.md) — 任务记忆变更基线、确切修订文档检索与重复引用分组。
- [0.9.3](docs/release-0.9.3.md) — 已有库首次写入保护、双语文档证据检索与目录导入。
- [0.9.2](docs/release-0.9.2.md) — 卸载保留记忆、TDB `0.9.2` 离线迁移/回退与后台抽取防回显。
- [0.9.1](docs/release-0.9.1.md) — 实体名称查找、紧凑任务记忆包与游标、文档依据及本机 Worker 交接。
- [0.9.0](docs/release-0.9.0.md) — 来源核验抽取、待补写人工复核、实体范围检索与批量写入优化。
- 更早版本（`0.4.x`–`0.8.9`）：见 [docs/README.md](docs/README.md) 与 [docs/HISTORY-through-0.9.7.md](docs/HISTORY-through-0.9.7.md)。

---

## 排障

| 现象 | 处理 |
|---|---|
| 设置里没有「Trivium 记忆」 | 确认装在对应 profile（`web` / `desktop`），**重启**宿主后打开工作区；仅刷新浏览器不够。 |
| 标题栏没有「芯片」 | 在「设置 → Trivium 记忆 → 设置」打开「芯片（记忆白名单）」，开关即时生效，切回对话页无需重启。 |
| `ctx_find` 什么都没有 | 新会话默认只注入短地图，模型按需调用工具。也可在记忆库点「+ 新增记忆」、在芯片条新增，或对模型说「记住：…」。闲聊与一次性改文件默认跳过。 |
| `.tdb` 被占用 / 打不开 | 每个工作区保持单一 DSH 宿主，不要由第二个 Node 进程并发打开同一 `.tdb`。 |
| 出现 Git 旁路冲突告警 | 在「设置 → Trivium 记忆」点击「查看冲突差异」核对本地与文件条数，再显式选择「保留本地并覆盖文件」或「采纳外部文件覆盖本地」。 |
| 出现升级或搬迁告警 | 展开告警条内嵌的「维护命令向导」，一键复制按当前工作区生成的精确 `dsh-trivium-upgrade` 命令。 |
| 填了 embedding 但检索无变化 | 失败会静默回退到关键词 + 图检索；请核对 OpenAI 兼容 URL 并点击「保存向量设置」（必要时重启 `dsh web`）。 |
| 桌面端弹出主进程 `EPIPE: broken pipe` | 宿主 `electron-updater` 在终端父进程关闭后写日志所致；请从开始菜单直接启动桌面端。 |

---

## 发布信息

`1.0.0` 之后的开发动态见 [UNRELEASED.md](docs/UNRELEASED.md)，`1.1.0` 单包 `dsh-trivium-mcp` 路线见 [ROADMAP.md](docs/ROADMAP.md)。

- GitHub: https://github.com/QWQcool/dsh-trivium
- 已发布包：`1.0.0` · [npm](https://www.npmjs.com/package/dsh-trivium/v/1.0.0) · [发布说明与回执](docs/release-1.0.0.md)
- 内核与环境：`triviumdb@0.9.5`（格式 15） · Node `^22.19.0 || >=24`
- License: MIT（依赖 [TriviumDB](https://github.com/Astrmira/TriviumDB)，Apache-2.0）

## 致谢

写入卫生闸门、npm 检查更新、跟随宿主语言的界面，以及 Claude Code / Codex 文件发现，部分借鉴自 [dsh-auto-memory](https://github.com/Aik358/dsh-auto-memory)（Aik358）。
