# 开发中变更

当前 npm 发布基线为 `dsh-trivium@0.9.5`，内核仍为 `triviumdb@0.9.3`。抽取兼容、短地图投递和已有库维数修复见 [中文](release-0.9.5.md) · [English](release-0.9.5.en.md)。

后续新增、改进、移除与升级影响从 `v0.9.5` 起记录。 [当前状态](CURRENT-STATE.md) · [路线图](ROADMAP.md)

## 内核升级候选：TriviumDB 0.9.4

未发布。已有格式 15 工作区须先停宿主、备份完整 `.dsh`、用候选工具检查，并按 `prepareRequired` 完成首次可写准备。回滚不会合并升级后的新写入。参见 [中文发布说明](release-tdb-0.9.4-candidate.md) · [English release notes](release-tdb-0.9.4-candidate.en.md)。

## 0.9.6 本地发布候选（尚未发布）

[中文](release-0.9.6.md) · [English](release-0.9.6.en.md)。升级内核至 TriviumDB 0.9.4，为图邻接候选补充来源标记，并在直接读取历史决策时给出当前版本指针。双曲 ANN 随包提供默认关闭的独立命令，不接管插件检索。
