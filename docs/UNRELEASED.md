# 未发布改动

当前发布基线为 `dsh-trivium@0.9.7`，运行 `triviumdb@0.9.4`。 [中文发布说明](release-0.9.7.md) · [English](release-0.9.7.en.md) · [路线图](ROADMAP.md)

## TDB 0.9.5

主线升至 `triviumdb@0.9.5`。0.9.4 的格式 15 库经 `prepare` 留存后可在原位置写入，回退可恢复旧库并保留升级后整组文件。面板链接到新版检查、中断恢复和回退说明。 [中文](tdb-0.9.5-upgrade.md) · [English](tdb-0.9.5-upgrade.en.md)

Main uses `triviumdb@0.9.5`. Format-15 libraries from 0.9.4 open in place after preparation. Rollback restores the retained library and keeps the newer file group. The workspace panel links to the matching guide.

以下保留 0.9.7 开发期间的专项记录。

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
