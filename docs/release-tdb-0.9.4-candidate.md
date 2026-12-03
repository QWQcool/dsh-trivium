# dsh-trivium 0.9.6：TriviumDB 0.9.4 升级与回滚

正式版 0.9.6 将内核从 TDB 0.9.3 提升到 [TDB 0.9.4](https://github.com/Astrmira/TriviumDB/releases/tag/v0.9.4)。检索提示随 0.9.6 发布；ANN 仅可通过独立实验命令显式开启。上游修正了部分精确余弦排序、重叠关键词匹配以及 WAL 和快照行为；即使未启用 embedding，某些关键词的候选也可能变化。不要把换内核当成过去查询结果的逐条一致性保证。

本页适用于切换数据库内核。插件 0.9.6 和 0.9.7 共用 TDB 0.9.4，两者之间切换时按[插件升级与回退说明](release-0.9.7.md)保留当前库。下方的内核回滚会恢复旧时间点。

## 已有库：备份、检查、prepare，再替换插件

1. **完全退出**访问该工作区的 Desktop、托盘、Web、Router 和 Worker，包括只读进程。给每个实际使用的工作区单独做备份，把整个 `.dsh` 目录复制到工作区外的独立位置。不要只复制 `trivium.tdb`：数据库同组文件（WAL 等）、JSONL、来源、检查点及其他插件状态也要保留。若已有 `.dsh-trivium-upgrade`，另外保留其完整副本；这些目录不应提交 Git。
2. 不要先替换原 profile 中的插件。用下面固定到 `dsh-trivium@0.9.6` 的命令执行 `status` 和只读 `check`。传入含 `.dsh` 的工作区根目录，不是数据库文件。不要用仍内含 TDB 0.9.3 的旧版工具做这次准备。
3. 对 `activeFormat: 15` 且 `prepareRequired: true` 的现有库运行 `prepare`，再跑 `status`：确认 `mode: direct`、`phase: active`、`targetKernel: "0.9.4"`、`prepareRequired: false`，并核对输出中的 `before` 备份路径。保留你的独立备份和工具生成的备份。检查不通过、格式未识别或锁仍有效时先停下；不要删除锁或手改版本标记。**格式 13 不适用下面的命令**，应走与目标内核匹配的官方转换流程，此次发布未重新验收格式 13。
4. 只在上述检查完成后替换原 DSH profile 中的插件，重启宿主，打开原工作区。先核对已知 ID、历史决策及引用，再做一次受控写入、关闭并重开。刚创建的空库不需要做旧库准备。

```sh
npx --yes --registry=https://registry.npmjs.org/ --package=dsh-trivium@0.9.6 dsh-trivium-upgrade status  "D:/projects/my-project"
npx --yes --registry=https://registry.npmjs.org/ --package=dsh-trivium@0.9.6 dsh-trivium-upgrade check   "D:/projects/my-project"
# 仅在 status 显示 activeFormat: 15 和 prepareRequired: true 时运行下一行。
npx --yes --registry=https://registry.npmjs.org/ --package=dsh-trivium@0.9.6 dsh-trivium-upgrade prepare "D:/projects/my-project"
npx --yes --registry=https://registry.npmjs.org/ --package=dsh-trivium@0.9.6 dsh-trivium-upgrade status  "D:/projects/my-project"
```

## 在原 profile 替换插件

- Web 保持宿主关闭，执行 `dsh plugin --profile web add dsh-trivium@0.9.6 --ignore-scripts`。
- Desktop 的 profile 由 Electron 管理。若宿主能在打开工作区前选择目标版本，可用应用内「插件」页。否则完全退出应用（包括托盘），在原桌面 profile 目录（默认 `~/.dsh/profiles/desktop`）用应用自带的 pnpm 执行 `pnpm add dsh-trivium@0.9.6 --save-exact --ignore-scripts`。确认安装版本，再打开工作区。

## 回滚：先恢复库，再换回旧插件

先完全退出宿主。保留升级记录与备份，使用 **dsh-trivium 0.9.6 的工具**执行回滚。确认 `phase: rolled-back` 和原库格式，再把**原 profile**换回此前兼容的插件版本（例如已验证的 `dsh-trivium@0.9.5` / TDB 0.9.3）。`before` 持有原库备份，工具把升级后的工作区 `.dsh` 单独保留在 `after`；**升级后的新写入不会自动合并到旧库**。若回滚或校验失败，请保留两份文件组与升级日志，不要手工混拷文件或覆盖独立备份。

```sh
npx --yes --registry=https://registry.npmjs.org/ --package=dsh-trivium@0.9.6 dsh-trivium-upgrade rollback "D:/projects/my-project"
npx --yes --registry=https://registry.npmjs.org/ --package=dsh-trivium@0.9.6 dsh-trivium-upgrade status   "D:/projects/my-project"
```

确认恢复成功后，按上面的 Web 或 Desktop 步骤直接替换插件，将目标版本改为原库对应的版本，例如 `dsh-trivium@0.9.5`。

## 验证范围

已用 npm 正式版 0.9.6 的固定命令，在隔离的 TDB 0.9.3 合成格式 15 库上验证检查、准备、回滚及旧版重开。完整发布验收见[记录](reviews/RELEASE-CANDIDATE-0.9.6-2026-11-30.md)。
