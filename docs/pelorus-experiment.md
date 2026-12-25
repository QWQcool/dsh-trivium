# 双曲 ANN 实验入口（历史记录，1.0 已移除）

> 历史记录：该实验 CLI 已于 1.0 精简中移出包体，本文仅保留供 0.9.6 发布记录链接。

[English](pelorus-experiment.en.md)

实验默认关闭。每次调用时明确加 `--enable-experimental` 才会运行；关闭不需要操作，下次不传这个开关即可。它不会打开 DSH 的记忆库、下载模型、把数据发给模型服务或改变普通检索。

0.9.6 上线后可以直接跑合成示例：

```sh
npx --yes --package=dsh-trivium@0.9.6 dsh-trivium-pelorus --enable-experimental --demo
```

用自己的向量时，换成 `--input vectors.json`。文件格式如下，数字只是示例：

```json
{"curvature":1,"topK":2,"vectors":[{"id":"a","vector":[0.3,0.1]},{"id":"b","vector":[-0.3,0.1]}],"query":[0.2,0.1]}
```

语料向量与查询必须使用同一个编码器及其配套曲率。以 float32 存储时向量须非零，且满足 `curvature * 向量平方范数 < 1`。入口不会替你投影或归一化双曲向量。文件最多 16 MiB、4096 行、1536 维、1048576 个坐标，`topK` 为 1–20（默认 5）；ID 使用不重复的 ASCII 字母或数字标签（可包含点、下划线、冒号、连字符）。

输出并列显示 ANN、双曲精确扫描和余弦的候选。 `annRecallVsExact` 只说明 ANN 找回了多少精确近邻，不表示答对了问题。临时索引在正常结束或已处理的报错后删除；强制结束可能在操作系统临时目录留下索引。不会保存开启状态。

[Pelorus 内核说明](https://github.com/Astrmira/TriviumDB/blob/v0.9.4/docs/pelorus.md) · [中英文检索门槛](reviews/PELORUS-RELEASE-GATE-2026-11-30.md)
