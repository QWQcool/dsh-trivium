# TriviumDB 0.9.5 升级、恢复与回退

[English](tdb-0.9.5-upgrade.en.md) · [隔离 Web 验收](reviews/TDB-0.9.5-UPGRADE-2026-12-08.md)

主线固定 `triviumdb@0.9.5`，npm 已发布的 `dsh-trivium@0.9.7` 使用 0.9.4。按包内 `dependencies.triviumdb` 确认使用的内核。0.9.5 可以直接打开由 0.9.4 创建的格式 15 库，首次可写打开前由插件检查整组旧库是否已留存。 [上游 0.9.5 说明](https://github.com/Astrmira/TriviumDB/blob/v0.9.5/docs/changes/0.9.5.md)

## 准备目标包与工作区

1. 在对应的主线源码目录运行 `npm pack --ignore-scripts`，将 tarball 放到单独目录。以下以 `D:/packages/tdb-0.9.5/dsh-trivium-0.9.7.tgz` 为例。保留该包直到升级或回退完成。
2. 停止访问目标工作区的 Desktop、托盘、Web、Router 和 Worker。把完整 `.dsh`、已有的 `.dsh-trivium-upgrade` 和对应设置文件复制到工作区之外。主文件、向量、WAL、快照和附属状态应成组保留。
3. 从源码目录之外运行下面的命令，使用宿主的 `DSH_HOME` 和 `DSH_TRIVIUM_SETTINGS`。将路径换成目标包和实际工作区根目录。升级、续跑及回退始终沿用同一个工作区绝对路径。Windows 的长路径与 8.3 短路径切换可能被识别成搬迁。

```sh
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.7.tgz" -- dsh-trivium-upgrade status "D:/projects/Atlas"
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.7.tgz" -- dsh-trivium-upgrade check "D:/projects/Atlas"
```

`status` 显示 `activeFormat: 15` 时，可用 `check` 只读查看节点数与向量维度。确认 `mode: direct`、`checked: true`，且源与目标格式均为 15。如果 `prepareRequired: true`，执行以下步骤。已为 0.9.5 完成准备或已建立 0.9.5 库时，按当前 `status` 检查即可。全新工作区可直接安装。已有旧格式、缺文件、搬迁或升级未完成时，按对应状态处理。 [旧格式迁移](kernel-upgrade.md) · [工作区搬迁](workspace-maintenance.md)

```sh
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.7.tgz" -- dsh-trivium-upgrade prepare "D:/projects/Atlas"
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.7.tgz" -- dsh-trivium-upgrade status "D:/projects/Atlas"
```

准备完成时核对 `mode: direct`、`phase: active`、`targetKernel: "0.9.5"`、`prepareRequired: false` 和有效的 `before` 目录。工具校验完整副本，活动库仍留在原路径。

## 原位替换与首次写入

在原 profile 直接替换。Web 运行第一条。Desktop 完全退出后在实际 Desktop profile 中用应用自带的 pnpm 运行第二条，默认目录是 `~/.dsh/profiles/desktop`。

```sh
dsh plugin --profile web add "file:D:/packages/tdb-0.9.5/dsh-trivium-0.9.7.tgz" --ignore-scripts
pnpm add "file:D:/packages/tdb-0.9.5/dsh-trivium-0.9.7.tgz" --save-exact --ignore-scripts
```

核对 profile 实际解析的 TDB 版本为 0.9.5，再打开原工作区。依次核对已知节点和关系、原快照 ID、文档引用的版本与原文、待核对项与复核历史、交接回执。做一次可辨识的写入，重启宿主后确认新写入可读，旧快照仍返回捕获时的内容。

## 中断恢复

| 状态 | 继续步骤 |
|---|---|
| `prepareRequired: true` 或 409 `WORKSPACE_UPGRADE_PREPARE_REQUIRED` | 退出宿主并用目标包运行 `prepare`，完成后复查 `status`。 |
| `phase: preparing` | 用同一目标包重跑 `prepare`。完整且校验一致的 `before` 会复用。若在准备阶段取消，可用同一工具运行 `rollback`。 |
| `phase: rolling-back` | 保持宿主关闭，用同一目标包重跑 `rollback`。此时 Web 返回 `WORKSPACE_UPGRADE_IN_PROGRESS`。若新库已移到 `after`，续跑会恢复 `before` 的工作副本。 |
| `UPGRADE_BUSY` | 确认操作进程已退出，待锁文件超过 30 秒后重试。 |
| 校验或布局报错 | 保留原路径和两组文件，核对 `status` 与错误信息后再恢复。请用整组副本恢复，避免混拷不同检查点的文件。 |

## 回退到 TDB 0.9.4

停止所有宿主。继续使用 **包含 TDB 0.9.5 的同一个包**，先恢复整组旧库，再替换插件。

```sh
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.7.tgz" -- dsh-trivium-upgrade rollback "D:/projects/Atlas"
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.7.tgz" -- dsh-trivium-upgrade status "D:/projects/Atlas"
```

确认 `phase: rolled-back`、`activeFormat: 15` 并检查留存目录。完成的回退将工作库恢复到执行 `prepare` 时的内容。`before` 保留旧库，`after` 保留升级后的完整 `.dsh`。升级后的写入、快照、引用、待办和回执继续保存在 `after`，合并需单独处置。

在原 profile 换回 npm 已发布的 `dsh-trivium@0.9.7`。Web 使用 `dsh plugin --profile web add dsh-trivium@0.9.7 --ignore-scripts`。Desktop 完全退出后在原 profile 使用应用自带的 `pnpm add dsh-trivium@0.9.7 --save-exact --ignore-scripts`。确认内核为 0.9.4，用旧包执行 `status` 和 `check`，确认 `prepareRequired: false` 且可读。再启动宿主核对原数据和一次重启后的写入。 [0.9.7 发布回执](release-0.9.7.md#发布回执)
