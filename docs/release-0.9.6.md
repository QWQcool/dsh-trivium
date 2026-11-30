# dsh-trivium 0.9.6 发布说明

[English](release-0.9.6.en.md)

正式版已发布到 npm `latest`。

## 变更

- 运行内核精确固定为 `triviumdb@0.9.4`。
- `ctx_find` 区分图关系带回的候选与文本命中，并在预算允许时为已替代的历史记录保留当前版本指针。标记挤不下时先保留记录。
- `ctx_read` 直接读取已替代的决策时保留历史原文，并另给当前版本指针。不自动重排、改写或删除已保存的记忆。不增加模型工具或默认开关。
- 增加[双曲 ANN 实验命令](pelorus-experiment.md)，每次运行须明确开启。可用合成示例或自备向量比较 ANN、双曲精确扫描和余弦；只用临时索引，不改库，也不接管默认记忆检索。

## 旧库升级及回滚

1. 停止所有使用该工作区的宿主。备份整个 `.dsh` 及已有的 `.dsh-trivium-upgrade/`。
2. 装上新插件后、重启 Web 或桌面前，先在工作区执行 `dsh-trivium-upgrade status <workspace>` 和 `dsh-trivium-upgrade check <workspace>`。格式 15 库需要首次可写准备时用 `dsh-trivium-upgrade prepare <workspace>`；格式 13 必须走官方离线转换流程。
3. 确认 `phase: active`、`targetKernel: 0.9.4`、`prepareRequired: false`，且保留了 `before` 备份目录，再重启并核对原库维数和记忆。
4. 回退前再次停止宿主，用新版本工具执行 `dsh-trivium-upgrade rollback <workspace>`，成功后再装回 0.9.5。升级后的新写入另存于 `after`，不会自动并回旧库。

[完整升级、迁移和回滚步骤](release-tdb-0.9.4-candidate.md)。


[Candidate acceptance record](reviews/RELEASE-CANDIDATE-0.9.6-2026-11-30.md).

## 发布回执

- npm `latest` 发布时间：`2026-11-30T10:30:55.656Z`。
- GitHub Release 发布时间：`2026-11-30T10:38:52Z`；`v0.9.6` 指向 `c56516d65e1963597d345d11299b329be3334d7c`。
- npm 与 GitHub 上的 tarball 字节完全一致：75 项、396540 字节。SHA-1 `8ca2c75345123766684d1861c9d3950e0b291eb3`；SHA-256 `e1f1c39ec23b6b8df8893a24d8e12cfbab4311a72957eaa62eaec12258a15397`。
- 发布的就是验收时封存的 tarball。包内 README 保留封存时的版本状态，仓库 README 记录已核实的发布状态。
- [npm](https://www.npmjs.com/package/dsh-trivium/v/0.9.6) · [GitHub Release](https://github.com/QWQcool/dsh-trivium/releases/tag/v0.9.6)
