# dsh-trivium：TriviumDB 0.9.4 升级候选（未发布）

本次候选把内核从 TDB 0.9.3 提升到 [TDB 0.9.4](https://github.com/Astrmira/TriviumDB/releases/tag/v0.9.4)。这项改动不包含检索体验原型，也不默认开启 ANN。上游修正了部分精确余弦排序、重叠关键词匹配以及 WAL 和快照行为；即使未启用 embedding，某些关键词的候选也可能变化。不要把换内核当成过去查询结果的逐条一致性保证。

## 已有库：备份、检查、prepare，再替换插件

1. **完全退出**访问该工作区的 Desktop、托盘、Web、Router 和 Worker，包括只读进程。给每个实际使用的工作区单独做备份，把整个 `.dsh` 目录复制到工作区外的独立位置。不要只复制 `trivium.tdb`：数据库同组文件（WAL 等）、JSONL、来源、检查点及其他插件状态也要保留。若已有 `.dsh-trivium-upgrade`，另外保留其完整副本；这些目录不应提交 Git。
2. 用**内含 TDB 0.9.4 的插件候选自带的工具**跑 `status` 和只读 `check`。下面是候选源码已执行 `npm ci` 后的写法，参数是**含 `.dsh` 的工作区根目录**，不是数据库文件。发布后也可使用对应插件包自带的 `dsh-trivium-upgrade`。不要用仍内含 TDB 0.9.3 的已发布版来做这次 `prepare`。
3. 对 `activeFormat: 15` 且 `prepareRequired: true` 的现有库运行 `prepare`，再跑 `status`：确认 `mode: direct`、`phase: active`、`targetKernel: "0.9.4"`、`prepareRequired: false`，并核对输出中的 `before` 备份路径。保留你的独立备份和工具生成的备份。检查不通过、格式未识别或锁仍有效时先停下；不要删除锁或手改版本标记。**格式 13 不适用下面的命令**，应走与目标内核匹配的官方转换流程，这次未重新验收格式 13。
4. 只在上述检查完成后替换原 DSH profile 中的插件，重启宿主，打开原工作区。先核对已知 ID、历史决策及引用，再做一次受控写入、关闭并重开。刚创建的空库不需要做旧库准备。

```sh
node scripts/upgrade-kernel.mjs status  "D:/projects/my-project"
node scripts/upgrade-kernel.mjs check   "D:/projects/my-project"
node scripts/upgrade-kernel.mjs prepare "D:/projects/my-project"
node scripts/upgrade-kernel.mjs status  "D:/projects/my-project"
```

## 回滚：先恢复库，再换回旧插件

先完全退出宿主。保留升级记录与备份，使用 **0.9.4 候选自带工具**执行回滚。确认 `phase: rolled-back` 和原库格式，再把**原 profile**换回此前兼容的插件版本（例如已验证的 `dsh-trivium@0.9.5` / TDB 0.9.3）。`before` 持有原库备份，工具把升级后的工作区 `.dsh` 单独保留在 `after`；**升级后的新写入不会自动合并到旧库**。若回滚或校验失败，请保留两份文件组与升级日志，不要手工混拷文件或覆盖独立备份。

```sh
node scripts/upgrade-kernel.mjs rollback "D:/projects/my-project"
node scripts/upgrade-kernel.mjs status   "D:/projects/my-project"
# 旧版本确实为 0.9.5 时；Desktop 请把 web 替换为 desktop。
dsh plugin --profile web add dsh-trivium@0.9.5 --ignore-scripts
```

## 候选验收范围

Windows x64 / Node 24.15.0：115 项离线回归、31 项隔离 DSH Web HTTP 检查通过。另以从 0.9.3 创建的合成格式 15 库验证了只读检查、原位准备、写入重开、回滚字节哈希以及原 0.9.3 插件重新打开。未使用用户工作区；不据此承诺生产负载、跨平台或任何召回增益。
