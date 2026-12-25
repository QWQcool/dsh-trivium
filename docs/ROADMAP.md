# 开发路线

更新于 2026-12-25。目标是在有限的模型调用、上下文和维护成本下，可靠地保存、找到和解释事实，并沿**单包演进**路线逐步成长为以 `.dsh/trivium.tdb` 为核心的本地项目记忆中枢。

已发布基线见 [0.9.8 发布说明](release-0.9.8.md)，当前主线 1.0 收口进展见 [UNRELEASED](UNRELEASED.md)。历史工单、TDB 能力分析和过去的验收结果见[阶段记录](HISTORY-through-0.9.7.md)。

## 阶段一：`1.0.0` 稳定收口（当前主线）

1. **真实模型盲测复验与现场反馈**。用新增独立 3 会话题集 [memory-eval-agent-v2.mjs](../scripts/memory-eval-agent-v2.mjs) 执行 `--paid` 跨模型、多轮对照，验证续接 `unverified:true` 修复、短地图导航提示与 Prompt Cache 净收益；跟踪 0.9.8 升级与错记/漏记反馈。
2. **契约冻结与成品验收**。冻结四工具 schema、v2 JSON/JSONL 交换格式、v1 Handoff 协议、TDB 0.9.5（格式 15）及新增 `dsh-trivium/read` 只读导出与宿主发现钩子。完成隔离 Web/Desktop 往返验收后封版 `1.0.0`。

## 阶段二：`1.1.0` 本地项目记忆中枢（单包演进）

3. **零重依赖 `dsh-trivium-mcp`（stdio MCP Server）**。在同一 npm 包内提供可选 `bin`，供 Claude Code / Codex / Cursor 等工具复用本机项目记忆。DSH 离线时经 `dsh-trivium/read` 直接 `readOnly` 读取，DSH 在线占锁时通过 [host-discovery.js](../lib/host-discovery.js) 自动转发宿主只读端点或快照；外部写入走 [交接协议](handoff-protocol.md) 进中央收件箱与面板复核，绝不争抢写锁或静默污染主库。
4. **受控静态规则投影与多 worktree 绑定**。支持仅更新 `AGENTS.md` / `CLAUDE.md` 标记区块的高价值决策摘要；提供显式 worktree 指向主仓 `.dsh/trivium.tdb` 的配置绑定，绝不猜测父目录。

## 阶段三：1.x 持续演进

5. **低抖动变更订阅与 Super Agent Executor 对接**。先实测多轮重复注入与前缀缓存影响，再决定是否做有界实体订阅；待宿主稳定生命周期事件可用后对接 Executor。
6. **TDB 0.9.5+ 原生能力按实测引入**。对照评估命名图（双任务隔离）、二级 N-gram/有序索引、Leiden 社区聚类短地图，以及基于 Git 文件变更的记忆陈旧度提醒。只在实测有净收益后接入。

保留人工替代确认、显式作用域、单写者边界和四工具接口。Ollama、远程 embedding 优化继续暂缓。
