# TriviumDB 0.9.5 升级、恢复与回退

[English](tdb-0.9.5-upgrade.en.md) · [隔离 Web 验收](reviews/TDB-0.9.5-UPGRADE-2026-12-08.md)

npm 正式版 `dsh-trivium@0.9.8` 固定 `triviumdb@0.9.5`，上一版 `dsh-trivium@0.9.7` 使用 0.9.4。按包内 `dependencies.triviumdb` 确认使用的内核。0.9.5 可以直接打开由 0.9.4 创建的格式 15 库，首次可写打开前由插件检查整组旧库是否已留存。 [上游 0.9.5 说明](https://github.com/Astrmira/TriviumDB/blob/v0.9.5/docs/changes/0.9.5.md)

## 准备目标包与工作区

1. 在单独目录运行 `npm pack dsh-trivium@0.9.8 --ignore-scripts`，从 npm 下载已验收的正式包。以下以 `D:/packages/tdb-0.9.5/dsh-trivium-0.9.8.tgz` 为例。保留该包直到升级或回退完成。
2. 停止访问目标工作区的 Desktop、托盘、Web、Router 和 Worker。把完整 `.dsh`、已有的 `.dsh-trivium-upgrade` 和对应设置文件复制到工作区之外。主文件、向量、WAL、快照和附属状态应成组保留。
3. 从源码目录之外运行下面的命令，使用宿主的 `DSH_HOME` 和 `DSH_TRIVIUM_SETTINGS`。将路径换成目标包和实际工作区根目录。升级、续跑及回退始终沿用同一个工作区绝对路径。Windows 的长路径与 8.3 短路径切换可能被识别成搬迁。

```sh
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.8.tgz" -- dsh-trivium-upgrade status "D:/projects/Atlas"
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.8.tgz" -- dsh-trivium-upgrade check "D:/projects/Atlas"
```

`status` 显示 `activeFormat: 15` 时，可用 `check` 只读查看节点数与向量维度。确认 `mode: direct`、`checked: true`，且源与目标格式均为 15。如果 `prepareRequired: true`，执行以下步骤。已为 0.9.5 完成准备或已建立 0.9.5 库时，按当前 `status` 检查即可。全新工作区可直接安装。已有旧格式、缺文件、搬迁或升级未完成时，按对应状态处理。 [旧格式迁移](kernel-upgrade.md) · [工作区搬迁](workspace-maintenance.md)

```sh
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.8.tgz" -- dsh-trivium-upgrade prepare "D:/projects/Atlas"
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.8.tgz" -- dsh-trivium-upgrade status "D:/projects/Atlas"
```

准备完成时核对 `mode: direct`、`phase: active`、`targetKernel: "0.9.5"`、`prepareRequired: false` 和有效的 `before` 目录。工具校验完整副本，活动库仍留在原路径。

0.9.8 升级工具在准备或迁移时记录本库上次同步的 JSONL 文件摘要和对应图内容摘要。首次写入新内核标记之前，插件会重新计算 `before` 的整组摘要，检查格式 15 留存库的协调锁文件。此时运行 `status` 也会复核。大库首次检查可能较慢，后续常规打开沿用内核标记。若报告 `UPGRADE_DATA_CHANGED`，保持宿主关闭，恢复匹配的整组留存文件，再运行 `status`。

**已经在用 TDB 0.9.5 的工作区**要另存本次更新前的整组副本和原插件包。已有同内核的直接升级记录时，重复运行 `prepare` 会复用历史 `before`。若要撤销本次插件更新，恢复本次副本及原 0.9.5 插件包。仅当确认留存组来自 0.9.4 时，才使用下方回退到 0.9.4 的步骤。两种内核都使用格式 15。

## 原位替换与首次写入

在原 profile 直接替换。Web 运行第一条。Desktop 完全退出后在实际 Desktop profile 中用应用自带的 pnpm 运行第二条，默认目录是 `~/.dsh/profiles/desktop`。

```sh
dsh plugin --profile web add "file:D:/packages/tdb-0.9.5/dsh-trivium-0.9.8.tgz" --ignore-scripts
pnpm add "file:D:/packages/tdb-0.9.5/dsh-trivium-0.9.8.tgz" --save-exact --ignore-scripts
```

核对 profile 中插件版本为 0.9.8、实际解析的 TDB 版本为 0.9.5，再打开原工作区。依次核对已知节点和关系、原快照 ID、文档引用的版本与原文、待核对项与复核历史、交接回执。做一次可辨识的写入，重启宿主后确认新写入可读，旧快照仍返回捕获时的内容。

## 中断恢复

| 状态 | 继续步骤 |
|---|---|
| `prepareRequired: true` 或 409 `WORKSPACE_UPGRADE_PREPARE_REQUIRED` | 退出宿主并用目标包运行 `prepare`，完成后复查 `status`。 |
| `phase: preparing` | 用同一目标包重跑 `prepare`。完整且校验一致的 `before` 会复用。若在准备阶段取消，可用同一工具运行 `rollback`。 |
| `phase: rolling-back` | 保持宿主关闭，用同一目标包重跑 `rollback`。此时 Web 返回 `WORKSPACE_UPGRADE_IN_PROGRESS`。若新库已移到 `after`，续跑会恢复 `before` 的工作副本。 |
| `UPGRADE_BUSY` | 确认操作进程已退出，待锁文件超过 30 秒后重试。 |
| 回退时设置写入失败或 `SETTINGS_BUSY` | 保持宿主关闭。确认设置路径与权限，等占用释放，再用同一包重跑 `rollback`。恢复本库同步基线后状态才会变为 `rolled-back`。 |
| `UPGRADE_SIDECAR_BASELINE_REQUIRED` | 旧升级记录缺少同步基线且留存组含 JSONL。给回退命令追加 `--previous-settings "D:/saved/trivium.json"`，提供当次准备前的设置副本。工具要求原工作区的文件摘要与留存 JSONL 一致，兼容只有文件摘要的旧设置。核验后先记入日志再继续交换。若随后设置写入失败，直接重跑 `rollback`。 |
| 校验或布局报错 | 保留原路径和两组文件，核对 `status` 与错误信息后再恢复。请用整组副本恢复，避免混拷不同检查点的文件。 |

若找不到匹配的同步基线（包括从未同步、准备时有待导入的拉取），保持宿主关闭，先另存当前整组、升级目录和设置。用同一时间点独立保存的完整 `.dsh`、对应升级目录（若当时存在）和设置恢复到原路径，配回当时的插件包。设置由多个工作区共享，合并时仅恢复该库的记录及两项同步摘要，保留其他项目的新设置。可写重开前把尚未核对的 JSONL 移到工作区外另存，核对本地事实后按下方冲突步骤合并。缺少成套副本时保留现场，待人工核对。

## 回退到 TDB 0.9.4

停止所有宿主。继续使用 **包含 TDB 0.9.5 的同一个包**，先恢复整组旧库，再替换插件。

```sh
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.8.tgz" -- dsh-trivium-upgrade rollback "D:/projects/Atlas"
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.8.tgz" -- dsh-trivium-upgrade status "D:/projects/Atlas"
```

确认 `phase: rolled-back`、`activeFormat: 15` 并检查留存目录。完成的回退将工作库恢复到执行 `prepare` 时的内容。`before` 保留旧库，`after` 保留升级后的完整 `.dsh`。升级后的写入、快照、引用、待办和回执继续保存在 `after`，合并需单独处置。

回退会把该工作区的同步基线恢复到准备时的值，包括当时尚无基线的情况。项目搬迁后使用新路径。若准备前已有待导入的 Git 修改，旧插件首次打开仍可能按外部快照归档本地事实。请在切换前核对并处理下述冲突，首次可写重开后检查事实状态和关系。

在原 profile 换回 npm 已发布的 `dsh-trivium@0.9.7`。Web 使用 `dsh plugin --profile web add dsh-trivium@0.9.7 --ignore-scripts`。Desktop 完全退出后在原 profile 使用应用自带的 `pnpm add dsh-trivium@0.9.7 --save-exact --ignore-scripts`。确认内核为 0.9.4，用旧包执行 `status` 和 `check`，确认 `prepareRequired: false` 且可读。再启动宿主核对原数据和一次重启后的写入。 [0.9.7 发布回执](release-0.9.7.md#发布回执)

## 处理 Git JSONL 冲突

若项目本身放在系统临时目录，请在首次使用前给宿主和升级工具指定同一独立 `DSH_HOME`。默认全局设置会跳过临时项目登记，这种组合下同步基线只在当前进程有效。

0.9.8 在自动写回前检查磁盘版本。看到外部修改时会暂停写回。只有文件变化时，重新打开工作区即可导入。已有同步基线且两端都变化时，面板会提示冲突，重启后继续保留两份内容。关闭 Git 旁路开关只会停止自动写出。为避免外部工具与插件同时替换文件，拉取或手动替换时请先退出宿主。

1. 退出宿主，把外部版本 `.dsh/trivium.jsonl` 和本地完整库分别复制到其他目录。核对新增、修改、归档和关系变化。
2. 在0.9.8 插件中打开该库，开启 Git 旁路，明确选择「生成」用本地库覆盖 JSONL，建立同步基线。若选择本地版本，到这里即可。
3. 若要合并，退出宿主，把外部副本中需要的改动合入刚生成的文件，保留仍需使用的节点 URI 和关系。若明确选择外部完整快照，可直接用外部副本替换。重新打开并核对结果。导入完整快照可能归档其中缺失的本地节点并移除缺失的业务关系。
