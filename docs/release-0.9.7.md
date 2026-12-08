# dsh-trivium 0.9.7 发布说明

[English](release-0.9.7.en.md) · [成品验收](reviews/RELEASE-CANDIDATE-0.9.7-2026-12-03.md)

0.9.7 已发布到 npm `latest`。0.9.6 和 0.9.7 均使用 `triviumdb@0.9.4`。已在 0.9.6 正常读写的格式 15 库通常只需替换插件。

## 相比 0.9.6

- **抽取和恢复。** 同轮多项决定分别保存。长消息分段，超出单批上限的候选可从本地继续处理。修复决定先写、实体延后时遗漏关联的问题。损坏的模型响应保留待重试，过长事实交由人工核对。分段可能增加模型调用和本地待办文件大小。旧版已丢失的内容仍需从原对话补录。
- **跨会话续接。** 在「上下文 → 任务记忆变更」输入实体 ID 或名称，点「续接任务」。模型可调用 `ctx_find({entity_name:"Atlas",query:"发布决定",resume:true})`。续接展示当前事实、替代和离开范围的编号及复核提示，基线由用户手动保存。待核对条目的标题、正文和期限留在面板。固定五题的两种读取流程均答对并引用正确，每题 TDB 读取从 67 次降至 34 次，实际输入合计减少 7.8%。[接口](read-api.md#跨会话续接) · [评测范围](reviews/TASK-RESUME-2026-12-03.md)
- **大库。** 名称和别名查询复用当前库的索引，快照可分批投影。文档写入按需查询最大 ID。自动抽取在一批内复用候选信息，减少重复读取和版本检查。复核中的已有事实提示能找到前一万个节点以外的匹配。密集图范围和文档目录仍有独立预算。
- **工作区维护。** 诊断可只读检查关闭的库。多进程设置写入在锁内合并。升级工具新增 `relocate`、`sources`、`rebind`，支持项目搬迁续跑、导入目录重绑和旧引用保留。 [维护指南](workspace-maintenance.md)
- **移除与兼容。** 更新面板移除无效的 Desktop CLI 指令，按宿主提供操作方式。四个模型工具、已有 CLI 入口、数据库格式及默认开关均保留。自建更新界面应使用 `commands.web`，桌面端由应用管理。

**实测范围。** 在 20,001 节点合成库中一次写入 6 条决定，0.9.6 和 0.9.7 成品各测三次。每批 `db.get()` 调用从 480,084 次降至 12 次，耗时中位数从 5.39 秒降至 1.05 秒。仍需按类型分批读取候选字段。隔离 Web 已验证延后到下一批的实体在重开后能关联原决定，降回 0.9.6 也能查到。目标缺失、重名或原事实变化时请查看抽取记录。旧版已经结束且未保存关联目标的批次需要人工核对。 [成品校验值和验证范围](reviews/RELEASE-CANDIDATE-0.9.7-2026-12-03.md)

## 从 0.9.6 升级

1. 确认目标 profile、工作区和设置文件。停止使用它们的 Desktop（含托盘）、Web、Router 和 Worker。保留当前配置、完整工作区 `.dsh` 和已有 `.dsh-trivium-upgrade`，放在工作区之外。首次安装且工作区无旧库时直接安装。
2. 用 0.9.7 的 CLI 单独检查每个已有库。替换下面的工作区路径，并使用宿主的 `DSH_HOME` 和 `DSH_TRIVIUM_SETTINGS` 设置。

```sh
npm exec --yes --package=dsh-trivium@0.9.7 -- dsh-trivium-upgrade status "D:/projects/Atlas"
npm exec --yes --package=dsh-trivium@0.9.7 -- dsh-trivium-upgrade check "D:/projects/Atlas"
```

3. 格式 15、检查成功、`prepareRequired:false` 且没有未完成操作时继续。若提示 `prepareRequired:true`，用相同工具执行 `prepare`，核对 `before` 留存和 `status` 后再继续。格式 13 需另走官方离线迁移。其他格式、锁冲突或中断按对应状态处理。 [内核准备与恢复](release-tdb-0.9.4-candidate.md) · [旧格式迁移](kernel-upgrade.md)
4. 在原 profile 直接替换，跳过卸载。Web 使用下方第一行。Desktop 由 Electron 管理。完成离线准备后，若应用内「插件」页可选目标版本，可从该页更新。安装本地包或需要精确指定版本时，完全退出桌面程序，进入实际桌面 profile（默认 `~/.dsh/profiles/desktop`），用应用自带的 pnpm 执行第二行。只选对应的一行。

```sh
dsh plugin --profile web add dsh-trivium@0.9.7 --ignore-scripts
pnpm add dsh-trivium@0.9.7 --save-exact --ignore-scripts
```

从 GitHub Release 下载本地包时，按下方回执校验 SHA-256，安装参数可改为 `file:D:/packages/dsh-trivium-0.9.7.tgz`，并保留该文件。重启并核对版本、原工作区、已知事实和文档引用。做一次可辨识的测试写入，重开后检查能否读回。

## 失败恢复与退回 0.9.6

- 安装失败时保持宿主关闭，核对原 profile 中实际安装的版本。检查报错时先处理占用、库格式或缺失文件。保留完整文件组、锁和日志。搬迁中断按 `status` 提示在原设置环境续跑。
- 降级前用 0.9.7 完成待续写批次和未完成的搬迁，处理需核对的长候选，留存最新整组数据和设置。0.9.6 无法续跑新的分段和关联进度。若重绑过目录，先恢复旧版识别的来源路径或暂停目录导入，避免同一文档生成第二个来源。调用方移除 `resume`，改回分步读取。
- 停止所有宿主，在原 profile 直接装回 `dsh-trivium@0.9.6`。Web 用 `dsh plugin --profile web add dsh-trivium@0.9.6 --ignore-scripts`。Desktop 按上文应用内方式选择 0.9.6，或在退出后用自带的 `pnpm add dsh-trivium@0.9.6 --save-exact --ignore-scripts`。重启核对新旧事实、引用、待办和回执。
- **仅降插件版本时保留当前库。** 内核 `rollback` 会切回历史 `before`，较新的写入留在 `after`，需要单独核对。若误用或状态无法恢复，先停写并留存两组文件和升级日志，按内核指南恢复完整匹配组。

## 发布回执

- npm `latest` 为 `0.9.7`，发布时间 `2026-12-08T03:27:30.811Z`。
- GitHub Release 发布时间 `2026-12-08T03:30:24Z`。标签 `v0.9.7` 指向通过验收的源码提交 `7976dc99934b83d6691abf83e6ad772d32897a41`。
- 已验封包、npm 实际下载包与 GitHub Release 附件逐字节一致。成品大小 420,511 字节，包含 78 个文件。包内 README 保留封包时的候选说明，仓库 README 已同步正式版状态。
- 发布沿用 12 月 3 日验收。完整回归 129/129，隔离 Web 85 项检查通过，其中 49 项覆盖 0.9.6 往返升级。

| 校验项 | 校验值 |
|---|---|
| SHA-256 | `8645d2cdebaf32529c85dafd842f69b76b687030a6846a805c251498a9726869` |
| SHA-1 | `d96b547f065dd424d67438e4d68de1a808f23f52` |
| npm integrity | `sha512-frmrI+3j62HPgudfDnFLrdKQdqVs2Cs43mn9Z4napBtl/bndl+Ry9IQETzQjCK0Xr9yLsdE9er/esG57Xobovw==` |

[npm](https://www.npmjs.com/package/dsh-trivium/v/0.9.7) · [GitHub Release](https://github.com/QWQcool/dsh-trivium/releases/tag/v0.9.7) · [结构化回执](reviews/NPM-RELEASE-0.9.7-2026-12-08.json)
