window.__ModuleLoader__.load({
  id: "dsh-trivium",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    const react = require("react");
    const { jsx, jsxs } = require("react/jsx-runtime");
    const { Button } = require("@deepseek-ai/dsh-client-ui-primitives");

    function turnBudgetValue(raw) {
      // Number("") is zero, but only an explicit zero disables injection.
      if (raw == null || String(raw).trim() === "") return 300;
      const n = Number(raw);
      return Number.isFinite(n) && n >= 0 ? Math.min(2000, Math.floor(n)) : 300;
    }

    const I18N = {
      zh: {
        nav: "Trivium 记忆",
        sub: "按节点和边记。默认不自动灌全文。归档后 find 不再返回；删除从 .tdb 去掉且不可恢复。",
        loading: "加载中…",
        empty: "还没有打开过工作区，或当前库为空。",
        workspaceUnavailable: "尚未选定工作区，请刷新后重试。",
        workspaceChanged: "工作区已切换，请重新选择条目。",
        path: "当前 .tdb",
        nodes: "节点数",
        tokens: "上次短地图 token",
        recall: "注入策略（三选一，默认关）",
        recallHint: "与 autoRecall、实体名折中互斥。改完点下方「保存设置」。",
        recallOff: "关（默认）",
        recallOffHint: "仅 session-start 短地图（≤400 token）。模型自行 ctx_find / ctx_read。",
        recallAuto: "autoRecall",
        recallAutoHint: "根据用户本轮文本最多选出 8 条候选，按剩余预算注入摘要。",
        recallAnchor: "实体名折中",
        recallAnchorHint: "用户文本命中实体名或别名时，从实体和一跳业务邻居中最多选出 8 条候选，按剩余预算注入。",
        extract: "compaction/end 抽取",
        toolRecovery: "抽取工具失败重试类事件",
        toolRecoveryHint: "「X failed then succeeded」这种行只说明某次工具调用先失败又成功，不含可复用的事实。普通排障一小时就能攒出十几条，重复报告也会被它们灌满。取消勾选后不再抽取这类事件，已写入的条目不受影响。",
        turnBudget: "单轮注入预算（token）",
        turnBudgetHint: "芯片、更正和召回共用单轮预算。默认 300 个估算 token，可设为 0–2000。设为 0 时暂停这三类注入。",
        extractHint: "规则抽取，也可调用当前会话选用的模型服务，可能联网并产生模型费用。压缩或轮次结束后约 12 秒空闲时抽取；失败留待下次会话重试。每批写入正文合计 ≤3000 字、最多 24 条。",
        chipTab: "芯片",
        chipsSetting: "芯片（记忆白名单，默认关）",
        chipsSettingHint: "打开后可在标题栏「芯片」中勾选记忆。选择会自动保存，从下一轮起按共享预算注入摘要。关闭后记忆仍保存在库中。",
        sessionLayer: "会话层（情节画布）",
        sessionLayerHint: "可选。把 compaction / 分叉画成方框，可生成检查点。关着不记 episode，不影响 ctx_find。需先打开芯片标签。",
        markdown: "Markdown 投影",
        markdownHint: "只读导出，带边（- 鉴权走 header X —about→ AuthGateway）。给编辑器和 git 看。改完回写用 JSON 导入或本页编辑，不解析自由散文。",
        gitSidecar: "Git 旁路（trivium.jsonl，默认关）",
        gitSidecarHint: "图有改动后延迟约 1.5 秒写入工作区 .dsh/trivium.jsonl（只含业务节点和边，不含向量、情节、芯片钉选）。把这个文件交给 git，.tdb 建议 gitignore。clone / git pull 后若文件变了会自动导回。开关本身不删文件。开着时可点「生成」用当前 .tdb 覆盖写出；关掉后可点「删除 jsonl」。",
        gitSidecarGenerate: "生成",
        gitSidecarDelete: "删除 jsonl",
        gitSidecarDeleteConfirm: "将删除已知工作区里的 trivium.jsonl。.tdb 记忆还在，可以再打开开关后点「生成」写回。确定删除？",
        exportMd: "导出 Markdown",
        external: "外部记忆一次性导入",
        externalHint: "发现 WorkBuddy MEMORY.md、Claude Code CLAUDE.md、Codex AGENTS.md。偏严宁漏：闲聊、一次性改文件、密钥、乱码、工具 dump、无规则线索的段落跳过。不持续同步，不导入会话 jsonl。每批同样 ≤3000 字 / 24 条。",
        externalImport: "导入找到的文件",
        externalNone: "当前没有找到这些文件。",
        externalFound: "找到",
        update: "检查更新",
        updateHint: "对比本机版本和 npm latest。先按目标版本说明退出宿主、检查并留存已有库，再在原 profile 中直接更新。",
        updateDesktop: "完成准备后，在桌面应用的「插件」页更新到 {spec}。若无法选择该版本，请完全退出应用（包括托盘），按发布说明使用应用自带的 pnpm。",
        updateChecking: "正在检查…",
        updateCurrent: "已是最新",
        updateNewer: "有新版本",
        updateInstalled: "已安装",
        updateLatest: "npm latest",
        updateFailed: "暂时查不到 registry",
        configPanel: "配置设置",
        configPanelHint: "注入、抽取、芯片、Git 旁路、界面语言、导入和 embedding。默认收起。",
        configPanelOpen: "展开",
        configPanelClose: "收起",
        pluginLocale: "界面语言（本插件）",
        pluginLocaleHint: "只改本插件设置页和芯片标签的文案，不改 DSH 宿主语言。未选时跟随宿主。",
        pluginLocaleHost: "跟随宿主",
        pluginLocaleZh: "中文",
        pluginLocaleEn: "English",
        embed: "Embedding（本地或远程，默认关）",
        embedHint: "失败退回关键词 + 图检索。需要返回 1536 维非零向量的 OpenAI 兼容接口。更换模型后请重新回填。",
        embedReady: "连接已配置（需回填验证）",
        embedWait: "未就绪：打开开关并填写 http(s) URL 后保存。",
        embedUrl: "Embedding URL",
        embedModel: "模型",
        embedQueryPrefix: "查询指令前缀（可选）",
        embedDims: "新建记忆库的向量维数",
        embedDimsHint: "仅影响新建库。现有库按文件中记录的维数打开，不自动转换。",
        embedCurrentDims: "当前工作区：{dimensions} 维",
        embedRequestDims: "在请求中发送 dimensions",
        embedRequestDimsHint: "仅在 embedding 服务支持该参数时开启。每次发送当前库的维数；输出维数不匹配时改走关键词和图检索。",
        embedQueryPrefixHint: "仅添加到召回问题前，回填正文不加。按模型说明填写；GTE 使用 Instruct: … 换行 Query: 。",
        readTitle: "事实查询",
        readHint: "查看当前事实、直接关系或孤立实体。不调用模型，也不请求 embedding。",
        readKind: "查询内容",
        readFacts: "当前事实",
        readNeighbors: "1 跳关系",
        readOrphans: "孤立实体",
        readSource: "数据来源",
        readLive: "live · 宿主当前数据",
        readSnapshot: "snapshot · 固定快照",
        readSnapshotId: "快照 ID（留空选最新）",
        readCapture: "创建并选用快照",
        readCaptureHint: "复制当前数据库到独立快照。已有快照不会随之后的编辑更新。",
        readCaptureOk: "快照已创建并选中，可以运行查询。",
        readRun: "运行查询",
        readRunning: "查询中…",
        readName: "精确名称（可选）",
        readId: "节点 ID",
        readDirection: "关系方向",
        readType: "事实类型",
        readLabel: "关系标签",
        readBoth: "双向",
        readIncoming: "指向此节点",
        readOutgoing: "由此节点指向",
        readLimit: "最多返回条数",
        readExplainFacts: "排除已归档、已过期和已被替换的历史版本。待确认提案仍按现有事实显示。",
        readExplainOrphans: "检查当前有效的实体是否缺少业务关系；工作区归属边不算关系。",
        readIdle: "选择查询内容和来源，再运行查询。",
        readEmpty: "本次查询没有匹配结果。",
        readCount: "返回 {n} 条",
        readTruncated: "结果已截断，还有更多匹配。可填写精确名称缩小范围。",
        readComplete: "已完成本次范围检查。",
        readAsOf: "查询时间",
        readCapturedAt: "快照时间（有效期按此时判断）",
        readBudget: "查询超出工作预算，未返回部分结果。请填写精确名称或缩小关系范围；快照查询也保留预算限制。",
        readTimeout: "查询超时，可以缩小范围后重试。",
        readNoSnapshot: "还没有可用快照，请先创建。",
        readRevisionInvalid: "版本链存在异常，请先运行版本链体检。",
        readOnly: "只读",
        entitySearchTitle: "实体范围检索",
        entitySearchHint: "在这个实体和它的一跳业务关系范围内找相关事实。词面与语义两路候选分开返回，分数不可比；有候选不等于有答案，本入口不生成回答。",
        entitySearchEntityId: "实体节点 ID",
        entitySearchEntityName: "实体名称或别名",
        entitySearchQuery: "问题",
        entitySearchQueryPh: "例如：报告游标能复用多久？",
        entitySearchLimit: "每路最多条数（1–20）",
        memoryPackBudget: "记忆包预算（估算 token，0 关闭）",
        memoryPackTitle: "任务相关记忆包",
        memoryPackHint: "完整事实按预算选入；未选入项可用 ctx_read 展开。估算 token 只计算下方正文，不代表实际账单。",
        memoryAmbiguity: "同名事实仍有多个有效记录，需核对；同分时较新记录优先，尚未确认替代：",
        sourcePending: "待核对来源，尚未写入有效记忆：",
        pendingEvidence: "补充依据（不调用模型）",
        pendingEvidenceHint: "填写能支持这条候选的原话；未通过核对会继续保留。不要填写密钥。",
        pendingVerify: "补充依据并核对",
        pendingRetry: "按原操作重试中断的复核",
        pendingConfirm: "确认记住",
        pendingConfirmBody: "你将亲自确认下面这条内容，并将其作为手动记忆保存。不会替换、合并或删除旧记忆，也不会确认候选里推测的关系。原始来源与核对记录会保留。\n\n",
        pendingStill: "补充依据仍不能支持该候选，已保留待核对。",
        pendingSaved: "已保存为手动确认的记忆，原有记忆保留。",
        pendingDismiss: "不采纳，保留记录",
        pendingDismissed: "本候选不再补写；原文、来源和处理记录已保留。",
        pendingExisting: "已有相同正文，请人工核对（不会自动合并）：",
        pendingReadOrigin: "可能是已有记忆的转述，尚无独立依据：",
        pendingHistory: "候选复核历史",
        pendingHandoff: "Super Agent 交接",
        handoffSlots: "已用名额",
        handoffArchived: "已归档",
        handoffNearLimit: "剩余名额不足一成。队列满后可重放已有回执，新增交接需要先腾出名额。",
        handoffArchive: "归档已完成交接",
        handoffArchiveBody: "归档会释放队列名额。原信封、去重信息、回执和复核历史继续保存在同一文件中。",
        pendingHandoffUnreadable: "中央交接收件箱不可读，请检查原文件后再核对。",
        pendingHandoffChanged: "之前写入的记忆已变更，请先在记忆库核对。",
        pendingHandoffReused: "本次回执已关联已有记忆",
        pendingPrevious: "上一页",
        pendingNext: "下一页",
        documentTitle: "文档依据（显式导入）",
        documentHint: "选择 UTF-8 Markdown/文本文件或粘贴原文（≤64 KiB）。保存后可以检索片段，或把原文关联到已有记忆。",
        documentPick: "选择 Markdown 或文本文件",
        taskChangesTitle: "任务记忆变更",
        taskChangesHint: "输入实体 ID 或名称续接任务，查看当前事实、基线以来的净变化和待核对依据。用 ID 查看变化后可手动保存基线。",
        taskChangesEntity: "当前实体 ID 或名称",
        taskResume: "续接任务",
        taskFocus: "本次关注的问题（可选）",
        taskOmitted: "未列出 {facts} 条当前事实、{retired} 条历史变动",
        taskReview: "待核对",
        taskReviewOmitted: "省略的事实中有 {count} 条待核对。",
        taskReviewReasons: {pending:"待处理提案",conflicting_current:"同名事实有不同表述",document:"文档依据有变化",evidence_incomplete:"依据检查不完整"},
        taskIncomplete: "依据超出检查范围，请逐条核对。",
        taskContext: "查看可复制的续接文本",
        taskChangesUseEntity: "使用刚检索的实体",
        taskChangePreview: "查看变化",
        taskChangeRemember: "保存当前为基线",
        taskChangeForget: "忘记基线",
        taskChangeRemembered: "任务基线已保存。",
        taskChangeForgotten: "任务基线已移除。",
        taskChangeConflict: "预览后记忆或基线已变化，请再次查看。",
        taskChangeScopeGap: "部分被替代的事实已不在当前实体范围内；不会显示范围外正文。",
        taskChangeStates: {"no_checkpoint":"还没有基线","unchanged":"选定范围没有净变化","changed":"与上次保存相比","anchor_replaced":"旧基线属于另一实体身份，请重新保存","identity_unavailable":"缺少稳定标识，仅显示当前事实"},
        taskChangeKinds: {"added":"新增或进入范围","updated":"内容或关系已更新","replaced":"已替代","archived":"已归档","expired":"已到期","left_scope":"已离开当前范围"},
        documentSourceSearchTitle: "按已保存来源找原文",
        documentSourceSearchHint: "选择 1–8 个明确的来源，只搜索已保存的对应修订。不推断候选是否能回答问题。",
        documentLoadSources: "加载或刷新来源",
        documentNoSources: "此工作区还没有保存的来源。",
        documentPickedSources: "已选择",
        documentSourceSearchQuery: "在所选来源中搜索",
        documentSearchSources: "查找原文",
        documentOpenSource: "打开当前来源",
        documentRevisionLabel: "来源修订",
        documentSourceSearchTruncated: "已达到候选或证据预算；还可能有其他匹配。",
        documentCitationWindow: "只显示最近加载的 120 条引用，已合并同来源、同修订、同范围的重复展示。",
        taskChangeList: "已保存的基线",
        taskChangeChoose: "选择实体",
        directoryImport: "目录导入",
        directoryPath: "工作区内的目录路径",
        directoryHint: "例如 docs/runbooks。预览 .md 和 .txt 文件后再确认导入。",
        directoryPreview: "预览目录",
        directoryConfirm: "确认导入",
        directoryResult: "导入结果",
        directoryChanged: "文件或来源版本已变化，请重新预览。",
        directoryScope: "请输入当前工作区内的普通目录路径。",
        directoryView: "查看来源与关联",
        directoryAffected: "待复核的事实",
        directoryMore: "还有其他关联，请按来源继续核对。",
        directoryReviewUnavailable: "导入已保存，请打开来源重新读取复核状态。",
        directoryCounts: {added:'新增',updated:'更新',unchanged:'未变',skipped:'跳过'},
        directoryActions: {add:'新增',update:'更新',unchanged:'未变'},
        directoryReasons: {directory:'排除的目录或深度超限',extension:'文件类型不支持',link:'链接或特殊文件',unreadable:'无法读取',
          'too-large':'超过文件大小上限','invalid-text':'不是有效的 UTF-8 文本',empty:'空文件',dirty:'内容或路径未通过检查',
          limit:'超过文件数上限','scan-limit':'达到扫描上限',conflict:'来源已变化',failed:'保存失败'},
        documentFileReady: "已读取文件内容，请确认来源标识后保存。",
        documentFileInvalid: "请选择不超过 64 KiB 的有效 UTF-8 Markdown 或文本文件。",
        documentSearchQuery: "在此来源中找片段",
        documentSearch: "检索片段",
        documentUseFragment: "使用这段原文",
        documentNoFragments: "没有片段进入结果；可更换关键词。",
        documentContext: "可复制的证据片段",
        documentRange: "行",
        documentCompare: "查看修订对照",
        documentPreviousQuote: "原引用",
        documentCurrentQuote: "当前修订中的原片段",
        documentCheckContext: "请核对原片段所在的行及小节",
        documentNearby: "当前修订中旧位置附近的原文（不一定对应）",
        documentSource: "来源标识，例如 docs/config.md",
        documentContent: "文档原文",
        documentFact: "已有记忆 ID",
        documentQuote: "依据片段（须在原文中唯一出现）",
        documentLoad: "读取来源与关联",
        documentNextSource: "下一页来源",
        documentNextLink: "下一页关联",
        documentSave: "保存来源版本",
        documentAttach: "关联依据",
        documentCurrent: "来源及记忆未变化",
        documentExcerptUnchanged: "引用原文及所在小节未变化",
        documentReview: "需要复核",
        documentResolve: "将此引用标为已复核",
        documentReopen: "重新打开复核",
        documentClosed: "已复核，保留为历史引用",
        documentReviewHint: "请先核对当前事实和原文。结案后保留旧引用，当前事实可重新用于回答。其他待复核引用仍会阻止使用。事实或来源再次变化时会重新检查。",
        documentReviewCount: "复核操作次数",
        documentFactNow: "当前事实",
        documentReviewFacts: "本页待复核的事实",
        documentSaved: "已保存；关联依据仅记录来源，不判断事实真伪。",
        documentSaveFirst: "原文有未保存的修改，请先保存来源版本，再关联依据。",
        documentStates:{source_changed:'来源已更新',source_missing:'来源已删除',fact_changed:'原记忆已修改',fact_missing:'原记忆已删除或身份变化',reference_unavailable:'引用暂不可读取',reviewed_history:'已复核的历史引用'},
        pendingSources: "可核对的来源片段（候选的引文不等于已核实）",
        pendingScope: "工作区或来源已变化，请刷新后再核对。",
        entitySearchSemantic: "同时请求语义候选",
        entitySearchSemanticHint: "只有勾选后才会调用设置里的 embedding 服务，且必须已配置并启用。失败、超时或未配置时保留词面结果并标注降级，不会自动重试。",
        entitySearchSnapshotHint: "留空选最新快照；还没有快照时，先在上方「事实查询」创建。",
        entitySearchRun: "运行实体检索",
        entitySearchRunning: "检索中…",
        entitySearchIdle: "填写实体 ID 或名称，再输入问题运行检索。",
        entitySearchInvalid: "请填写有效的实体 ID 或名称、非空问题和每路条数（1–20）。",
        entitySearchNotFound: "这个实体 ID 不存在。",
        entitySearchNameNotFound: "当前来源没有完全匹配的实体名称或别名。",
        entitySearchNameAmbiguous: "名称匹配多个实体。请选择实体 ID，再运行检索。",
        entitySearchMoreChoices: "共匹配 {count} 个实体，显示前 {shown} 个。",
        entitySearchUnavailable: "这个实体当前不可用：已归档、已过期或未通过卫生检查。",
        entitySearchConflict: "检索期间相关正文、关系、库句柄或 embedding 配置发生变化，请重试。不会自动重试。",
        entitySearchBudget: "检索超出共享工作预算，没有返回部分候选。请减少条数或换一个实体。",
        entitySearchTimeout: "检索超时或已取消，没有返回部分候选。",
        entitySearchTooLarge: "响应超出字节预算，请减少每路条数。",
        entitySearchBusy: "读取通道正忙（全局最多两个只读请求），请稍后重试。",
        entitySearchWorkspaceNotOpen: "这个工作区还没有在宿主里打开。读接口不会自行打开或新建数据库。",
        entitySearchFailed: "检索未完成，没有返回部分候选。可以重试；重复失败请记录错误码。",
        entitySearchScopeAnchorOnly: "这个实体在记录里没有业务关系，范围只有它自己。",
        entitySearchNoCandidates: "本次范围内没有候选。",
        entitySearchAnswerability: "候选不是答案：answerability 固定为 not_assessed，需要人判断或另走生成流程。",
        entitySearchTextChannel: "词面候选",
        entitySearchSemanticChannel: "语义候选",
        entitySearchChannelEmpty: "这一路没有候选。",
        entitySearchTruncated: "这一路已截断",
        entitySearchSemanticOff: "未请求语义通道（默认）。",
        entitySearchSemanticSkipped: "范围只有实体自身，语义通道已跳过。",
        entitySearchDegraded: "语义通道不可用（{reason}），已保留同范围词面结果。",
        entitySearchSemanticStatus: "语义通道状态：{status}。",
        entitySearchScope: "范围：{name} · 可读 {eligible} / 记录 {raw} 条",
        entitySearchWarnings: "有 {n} 条当前版本不在记录范围内，已按规则略过。",
        entitySearchWork: "本次读取 {nodes} 个节点 · {edges} 条边 · {ms}ms · embedding {calls} 次",
        entitySearchScoreValue: "分数 {score}",
        embedKey: "API Key",
        embedKeyHint: "已保存则留空不改。也可设环境变量 DSH_TRIVIUM_EMBED_KEY。",
        embedBackfill: "回填已有节点向量",
        embedBackfillResult: "向量已写入 {embedded} 条；失败 {failed} 条；因内容或配置变化跳过 {skipped} 条。失败项可重新回填。",
        embedSave: "保存连接",
        list: "记忆条目",
        nodeTabContent: "内容",
        nodeTabSource: "来源",
        nodeTabHistory: "决策历史",
        estimate: "估算",
        recallRun: "运行只读检查",
        recallQueryPh: "输入一个问题，看这一轮会注入什么",
        recallSemanticOff: "语义通道未运行：只读检查不请求 embedding。",
        recallBudget: "本轮预算",
        recallBudgetHint: "芯片、更正和召回共用单轮预算，默认 300 个估算 token，可在设置中调整。预览按预算从最多 8 条召回候选中选取摘要。",
        correctionsTitle: "更正",
        correctionsHint: "事实被修改后，看过它的会话会收到一条短更正；只有真正送达才从待发送里移除。",
        correctionsPending: "待发送；下一轮将优先尝试",
        correctionsOff: "注入已关闭；重新开启芯片或召回后发送",
        correctionsBudget: "预算不足；保留到有足够额度的下一轮",
        sidecarFailed: "Git 旁路未同步。请保留待恢复文件，处理文件占用或输入冲突后重新打开工作区；不要把失败输入直接覆盖。",
        correctionsSent: "最近已发送",
        correctionsNone: "没有待发送或最近发送的更正。",
        correctionsSession: "会话",
        integrityTitle: "版本链体检",
        integrityCheck: "检查版本链",
        integrityOk: "版本链正常。",
        integrityIssues: "发现问题",
        integrityScanned: "已扫描",
        recallWillSend: "将发送给模型的文本",
        recallEmptyText: "本轮没有可注入的内容。",
        recallReasons: "入选与过滤原因",
        recallRecent: "最近召回诊断",
        recallNoTrace: "还没有召回记录。打开自动召回或芯片后，发一条消息再看。",
        changesTitle: "记忆变化",
        changesLoading: "正在读取变化记录…",
        changesEmpty: "还没有写入记录。",
        changesTrimmed: "更早的记录已超出保留范围。",
        changesUnavailable: "读取变化记录失败。",
        changesIncomplete: "部分变化记录未能写入，记录可能不完整。",
        historyPrevious: "合并前的正文",
        historyTrimmed: "更早的版本未保留。",
        recoveryTitle: "待处理记忆恢复",
        recoveryUnknown: "当前进程尚无恢复状态记录。",
        recoveryRunning: "正在恢复待处理的记忆。",
        recoveryTimedOut: "恢复等待已超时，后台任务仍在运行。",
        recoveryPending: "仍有待恢复内容。",
        recoverySucceeded: "最近一次恢复已完成。",
        recoveryFailed: "最近一次恢复未完成；待处理内容仍可能需要重试。",
        recoveryRefresh: "刷新恢复状态",
        pendingPersistenceIncomplete: "待处理内容写入失败，部分内容可能尚未安全保存。",
        recallExpired: "诊断已过期或不存在。",
        recallCandidates: "候选",
        recallSelected: "入选",
        recallDropped: "未入选",
        recallDeferred: "留待下一轮生效",
        recallSemantic: "语义",
        recallMode: "通道",
        reasonBudget: "预算不足",
        reasonStale: "已过期",
        reasonArchived: "已归档",
        reasonHygiene: "卫生检查",
        reasonDuplicate: "重复",
        reasonRevision: "版本",
        reasonInvalid: "无效",
        sourceMissing: "此条目没有可定位的来源。",
        sourceUnavailable: "会话已不可用，保留现有摘录。",
        sourceNoJump: "宿主没有提供会话跳转接口，因此不提供跳转。",
        sourceQuote: "摘录",
        sourceKind: "来源类型",
        sourceSession: "会话",
        sourceCaptured: "记录时间",
        sourceImport: "导入路径",
        sourceOpen: "查看来源",
        historyNone: "没有版本历史，这条就是当前版本。",
        historyCurrent: "当前版本",
        historySuperseded: "已被替代",
        historyOlder: "旧版本",
        historyUnresolved: "版本链无法解析",
        historyReason: "说明",
        historyViewCurrent: "查看当前版本",
        expired: "已过期",
        noDeadline: "无期限",
        detailLoading: "加载中…",
        detailFailed: "读取失败",
        showSuperseded: "显示已替代",
        supersede: "替代…",
        supersedeTitle: "确认替代关系",
        supersedeHint: "选一条已有决策来替代这条。旧版本的正文与期限都保留，不会被归档。",
        supersedePick: "选择替代它的决策",
        supersedeReason: "说明（可选，最多 240 字）",
        supersedeConfirm: "确认替代关系",
        supersedeCancel: "取消",
        supersedeOld: "将被替代",
        supersedeOriginal: "原选择",
        supersedeUnavailable: "原选择（不在当前列表）",
        supersedeNew: "新决策",
        supersedeSaving: "正在保存…",
        supersedeConflict: "内容已在别处变更（409）。你的选择已保留，请以刷新后的状态为准。",
        supersedeRefresh: "刷新状态",
        supersedeFailed: "替代失败",
        supersedeOk: "已建立替代关系",
        revoke: "撤销替代",
        revokeHint: "只删除这一条替代关系，其它边保留。",
        revokeOk: "已撤销替代关系",
        revokeFailed: "撤销失败",
        noSuccessor: "没有可选的决策。先新建一条决策，再回来建立替代关系。",
        revisionLinkedBlocked: "这条决策在替代链上，请先处理替代关系。",
        filter: "类型",
        search: "搜索",
        all: "全部",
        archive: "归档",
        remove: "删除",
        saveNode: "保存条目",
        merge: "合并进来",
        mergePick: "并入本条…",
        exportJson: "导出 JSON",
        importJson: "导入 JSON",
        archiveHint: "归档：软删除，find / 短地图不再出现。删除：从库里去掉，不可恢复。合并：同类型节点并入本条，对方 same_as 后归档。",
        save: "保存设置",
        settingsTarget: "Trivium 配置",
        receiptSettings: "设置",
        saved: "已保存",
        savedKey: "已保存",
        refresh: "刷新",
        noMatch: "没有匹配的节点。换个关键词，或清空搜索。",
        showStale: "显示过期决策",
        filters: "筛选",
        filtersHide: "收起筛选",
        filtersWithCount: "筛选（{n}）",
        neighbors: "邻居（业务边）",
        aboutThis: "只看挂在这上面的",
        aboutOn: "正在看挂在",
        clearAbout: "返回全部",
        stale: "过期",
        dirty: "脏",
        until: "until",
        name: "名称",
        text: "正文",
        aliases: "别名",
        aliasesPh: "逗号分隔",
        untilPh: "周五 / 下周 / ISO",
        searchPh: "鉴权 / until / about",
        importOk: "导入 {created} 新建 / {merged} 合并，跳过 {skipped}",
        importPartialKnown: "导入中断：中断前新增 {n} 条，已有记忆可能发生过合并。{retry}",
        importPartialZero: "导入中断：中断前新增 0 条，已有记忆可能发生过合并。{retry}",
        importPartialUnknown: "导入中断：中断前写入的数量未知（服务端没有给出计数）。{retry}",
        importFail: "导入失败",
        importBadJson: "不是合法的 JSON 文件。",
        importCounts: "新增 {created} · 更新 {merged} · 业务边 {linked} · 替代边 {revision}",
        importDerivedFailed:
          "事实已提交，但派生维护失败（{error}）。不要重复导入：重开这个工作区会重新同步 trivium.jsonl 并重建文本索引。",
        importPreviewTitle: "导入预览",
        importDocuments: "文档",
        importCitations: "引用",
        importPreviewReadOnly: "只读",
        importPreviewHint:
          "预览不写节点与边、不建索引、不生成 URI、不写 sidecar，也不登记工作区。确认时会用同一套预检重新校验；库在你确认前变化会要求重新预览。",
        importPreviewing: "正在预检导入文件…",
        importPreviewReady: "预检完成，等你确认。",
        importPreviewStale: "预览已过期：这个工作区在你确认前被修改了。",
        importPreviewStaleHint: "没有写入任何内容。请重新预览后再确认。",
        importPreviewAgain: "重新预览",
        importConfirm: "确认导入",
        importNothing: "这个文件不会改变任何节点。",
        importCreated: "新增",
        importUpdated: "更新",
        importArchived: "归档",
        importRelations: "关系",
        importBusinessEdges: "业务边",
        importRevisionEdges: "替代边",
        importBodyChanged: "有正文变化",
        importMore: "还有 {n} 条",
        turnTitle: "这一轮实际发送",
        turnHint: "只记录真正投递成功的块。账本在进程内，重启后清空。",
        turnNoRecords: "这一轮还没有投递任何记忆块。",
        turnProcessOnly: "没有本轮投递记录。账本在进程内：重启宿主或换会话后重新开始，短地图每会话最多一次。",
        turnPendingCorrections: "待发更正",
        turnOtherSessions: "另有 {n} 个会话有记录",
        turnCandidatesNote: "候选 ≠ 已发送：被预算、去重或过期挡掉的条目只出现在下面的试算里。",
        recallSectionPreview: "试算一次查询",
        maintenanceCheck: "维护检查",
        maintenanceCheckHint: "版本链、更正与最近诊断都在这里；只读，不写库。",
        justNow: "刚刚",
        minutesAgo: "{n} 分钟前",
        hoursAgo: "{n} 小时前",
        daysAgo: "{n} 天前",
        boxNext: "后续",
        boxFork: "分支",
        boxCheck: "检查点",
        forkDefault: "分叉 (1)",
        forkName: "分叉",
        trajectory: "轨迹",
        fork: "分叉",
        openChat: "打开对话",
        chatShort: "对",
        boxTitle: "方框标题",
        renameHint: "双击改名",
        rename: "改名",
        noSummary: "（尚无摘要）",
        backfillNone: "没有发现压缩标记或分叉。没压过的会话本来就只有「后续」。要分段请点「生成检查点」。",
        backfillOk: "已同步 {checks} 个检查点、{forks} 条分叉。",
        cutNeedTurn: "当前对话还没有可切的轮次。先在对话里发一条，再生成检查点。",
        cutOk: "已把当前「后续」收成左边一格（seq {seq}），右边仍是后续。这不压缩 DSH 上下文。",
        cutDup: "这个位置已经切过了（seq {seq}）。再聊几轮后再生成。",
        forkOpenFail: "无法打开分叉会话：芯片页没有拿到 session.open",
        chatViewFail: "无法切换到对话页：芯片页没有拿到同一 chat store 的 setView",
        trajViewFail: "无法切换到轨迹页：芯片页没有拿到同一 chat store 的 setView",
        noFork: "当前壳没有 session.fork",
        renameFail: "会话已分叉，但侧边栏改名失败：{err}",
        deleteConfirm: "删除会从 .tdb 里拿掉这 {n} 条，不可恢复。归档只是藏起来，find / 短地图 / 芯片都不再出现。确定删除？",
        sessionMap: "芯片",
        chips: "记忆芯片",
        chipsHint: "共 {n} 条，已钉 {pins}。默认不勾选：不钉就不会按芯片白名单注入，但仍可能被开场短地图点名带上，模型也能 find 到。",
        cutBtn: "生成检查点",
        cutting: "生成中…",
        cutTitle: "把当前「后续」收成左边一格，右边继续当后续。只切情节图，不触发 DSH 压缩。要压上下文请在对话里输入 /compact。",
        updateBtn: "更新检查点",
        updating: "更新中…",
        updateTitle: "读取当前对话里 DSH 已有的压缩标记和侧边栏分叉，补进图。没压过就补不出历史方框。",
        collapse: "收起",
        expand: "展开勾选",
        searchChips: "搜索芯片",
        inheritPins: "分叉时继承钉选",
        addChip: "新增",
        cancelAdd: "取消新增",
        select: "选择",
        cancelSelect: "取消选择",
        chipSelectHint: "点芯片多选。归档：软删除，find / 短地图 / 芯片不再出现，节点还在库里。删除：从 .tdb 去掉，不可恢复。",
        chipClipped: "已按预算截取",
        chipPinHint: "勾选后从当前这段的下一轮注入。",
        chipPinHintMap: "勾选后从当前这段的下一轮注入。空白处拖动画布，滚轮缩放。",
        chipDraftPh: "粘贴或输入要记住的内容。点一次写入，整段就是一条芯片。",
        writePin: "写入并钉选",
        suggested: "建议",
        noChipMatch: "没有匹配的芯片。",
        noChips: "还没有可钉选的 preference / decision / entity。用「新增」写一条。",
        forkDialog: "分叉为新会话",
        forkDialogHint: "这个名字会出现在左侧会话列表里。",
        newSessionName: "新会话名称",
        cancel: "取消",
        workspace: "工作区",
        workspacePick: "选择已知工作区",
        workspaceUnavailable: "当前没有已打开的工作区",
        workspaceNotOpen: "未打开",
        workspaceDbUnreadable: "暂不可读",
        workspaceDbStates: {
          missing: "原工作区或记忆库已找不到。若项目已搬迁，请在新路径预览搬迁并重绑文档目录。",
          missingLock: "缺少原库的 trivium.tdb.lock。请恢复完整文件组，或用兼容的原宿主正常打开并关闭库后重试。",
          newerFormat: "此库使用更新的存储格式，请使用兼容版本打开。",
          relocationRequired: "工作区路径已变更。请退出宿主，在新路径运行 dsh-trivium-upgrade status，按提示预览并确认搬迁。",
          relocationPending: "工作区搬迁尚未完成。请退出宿主，运行 dsh-trivium-upgrade status 查看原路径和确认码，再续跑 relocate。",
          corrupt: "这个工作区的记忆库已损坏，无法读取。请保留原文件，可切换到其他工作区继续。",
          locked: "这个工作区的记忆库正在使用。请关闭占用它的宿主后刷新，或切换到其他工作区。",
          migrationRequired: "这个记忆库需要离线迁移。退出宿主后，按升级说明运行 dsh-trivium-upgrade。",
          prepareRequired: "这个记忆库需要先留存旧库。退出所有使用它的宿主，用新版 dsh-trivium-upgrade prepare 完成留存后再打开。",
          upgradePending: "记忆库升级或回退尚未完成。请退出宿主并运行 dsh-trivium-upgrade status 查看进度。",
          unavailable: "暂时无法读取这个工作区的记忆库。可刷新重试或切换到其他工作区。",
        },
        workspaceUpgradeGuide: "查看升级、恢复与回退步骤",
        workspaceUpgradeGuideFile: "tdb-0.9.5-upgrade.md",
        workspaceMoveGuide: "查看项目搬迁与文档重绑步骤",
        workspaceMoveGuideFile: "workspace-maintenance.md",
        switchDirtyTitle: "切换工作区前先处理草稿",
        switchDirty: "还没切换到「{target}」：{n} 条编辑尚未保存。",
        saveThenSwitch: "保存后切换",
        discardThenSwitch: "放弃修改并切换",
        savingDrafts: "正在保存草稿…",
        maintenance: "维护",
        maintenanceHint: "配置设置、导入导出、Git 旁路与检查更新都在这里；日常不需要展开。",
        tabsLabel: "记忆视图",
        pagesLabel: "设置页分区",
        pageMemory: "记忆库",
        pageContext: "上下文",
        pageRuns: "运行记录",
        pageSettings: "设置",
        diagnosticsTitle: "运行诊断",
        diagExtract: "上次抽取",
        diagStuck: "卡住",
        diagRecovered: "已自愈",
        diagMap: "上次地图注入",
        diagNone: "没有记录",
        diagScreen: "筛掉的空事件",
        diagApplied: "写入",
        diagLinkRetry: "实体关联写入失败，已保留待重试窗口",
        diagLinks: {pending:"等待后续批次关联",missing:"找不到目标实体",ambiguous:"多个实体同名",changed:"原事实已变化",invalid:"关联无效"},
        diagHint: "来自本进程的观测；没有观测到就显示「没有记录」，不把空数据当成成功。",
        pendingTitle: "待补写",
        pendingHint: "抢锁失败、抽取失败或被中断的窗口会留在这里，下次打开这个库时重放。来源待核对的候选会保留；来源未变时不反复请求模型。显示的是文件里真实存着的内容，不是推测。",
        pendingEmpty: "没有待补写的窗口。",
        pendingWindows: "个窗口",
        pendingLong: "候选超过自动写入长度，已保留全文供核对。",
        pendingSplit: "请先分条保存需要的事实，再选择不采纳此候选。",
        pendingResume: {
          local: "候选已保存，等待本地续写",
          transcript: "还有对话片段待抽取",
          "invalid-response": "模型返回格式异常，已保留本段供重试",
          "model-unavailable": "本次没有可用的抽取模型，已保留原文",
        },
        pendingTurns: "条事件",
        pendingAck: "已确认",
        pendingUpdated: "文件更新于",
        pendingRefresh: "刷新",
        proposalsTitle: "待确认替代",
        proposalsHint: "抽取认为某条决策被替代时只记录提案：你确认之前两条都保持现行、都有资格进入短地图（地图有 8 个槽位和 token 预算，不保证两条同时展开）。",
        proposalsEmpty: "没有待确认的替代。",
        proposalsCandidate: "候选目标",
        proposalConfirm: "确认替代",
        proposalReject: "保持原样",
        proposalBusy: "正在提交…",
        proposalFailed: "提交失败",
        proposalScopeChanged: "工作区已切换，这条提案属于上一个库，已重新读取。",
        proposalAppliedAuditFailed: "动作已生效，但审计没有写入：",
        proposalDoneConfirm: "已确认：#{id} {name} 已退役，新决策成为当前版本。",
        proposalDoneReject: "已保持原样：这条提案（#{id}）的两条决策都继续现行。",
        groupBehaviour: "记忆行为",
        groupDisplay: "显示",
        groupData: "数据",
        groupVector: "向量",
        groupAbout: "关于",
        paletteTitle: "查找设置或操作",
        palettePh: "输入“芯片”“恢复”“导入”…",
        paletteEmpty: "没有匹配的设置或操作。",
        paletteHint: "↑↓ 选择 · Enter 打开 · Esc 关闭",
        paletteHintPage: "页面",
        receiptsLabel: "操作回执",
        receiptDismiss: "关闭这条回执",
        receiptPending: "进行中…",
        receiptSaved: "已提交",
        receiptRejected: "被拒绝",
        receiptWaiting: "等待处理",
        receiptPartial: "部分提交",
        receiptFailed: "未送达，可重试",
        receiptSave: "保存",
        receiptArchive: "归档",
        receiptDelete: "删除",
        receiptMerge: "合并",
        receiptImport: "导入",
        receiptImportExternal: "导入外部记忆",
        receiptSidecarGenerate: "生成 Git 旁路",
        receiptSidecarDelete: "删除 Git 旁路",
        receiptSupersede: "更正",
        receiptRevoke: "撤销更正",
        deleteConfirmObject: "永久删除 {target}？\n\n删除后不可恢复。只想隐藏请用「归档」。",
        forking: "分叉中…",
        noRename: "当前壳没有 session.rename",
      },
      en: {
        nav: "Trivium memory",
        sub: "Stored as nodes and edges. Full text is not auto-injected. Archive hides from find; delete removes from .tdb and cannot be undone.",
        loading: "Loading…",
        empty: "No workspace is open, or the store is empty.",
        workspaceUnavailable: "No workspace is selected. Refresh and try again.",
        workspaceChanged: "The workspace changed. Select the entry again.",
        path: "Current .tdb",
        nodes: "Nodes",
        tokens: "Last short-map tokens",
        recall: "Injection (pick one, default off)",
        recallHint: "autoRecall and entity-name path are mutually exclusive. Use Save settings at the bottom when done.",
        recallOff: "Off (default)",
        recallOffHint: "Session-start short map only (≤400 tokens). The model calls ctx_find / ctx_read itself.",
        recallAuto: "autoRecall",
        recallAutoHint: "Use the user's message to select up to 8 candidates. Inject summaries that fit the remaining budget.",
        recallAnchor: "Entity-name path",
        recallAnchorHint: "When the message matches an entity name or alias, select up to 8 candidates from that entity and its immediate neighbors within the shared budget.",
        extract: "Extract on compaction/end",
        toolRecovery: "Extract tool failure/recovery rows",
        toolRecoveryHint: "A \"X failed then succeeded\" row only says one tool call failed before another succeeded; it carries no reusable fact. One debugging hour leaves a dozen of them, and they crowd duplicate reports. Untick to stop extracting them; rows already written are untouched.",
        turnBudget: "Per-turn injection budget (tokens)",
        turnBudgetHint: "Chips, corrections and recall share 300 estimated tokens per turn by default. Choose 0–2000. Zero pauses all three.",
        extractHint: "Rules plus the current session's model service when available; this may send text over the network and incur model charges. Runs after compaction or ~12s of idle time after a turn; failed batches retry next session. Per batch: body ≤3000 chars, at most 24 items.",
        chipTab: "Chips",
        chipsSetting: "Chips (memory whitelist, off by default)",
        chipsSettingHint: "Select memories in the Chips tab. Selections save automatically. Summaries use the shared budget starting next turn. Turning Chips off keeps the memories in the library.",
        sessionLayer: "Session layer (plot canvas)",
        sessionLayerHint: "Optional. Draws compaction / forks as boxes; Create checkpoint lives here. Off means no episode writes; ctx_find is unchanged. Requires the Chips tab first.",
        markdown: "Markdown projection",
        markdownHint: "Read-only export with edges (e.g. - auth in header X —about→ AuthGateway). For editors and git. Write back with JSON import or this page, not free prose.",
        gitSidecar: "Git sidecar (trivium.jsonl, off by default)",
        gitSidecarHint: "After graph writes, debounce ~1.5s and write workspace .dsh/trivium.jsonl (business nodes and edges only — no embeddings, episodes, or chip pins). Commit that file; gitignore .tdb. Clone or git pull re-imports when the file changes. The switch does not delete files. While on, Generate overwrites jsonl from the current .tdb. After turning off, Delete removes known jsonl files.",
        gitSidecarGenerate: "Generate",
        gitSidecarDelete: "Delete jsonl",
        gitSidecarDeleteConfirm: "This deletes known workspace trivium.jsonl files. .tdb memory stays; turn the switch on and Generate to write them back. Delete anyway?",
        exportMd: "Export Markdown",
        external: "One-shot external import",
        externalHint: "Discovers WorkBuddy MEMORY.md, Claude Code CLAUDE.md, and Codex AGENTS.md. Strict: skip chitchat, one-off file edits, secrets, mojibake, tool dumps, and lines with no rule cue. No watch, no session jsonl. Same cap: ≤3000 chars / 24 items.",
        externalImport: "Import found files",
        externalNone: "None of these files were found.",
        externalFound: "Found",
        update: "Check for updates",
        updateHint: "Compare the installed version with npm latest. Follow the release notes to stop hosts and check and retain existing libraries before updating in the original profile.",
        updateDesktop: "After preparation, update to {spec} on the desktop app’s Plugins page. If that version is unavailable there, quit the app including the tray and follow the release instructions for the bundled pnpm.",
        updateChecking: "Checking…",
        updateCurrent: "Up to date",
        updateNewer: "Update available",
        updateInstalled: "Installed",
        updateLatest: "npm latest",
        updateFailed: "Registry unavailable",
        configPanel: "Settings",
        configPanelHint: "Injection, extract, chips, Git sidecar, language, import, and embedding. Collapsed by default.",
        configPanelOpen: "Expand",
        configPanelClose: "Collapse",
        pluginLocale: "Plugin language",
        pluginLocaleHint: "Only this plugin's Settings card and Chips tab. Does not change the DSH host. Default follows the host.",
        pluginLocaleHost: "Follow host",
        pluginLocaleZh: "中文",
        pluginLocaleEn: "English",
        embed: "Embedding (local or remote, off by default)",
        embedHint: "Failures fall back to keyword + graph search. Requires an OpenAI-compatible endpoint returning nonzero 1536-D vectors. Backfill again after changing models.",
        embedReady: "Connection configured (verify with backfill)",
        embedWait: "Not ready: turn on and fill an http(s) URL, then save.",
        embedUrl: "Embedding URL",
        embedModel: "Model",
        embedQueryPrefix: "Query instruction prefix (optional)",
        embedDims: "Vector width for new databases",
        embedDimsHint: "Applies only to newly created databases. Existing databases keep their stored dimensions and are never converted here.",
        embedCurrentDims: "Current workspace: {dimensions} dimensions",
        embedRequestDims: "Send dimensions in embedding requests",
        embedRequestDimsHint: "Enable only for providers that support this parameter. Requests use the current database width; mismatched replies fall back to keyword and graph search.",
        embedQueryPrefixHint: "Added only to retrieval questions, never stored passages. Follow the model card; GTE uses Instruct: … then a newline and Query: .",
        readTitle: "Fact queries",
        readHint: "Inspect current facts, direct relationships or isolated entities. No model or embedding calls.",
        readKind: "Query",
        readFacts: "Current facts",
        readNeighbors: "1-hop relationships",
        readOrphans: "Orphan entities",
        readSource: "Source",
        readLive: "live · current host data",
        readSnapshot: "snapshot · fixed generation",
        readSnapshotId: "Snapshot ID (blank selects latest)",
        readCapture: "Create and select snapshot",
        readCaptureHint: "Copy the current database into an independent snapshot. Later edits do not change an existing snapshot.",
        readCaptureOk: "Snapshot created and selected. Ready to query.",
        readRun: "Run query",
        readRunning: "Querying…",
        readName: "Exact name (optional)",
        readId: "Node ID",
        readDirection: "Direction",
        readType: "Fact type",
        readLabel: "Relationship label",
        readBoth: "Both",
        readIncoming: "Incoming",
        readOutgoing: "Outgoing",
        readLimit: "Maximum rows",
        readExplainFacts: "Excludes archived, expired and superseded history. Pending proposals remain eligible under the existing facts.",
        readExplainOrphans: "Checks current entities for missing business relationships; workspace membership does not count.",
        readIdle: "Choose a query and source, then run it.",
        readEmpty: "No matches for this query.",
        readCount: "Returned {n} rows",
        readTruncated: "Results are truncated; more matches exist. Use an exact name to narrow the scope.",
        readComplete: "Completed the requested scope check.",
        readAsOf: "Query time",
        readCapturedAt: "Snapshot time (used for expiry checks)",
        readBudget: "Work budget exceeded; no partial result returned. Use an exact name or narrower relationships. Snapshot queries retain work limits too.",
        readTimeout: "Query timed out. Narrow the scope and retry.",
        readNoSnapshot: "No snapshot is available yet. Create one first.",
        readRevisionInvalid: "The revision chain needs review. Run the integrity check first.",
        readOnly: "Read only",
        entitySearchTitle: "Entity-scoped search",
        entitySearchHint: "Search facts inside this entity's recorded one-hop business relations. Lexical and semantic candidates are returned separately; their scores are not comparable, and a neighbour is not an answer. No answer is generated here.",
        entitySearchEntityId: "Entity node ID",
        entitySearchEntityName: "Entity name or alias",
        entitySearchQuery: "Question",
        entitySearchQueryPh: "e.g. How long can a report cursor be reused?",
        entitySearchLimit: "Maximum per channel (1–20)",
        memoryPackBudget: "Memory pack budget (estimated tokens, 0 disables)",
        memoryPackTitle: "Task memory pack",
        memoryPackHint: "Whole facts are selected within the budget; use ctx_read for omitted items. Estimates cover the context below, not billed tokens.",
        memoryAmbiguity: "Multiple same-name facts remain current; equal scores prefer newer records without confirming a replacement:",
        sourcePending: "Source needs review; not written as current memory:",
        pendingEvidence: "Supporting evidence (no model call)",
        pendingEvidenceHint: "Add wording that supports this candidate. Unverified candidates stay pending. Do not include secrets.",
        pendingVerify: "Add evidence and check",
        pendingRetry: "Retry interrupted review with the original details",
        pendingConfirm: "Confirm memory",
        pendingConfirmBody: "You are confirming the content below as a manual memory. Existing facts will not be merged, replaced or deleted; inferred relations are not confirmed. Original source and review records are retained.\n\n",
        pendingStill: "The evidence does not support this candidate yet. It remains pending.",
        pendingSaved: "Saved as a manually confirmed memory. Existing facts were retained.",
        pendingDismiss: "Dismiss and keep record",
        pendingDismissed: "Candidate dismissed. Original content, sources and receipt were retained.",
        pendingExisting: "Same text already stored; review manually (no automatic merge):",
        pendingReadOrigin: "Possible paraphrase of existing memory; independent evidence is missing:",
        pendingHistory: "Candidate review history",
        pendingHandoff: "Super Agent handoff",
        handoffSlots: "Slots used",
        handoffArchived: "Archived",
        handoffNearLimit: "Less than 10% of slots remain. A full inbox accepts replays and needs free slots for new deliveries.",
        handoffArchive: "Archive completed handoffs",
        handoffArchiveBody: "Archiving frees inbox slots. The same file retains envelopes, deduplication records, receipts and review history.",
        pendingHandoffUnreadable: "The central handoff inbox could not be read. Check the original file before reviewing.",
        pendingHandoffChanged: "The previously written memory changed. Inspect it in the memory library first.",
        pendingHandoffReused: "This receipt links to an existing memory",
        pendingPrevious: "Previous page",
        pendingNext: "Next page",
        documentTitle: "Document evidence (explicit import)",
        documentHint: "Choose a UTF-8 Markdown or text file, or paste source text (up to 64 KiB). Once saved, search excerpts or link one to an existing memory.",
        documentPick: "Choose a Markdown or text file",
        taskChangesTitle: "Task memory changes",
        taskChangesHint: "Resume by ID or name to see current facts, net changes and evidence to review. Check changes by ID before saving a checkpoint.",
        taskChangesEntity: "Current entity ID or name",
        taskResume: "Resume task",
        taskFocus: "What to focus on (optional)",
        taskOmitted: "Omitted {facts} current facts and {retired} historical changes",
        taskReview: "Verify first",
        taskReviewOmitted: "{count} omitted facts need review.",
        taskReviewReasons: {pending:"Pending review",conflicting_current:"Conflicting current facts",document:"Check document evidence",evidence_incomplete:"Partial evidence check"},
        taskIncomplete: "Evidence coverage is partial. Check individual links.",
        taskContext: "Show copyable task context",
        taskChangesUseEntity: "Use the last searched entity",
        taskChangePreview: "Check changes",
        taskChangeRemember: "Save this checkpoint",
        taskChangeForget: "Forget checkpoint",
        taskChangeRemembered: "Task checkpoint saved.",
        taskChangeForgotten: "Task checkpoint removed.",
        taskChangeConflict: "The memory or checkpoint changed. Check again before saving.",
        taskChangeScopeGap: "Some replacements lie outside the selected entity scope; their text is not shown.",
        taskChangeStates: {"no_checkpoint":"No checkpoint yet","unchanged":"No net changes in scope","changed":"Changes since the checkpoint","anchor_replaced":"The previous checkpoint belongs to a different entity identity","identity_unavailable":"Missing stable identity. Showing current facts only."},
        taskChangeKinds: {"added":"Added or entered scope","updated":"Content or relationship changed","replaced":"Replaced","archived":"Archived","expired":"Expired","left_scope":"Left current scope"},
        documentSourceSearchTitle: "Find original text by saved source",
        documentSourceSearchHint: "Choose 1–8 explicit sources. Searches only their saved revisions; matches do not establish answerability.",
        documentLoadSources: "Load or refresh sources",
        documentNoSources: "No saved sources in this workspace.",
        documentPickedSources: "Selected",
        documentSourceSearchQuery: "Search selected sources",
        documentSearchSources: "Find original text",
        documentOpenSource: "Open current source",
        documentRevisionLabel: "Source revision",
        documentSourceSearchTruncated: "The candidate or evidence budget was reached; there may be more matches.",
        documentCitationWindow: "Showing the last 120 loaded references; identical source, revision and range are grouped.",
        taskChangeList: "List saved checkpoints",
        taskChangeChoose: "Select entity",
        directoryImport: "Import directory",
        directoryPath: "Directory path within this workspace",
        directoryHint: "For example, docs/runbooks. Preview .md and .txt files before confirming the import.",
        directoryPreview: "Preview directory",
        directoryConfirm: "Confirm import",
        directoryResult: "Import results",
        directoryChanged: "Files or source revisions changed. Preview the directory again.",
        directoryScope: "Enter the path of a regular directory within this workspace.",
        directoryView: "View source and links",
        directoryAffected: "Facts to review",
        directoryMore: "Open the source to review additional links.",
        directoryReviewUnavailable: "Import saved. Open the source to reload its review status.",
        directoryCounts: {added:'New',updated:'Updated',unchanged:'Unchanged',skipped:'Skipped'},
        directoryActions: {add:'New',update:'Update',unchanged:'Unchanged'},
        directoryReasons: {directory:'Excluded directory or depth limit',extension:'Unsupported type',link:'Link or special file',unreadable:'Could not read',
          'too-large':'File too large','invalid-text':'Invalid UTF-8',empty:'Empty file',dirty:'Content or path rejected',
          limit:'File count limit','scan-limit':'Scan limit reached',conflict:'Source changed',failed:'Save failed'},
        documentFileReady: "File read. Review the source ID before saving.",
        documentFileInvalid: "Choose a valid UTF-8 Markdown or text file of up to 64 KiB.",
        documentSearchQuery: "Find excerpts in this source",
        documentSearch: "Search excerpts",
        documentUseFragment: "Use this excerpt",
        documentNoFragments: "No excerpts were selected. Try different keywords.",
        documentContext: "Evidence excerpts to copy",
        documentRange: "Lines",
        documentCompare: "Compare source revisions",
        documentPreviousQuote: "Original excerpt",
        documentCurrentQuote: "Same excerpt in this revision",
        documentCheckContext: "Check the lines and section around the excerpt",
        documentNearby: "Text near the old position in the current revision (may differ)",
        documentSource: "Source ID, e.g. docs/config.md",
        documentContent: "Source text",
        documentFact: "Existing memory ID",
        documentQuote: "Exact excerpt (must occur once)",
        documentLoad: "Load source and links",
        documentNextSource: "Next page of sources",
        documentNextLink: "Next page of links",
        documentSave: "Save source revision",
        documentAttach: "Link evidence",
        documentCurrent: "Source and fact unchanged",
        documentExcerptUnchanged: "Cited text and section unchanged",
        documentReview: "Needs review",
        documentResolve: "Mark this citation reviewed",
        documentReopen: "Reopen review",
        documentClosed: "Reviewed historical citation",
        documentReviewHint: "Check the fact against the source. Closing keeps the historical citation and allows the fact in answers when all reviews are clear. Further changes trigger another check.",
        documentReviewCount: "Review actions",
        documentFactNow: "Current fact",
        documentReviewFacts: "Facts to review on this page",
        documentSaved: "Saved. A link records provenance, not whether the fact is true.",
        documentSaveFirst: "Save the edited source revision before linking evidence.",
        documentStates:{source_changed:'Source updated',source_missing:'Source deleted',fact_changed:'Memory edited',fact_missing:'Memory deleted or identity changed',reference_unavailable:'Reference unavailable',reviewed_history:'Reviewed historical citation'},
        pendingSources: "Source excerpts (a candidate quote is not verified evidence)",
        pendingScope: "The workspace or source changed. Refresh before reviewing.",
        entitySearchSemantic: "Also request semantic candidates",
        entitySearchSemanticHint: "Only an explicit opt-in calls the configured embedding service, and only when it is enabled. A failure, timeout or missing configuration keeps the lexical result and marks it degraded; there is no automatic retry.",
        entitySearchSnapshotHint: "Blank selects the latest snapshot. Create one in Fact queries above if there is none.",
        entitySearchRun: "Run entity search",
        entitySearchRunning: "Searching…",
        entitySearchIdle: "Enter an entity ID or name and a question, then run the search.",
        entitySearchInvalid: "Enter a valid entity ID or name, a nonempty question, and a limit of 1–20.",
        entitySearchNotFound: "No entity has this ID.",
        entitySearchNameNotFound: "No current entity in this source exactly matches that name or alias.",
        entitySearchNameAmbiguous: "That name matches multiple entities. Pick the entity ID, then run the search.",
        entitySearchMoreChoices: "Showing {shown} of {count} matching entities.",
        entitySearchUnavailable: "This entity is not currently available: archived, expired or rejected by the hygiene check.",
        entitySearchConflict: "Related text, relations, the database handle or the embedding configuration changed during the search. Retry explicitly; nothing is retried automatically.",
        entitySearchBudget: "The search exceeded its shared work budget and returned no partial candidates. Reduce the limit or pick another entity.",
        entitySearchTimeout: "The search timed out or was cancelled; no partial candidates were returned.",
        entitySearchTooLarge: "The response exceeded its byte budget. Reduce the per-channel limit.",
        entitySearchBusy: "Read capacity is busy (at most two read requests globally). Retry later.",
        entitySearchWorkspaceNotOpen: "This workspace is not open in the host. Read requests never open or create a database.",
        entitySearchFailed: "The search did not complete and returned no partial candidates. Retry; keep the error code if it repeats.",
        entitySearchScopeAnchorOnly: "This entity has no recorded business relations, so the scope is only the entity itself.",
        entitySearchNoCandidates: "No candidates in this scope.",
        entitySearchAnswerability: "Candidates are not answers: answerability stays not_assessed. A person must judge, or a separate generation step is required.",
        entitySearchTextChannel: "Lexical candidates",
        entitySearchSemanticChannel: "Semantic candidates",
        entitySearchChannelEmpty: "No candidates on this channel.",
        entitySearchTruncated: "This channel is truncated",
        entitySearchSemanticOff: "Semantic channel not requested (default).",
        entitySearchSemanticSkipped: "The scope is only the entity, so the semantic channel was skipped.",
        entitySearchDegraded: "The semantic channel is unavailable ({reason}); same-scope lexical results are kept.",
        entitySearchSemanticStatus: "Semantic channel status: {status}.",
        entitySearchScope: "Scope: {name} · {eligible} readable / {raw} recorded",
        entitySearchWarnings: "{n} current version(s) fall outside the recorded scope and were skipped by rule.",
        entitySearchWork: "Read {nodes} nodes · {edges} edges · {ms}ms · {calls} embedding call(s)",
        entitySearchScoreValue: "score {score}",
        embedKey: "API Key",
        embedKeyHint: "Leave blank to keep the saved key. Or set DSH_TRIVIUM_EMBED_KEY.",
        embedBackfill: "Backfill vectors",
        embedBackfillResult: "Vectors written: {embedded}; failed: {failed}; skipped after content or configuration changes: {skipped}. Failed items can be backfilled again.",
        embedSave: "Save connection",
        list: "Memory entries",
        pagesLabel: "Settings sections",
        pageMemory: "Memory",
        pageContext: "Context",
        pageRuns: "Activity",
        pageSettings: "Settings",
        diagnosticsTitle: "Activity diagnostics",
        diagExtract: "Last extraction",
        diagStuck: "Stuck",
        diagRecovered: "Recovered",
        diagMap: "Last map injection",
        diagNone: "No record",
        diagScreen: "Screened events",
        diagApplied: "written",
        diagLinkRetry: "Entity link write failed. Window retained for retry.",
        diagLinks: {pending:"Waiting for a later batch",missing:"Entity unavailable",ambiguous:"Ambiguous entity",changed:"Fact changed",invalid:"Invalid link"},
        diagHint: "Process-local observations; an unobserved value shows as \u201cno record\u201d, never as success.",
        pendingTitle: "Waiting to be written",
        pendingHint: "Windows that lost the write lock, failed, or were interrupted are kept for replay. Source-review candidates remain pending without repeated model requests while their source is unchanged. Counts are read from disk, not estimated.",
        pendingEmpty: "Nothing is waiting to be written.",
        pendingWindows: "window(s)",
        pendingLong: "This candidate exceeds the automatic write limit. Review the full text.",
        pendingSplit: "Save the individual facts you need, then dismiss this candidate.",
        pendingResume: {
          local: "Saved candidates await local processing",
          transcript: "More conversation segments await extraction",
          "invalid-response": "Invalid model response. This segment is saved for retry.",
          "model-unavailable": "Extraction model unavailable. The source is saved for retry.",
        },
        pendingTurns: "event(s)",
        pendingAck: "acknowledged",
        pendingUpdated: "file updated at",
        pendingRefresh: "Refresh",
        proposalsTitle: "Replacements to confirm",
        proposalsHint: "When extraction thinks a decision was replaced it only records a proposal: until you confirm, both decisions stay current and the short map lists both, so an unconfirmed value cannot silently overwrite the old one.",
        proposalsEmpty: "No replacement is waiting for you.",
        proposalsCandidate: "candidate",
        proposalConfirm: "Confirm replacement",
        proposalReject: "Keep both",
        proposalBusy: "Submitting…",
        proposalFailed: "Submit failed",
        proposalScopeChanged: "The workspace changed; that proposal belongs to the previous library, so the list was reloaded.",
        proposalAppliedAuditFailed: "The action was applied, but its audit row was not written:",
        proposalDoneConfirm: "Confirmed: #{id} {name} is retired and the new decision is current.",
        proposalDoneReject: "Kept both: proposal #{id} declined, both decisions stay current.",
        groupBehaviour: "Memory behaviour",
        groupDisplay: "Display",
        groupData: "Data",
        groupVector: "Embeddings",
        groupAbout: "About",
        paletteTitle: "Find a setting or action",
        palettePh: "Try “chips”, “recovery”, “import”…",
        paletteEmpty: "No matching setting or action.",
        paletteHint: "↑↓ to move · Enter to open · Esc to close",
        paletteHintPage: "page",
        nodeTabContent: "Content",
        nodeTabSource: "Source",
        nodeTabHistory: "Decision history",
        estimate: "estimated",
        recallRun: "Run read-only check",
        recallQueryPh: "Type a question to see what this turn would inject",
        recallSemanticOff: "Semantic channel did not run: the read-only check never requests an embedding.",
        recallBudget: "Turn budget",
        recallBudgetHint: "Chips, corrections and recall share a configurable budget of 300 estimated tokens per turn by default. Preview fits summaries from up to 8 recall candidates into that budget.",
        correctionsTitle: "Corrections",
        correctionsHint: "When a delivered fact changes, the session that saw it gets a short notice; it leaves this list only after delivery.",
        correctionsPending: "Pending; prioritised on the next turn",
        correctionsOff: "Injection is off; enable chips or recall to deliver",
        correctionsBudget: "Waiting for enough budget on a later turn",
        sidecarFailed: "Git sidecar is not synchronized. Preserve the recovery file, resolve file access or input conflicts, then reopen the workspace; do not overwrite rejected input.",
        correctionsSent: "Recently sent",
        correctionsNone: "No pending or recently sent corrections.",
        correctionsSession: "Session",
        integrityTitle: "Version-chain check",
        integrityCheck: "Check version chains",
        integrityOk: "Version chains are clean.",
        integrityIssues: "Issues found",
        integrityScanned: "Scanned",
        recallWillSend: "Text that would be sent to the model",
        recallEmptyText: "Nothing would be injected this turn.",
        recallReasons: "Selected and filtered reasons",
        recallRecent: "Recent recall diagnostics",
        recallNoTrace: "No recall recorded yet. Turn on auto recall or chips, send a message, then look again.",
        changesTitle: "Memory changes",
        changesLoading: "Loading change records…",
        changesEmpty: "Nothing written yet.",
        changesTrimmed: "Older records are beyond retention.",
        changesUnavailable: "Could not read the change record.",
        changesIncomplete: "Some changes could not be recorded; the record may be incomplete.",
        historyPrevious: "Before the last merge",
        historyTrimmed: "Older versions are not kept.",
        recoveryTitle: "Pending memory recovery",
        recoveryUnknown: "No recovery status has been recorded in this process.",
        recoveryRunning: "Recovering pending memory.",
        recoveryTimedOut: "The wait timed out; recovery is still running in the background.",
        recoveryPending: "Some content is still awaiting recovery.",
        recoverySucceeded: "The latest recovery completed.",
        recoveryFailed: "The latest recovery did not complete; pending content may need a retry.",
        recoveryRefresh: "Refresh recovery status",
        pendingPersistenceIncomplete: "Pending content could not be written; some content may not be safely saved.",
        recallExpired: "This diagnostic expired or does not exist.",
        recallCandidates: "Candidates",
        recallSelected: "Selected",
        recallDropped: "Not selected",
        recallDeferred: "Deferred to the next turn",
        recallSemantic: "Semantic",
        recallMode: "Channel",
        reasonBudget: "over budget",
        reasonStale: "expired",
        reasonArchived: "archived",
        reasonHygiene: "write hygiene",
        reasonDuplicate: "duplicate",
        reasonRevision: "revision",
        reasonInvalid: "invalid",
        sourceMissing: "This entry has no locatable source.",
        sourceUnavailable: "The session is gone; the stored excerpt is kept.",
        sourceNoJump: "The host exposes no session locator, so no jump is offered.",
        sourceQuote: "Excerpt",
        sourceKind: "Source kind",
        sourceSession: "Session",
        sourceCaptured: "Captured at",
        sourceImport: "Import path",
        sourceOpen: "View source",
        historyNone: "No version history; this is the current version.",
        historyCurrent: "Current version",
        historySuperseded: "Superseded",
        historyOlder: "Older version",
        historyUnresolved: "Version chain could not be resolved",
        historyReason: "Reason",
        historyViewCurrent: "View current version",
        expired: "Expired",
        noDeadline: "No deadline",
        detailLoading: "Loading…",
        detailFailed: "Could not load",
        showSuperseded: "Show replaced",
        supersede: "Replace…",
        supersedeTitle: "Confirm replacement",
        supersedeHint: "Pick an existing decision that replaces this one. The old body and deadline are kept, and nothing is archived.",
        supersedePick: "Decision that replaces this one",
        supersedeReason: "Reason (optional, up to 240 characters)",
        supersedeConfirm: "Confirm replacement",
        supersedeCancel: "Cancel",
        supersedeOld: "Will be replaced",
        supersedeOriginal: "Original selection",
        supersedeUnavailable: "Original selection (not in the current list)",
        supersedeNew: "New decision",
        supersedeSaving: "Saving…",
        supersedeConflict: "Content changed elsewhere (409). Your selection is kept; use the refreshed state to decide what to do next.",
        supersedeRefresh: "Refresh state",
        supersedeFailed: "Replacement failed",
        supersedeOk: "Replacement recorded",
        revoke: "Undo replacement",
        revokeHint: "Removes only this replacement relation; other edges stay.",
        revokeOk: "Replacement undone",
        revokeFailed: "Undo failed",
        noSuccessor: "No candidate decision. Create one first, then come back.",
        revisionLinkedBlocked: "This decision is in a replacement chain; handle the relation first.",
        filter: "Type",
        search: "Search",
        all: "All",
        archive: "Archive",
        remove: "Delete",
        saveNode: "Save entry",
        merge: "Merge in",
        mergePick: "Merge into this…",
        exportJson: "Export JSON",
        importJson: "Import JSON",
        archiveHint: "Archive: soft delete, gone from find / short map. Delete: removed from the store, not recoverable. Merge: same-type node into this one; the other is same_as then archived.",
        save: "Save settings",
        settingsTarget: "Trivium settings",
        receiptSettings: "Settings",
        saved: "Saved",
        savedKey: "Saved",
        refresh: "Refresh",
        noMatch: "No matching nodes. Try another keyword, or clear the search.",
        showStale: "Show expired decisions",
        filters: "Filters",
        filtersHide: "Hide filters",
        filtersWithCount: "Filters ({n})",
        neighbors: "Neighbors (business edges)",
        aboutThis: "Only nodes hanging on this",
        aboutOn: "Showing nodes on",
        clearAbout: "Back to all",
        stale: "expired",
        dirty: "dirty",
        until: "until",
        name: "Name",
        text: "Body",
        aliases: "Aliases",
        aliasesPh: "comma-separated",
        untilPh: "Friday / next week / ISO",
        searchPh: "auth / until / about",
        importOk: "Imported {created} new / {merged} merged, skipped {skipped}",
        importPartialKnown: "Import stopped after adding {n} fact(s). Existing facts may also have been merged. {retry}",
        importPartialZero: "Import stopped with zero new facts. Existing facts may have been merged. {retry}",
        importPartialUnknown: "Import stopped: the server did not say how many facts were written before the failure. {retry}",
        importFail: "Import failed",
        importBadJson: "This file is not valid JSON.",
        importCounts: "created {created} · updated {merged} · business edges {linked} · revision edges {revision}",
        importDerivedFailed:
          "Facts are committed, but derived maintenance failed ({error}). Do not re-import: reopening this workspace resyncs trivium.jsonl and rebuilds the text index.",
        importPreviewTitle: "Import preview",
        importDocuments: "Documents",
        importCitations: "Citations",
        importPreviewReadOnly: "read-only",
        importPreviewHint:
          "The preview writes no node or edge, builds no index, generates no URI, touches no sidecar and registers no workspace. Confirming re-runs the same pre-checks; if the library moved in between you will be asked to preview again.",
        importPreviewing: "Pre-checking the import file…",
        importPreviewReady: "Pre-check done; waiting for your confirmation.",
        importPreviewStale: "This preview is stale: the workspace changed before you confirmed.",
        importPreviewStaleHint: "Nothing was written. Preview the file again before confirming.",
        importPreviewAgain: "Preview again",
        importConfirm: "Confirm import",
        importNothing: "This file would not change any node.",
        importCreated: "created",
        importUpdated: "updated",
        importArchived: "archived",
        importRelations: "relations",
        importBusinessEdges: "business edges",
        importRevisionEdges: "revision edges",
        importBodyChanged: "body changed",
        importMore: "{n} more",
        turnTitle: "This turn actually sent",
        turnHint: "Only blocks that really reached the host. The ledger is process-local and clears on restart.",
        turnNoRecords: "No memory block was delivered in this turn yet.",
        turnProcessOnly: "No delivery record. The ledger lives in this process: a restart or a new session starts over, and the short map is sent at most once per session.",
        turnPendingCorrections: "Corrections waiting",
        turnOtherSessions: "{n} more session(s) with records",
        turnCandidatesNote: "Candidates are not deliveries: anything stopped by budget, dedupe or expiry only shows up in the dry run below.",
        recallSectionPreview: "Try one query",
        maintenanceCheck: "Maintenance checks",
        maintenanceCheckHint: "Revision chain, corrections and recent diagnostics; read-only, nothing is written.",
        justNow: "just now",
        minutesAgo: "{n} min ago",
        hoursAgo: "{n} h ago",
        daysAgo: "{n} d ago",
        boxNext: "Next",
        boxFork: "Branch",
        boxCheck: "Checkpoint",
        forkDefault: "Fork (1)",
        forkName: "Fork",
        trajectory: "Trajectory",
        fork: "Fork",
        openChat: "Open conversation",
        chatShort: "C",
        boxTitle: "Box title",
        renameHint: "Double-click to rename",
        rename: "Rename",
        noSummary: "(no summary yet)",
        backfillNone: "No compaction markers or forks. A never-compacted session only has Next. Split with Create checkpoint.",
        backfillOk: "Synced {checks} checkpoints, {forks} forks.",
        cutNeedTurn: "This conversation has no turn to cut yet. Send a message, then create a checkpoint.",
        cutOk: "Folded current Next into a left box (seq {seq}). Right side is still Next. This does not compact DSH context.",
        cutDup: "Already cut at seq {seq}. Chat a few more turns, then create another.",
        forkOpenFail: "Cannot open the forked session: session map has no session.open",
        chatViewFail: "Cannot switch to Conversation: session map has no shared chat store setView",
        trajViewFail: "Cannot switch to Trajectory: session map has no shared chat store setView",
        noFork: "This host has no session.fork",
        renameFail: "Session forked, but sidebar rename failed: {err}",
        deleteConfirm: "Delete removes these {n} nodes from .tdb and cannot be undone. Archive only hides them from find / short map / chips. Delete anyway?",
        sessionMap: "Chips",
        chips: "Memory chips",
        chipsHint: "{n} chips, {pins} pinned. Unchecked by default: pinning is a whitelist, but the short map may still name them and the model can still find them.",
        cutBtn: "Create checkpoint",
        cutting: "Creating…",
        cutTitle: "Fold current Next into a left box; the right side stays Next. Plot only — does not compact DSH. Type /compact in the conversation to compact context.",
        updateBtn: "Update checkpoints",
        updating: "Updating…",
        updateTitle: "Read DSH compression markers and sidebar forks in this conversation and backfill the graph. Never compacted still means only Next.",
        collapse: "Collapse",
        expand: "Expand to pin",
        searchChips: "Search chips",
        inheritPins: "Inherit pins on fork",
        addChip: "Add",
        cancelAdd: "Cancel add",
        select: "Select",
        cancelSelect: "Cancel select",
        chipSelectHint: "Click chips to multi-select. Archive: soft delete, gone from find / short map / chips, node stays in .tdb. Delete: removed from .tdb, not recoverable.",
        chipClipped: "Clipped to budget",
        chipPinHint: "Checked chips inject from the next turn of this segment.",
        chipPinHintMap: "Checked chips inject from the next turn of this segment. Drag empty canvas to pan, scroll to zoom.",
        chipDraftPh: "Paste or type a fact. One click writes one chip; a whole paste is still one node.",
        writePin: "Write and pin",
        suggested: "suggested",
        noChipMatch: "No matching chips.",
        noChips: "No preference / decision / entity chips yet. Use Add to write one.",
        forkDialog: "Fork as new session",
        forkDialogHint: "This name appears in the left session list.",
        newSessionName: "New session name",
        cancel: "Cancel",
        workspace: "Workspace",
        workspacePick: "Pick a known workspace",
        workspaceUnavailable: "No workspace is open yet",
        workspaceNotOpen: "not open yet",
        workspaceDbUnreadable: "unavailable",
        workspaceDbStates: {
          missing: "The previous workspace or library is missing. If the project moved, preview relocation at the new path and rebind its document directories.",
          missingLock: "The original trivium.tdb.lock is missing. Restore the complete file group or open and close the library with its compatible host before retrying.",
          newerFormat: "This library uses a newer storage format. Open it with a compatible version.",
          relocationRequired: "The workspace path changed. Stop all hosts, run dsh-trivium-upgrade status at the new path, then preview and confirm relocation.",
          relocationPending: "Workspace relocation is incomplete. Stop all hosts, run dsh-trivium-upgrade status for the original path and confirmation ID, then resume relocate.",
          corrupt: "This workspace’s memory database is damaged. Keep the original files and switch workspaces to continue.",
          locked: "This workspace’s memory database is in use. Close the other host and refresh, or switch workspaces.",
          migrationRequired: "This memory database requires offline migration. Quit the host and follow the dsh-trivium-upgrade guide.",
          prepareRequired: "Keep a copy of this memory database before upgrading. Stop all hosts using it and run the new dsh-trivium-upgrade prepare, then reopen the workspace.",
          upgradePending: "The database upgrade or rollback is incomplete. Quit the host and run dsh-trivium-upgrade status.",
          unavailable: "This workspace’s memory database could not be opened. Refresh to retry or switch workspaces.",
        },
        workspaceUpgradeGuide: "Upgrade, recovery and rollback steps",
        workspaceUpgradeGuideFile: "tdb-0.9.5-upgrade.en.md",
        workspaceMoveGuide: "Moving a project and rebinding document sources",
        workspaceMoveGuideFile: "workspace-maintenance.md#english",
        switchDirtyTitle: "Handle drafts before switching",
        switchDirty: "Not switching to \"{target}\" yet: {n} unsaved edit(s).",
        saveThenSwitch: "Save and switch",
        discardThenSwitch: "Discard changes and switch",
        savingDrafts: "Saving drafts…",
        maintenance: "Maintenance",
        maintenanceHint: "Configuration, import/export, the Git sidecar and update checks live here; the daily flow does not need them.",
        tabsLabel: "Memory views",
        receiptsLabel: "Operation receipts",
        receiptDismiss: "Dismiss this receipt",
        receiptPending: "in progress…",
        receiptSaved: "committed",
        receiptRejected: "rejected",
        receiptWaiting: "waiting",
        receiptPartial: "partially committed",
        receiptFailed: "not delivered, safe to retry",
        receiptSave: "Save",
        receiptArchive: "Archive",
        receiptDelete: "Delete",
        receiptMerge: "Merge",
        receiptImport: "Import",
        receiptImportExternal: "Import external memory",
        receiptSidecarGenerate: "Generate Git sidecar",
        receiptSidecarDelete: "Delete Git sidecar",
        receiptSupersede: "Replace",
        receiptRevoke: "Revoke replacement",
        deleteConfirmObject: "Permanently delete {target}?\n\nThis cannot be undone. Use Archive if you only want it hidden.",
        forking: "Forking…",
        noRename: "This host has no session.rename",
      },
    };

    // Aligned with the host's own `FALLBACK_LOCALE` in
    // `@deepseek-ai/dsh-client-locale`: English is both what DSH opens with when
    // the browser names no registered language and the dictionary consulted after
    // a miss, because that reader is the least likely to read Chinese. The plugin
    // ships zh/en dictionaries only, so any other resolved host language is
    // English here as well — never Chinese.
    const FALLBACK_UI_LOCALE = "en";

    let uiLocale = FALLBACK_UI_LOCALE;
    let hostLocale = "";
    let pluginLocalePref = "host";
    const localeListeners = new Set();

    function normalizeLocale(value) {
      const s = String(value || "").toLowerCase();
      if (!s) return "";
      return s.startsWith("zh") ? "zh" : FALLBACK_UI_LOCALE;
    }

    function resolvedUiLocale() {
      if (pluginLocalePref === "zh" || pluginLocalePref === "en") return pluginLocalePref;
      return hostLocale || FALLBACK_UI_LOCALE;
    }

    function setUiLocale(next) {
      const loc = normalizeLocale(next) || FALLBACK_UI_LOCALE;
      if (loc === uiLocale) return;
      uiLocale = loc;
      localeListeners.forEach((fn) => {
        try {
          fn();
        } catch {
          // ignore
        }
      });
    }

    function applyResolvedLocale() {
      setUiLocale(resolvedUiLocale());
    }

    function setHostLocale(next) {
      const loc = normalizeLocale(next);
      if (loc) hostLocale = loc;
      applyResolvedLocale();
    }

    function setPluginLocalePref(next) {
      const v = String(next || "").toLowerCase();
      pluginLocalePref = v === "zh" || v === "en" ? v : "host";
      applyResolvedLocale();
    }

    function t(key, vars) {
      let s = (I18N[uiLocale] && I18N[uiLocale][key]) || I18N.en[key] || I18N.zh[key] || key;
      if (vars) {
        Object.keys(vars).forEach((k) => {
          s = s.split("{" + k + "}").join(String(vars[k]));
        });
      }
      return s;
    }

    function useT() {
      const [, bump] = react.useState(0);
      react.useEffect(() => {
        const fn = () => bump((n) => n + 1);
        localeListeners.add(fn);
        return () => localeListeners.delete(fn);
      }, []);
      return t;
    }

    const L = new Proxy(
      {},
      {
        get(_target, key) {
          return t(key);
        },
      },
    );

    const TYPES = ["", "entity", "preference", "decision", "experience", "workspace"];

    /*
     * Settings redesign palette (docs/design/SETTINGS-REDESIGN-0.8.3.html).
     *
     * These are the prototype's tokens, but they are published as CSS custom
     * properties scoped to this card and every consumer falls back to
     * currentColor / transparent. Consequences:
     *   - the card follows the host light/dark scheme instead of forcing one;
     *   - anything rendered outside this card (the chips tab, host chrome) keeps
     *     its own colours, because the fallbacks are the old values;
     *   - a host that later exposes its own tokens can override one variable
     *     without touching this file.
     */
    const THEME_TOKENS = {
      light: {
        bg: "#f3f6f8", surface: "#ffffff", subtle: "#f8fafb", ink: "#253742", muted: "#657681",
        line: "#dde5e9", accent: "#236f65", tint: "#eaf4f0", blue: "#456c96",
        warn: "#8b5c1d", warnBg: "#fcf5e9", danger: "#b24848",
      },
      dark: {
        bg: "#172129", surface: "#202d36", subtle: "#24333e", ink: "#e4edf1", muted: "#a7b8c3",
        line: "#3a4b57", accent: "#8ed5c0", tint: "#263f3c", blue: "#9cbde4",
        warn: "#efc786", warnBg: "#3e3526", danger: "#f2a0a0",
      },
    };

    function themeVars(scheme) {
      const t = THEME_TOKENS[scheme] || THEME_TOKENS.light;
      return {
        "--tvt-bg": t.bg,
        "--tvt-surface": t.surface,
        "--tvt-subtle": t.subtle,
        "--tvt-ink": t.ink,
        "--tvt-muted": t.muted,
        "--tvt-line": t.line,
        "--tvt-accent": t.accent,
        "--tvt-tint": t.tint,
        "--tvt-blue": t.blue,
        "--tvt-warn": t.warn,
        "--tvt-warn-bg": t.warnBg,
        "--tvt-danger": t.danger,
        "--tvt-radius": "12px",
        // 1 while the tokens are present; the old opacity stays the fallback so
        // the same style still reads correctly outside the card.
        "--tvt-dim": "1",
      };
    }

    /*
     * Layout bands from the design: 1200+ puts the detail next to the list,
     * 900-1199 opens it as a dialog, below 900 keeps the inline expansion that
     * the host's narrow modal needs. The window width stands in for the card
     * width because the card has no fixed parent width to observe.
     */
    function detectLayout() {
      try {
        const width = typeof window !== "undefined" ? Number(window.innerWidth) || 0 : 0;
        if (width >= 1200) return "wide";
        if (width >= 900) return "medium";
      } catch {
        // No window (tests, SSR): the inline layout is the safe default.
      }
      return "narrow";
    }

    function watchLayout(onChange) {
      try {
        if (typeof window === "undefined" || typeof window.addEventListener !== "function") return () => {};
        const handler = () => onChange(detectLayout());
        window.addEventListener("resize", handler);
        return () => window.removeEventListener("resize", handler);
      } catch {
        return () => {};
      }
    }

    function detectColorScheme() {
      try {
        if (typeof window !== "undefined" && window.matchMedia) {
          return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
        }
      } catch {
        // A host without matchMedia keeps the light palette.
      }
      return "light";
    }

    function watchColorScheme(onChange) {
      try {
        if (typeof window === "undefined" || !window.matchMedia) return () => {};
        const mq = window.matchMedia("(prefers-color-scheme: dark)");
        const handler = (event) => onChange(event.matches ? "dark" : "light");
        if (typeof mq.addEventListener === "function") {
          mq.addEventListener("change", handler);
          return () => mq.removeEventListener("change", handler);
        }
      } catch {
        // Older engines: no live switching, the initial value still applies.
      }
      return () => {};
    }

    const ui = {
      page: {
        display: "flex",
        flexDirection: "column",
        gap: 14,
        padding: "14px 16px 18px",
        // Wide enough for the list + detail split at 1280; the host modal keeps
        // its own nav column, so the width still has to be fluid below that.
        maxWidth: 1180,
        width: "100%",
        minWidth: 0,
        boxSizing: "border-box",
        background: "var(--tvt-bg, transparent)",
        color: "var(--tvt-ink, inherit)",
        borderRadius: "var(--tvt-radius, 0px)",
        fontSize: 14,
        lineHeight: 1.6,
      },
      header: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 },
      title: { margin: 0, fontSize: 20, lineHeight: "32px", fontWeight: 650, color: "var(--tvt-ink, inherit)" },
      actions: { display: "flex", alignItems: "center", gap: 8, flexShrink: 0 },
      sub: { margin: 0, fontSize: 13, color: "var(--tvt-muted, inherit)", opacity: "var(--tvt-dim, 0.72)", lineHeight: 1.5 },
      meta: {
        display: "flex",
        flexWrap: "wrap",
        gap: "4px 16px",
        fontSize: 12,
        color: "var(--tvt-muted, inherit)",
        opacity: "var(--tvt-dim, 0.7)",
      },
      card: {
        border: "1px solid var(--tvt-line, rgba(127,127,127,0.28))",
        background: "var(--tvt-surface, transparent)",
        borderRadius: "var(--tvt-radius, 10px)",
        padding: "14px 16px",
        display: "flex",
        flexDirection: "column",
        gap: 10,
        minWidth: 0,
      },
      cardTitle: { fontSize: 14, fontWeight: 650, color: "var(--tvt-ink, inherit)" },
      hint: { fontSize: 12, color: "var(--tvt-muted, inherit)", opacity: "var(--tvt-dim, 0.62)", lineHeight: 1.5 },
      switch: { display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontWeight: 650, fontSize: 13 },
      radio: { display: "flex", alignItems: "flex-start", gap: 8, cursor: "pointer", margin: 0 },
      field: { display: "flex", flexDirection: "column", gap: 4 },
      fieldLabel: { fontSize: 12, color: "var(--tvt-muted, inherit)", opacity: "var(--tvt-dim, 0.75)" },
      input: {
        width: "100%",
        boxSizing: "border-box",
        minHeight: 32,
        padding: "6px 9px",
        border: "1px solid var(--tvt-line, rgba(127,127,127,0.35))",
        borderRadius: 8,
        background: "var(--tvt-surface, transparent)",
        color: "var(--tvt-ink, inherit)",
      },
      // Native popup menus may use a different surface than the host's dark
      // page. Keep the host foreground/background pair together, with system
      // colors as a matched fallback when a host lacks these theme variables.
      option: { color: "var(--dsw-alias-label-primary, CanvasText)", backgroundColor: "var(--dsw-alias-bg-base, Canvas)" },
      toolbar: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 },
      error: { color: "var(--tvt-danger, #c44)", fontSize: 13 },
      saved: { fontSize: 12, opacity: 0.75 },
      /*
       * Everything below uses currentColor / inherited surfaces only: the panel
       * has to work in the host light theme and dark theme without a second
       * palette, and the prototype's fixed colours stay in the prototype.
       */
      tabRow: { display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" },
      tab: {
        appearance: "none",
        border: "1px solid var(--tvt-line, rgba(127,127,127,0.35))",
        background: "transparent",
        color: "var(--tvt-muted, inherit)",
        borderRadius: 999,
        padding: "4px 14px",
        fontSize: 13,
        lineHeight: "20px",
        cursor: "pointer",
      },
      tabActive: {
        borderColor: "var(--tvt-accent, currentColor)",
        color: "var(--tvt-accent, inherit)",
        fontWeight: 650,
        background: "var(--tvt-tint, rgba(127,127,127,0.16))",
      },
      bar: { height: 6, borderRadius: 3, background: "rgba(127,127,127,0.22)", overflow: "hidden" },
      barFill: { height: "100%", background: "currentColor", opacity: 0.55 },
      tag: {
        fontSize: 11,
        padding: "0 7px",
        borderRadius: 999,
        border: "1px solid var(--tvt-line, rgba(127,127,127,0.35))",
        background: "var(--tvt-subtle, transparent)",
        color: "var(--tvt-muted, inherit)",
        whiteSpace: "nowrap",
      },
      mono: {
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
        fontSize: 11,
        whiteSpace: "pre-wrap",
        wordBreak: "break-word",
      },
      stack: { display: "flex", flexDirection: "column", gap: 6 },
      muted: { fontSize: 12, color: "var(--tvt-muted, inherit)", opacity: "var(--tvt-dim, 0.7)", lineHeight: 1.45 },
      focusable: { outlineOffset: 2 },
      // Workspace strip: the one control that must stay visible above the
      // daily list, because every request is scoped to it.
      wsbar: {
        display: "flex",
        alignItems: "center",
        gap: 8,
        flexWrap: "wrap",
        fontSize: 12,
        padding: "6px 8px",
        border: "1px solid rgba(127,127,127,0.28)",
        borderRadius: 8,
      },
      wsLabel: { opacity: 0.75, whiteSpace: "nowrap" },
      wsPath: {
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
        fontSize: 11,
        opacity: 0.55,
        wordBreak: "break-all",
      },
      switchPrompt: {
        border: "1px solid rgba(180,140,20,0.55)",
        borderRadius: 8,
        padding: "8px 10px",
        fontSize: 12.5,
        lineHeight: 1.45,
      },
      // Receipts borrow the host's foreground only: a colour per state would
      // break in one of the two host themes.
      receiptRow: {
        display: "flex",
        alignItems: "flex-start",
        gap: 8,
        border: "1px solid rgba(127,127,127,0.28)",
        borderRadius: 8,
        padding: "7px 10px",
        fontSize: 12.5,
      },
      receiptStates: {
        pending: { borderStyle: "dashed" },
        saved: {},
        rejected: { borderWidth: 2 },
        waiting: { borderStyle: "dotted" },
        partial: { borderWidth: 2, borderStyle: "dashed" },
        failed: { borderWidth: 2, borderStyle: "double" },
      },
      receiptClose: {
        appearance: "none",
        border: 0,
        background: "transparent",
        color: "inherit",
        cursor: "pointer",
        fontSize: 14,
        lineHeight: "16px",
        opacity: 0.6,
        padding: 0,
      },
    };

    const chipUi = { ctx: null, sessions: null, dispose: null };
    const chipViewListeners = new Set();

    function subscribeChipView(fn) {
      chipViewListeners.add(fn);
      return () => chipViewListeners.delete(fn);
    }

    function refreshChipView(hint) {
      for (const fn of chipViewListeners) {
        try {
          fn(hint);
        } catch {
          // ignore
        }
      }
    }

    function setChipsTab(enabled) {
      const ctx = chipUi.ctx;
      const sessions = chipUi.sessions;
      if (!ctx || !sessions) return;
      if (enabled) {
        if (chipUi.dispose) return;
        chipUi.dispose = registerChipView(ctx, sessions);
        return;
      }
      if (!chipUi.dispose) return;
      try {
        chipUi.dispose();
      } catch {
        // already gone
      }
      chipUi.dispose = null;
    }

    async function syncChipsTabFromServer() {
      for (let i = 0; i < 10; i += 1) {
        try {
          const st = await api("/api/dsh-trivium/status");
          setChipsTab(st && st.chipsEnabled === true);
          return;
        } catch {
          await new Promise((ok) => setTimeout(ok, 200));
        }
      }
    }

    async function api(path, opts) {
      const resp = await fetch(path, opts);
      let data = null;
      try {
        data = await resp.json();
      } catch {
        data = null;
      }
      if (!resp.ok || (data && data.ok === false)) {
        /*
         * Keep the transport facts on the error: the receipt has to tell a
         * server rejection (400/409, with the server's code) from a network
         * failure that never reached the plugin.
         */
        const err = new Error((data && data.message) || "HTTP " + resp.status);
        err.status = resp.status;
        err.code = (data && data.code) || "";
        // The body carries what a 500 cannot say by itself: a partial import
        // reports how much landed and how to retry (F86-03 / A2).
        err.body = data || null;
        throw err;
      }
      return data;
    }

    function labeledInput(label, input) {
      return jsxs("label", {
        style: ui.field,
        children: [jsx("span", { style: ui.fieldLabel, children: label }), input],
      });
    }

    const emptyDocumentForm=()=>({sourceId:'',content:'',factId:'',quote:'',document:null,data:null,query:'',search:null,reference:null,busy:false,error:'',note:''});
    const emptyDirectoryImport=()=>({dir:'',preview:null,result:null,busy:false,error:''});
    const emptyTaskChanges=()=>({entityId:'',focus:'',resume:null,choices:[],result:null,busy:false,error:'',note:'',checkpoints:null});
    const emptySourceSearch=()=>({loaded:false,documents:[],next:null,picked:[],query:'',result:null,busy:false,error:''});

    /** Map the endpoint's error codes onto the same wording the card uses. */
    const entitySearchFailure = (err) => {
      const code = err?.code || "";
      if (!code) return err?.message;
      if (code === "WORKSPACE_NOT_OPEN") return L.entitySearchWorkspaceNotOpen;
      if (code === "ENTITY_SEARCH_WORKSPACE_REQUIRED") return L.workspaceUnavailable;
      if (code === "ENTITY_SEARCH_INVALID") return L.entitySearchInvalid;
      if (code === "ENTITY_SEARCH_ENTITY_NOT_FOUND") return L.entitySearchNotFound;
      if (code === "ENTITY_SEARCH_NAME_NOT_FOUND") return L.entitySearchNameNotFound;
      if (code === "ENTITY_SEARCH_NAME_AMBIGUOUS") return L.entitySearchNameAmbiguous;
      if (code === "ENTITY_SEARCH_ENTITY_UNAVAILABLE") return L.entitySearchUnavailable;
      if (/^ENTITY_SEARCH_(SCOPE|SOURCE|EMBEDDING)_CHANGED$/.test(code)) return L.entitySearchConflict;
      if (code === "ENTITY_SEARCH_WORK_LIMIT") return L.entitySearchBudget;
      if (code === "ENTITY_SEARCH_TIMEOUT" || code === "ENTITY_SEARCH_CANCELLED") return L.entitySearchTimeout;
      if (code === "ENTITY_SEARCH_RESPONSE_TOO_LARGE") return L.entitySearchTooLarge;
      if (code === "ENTITY_SEARCH_REVISION_INVALID") return L.readRevisionInvalid;
      if (code === "READ_BUSY" || code === "ENTITY_SEARCH_BUSY") return L.entitySearchBusy;
      if (code === "SNAPSHOT_NOT_FOUND") return L.readNoSnapshot;
      if (/^ENTITY_SEARCH_/.test(code)) return L.entitySearchFailed;
      return err?.message;
    };

    // The host loads one factory. Each panel owns its hooks and request
    // sequence here, including invalidation when the workspace changes.
    function useEntitySearch(currentCwd, workspacePath) {
      /*
       * Entity-scoped search is a separate explicit entry, not a fourth `kind`
       * of the fixed queries: it may call the embedding provider, returns two
       * candidate channels with incomparable scores, and has its own error set.
       */
      const [esEntityId, setEsEntityId] = react.useState("");
      const [esEntityName, setEsEntityName] = react.useState("");
      const [esQuery, setEsQuery] = react.useState("");
      const [esLimit, setEsLimit] = react.useState("5");
      const [esSemantic, setEsSemantic] = react.useState(false);
      const [esPackTokens, setEsPackTokens] = react.useState('0');
      const [esSource, setEsSource] = react.useState("live");
      const [esSnapshotId, setEsSnapshotId] = react.useState("");
      const [esResult, setEsResult] = react.useState(null);
      const [esError, setEsError] = react.useState(null);
      const [esBusy, setEsBusy] = react.useState(false);
      const esSeq = react.useRef(0);

      const clearEntitySearch = () => {
        esSeq.current += 1;
        setEsResult(null);
        setEsError(null);
        setEsBusy(false);
      };

      const entitySelector = () => {
        const entityName = esEntityName.trim();
        if (entityName) return entityName.length <= 160 ? { entityName } : null;
        const entityId = Number(esEntityId);
        return Number.isSafeInteger(entityId) && entityId > 0 ? { entityId } : null;
      };

      const runEntitySearch = async () => {
        const cwd = currentCwd();
        const selector = entitySelector();
        const limit = Number(esLimit);
        if (!cwd || !selector) return;
        if (!esQuery.trim() || !Number.isSafeInteger(limit) || limit < 1 || limit > 20) return;
        if (!Number.isSafeInteger(Number(esPackTokens)) || Number(esPackTokens) < 0 || Number(esPackTokens) > 2000) return;
        const seq = ++esSeq.current;
        setEsBusy(true);
        setEsError(null);
        setEsResult(null);
        // Only endpoint fields; snapshotId is part of the same body and stripped server-side.
        const body = { ...selector, query: esQuery.trim(), limit, semantic: esSemantic };
        if (Number(esPackTokens) > 0) body.packTokens = Number(esPackTokens);
        if (esSource === "snapshot") body.snapshotId = esSnapshotId.trim() || "latest";
        try {
          const result = await api(workspacePath("/api/dsh-trivium/entity-search", cwd), {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          });
          if (seq !== esSeq.current || currentCwd() !== cwd) return;
          setEsResult(result);
        } catch (err) {
          if (seq === esSeq.current && currentCwd() === cwd) {
            setEsError({ code: err.code, status: err.status, message: String(err.message || err),
              choices: Array.isArray(err.body?.choices) ? err.body.choices : [], choiceCount: err.body?.choiceCount });
          }
        } finally {
          if (seq === esSeq.current) setEsBusy(false);
        }
      };

      const entitySearchCard = () => {
        const input = (value, setter, extra = {}) => jsx("input", {
          value, disabled: esBusy, style: ui.input, ...extra,
          onChange: (e) => { clearEntitySearch(); setter(e.target.value); },
        });
        const select = (value, setter, options) => jsx("select", {
          value, disabled: esBusy, style: ui.input,
          onChange: (e) => { clearEntitySearch(); setter(e.target.value); },
          children: options.map(([key, label]) => jsx("option", { value: key, style: ui.option, children: label }, key)),
        });
        const limit = Number(esLimit);
        const ready = !!entitySelector() && esQuery.trim() !== ""
          && Number.isSafeInteger(limit) && limit >= 1 && limit <= 20
          && Number.isSafeInteger(Number(esPackTokens)) && Number(esPackTokens) >= 0 && Number(esPackTokens) <= 2000;
        const result = esResult;
        /*
         * Two channels, never merged: each carries its own truncation flag and
         * score scale. A single "best" list would imply a comparison the backend
         * does not make and a confidence it does not assess.
         */
        const semantic = result?.channels?.semantic;
        let semanticNote = null;
        if (semantic && semantic.status !== "ran") {
          if (result.degraded) semanticNote = t("entitySearchDegraded", { reason: semantic.reason || semantic.status });
          else if (semantic.status === "not_requested") semanticNote = L.entitySearchSemanticOff;
          else if (semantic.status === "skipped") semanticNote = L.entitySearchSemanticSkipped;
          else semanticNote = t("entitySearchSemanticStatus", { status: semantic.status });
        }
        const candidates = (rows, label, truncated) => {
          const list = rows || [];
          return jsxs("div", { style: { display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }, children: [
            jsxs("div", { style: { display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between" }, children: [
              jsx("strong", { style: { fontSize: 13 }, children: label + " · " + list.length }),
              truncated ? jsx("span", { style: { ...ui.hint, fontSize: 12 }, children: L.entitySearchTruncated }) : null,
            ] }),
            !list.length
              ? jsx("div", { style: ui.hint, children: L.entitySearchChannelEmpty })
              : jsx("div", {
                  style: { display: "flex", flexDirection: "column", gap: 8, maxHeight: 260, overflowY: "auto", minWidth: 0 },
                  children: list.map((row) => jsxs("div", {
                    style: { border: "1px solid var(--tvt-line, currentColor)", borderRadius: 8, padding: 10, overflowWrap: "anywhere" },
                    children: [
                      jsx("div", { style: { fontWeight: 600, fontSize: 13 }, children: "#" + row.id + " · " + (row.name || row.type) }),
                      jsx("div", { style: { ...ui.hint, fontSize: 12 }, children: [row.type, row.scoreKind, t("entitySearchScoreValue", { score: Number(row.score).toFixed(4) }), row.review].filter(Boolean).join(" · ") }),
                      row.text ? jsx("div", { style: { fontSize: 13, whiteSpace: "pre-wrap", marginTop: 4 }, children: row.text }) : null,
                      row.until ? jsx("div", { style: ui.hint, children: "until · " + row.until }) : null,
                      row.path && row.path.edges && row.path.edges.length
                        ? jsx("div", { style: { ...ui.hint, marginTop: 4 }, children: row.path.edges.map((edge) => "#" + edge.from + " —" + edge.label + "→ #" + edge.to).join(" ; ") })
                        : null,
                    ],
                  }, row.id)) }),
          ] });
        };
        return jsxs("section", {
          style: { ...ui.card, minWidth: 0 },
          children: [
            jsxs("div", { style: { display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between" }, children: [
              jsx("div", { style: ui.cardTitle, children: L.entitySearchTitle }),
              jsx("span", { style: { ...ui.hint, fontSize: 12 }, children: L.readOnly }),
            ] }),
            jsx("p", { style: { ...ui.hint, margin: 0 }, children: L.entitySearchHint }),
            jsxs("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 180px), 1fr))", gap: 10 }, children: [
              labeledInput(L.entitySearchEntityId, input(esEntityId, id => { setEsEntityId(id); setEsEntityName(""); }, { type: "number", min: 1, step: 1, placeholder: "42" })),
              labeledInput(L.entitySearchEntityName, input(esEntityName, name => { setEsEntityName(name); setEsEntityId(""); }, { maxLength: 160 })),
              labeledInput(L.entitySearchLimit, input(esLimit, setEsLimit, { type: "number", min: 1, max: 20, step: 1 })),
            ] }),
            labeledInput(L.entitySearchQuery, input(esQuery, setEsQuery, { placeholder: L.entitySearchQueryPh })),
            labeledInput(L.memoryPackBudget, input(esPackTokens, setEsPackTokens, { type: 'number', min: 0, max: 2000, step: 1 })),
            jsxs("label", { style: ui.switch, children: [
              jsx("input", {
                type: "checkbox", checked: esSemantic, disabled: esBusy,
                onChange: (e) => { clearEntitySearch(); setEsSemantic(e.target.checked); },
              }),
              jsx("span", { children: L.entitySearchSemantic }),
            ] }),
            jsx("div", { style: { ...ui.hint, paddingLeft: 22 }, children: L.entitySearchSemanticHint }),
            jsxs("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 180px), 1fr))", gap: 10 }, children: [
              labeledInput(L.readSource, select(esSource, setEsSource, [["live", L.readLive], ["snapshot", L.readSnapshot]])),
              esSource === "snapshot" ? labeledInput(L.readSnapshotId, input(esSnapshotId, setEsSnapshotId)) : null,
            ] }),
            esSource === "snapshot" ? jsx("div", { style: ui.hint, children: L.entitySearchSnapshotHint }) : null,
            jsx(Button, {
              variant: "primary", size: "sm",
              disabled: esBusy || !currentCwd() || !ready,
              title: ready ? undefined : L.entitySearchInvalid,
              onClick: runEntitySearch,
              children: esBusy ? L.entitySearchRunning : L.entitySearchRun,
            }),
            esError ? jsxs("div", { style: ui.error, role: "alert", children: [
              jsx("div", { children: entitySearchFailure(esError) }),
              jsx("code", { style: { fontSize: 12, overflowWrap: "anywhere" }, children: [esError.status, esError.code].filter(Boolean).join(" · ") }),
              esError.choiceCount > esError.choices.length ? jsx("div", { children: t("entitySearchMoreChoices", { count: esError.choiceCount, shown: esError.choices.length }) }) : null,
              ...esError.choices.map(choice => jsx(Button, { variant: "outline", size: "sm", onClick: () => {
                clearEntitySearch(); setEsEntityName(""); setEsEntityId(String(choice.id));
              }, children: `#${choice.id} · ${choice.name}` }, choice.id)),
            ] }) : null,
            result ? jsxs("div", { style: { display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }, children: [
              jsxs("div", { style: { ...ui.hint, paddingTop: 8, borderTop: "1px solid var(--tvt-line, currentColor)", overflowWrap: "anywhere" }, children: [
                jsx("strong", { children: result.source + " · " + (result.scope?.name || ("#" + result.entityId)) }),
                jsx("div", { children: (result.timeBasis === "snapshot-capture" ? L.readCapturedAt : L.readAsOf) + " · " + result.asOf }),
                result.snapshotId ? jsx("div", { children: result.snapshotId }) : null,
                jsx("div", { children: t("entitySearchScope", {
                  name: result.scope?.name || ("#" + result.entityId),
                  eligible: result.scope?.eligibleCount ?? 0,
                  raw: result.scope?.rawCount ?? 0,
                }) }),
                jsx("div", { children: t("entitySearchWork", {
                  nodes: result.work?.examinedNodes ?? 0,
                  edges: result.work?.examinedEdges ?? 0,
                  ms: Math.round(result.work?.cpuMs ?? 0),
                  calls: result.work?.embeddingCalls ?? 0,
                }) }),
              ] }),
              result.state === "scope_anchor_only" ? jsx("div", { style: ui.hint, children: L.entitySearchScopeAnchorOnly }) : null,
              result.state === "no_candidates" ? jsx("div", { style: ui.hint, children: L.entitySearchNoCandidates }) : null,
              jsx("div", { style: { ...ui.hint, fontWeight: 600 }, children: L.entitySearchAnswerability }),
              semanticNote ? jsx("div", { style: { ...ui.hint, color: "var(--tvt-warn, inherit)" }, role: "status", children: semanticNote }) : null,
              (result.warnings || []).filter(w => w.code === 'CURRENT_OUTSIDE_SCOPE').length
                ? jsx("div", { style: { ...ui.hint, color: "var(--tvt-warn, inherit)" }, children: t("entitySearchWarnings", { n: result.warnings.filter(w => w.code === 'CURRENT_OUTSIDE_SCOPE').length }) })
                : null,
              ...(result.warnings || []).filter(w => w.code === 'MULTIPLE_CURRENT_FACTS').map(w => jsx('div', { role: 'status', style: ui.hint,
                children: L.memoryAmbiguity + ' ' + w.name + ' · ' + w.ids.map(id => '#' + id).join(', ') }, w.ids.join(':'))),
              result.memoryPack ? jsxs('section', { style: ui.card, children: [
                jsx('strong', { children: L.memoryPackTitle + ' · ' + result.memoryPack.estimatedTokens + ' / ' + result.memoryPack.budgetTokens }),
                jsx('div', { style: ui.hint, children: L.memoryPackHint }),
                jsx('pre', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 12 }, children: result.memoryPack.context }),
                result.memoryPack.omittedIds?.length ? jsx('div', { style: ui.hint, children: 'ctx_read: ' + result.memoryPack.omittedIds.map(id => '#' + id).join(', ') }) : null,
              ] }) : null,
              candidates(result.textCandidates, L.entitySearchTextChannel, result.channels?.text?.truncated),
              candidates(result.semanticCandidates, L.entitySearchSemanticChannel, result.channels?.semantic?.truncated),
            ] }) : !esBusy && !esError ? jsx("div", { style: ui.hint, children: L.entitySearchIdle }) : null,
          ],
        });
      };

      const reset = () => {
        clearEntitySearch();
        setEsEntityId("");
        setEsEntityName("");
        setEsQuery("");
        setEsPackTokens("0");
        setEsSnapshotId("");
      };
      return { render: entitySearchCard, result: esResult, clear: clearEntitySearch, reset };
    }

    function useTaskChanges(currentCwd, nodeInfoGeneration, esResult) {
      const [taskChanges,setTaskChanges]=react.useState(emptyTaskChanges);
      const taskChangeSeq=react.useRef(0);

      const runTaskChanges = async (action = 'preview', saved) => {
        const cwd = currentCwd(), generation = nodeInfoGeneration.current;
        const entityId = saved?.entityId ?? Number(taskChanges.entityId), preview = taskChanges.result;
        const resume = action === 'resume', list = action === 'list', reading = list || resume || action === 'preview';
        const token = action === 'forget' ? saved?.forgetRevision ?? preview?.forgetRevision : preview?.viewRevision;
        if (!cwd || taskChanges.busy || (resume && !taskChanges.entityId.trim()) || (!resume && !list && (!Number.isSafeInteger(entityId) || entityId <= 0))
            || (!reading && (!token || (!saved && (preview?.scope?.entityId !== entityId || preview.cwd !== cwd))))) return;
        const seq = ++taskChangeSeq.current;
        const isCurrent = () => seq === taskChangeSeq.current && cwd === currentCwd() && generation === nodeInfoGeneration.current;
        setTaskChanges(p => ({...p, busy:true, error:'', note:'', choices:[], resume:null, ...(action==='preview'||resume ? {result:null} : {})}));
        try {
          const params = new URLSearchParams({cwd, ...(action==='preview' ? {entityId} : {})});
          if (resume) {
            const label = taskChanges.entityId.trim();
            const selector = /^[1-9]\d*$/.test(label) ? {entityId} : {entityName:label};
            const value = await api('/api/dsh-trivium/task-resume?' + params, {
              method:'POST', headers:{'content-type':'application/json'},
              body:JSON.stringify({...selector,query:taskChanges.focus.trim() || 'resume task'}),
            });
            if (isCurrent()) setTaskChanges(p=>({...p,busy:false,entityId:String(value.scope.entityId),resume:value}));
            return;
          }
          const result = await api('/api/dsh-trivium/task-changes?' + params, reading ? undefined : {
            method:'POST', headers:{'content-type':'application/json'},
            body:JSON.stringify({entityId,viewRevision:token,action}),
          });
          if (isCurrent()) setTaskChanges(p => {
            if (list) return {...p,busy:false,checkpoints:result.checkpoints};
            if (action==='forget') return {...p,busy:false,note:L.taskChangeForgotten,
              result:p.result?.scope?.entityId===entityId?null:p.result,
              checkpoints:p.checkpoints?.filter(item=>item.entityId!==entityId)??null};
            return {...p,busy:false,result,
              ...(result.receipt?.action==='remembered'?{note:L.taskChangeRemembered,checkpoints:null}:{})};
          });
        } catch (error) {
          if (isCurrent()) setTaskChanges(p => ({...p,busy:false,result:action==='list'?p.result:null,
            choices:Array.isArray(error.body?.choices)?error.body.choices:[],
            ...(action==='forget'?{checkpoints:null}:{}),
            error:error.code === 'TASK_CHANGES_PREVIEW_CHANGED' ? L.taskChangeConflict : entitySearchFailure(error)}));
        }
      };
      const setTaskChangeEntity = entityId => {
        taskChangeSeq.current += 1;
        setTaskChanges(p=>({...emptyTaskChanges(),entityId,focus:p.focus,checkpoints:p.checkpoints}));
      };
      const taskChangesCard = () => {
        const {entityId, result, busy, error, note, checkpoints, focus, resume, choices} = taskChanges;
        const id = Number(entityId);
        const selectable = esResult?.source === 'live' && esResult.entityId;
        return jsxs('div', {'data-page-card':'task-changes', style:ui.card, children:[
          jsx('div', {style:ui.cardTitle, children:L.taskChangesTitle}),
          jsx('div', {style:ui.hint, children:L.taskChangesHint}),
          jsx('input', {'aria-label':L.taskChangesEntity, placeholder:L.taskChangesEntity, maxLength:160,
            value:entityId, disabled:busy, onChange:event=>setTaskChangeEntity(event.target.value)}),
          jsx('input', {'aria-label':L.taskFocus,placeholder:L.taskFocus,maxLength:1024,value:focus,disabled:busy,
            onChange:event=>{const value=event.target.value;setTaskChanges(p=>({...p,focus:value,resume:null,error:''}));}}),
          jsxs('div', {style:{display:'flex',gap:8,flexWrap:'wrap'}, children:[
            selectable ? jsx(Button, {variant:'outline',size:'sm',disabled:busy,onClick:()=>setTaskChangeEntity(String(selectable)),children:L.taskChangesUseEntity}) : null,
            jsx(Button,{variant:'outline',size:'sm',disabled:busy||!currentCwd()||!entityId.trim(),onClick:()=>runTaskChanges('resume'),children:L.taskResume}),
            jsx(Button, {variant:'outline',size:'sm',disabled:busy||!currentCwd()||!/^[1-9]\d*$/.test(entityId)||!Number.isSafeInteger(id),
              onClick:()=>runTaskChanges(),children:L.taskChangePreview}),
            result ? jsx(Button, {variant:'outline',size:'sm',disabled:busy,onClick:()=>runTaskChanges('remember'),children:L.taskChangeRemember}) : null,
            result?.forgetRevision ? jsx(Button, {variant:'outline',size:'sm',disabled:busy,onClick:()=>runTaskChanges('forget'),children:L.taskChangeForget}) : null,
            jsx(Button,{variant:'outline',size:'sm',disabled:busy||!currentCwd(),onClick:()=>runTaskChanges('list'),children:L.taskChangeList}),
          ]}),
          error ? jsx('div',{role:'alert',children:error}) : null,
          note ? jsx('div',{role:'status',children:note}) : null,
          ...choices.map(choice=>jsx(Button,{variant:'outline',size:'sm',onClick:()=>setTaskChangeEntity(String(choice.id)),
            children:'#'+choice.id+' · '+choice.name},choice.id)),
          resume ? jsxs('div',{style:{overflowWrap:'anywhere'},children:[
            jsx('div',{role:'status',children:[resume.scope.name,L.taskChangeStates[resume.state],resume.checkpointAt,
              L.estimate+' '+resume.estimatedTokens+'/'+resume.budgetTokens+' tokens'].filter(Boolean).join(' · ')}),
            resume.scopeGaps ? jsx('div',{children:L.taskChangeScopeGap}) : null,
            resume.evidenceIncomplete ? jsx('div',{children:L.taskIncomplete}) : null,
            ...resume.facts.map(row=>jsxs('div',{style:{paddingTop:8},children:[
              jsx('strong',{children:[row.review?.length?L.taskReview:'',row.replaces?.map(id=>'#'+id).join(', '),
                row.replaces?'→':'','#'+row.id,row.name,L.taskChangeKinds[row.change],row.until].filter(Boolean).join(' ')}),
              row.review?.length ? jsx('div',{children:row.review.map(reason=>L.taskReviewReasons[reason]||reason).join(' · ')}) : null,
              jsx('div',{style:{whiteSpace:'pre-wrap'},children:row.text}),
              ...(row.evidence||[]).map(link=>jsx('div',{style:ui.hint,children:'#'+link.evidenceId+' · '+(L.documentStates[link.status]||link.status)},link.evidenceId)),
            ]},row.id)),
            ...resume.retired.map(row=>jsx('div',{children:'#'+row.retiredId+' · '+L.taskChangeKinds[row.reason]},row.retiredId)),
            jsx('div',{style:ui.hint,children:t('taskOmitted',{facts:resume.omittedFacts,retired:resume.omittedRetired})}),
            resume.omittedReview ? jsx('div',{children:t('taskReviewOmitted',{count:resume.omittedReview})}) : null,
            jsxs('details',{children:[jsx('summary',{children:L.taskContext}),jsx('pre',{style:{whiteSpace:'pre-wrap'},children:resume.context})]}),
          ]}) : null,
          checkpoints && !checkpoints.length ? jsx('div',{role:'status',children:L.taskChangeStates.no_checkpoint}) : null,
          ...(checkpoints||[]).map(item=>jsxs('div',{style:{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'},children:[
            jsx('span',{children:'#'+item.entityId+' · '+item.savedAt}),
            jsx(Button,{variant:'outline',size:'sm',disabled:busy,onClick:()=>setTaskChangeEntity(String(item.entityId)),children:L.taskChangeChoose}),
            jsx(Button,{variant:'outline',size:'sm',disabled:busy,onClick:()=>runTaskChanges('forget',item),children:L.taskChangeForget}),
          ]},item.entityId)),
          result ? jsxs('div', {children:[
            jsx('div',{role:'status',children:[result.scope?.name || '#'+entityId,L.taskChangeStates[result.state],result.checkpointAt].filter(Boolean).join(' · ')}),
            result.scopeGaps ? jsx('div',{style:ui.hint,children:L.taskChangeScopeGap}) : null,
            result.changes?.length ? jsx('ul',{style:{maxHeight:250,overflowY:'auto'},children:result.changes.map((change,index)=>{
              const candidate = change.replacement || change;
              return jsxs('li',{style:{overflowWrap:'anywhere',paddingBottom:8},children:[
                jsx('strong',{children:(L.taskChangeKinds[change.kind]||change.kind)+' · #'+change.id+(change.replacement?' → #'+candidate.id:'')}),
                candidate.name ? jsx('span',{children:' · '+candidate.name}) : null,
                candidate.text ? jsx('div',{style:{whiteSpace:'pre-wrap'},children:candidate.text}) : null,
              ]},change.kind+':'+change.id+':'+index);
            })}) : null,
          ]}) : null,
        ]});
      };

      const reset = () => {
        taskChangeSeq.current++;
        setTaskChanges(emptyTaskChanges());
      };
      const invalidateResume = () => {
        taskChangeSeq.current++;
        setTaskChanges(p => ({ ...p, busy: false, resume: null }));
      };
      return { render: taskChangesCard, reset, invalidateResume };
    }

    const mergeCitationPages = (previous, incoming) => {
      const cached = previous?.citationCache || previous;
      const page = incoming.links || [];
      const pageIds = new Set(page.map(link=>String(link.evidenceId)));
      const byId = new Map([...(cached?.links||[]),...page].map(link=>[String(link.evidenceId),link]));
      const perId = new Map();
      for (const group of [...(cached?.citationGroups||[]),...(incoming.citationGroups||[])]) {
        for (const id of group.evidenceIds) perId.set(String(id),group.key);
      }
      const keyOf = link => {
        const id = String(link.evidenceId);
        return perId.get(id) || 'single:'+id;
      };
      const membership = links => {
        const groups = new Map();
        for (const link of links) {
          const key = keyOf(link);
          if (!groups.has(key)) groups.set(key,[]);
          groups.get(key).push(link.evidenceId);
        }
        return [...groups].map(([key,evidenceIds])=>({key,evidenceIds}));
      };
      const retained = [...byId.values()].slice(-120);
      const pageKeys = new Set(page.map(keyOf));
      // Keep normal page navigation: only exact citation siblings of a
      // group on this page are brought forward from older loaded pages.
      const links = [...page, ...retained.filter(link=>!pageIds.has(String(link.evidenceId))&&pageKeys.has(keyOf(link)))];
      return {...previous,...incoming,links,citationWindowDropped:previous?.citationWindowDropped||byId.size>retained.length,
        citationCache:{links:retained,citationGroups:membership(retained)},citationGroups:membership(links)};
    };

    function useDocumentEvidence(currentCwd, nodeInfoGeneration, askConfirm, invalidateReads) {
      const [documentForm,setDocumentForm]=react.useState(emptyDocumentForm);
      const documentSeq=react.useRef(0);
      const [directoryImport,setDirectoryImport]=react.useState(emptyDirectoryImport);
      const directorySeq=react.useRef(0);
      const [sourceSearch,setSourceSearch]=react.useState(emptySourceSearch);
      const sourceSearchSeq = react.useRef(0);

      const documentAction=async (action,selection)=>{
        const scope=currentCwd(),generation=nodeInfoGeneration.current;
        if(!scope||documentForm.busy)return;
        const reviewing = action === 'resolve' || action === 'reopen';
        if (action === 'resolve') {
          const confirmed = await askConfirm({title:L.documentResolve,confirmLabel:L.documentResolve,
            body:L.documentReviewHint+' #'+selection.factId+' · '+selection.sourceId});
          if (!confirmed || scope !== currentCwd() || generation !== nodeInfoGeneration.current) return;
        }
        const pageRequest = action === 'moreSources' || action === 'moreLinks';
        const seq=++documentSeq.current;
        setDocumentForm(p=>({...p,busy:true,error:'',note:''}));
        try {
          let result;
          if(action==='search') {
            const params=new URLSearchParams({cwd:scope,documentId:documentForm.document.document_id,
              revision:documentForm.document.revision,query:documentForm.query});
            result=await api('/api/dsh-trivium/document-evidence?'+params);
          } else if(action==='load' || pageRequest) {
            const params=new URLSearchParams({cwd:scope,groupCitations:'1'});
            const filter=action==='moreLinks' ? documentForm.data.linkScope || documentForm : selection || documentForm;
            if(filter.sourceId)params.set('sourceId',filter.sourceId);
            if(filter.factId)params.set('factId',filter.factId);
            if(action==='moreSources')params.set('documentAfter',documentForm.data.nextDocumentAfter);
            if(action==='moreLinks')params.set('evidenceAfter',documentForm.data.nextEvidenceAfter);
            result=await api('/api/dsh-trivium/document-evidence?'+params);
          } else {
            const request=reviewing ? {action,evidenceId:selection.evidenceId,reviewRevision:selection.reviewRevision}
              :action==='save'?{action,sourceId:documentForm.sourceId,content:documentForm.content,
              ...(documentForm.document?{documentId:Number(documentForm.document.document_id),expectedRevision:documentForm.document.revision}:{})}
              :{action,factId:Number(documentForm.factId),documentId:Number(documentForm.document?.document_id),revision:documentForm.document?.revision,quote:documentForm.quote,
                ...(documentForm.reference?{reference:documentForm.reference}:{})};
            result=await api('/api/dsh-trivium/document-evidence?'+new URLSearchParams({cwd:scope,groupCitations:'1'}),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(request)});
          }
          if(seq!==documentSeq.current||scope!==currentCwd()||generation!==nodeInfoGeneration.current)return;
          if (reviewing || action==='save' || action==='attach') {
            invalidateReads();
          }
          setDocumentForm(p=>({...p,busy:false,error:'',note:reviewing||action==='save'||action==='attach'?L.documentSaved:'',
            ...(selection&&!reviewing?{...selection,content:''}:{}),
            ...(action==='search'?{search:result}:action==='load'||action==='save'?{search:null,reference:null,quote:''}:{}),
            ...(result.document?{document:result.document,sourceId:result.document.source_id,content:result.document.content}:{}),
            ...(action==='load'?{data:result,document:result.document || null}:{}),
            ...(pageRequest?{data:action==='moreLinks'?mergeCitationPages(p.data,result):{...p.data,...result}}:{}),
            ...(result.review?{data:{...p.data,...result.review,nextDocumentAfter:null,citationCache:null,citationWindowDropped:false,
              linkScope:action==='save'?{sourceId:p.sourceId}:{factId:reviewing?result.factId:p.factId}}}:{}),
            ...(result.reviewUnavailable?{data:null,error:result.warning}:{})}));
        }catch(error){if(seq===documentSeq.current&&scope===currentCwd()&&generation===nodeInfoGeneration.current)setDocumentForm(p=>({...p,busy:false,search:null,error:String(error.message||error)}));}
      };
      const directoryAction=async action=>{
        const scope=currentCwd(),generation=nodeInfoGeneration.current;
        const {dir,preview,busy}=directoryImport;
        const confirming=action==='confirm';
        if(!scope||busy||!dir.trim()||(confirming&&!preview))return;
        const seq=++directorySeq.current;
        const current=()=>seq===directorySeq.current&&scope===currentCwd()&&generation===nodeInfoGeneration.current;
        setDirectoryImport(p=>({...p,busy:true,error:'',result:null,preview:confirming?p.preview:null}));
        try {
          const endpoint='/api/dsh-trivium/document-evidence/directory?';
          const params=new URLSearchParams({cwd:scope,...(!confirming?{dir:dir.trim()}: {})});
          const result=await api(endpoint+params,confirming?{method:'POST',headers:{'content-type':'application/json'},
            body:JSON.stringify({dir:dir.trim(),previewId:preview.previewId})}:undefined);
          if (!current()) return;
          if (confirming && result.updated?.length) {
            invalidateReads();
            documentSeq.current++;
            setDocumentForm(p=>({...p,busy:false,data:null,search:null}));
          }
          setDirectoryImport(p=>({...p,busy:false,preview:confirming?null:result,result:confirming?result:null}));
        }catch(error){
          if(!current())return;
          const message=error.code==='DOCUMENT_DIRECTORY_CHANGED'?L.directoryChanged: error.code==='DOCUMENT_DIRECTORY_SCOPE'?L.directoryScope:String(error.message||error);
          setDirectoryImport(p=>({...p,busy:false,preview:null,error:message}));
        }
      };

      const directoryControls=()=>{
        const {dir,preview,result,busy,error}=directoryImport;
        const receipt=preview||result;
        const review=(sourceId,factId='')=>documentAction('load',{sourceId,factId:String(factId)});
        const changes=preview && (preview.counts.added+preview.counts.updated>0);
        return jsxs('details',{'data-document-directory':true,children:[
          jsx('summary',{children:L.directoryImport}),
          jsx('div',{style:ui.hint,children:L.directoryHint}),
          jsx('a',{href:'https://github.com/QWQcool/dsh-trivium/blob/main/docs/'+L.workspaceMoveGuideFile,
            target:'_blank',rel:'noreferrer',children:L.workspaceMoveGuide}),
          jsx('input',{'aria-label':L.directoryPath,placeholder:'docs/runbooks',value:dir,maxLength:1024,disabled:busy,
            onChange:event=>setDirectoryImport({...emptyDirectoryImport(),dir:event.target.value})}),
          jsx(Button,{variant:'outline',size:'sm',disabled:busy||!dir.trim()||!currentCwd(),onClick:()=>directoryAction('preview'),children:L.directoryPreview}),
          error?jsx('div',{role:'alert',children:error}):null,
          receipt?jsx('div',{role:'status',children:[result?L.directoryResult:receipt.directory,
            ...Object.entries(receipt.counts).map(([key,value])=>`${L.directoryCounts[key]} ${value}`)].join(' · ')}):null,
          ...(preview?.files||[]).map(file=>jsx('div',{style:ui.hint,children:`${L.directoryActions[file.action]} · ${file.path}`},file.path)),
          preview?jsx(Button,{variant:'outline',size:'sm',disabled:busy||!changes,onClick:()=>directoryAction('confirm'),children:L.directoryConfirm}):null,
          ...(result ? [...result.added,...result.updated] : []).map(file=>jsxs('div',{style:ui.hint,children:[
            jsx('span',{children:file.path}),
            jsx(Button,{variant:'outline',size:'sm',disabled:documentForm.busy,onClick:()=>review(file.sourceId),children:L.directoryView}),
            file.affectedFactIds?.length?jsxs('div',{children:[L.directoryAffected,
              ...file.affectedFactIds.map(id=>jsx(Button,{variant:'outline',size:'sm',disabled:documentForm.busy,
                'aria-label':`${L.directoryAffected} #${id}`,onClick:()=>review(file.sourceId,id),children:`#${id}`},id))]}):null,
            file.moreLinks?jsx('div',{children:L.directoryMore}):null,
            file.reviewUnavailable?jsx('div',{role:'status',children:L.directoryReviewUnavailable}):null,
          ]},file.sourceId)),
          receipt?.skipped?.length?jsxs('details',{children:[jsx('summary',{children:`${L.directoryCounts.skipped} ${receipt.skipped.length}`}),
            ...receipt.skipped.map(({path,reason},index)=>jsx('div',{style:ui.hint,children:`${path} · ${L.directoryReasons[reason]||reason}`},index))]}):null,
        ]});
      };
      const chooseDocumentFile=async event=>{
        const input=event.currentTarget || event.target,file=input.files?.[0],scope=currentCwd(),generation=nodeInfoGeneration.current;
        input.value='';
        if(!file||!scope||documentForm.busy)return;
        const seq=++documentSeq.current;
        const current=()=>seq===documentSeq.current&&scope===currentCwd()&&generation===nodeInfoGeneration.current;
        setDocumentForm(p=>({...p,busy:true,error:'',note:''}));
        try {
          if(!/\.(?:md|markdown|txt)$/iu.test(file.name)||file.size<=0||file.size>65536)throw new Error(L.documentFileInvalid);
          const bytes=await file.arrayBuffer();
          if(bytes.byteLength>65536)throw new Error(L.documentFileInvalid);
          const content=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
          if(!content.trim()||/[\x00-\x08\x0b\x0c\x0e-\x1f]/u.test(content))throw new Error(L.documentFileInvalid);
          if(current())setDocumentForm(p=>{
            const sourceId=p.sourceId.split('/').at(-1)===file.name?p.sourceId:file.name;
            return {...p,sourceId,content,quote:'',reference:null,search:null,busy:false,note:L.documentFileReady,
              ...(sourceId===p.sourceId?{}:{document:null,data:null})};
          });
        } catch { if(current())setDocumentForm(p=>({...p,busy:false,error:L.documentFileInvalid})); }
      };
      const documentLine=position=>position ? `${L.documentRange} ${position.line}:${position.column}` : '';
      const sourceSearchAction = async (action) => {
        const cwd = currentCwd(), generation = nodeInfoGeneration.current;
        const {busy, next, picked, query} = sourceSearch;
        if (!cwd || busy || (action === 'more' && !next) || (action === 'search' && (!picked.length || !query.trim()))) return;
        const seq = ++sourceSearchSeq.current;
        const isCurrent = () => seq === sourceSearchSeq.current && cwd === currentCwd() && generation === nodeInfoGeneration.current;
        setSourceSearch(p=>({...p,busy:true,error:'',result:null}));
        try {
          const result = action === 'search'
            ? await api('/api/dsh-trivium/document-evidence/search-sources?'+new URLSearchParams({cwd}), {
                method:'POST',headers:{'content-type':'application/json'},
                body:JSON.stringify({sources:picked,query:query.trim()}),
              })
            : await api('/api/dsh-trivium/document-evidence?'+new URLSearchParams({cwd,sourcesOnly:'1',
                ...(action === 'more' ? {documentAfter:next} : {})}));
          if (isCurrent()) setSourceSearch(p=>({...p,busy:false,...(action === 'search' ? {result} : {
            loaded:true, documents:result.documents||[], next:result.nextDocumentAfter, picked:action==='more'?p.picked:[],
          })}));
        } catch (error) {
          if (isCurrent()) setSourceSearch(p=>({...p,busy:false,error:String(error.message||error)}));
        }
      };
      const toggleEvidenceSource = document => setSourceSearch(p => {
        const at = p.picked.findIndex(source => source.documentId === document.documentId);
        if (at === -1 && p.picked.length >= 8) return p;
        const selection = {sourceId:document.sourceId,documentId:document.documentId,revision:document.revision};
        return {...p, result:null, error:'', picked:at===-1 ? [...p.picked, selection] : p.picked.filter((_,i)=>i!==at)};
      });
      const sourceSearchControls = () => {
        const {loaded, picked, documents, next, busy, query, error, result} = sourceSearch;
        return jsxs('details', {'data-document-source-search':true,children:[
          jsx('summary',{children:L.documentSourceSearchTitle}),
          jsx('div',{style:ui.hint,children:L.documentSourceSearchHint}),
          jsx(Button,{variant:'outline',size:'sm',disabled:busy||!currentCwd(),onClick:()=>sourceSearchAction('load'),children:L.documentLoadSources}),
          loaded && !documents.length ? jsx('div',{role:'status',children:L.documentNoSources}) : null,
          ...documents.map(document=>{
            const checked = picked.some(source=>source.documentId===document.documentId);
            return jsxs('label',{style:{display:'block',overflowWrap:'anywhere',padding:'3px 0'},children:[
              jsx('input',{type:'checkbox',checked,disabled:busy||(!checked&&picked.length>=8),onChange:()=>toggleEvidenceSource(document)}),
              ' '+document.sourceId+' · #'+document.documentId,
            ]},document.documentId);
          }),
          next ? jsx(Button,{variant:'outline',size:'sm',disabled:busy,onClick:()=>sourceSearchAction('more'),children:L.documentNextSource}) : null,
          picked.length ? jsx('div',{style:{...ui.hint,overflowWrap:'anywhere'},children:L.documentPickedSources+' · '+picked.map(source=>source.sourceId).join(' · ')}) : null,
          jsx('input',{'aria-label':L.documentSourceSearchQuery,placeholder:L.documentSourceSearchQuery,maxLength:256,value:query,disabled:busy,
            onChange:event=>setSourceSearch(p=>({...p,query:event.target.value,result:null,error:''}))}),
          jsx(Button,{variant:'outline',size:'sm',disabled:busy||!picked.length||!query.trim(),onClick:()=>sourceSearchAction('search'),children:L.documentSearchSources}),
          error ? jsx('div',{role:'alert',children:error}) : null,
          result && !result.fragments?.length ? jsx('div',{role:'status',children:L.documentNoFragments}) : null,
          result?.truncated ? jsx('div',{role:'status',children:L.documentSourceSearchTruncated}) : null,
          ...(result?.fragments||[]).map(fragment=>jsxs('div',{style:{...ui.hint,overflowWrap:'anywhere',padding:'6px 0'},children:[
            jsx('strong',{children:fragment.sourceId+' · '+documentLine(fragment.start)}),
            jsx('div',{children:L.documentRevisionLabel+' · '+fragment.revision}),
            jsx('div',{style:{whiteSpace:'pre-wrap'},children:fragment.text}),
            jsx(Button,{variant:'outline',size:'sm',disabled:documentForm.busy||!!documentForm.content&&documentForm.content!==documentForm.document?.content,
              title:documentForm.content&&documentForm.content!==documentForm.document?.content?L.documentSaveFirst:undefined,
              onClick:()=>documentAction('load',{sourceId:fragment.sourceId,factId:documentForm.factId}),children:L.documentOpenSource}),
          ]},fragment.documentId+':'+fragment.reference.start_byte+':'+fragment.reference.end_byte)),
        ]});
      };
      const citationCards = data => {
        const remaining = new Map((data?.links||[]).map(link=>[String(link.evidenceId),link]));
        const groups = [];
        for (const group of data?.citationGroups||[]) {
          const links = [];
          for (const id of group.evidenceIds) {
            const link = remaining.get(String(id));
            if (link) { remaining.delete(String(id)); links.push(link); }
          }
          if (links.length) groups.push({key:group.key,links});
        }
        for (const [id,link] of remaining) groups.push({key:'single:'+id,links:[link]});
        return groups.map(({key,links})=>{
          const first=links[0];
          return jsxs('div', {'data-document-citation-count':links.length,style:{...ui.hint,overflowWrap:'anywhere',padding:'6px 0'},children:[
            jsx('strong',{children:first.sourceId+(first.location?.start?' · '+documentLine(first.location.start):'')}),
            jsx('div',{style:{whiteSpace:'pre-wrap'},children:first.quote}),
            ...links.map(link=>jsxs('div',{children:[
              '#'+link.factId+' · '+(link.closed?L.documentClosed:link.needsReview?L.documentReview+' · '+(L.documentStates[link.status]||L.documentReview)
                :link.status==='source_unchanged'?L.documentExcerptUnchanged:L.documentCurrent),
              link.reviewCount ? jsx('div',{children:L.documentReviewCount+' · '+link.reviewCount+' · '+link.lastReview.at}) : null,
              link.reviewRevision ? jsx('div',{style:{whiteSpace:'pre-wrap'},children:L.documentFactNow+' · '+link.factText}) : null,
              link.comparison?jsxs('details',{children:[jsx('summary',{children:L.documentCompare+' · #'+link.factId}),
                jsx('div',{style:{overflowWrap:'anywhere'},children:L.documentPreviousQuote+' · '+link.comparison.previous.revision}),
                jsx('div',{style:{whiteSpace:'pre-wrap'},children:link.comparison.previous.text}),
                jsx('div',{children:(link.comparison.current.match==='same-excerpt'?L.documentCurrentQuote:L.documentNearby)+' · '+documentLine(link.comparison.current.start)}),
                jsx('div',{style:{whiteSpace:'pre-wrap'},children:link.comparison.current.text}),
                link.needsReview&&link.comparison.current.match==='same-excerpt'?jsx('div',{children:L.documentCheckContext}):null,
              ]}):null,
              link.reviewRevision ? jsx(Button,{variant:'outline',size:'sm',disabled:documentForm.busy,
                onClick:()=>documentAction(link.closed?'reopen':'resolve',link),
                children:link.closed?L.documentReopen:L.documentResolve}) : null,
            ]},link.evidenceId)),
          ]},key);
        });
      };

      const documentEvidenceCard=()=>jsxs('div',{'data-page-card':'document-evidence',style:ui.card,children:[
        jsx('div',{style:ui.cardTitle,children:L.documentTitle}),jsx('div',{style:ui.hint,children:L.documentHint}),
        directoryControls(),
        sourceSearchControls(),
        jsx('input',{key:currentCwd(),type:'file',accept:'.md,.markdown,.txt','aria-label':L.documentPick,disabled:documentForm.busy,onChange:chooseDocumentFile}),
        ...[['sourceId',L.documentSource],['factId',L.documentFact]].map(([key,label])=>jsx('input',{'aria-label':label,placeholder:label,value:documentForm[key],disabled:documentForm.busy,
          onChange:event=>setDocumentForm(p=>({...p,[key]:event.target.value,data:null,...(key==='sourceId'?{document:null,quote:'',reference:null,search:null}:{}),note:''}))},key)),
        jsx('textarea',{'aria-label':L.documentContent,placeholder:L.documentContent,rows:4,maxLength:65536,value:documentForm.content,disabled:documentForm.busy,onChange:event=>setDocumentForm(p=>({...p,content:event.target.value,search:null,reference:null,note:''}))}),
        jsx('textarea',{'aria-label':L.documentQuote,placeholder:L.documentQuote,rows:2,maxLength:2000,value:documentForm.quote,disabled:documentForm.busy,onChange:event=>setDocumentForm(p=>({...p,quote:event.target.value,reference:null,note:''}))}),
        jsxs('div',{style:{display:'flex',gap:8,flexWrap:'wrap'},children:[
          jsx(Button,{variant:'outline',size:'sm',disabled:documentForm.busy,onClick:()=>documentAction('load'),children:L.documentLoad}),
          jsx(Button,{variant:'outline',size:'sm',disabled:documentForm.busy||!documentForm.sourceId||!documentForm.content,onClick:()=>documentAction('save'),children:L.documentSave}),
          jsx(Button,{variant:'outline',size:'sm',disabled:documentForm.busy||!documentForm.document||documentForm.content!==documentForm.document.content||!documentForm.factId||!documentForm.quote,onClick:()=>documentAction('attach'),children:L.documentAttach}),
        ]}),
        documentForm.error?jsx('div',{role:'alert',children:documentForm.error}):null,
        documentForm.note?jsx('div',{role:'status',children:documentForm.note}):null,
        documentForm.document&&documentForm.content!==documentForm.document.content?jsx('div',{role:'status',children:L.documentSaveFirst}):null,
        documentForm.document?jsxs('div',{children:[
          jsx('input',{'aria-label':L.documentSearchQuery,placeholder:L.documentSearchQuery,maxLength:256,value:documentForm.query,disabled:documentForm.busy,
            onChange:event=>setDocumentForm(p=>({...p,query:event.target.value,search:null}))}),
          jsx(Button,{variant:'outline',size:'sm',disabled:documentForm.busy||documentForm.content!==documentForm.document.content||!documentForm.query.trim(),
            onClick:()=>documentAction('search'),children:L.documentSearch}),
          documentForm.search&&!documentForm.search.fragments?.length?jsx('div',{role:'status',children:L.documentNoFragments}):null,
          ...(documentForm.search?.fragments || []).map(fragment=>jsxs('div',{style:ui.hint,children:[
            jsx('div',{children:documentLine(fragment.start)}),jsx('div',{style:{whiteSpace:'pre-wrap'},children:fragment.text}),
            jsx(Button,{variant:'outline',size:'sm',disabled:documentForm.busy,onClick:()=>setDocumentForm(p=>({...p,quote:fragment.text,reference:fragment.reference})),children:L.documentUseFragment}),
          ]},fragment.reference.start_byte)),
          documentForm.search?.context?jsx('textarea',{readOnly:true,rows:3,'aria-label':L.documentContext,value:documentForm.search.context}):null,
        ]}):null,
        ...(documentForm.data?.documents || []).map(d=>jsx('div',{style:ui.hint,children:`${d.sourceId} · #${d.documentId}`},d.documentId)),
        documentForm.data?.nextDocumentAfter ? jsx(Button, {variant:'outline',size:'sm',disabled:documentForm.busy,
          onClick:()=>documentAction('moreSources'),children:L.documentNextSource}) : null,
        documentForm.data?.reviewFactIds?.length ? jsx('div',{role:'status',
          children:`${L.documentReviewFacts} · ${documentForm.data.reviewFactIds.map(id=>'#'+id).join(', ')}`}) : null,
        documentForm.data?.citationWindowDropped ? jsx('div',{role:'status',children:L.documentCitationWindow}) : null,
        ...citationCards(documentForm.data),
        documentForm.data?.nextEvidenceAfter ? jsx(Button, {variant:'outline',size:'sm',disabled:documentForm.busy,
          onClick:()=>documentAction('moreLinks'),children:L.documentNextLink}) : null,
      ]});

      const reset = () => {
        documentSeq.current++;
        directorySeq.current++;
        sourceSearchSeq.current++;
        setDocumentForm(emptyDocumentForm());
        setDirectoryImport(emptyDirectoryImport());
        setSourceSearch(emptySourceSearch());
      };
      return { render: documentEvidenceCard, reset };
    }

    function TriviumCard() {
      useT();
      const [status, setStatus] = react.useState(null);
      const [nodes, setNodes] = react.useState([]);
      const [type, setType] = react.useState("");
      const [q, setQ] = react.useState("");
      /*
       * The narrow host gives the list roughly 420px. Search is what people use on
       * every visit; the type switch and the two visibility toggles are occasional,
       * so they live behind one disclosure instead of competing for that width.
       */
      const [filtersOpen, setFiltersOpen] = react.useState(false);
      const [showStale, setShowStale] = react.useState(false);
      const [aboutId, setAboutId] = react.useState("");
      const [expanded, setExpanded] = react.useState(null);
      const [error, setError] = react.useState("");
      const [busy, setBusy] = react.useState(false);
      const [saved, setSaved] = react.useState(false);
      const [recallMode, setRecallMode] = react.useState("off");
      const [extractEnabled, setExtractEnabled] = react.useState(true);
      // Rule rows of the "tool X failed then succeeded" shape. On unless the
      // operator turned them off; they describe a debugging step, not a fact.
      const [toolRecovery, setToolRecovery] = react.useState(true);
      // Injection allowance for one user turn. An empty box uses the engine
      // default; an explicit zero disables injection.
      const [turnTokenBudget, setTurnTokenBudget] = react.useState("300");
      const [chipsEnabled, setChipsEnabled] = react.useState(false);
      const [sessionLayerEnabled, setSessionLayerEnabled] = react.useState(false);
      const [gitSidecarEnabled, setGitSidecarEnabled] = react.useState(false);
      const [pluginLocale, setPluginLocale] = react.useState("host");
      const [configPanelOpen, setConfigPanelOpen] = react.useState(false);
      const [embeddingEnabled, setEmbeddingEnabled] = react.useState(false);
      const [embeddingUrl, setEmbeddingUrl] = react.useState("");
      const [embeddingModel, setEmbeddingModel] = react.useState("text-embedding-3-small");
      const [embeddingQueryPrefix, setEmbeddingQueryPrefix] = react.useState("");
      const [embeddingDimensions, setEmbeddingDimensions] = react.useState("1536");
      const [embeddingRequestDimensions, setEmbeddingRequestDimensions] = react.useState(false);
      const [embeddingApiKey, setEmbeddingApiKey] = react.useState("");
      const [embeddingApiKeySet, setEmbeddingApiKeySet] = react.useState(false);
      const [embeddingBackfillResult, setEmbeddingBackfillResult] = react.useState(null);
      const [edits, setEdits] = react.useState({});
      const [mergeFrom, setMergeFrom] = react.useState({});
      const fileRef = react.useRef(null);
      const [buddyFiles, setBuddyFiles] = react.useState([]);
      const [buddyNote, setBuddyNote] = react.useState("");
      const [updateInfo, setUpdateInfo] = react.useState(null);
      const [updateBusy, setUpdateBusy] = react.useState(false);
      const persistSeq = react.useRef(0);
      const persistQueue = react.useRef(Promise.resolve());
      const editedFlags = react.useRef({});
      const loadSeq = react.useRef(0);
      /*
       * The panel owns the workspace it shows instead of following the server's
       * activeCwd: another session (or the desktop host) can switch while this
       * dialog stays open, and every request must keep pointing at one library.
       */
      const workspaceRef = react.useRef("");
      const selectedCwdRef = react.useRef("");
      const [selectedCwd, setSelectedCwd] = react.useState("");
      const [pendingSwitch, setPendingSwitch] = react.useState("");
      const [switchNote, setSwitchNote] = react.useState("");
      // Bounded, process-local: one entry per write the user can see, newest first.
      const [receipts, setReceipts] = react.useState([]);
      const receiptSeq = react.useRef(0);
      // A parsed file waiting for the user: nothing is written until they confirm.
      const [importPreview, setImportPreview] = react.useState(null);
      /*
       * One card, four pages (settings redesign 0.8.3+). The page is view state
       * only: no request depends on it, and every page reads the same workspace
       * selection, so switching pages cannot change which library is written.
       */
      const [page, setPage] = react.useState("memory");
      // The card follows the host scheme; the palette is published as CSS
      // variables on the root, never as global style overrides.
      const [scheme, setScheme] = react.useState(detectColorScheme);
      react.useEffect(() => watchColorScheme(setScheme), []);
      const [layout, setLayout] = react.useState(() =>
        typeof ResizeObserver === "undefined" ? detectLayout() : "narrow",
      );
      const pageRef = react.useRef(null);
      react.useEffect(() => {
        // The host settings modal is ~600px wide whatever the window is, so the
        // band has to come from the card's own width. The window width is only a
        // fallback for engines without ResizeObserver (and for the tests).
        if (typeof ResizeObserver === "undefined") return watchLayout(setLayout);
        const node = pageRef.current;
        if (!node) return undefined;
        const observer = new ResizeObserver((entries) => {
          const width = entries[0] && entries[0].contentRect ? entries[0].contentRect.width : 0;
          setLayout(width >= 1000 ? "wide" : width >= 720 ? "medium" : "narrow");
        });
        observer.observe(node);
        return () => observer.disconnect();
        // `status` is a dependency because the first render returns the loading
        // placeholder instead of the page: the observer has to attach after the
        // real root exists, not before it.
      }, [status]);
      // Ctrl/Cmd+K palette: open state, query and the highlighted row.
      const [paletteOpen, setPaletteOpen] = react.useState(false);
      const [paletteQuery, setPaletteQuery] = react.useState("");
      const [paletteIndex, setPaletteIndex] = react.useState(0);
      const paletteInputRef = react.useRef(null);
      const paletteRef = react.useRef(null);
      const detailRef = react.useRef(null);
      react.useEffect(() => {
        if (typeof window === "undefined" || typeof window.addEventListener !== "function") return undefined;
        const onKey = (event) => {
          const mod = event.metaKey || event.ctrlKey;
          if (!mod || String(event.key).toLowerCase() !== "k") return;
          event.preventDefault();
          setPaletteOpen(true);
          setPaletteQuery("");
          setPaletteIndex(0);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
      }, []);
      react.useEffect(() => {
        if (!paletteOpen) return undefined;
        // Focus moves into the palette and goes back where it came from on close.
        const previous = typeof document !== "undefined" ? document.activeElement : null;
        const el = paletteInputRef.current;
        if (el && typeof el.focus === "function") el.focus();
        return () => {
          if (previous && typeof previous.focus === "function") previous.focus();
        };
      }, [paletteOpen]);
      const [nodeTab, setNodeTab] = react.useState("content");
      const [detail, setDetail] = react.useState({});
      const [sourceInfo, setSourceInfo] = react.useState({});
      const [historyInfo, setHistoryInfo] = react.useState({});
      const [preview, setPreview] = react.useState(null);
      const [previewQuery, setPreviewQuery] = react.useState("");
      const [previewBusy, setPreviewBusy] = react.useState(false);
      const [readKind, setReadKind] = react.useState("currentFacts");
      const [readSource, setReadSource] = react.useState("live");
      const [readSnapshotId, setReadSnapshotId] = react.useState("");
      const [readName, setReadName] = react.useState("");
      const [readNodeId, setReadNodeId] = react.useState("");
      const [readDirection, setReadDirection] = react.useState("both");
      const [readType, setReadType] = react.useState("");
      const [readLabel, setReadLabel] = react.useState("");
      const [readLimit, setReadLimit] = react.useState("50");
      const [readResult, setReadResult] = react.useState(null);
      const [readError, setReadError] = react.useState(null);
      const [readBusy, setReadBusy] = react.useState(false);
      const [readNote, setReadNote] = react.useState("");
      const readSeq = react.useRef(0);
      const [traces, setTraces] = react.useState([]);
      const [traceError, setTraceError] = react.useState("");
      const [corrections, setCorrections] = react.useState(null);
      // Bounded audit trail: write / merge / supersede / refuse / date adjustment.
      const [changes, setChanges] = react.useState(null);
      const [changeError, setChangeError] = react.useState("");
      const [changesLoading, setChangesLoading] = react.useState(false);
      // A late response must never restore another workspace's audit records.
      const changeSeq = react.useRef(0);
      /*
       * F88-01: the same rule for proposals, and it matters more here — a stale
       * list is not just wrong to look at, its rows carry ids that belong to the
       * *other* library. `proposalSeq` drops late responses; the scope stored with
       * the list lets a submit refuse a row that no longer matches the selector.
       */
      const proposalSeq = react.useRef(0);
      // Read-only "this turn" snapshot: delivery records live in the ledger.
      const [turn, setTurn] = react.useState(null);
      // Windows deferred by a lost lock or a failed run. Null = not loaded yet.
      const [pending, setPending] = react.useState(null);
      const pendingSeq = react.useRef(0);
      const [reviewBusy, setReviewBusy] = react.useState('');
      const [reviewNote, setReviewNote] = react.useState('');
      const [reviewError, setReviewError] = react.useState('');
      const [reviewEvidence, setReviewEvidence] = react.useState({});
      /*
       * P route: replacements waiting for a person. `null` means "not read yet",
       * an empty array means "read, nothing waiting" — the card must not turn
       * "we did not ask" into "there is nothing".
       */
      const [proposals, setProposals] = react.useState(null);
      const [proposalBusy, setProposalBusy] = react.useState("");
      const [proposalError, setProposalError] = react.useState("");
      // What the last decision actually did (A1): shown in the card, next to the
      // list it changed, not only in the activity feed below.
      const [proposalNote, setProposalNote] = react.useState("");
      const [integrity, setIntegrity] = react.useState(null);
      const [integrityBusy, setIntegrityBusy] = react.useState(false);
      const [showSuperseded, setShowSuperseded] = react.useState(false);
      const filtersRef = react.useRef({});
      filtersRef.current = { type, q, showStale, showSuperseded, aboutId };
      const [revisionDialog, setRevisionDialog] = react.useState(null);
      const [revisionBusy, setRevisionBusy] = react.useState(false);
      const [revisionNote, setRevisionNote] = react.useState("");
      const [confirmAsk, setConfirmAsk] = react.useState(null);
      const dialogRef = react.useRef(null);
      const confirmRef = react.useRef(null);
      const confirmResolveRef = react.useRef(null);
      const confirmReturnRef = react.useRef(null);
      const panelHeadingRef = react.useRef(null);
      const nodeInfoGeneration = react.useRef(0);

      /*
       * Everything below is read-on-demand. Opening the source, history or
       * recall pane issues at most one HTTP GET for the node in front of the
       * user — it never asks for an embedding, a model call, or an injection.
       */
      const currentCwd = () => selectedCwdRef.current || (status && status.cwd) || "";
      const cwdQuery = () => (currentCwd() ? "cwd=" + encodeURIComponent(currentCwd()) : "");
      const workspacePath = (path, cwd = currentCwd()) => {
        if (!cwd) throw new Error(t("workspaceUnavailable"));
        return path + (path.includes("?") ? "&" : "?") + "cwd=" + encodeURIComponent(cwd);
      };

      /**
       * Like api(), but keeps the status and the server's `code` so the panel can
       * tell a 409 conflict apart from a generic failure.
       */
      const apiRaw = async (path, opts) => {
        const resp = await fetch(path, opts);
        let data = null;
        try {
          data = await resp.json();
        } catch {
          data = null;
        }
        return { ok: resp.ok && !(data && data.ok === false), status: resp.status, data };
      };

      const clearReadResult = () => {
        readSeq.current += 1;
        setReadResult(null);
        setReadError(null);
        setReadNote("");
        setReadBusy(false);
      };

      const runReadQuery = async (capture = false) => {
        const cwd = currentCwd();
        if (!cwd) return;
        const seq = ++readSeq.current;
        setReadBusy(true);
        setReadError(null);
        setReadResult(null);
        setReadNote("");
        const body = capture ? {} : { kind: readKind, limit: Number(readLimit) };
        if (!capture) {
          if (readKind === "neighbors") {
            Object.assign(body, { id: Number(readNodeId), direction: readDirection });
            if (readLabel) body.label = readLabel;
          }
          else if (readName.trim()) body.name = readName.trim();
          if (readKind === "currentFacts" && readType) body.type = readType;
          if (readKind === "orphanEntities") body.currentOnly = true;
          if (readSource === "snapshot") body.snapshotId = readSnapshotId.trim() || "latest";
        }
        try {
          const result = await api(workspacePath("/api/dsh-trivium/" + (capture ? "snapshots" : "query"), cwd), {
            method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
          });
          if (seq !== readSeq.current || currentCwd() !== cwd) return;
          if (result.snapshotId) setReadSnapshotId(result.snapshotId);
          if (capture) { setReadSource("snapshot"); setReadNote(L.readCaptureOk); }
          else setReadResult(result);
        } catch (err) {
          if (seq === readSeq.current && currentCwd() === cwd) setReadError({ code: err.code, status: err.status, message: String(err.message || err) });
        } finally {
          if (seq === readSeq.current) setReadBusy(false);
        }
      };

      const readQueryCard = () => {
        const select = (value, setter, options) => jsx("select", {
          value, disabled: readBusy, style: ui.input,
          onChange: (e) => { clearReadResult(); setter(e.target.value); },
          children: options.map(([key, label]) => jsx("option", { value: key, style: ui.option, children: label }, key)),
        });
        const input = (value, setter, extra = {}) => jsx("input", {
          value, disabled: readBusy, style: ui.input, ...extra,
          onChange: (e) => { clearReadResult(); setter(e.target.value); },
        });
        const result = readResult;
        const code = readError?.code || "";
        const message = /BUDGET|WORK_LIMIT/.test(code) ? L.readBudget
          : /TIMEOUT|CANCELLED/.test(code) ? L.readTimeout
          : code === "SNAPSHOT_NOT_FOUND" ? L.readNoSnapshot
          : code === "READ_QUERY_REVISION_INVALID" ? L.readRevisionInvalid : readError?.message;
        return jsxs("section", {
          style: { ...ui.card, minWidth: 0 },
          children: [
            jsxs("div", { style: { display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between" }, children: [
              jsx("div", { style: ui.cardTitle, children: L.readTitle }),
              jsx("span", { style: { ...ui.hint, fontSize: 12 }, children: L.readOnly }),
            ] }),
            jsx("p", { style: { ...ui.hint, margin: 0 }, children: L.readHint }),
            jsxs("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 180px), 1fr))", gap: 10 }, children: [
              labeledInput(L.readKind, select(readKind, setReadKind, [["currentFacts", L.readFacts], ["neighbors", L.readNeighbors], ["orphanEntities", L.readOrphans]])),
              labeledInput(L.readSource, select(readSource, setReadSource, [["live", L.readLive], ["snapshot", L.readSnapshot]])),
            ] }),
            jsxs("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 140px), 1fr))", gap: 10 }, children: [
              ...(readKind === "neighbors" ? [
                labeledInput(L.readId, input(readNodeId, setReadNodeId, { type: "number", min: 1, step: 1, placeholder: "42" })),
                labeledInput(L.readDirection, select(readDirection, setReadDirection, [["both", L.readBoth], ["incoming", L.readIncoming], ["outgoing", L.readOutgoing]])),
                labeledInput(L.readLabel, select(readLabel, setReadLabel, [["", L.all], ...["about", "decided", "broke", "fixed"].map(label => [label, label])])),
              ] : [labeledInput(L.readName, input(readName, setReadName))]),
              readKind === "currentFacts" ? labeledInput(L.readType, select(readType, setReadType, [["", L.all], ...["entity", "preference", "decision", "experience"].map(type => [type, type])])) : null,
              labeledInput(L.readLimit, input(readLimit, setReadLimit, { type: "number", min: 1, max: 1000, step: 1 })),
            ] }),
            readKind !== "neighbors" ? jsx("div", { style: ui.hint, children: readKind === "currentFacts" ? L.readExplainFacts : L.readExplainOrphans }) : null,
            readSource === "snapshot" ? labeledInput(L.readSnapshotId, input(readSnapshotId, setReadSnapshotId)) : null,
            jsxs("div", { style: { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }, children: [
              jsx(Button, { variant: "primary", size: "sm", disabled: readBusy || !currentCwd(), onClick: () => runReadQuery(), children: readBusy ? L.readRunning : L.readRun }),
              jsx(Button, { variant: "outline", size: "sm", disabled: readBusy || !currentCwd(), onClick: () => runReadQuery(true), children: L.readCapture }),
            ] }),
            jsx("div", { style: ui.hint, children: L.readCaptureHint }),
            readNote ? jsx("div", { style: ui.saved, role: "status", children: readNote }) : null,
            readError ? jsxs("div", { style: ui.error, role: "alert", children: [
              jsx("div", { children: message }),
              jsx("code", { style: { fontSize: 12, overflowWrap: "anywhere" }, children: [readError.status, code].filter(Boolean).join(" · ") }),
            ] }) : null,
            result ? jsxs("div", { style: { display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }, children: [
              jsxs("div", { style: { ...ui.hint, paddingTop: 8, borderTop: "1px solid var(--tvt-line, currentColor)", overflowWrap: "anywhere" }, children: [
                jsx("strong", { children: result.source + " · " + t("readCount", { n: result.rows.length }) }),
                jsx("div", { children: (result.timeBasis === "snapshot-capture" ? L.readCapturedAt : L.readAsOf) + " · " + result.asOf }),
                result.snapshotId ? jsx("div", { children: result.snapshotId }) : null,
              ] }),
              result.truncated ? jsx("div", { style: { ...ui.hint, color: "var(--tvt-warn, inherit)" }, role: "status", children: L.readTruncated })
                : result.completeScan ? jsx("div", { style: ui.hint, children: L.readComplete }) : null,
              !result.rows.length ? jsx("div", { style: ui.hint, children: L.readEmpty }) : null,
              jsx("div", { style: { display: "flex", flexDirection: "column", gap: 8, maxHeight: 320, overflowY: "auto", minWidth: 0 }, children: result.rows.map((row) => jsxs("div", { style: { border: "1px solid var(--tvt-line, currentColor)", borderRadius: 8, padding: 10, overflowWrap: "anywhere" }, children: [
                jsx("div", { style: { fontWeight: 600, fontSize: 13 }, children: "#" + row.id + " · " + (row.name || row.type) }),
                jsx("div", { style: { ...ui.hint, fontSize: 12 }, children: [row.type, row.review].filter(Boolean).join(" · ") }),
                row.text ? jsx("div", { style: { fontSize: 13, whiteSpace: "pre-wrap", marginTop: 4 }, children: row.text }) : null,
                row.until ? jsx("div", { style: ui.hint, children: "until · " + row.until }) : null,
                ...(row.relationships || []).map(edge => jsx("div", { style: { ...ui.hint, marginTop: 4 }, children: "#" + edge.from + " —" + edge.label + "→ #" + edge.to }, edge.from + ":" + edge.label + ":" + edge.to)),
              ] }, row.id)) }),
            ] }) : !readBusy && !readError && !readNote ? jsx("div", { style: ui.hint, children: L.readIdle }) : null,
          ],
        });
      };

      const entity = useEntitySearch(currentCwd, workspacePath);

      const newOperationId = () =>
        (globalThis.crypto && typeof globalThis.crypto.randomUUID === "function"
          ? globalThis.crypto.randomUUID()
          : "op-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10));

      const openSupersede = (oldId) => {
        setRevisionNote("");
        setRevisionDialog({ oldId: Number(oldId), oldSnapshot: nodes.find((row) => row.id === Number(oldId)), successorId: "", reason: "", error: "", conflict: false, operationId: newOperationId() });
      };

      const refreshRevisionView = async () => {
        // Another window may have changed the whole connected chain. Discard
        // cached and in-flight detail reads; preserve unsaved editing drafts.
        nodeInfoGeneration.current += 1;
        setDetail({});
        setSourceInfo({});
        setHistoryInfo({});
        setExpanded(null);
        setNodeTab("content");
        await load({ keepFlags: true });
      };

      const closeSupersede = () => {
        if (revisionBusy) return;
        setRevisionDialog(null);
      };

      const submitSupersede = async (refreshOnly = false) => {
        const dialog = revisionDialog;
        if (!dialog || revisionBusy || !dialog.successorId) return;
        setRevisionBusy(true);
        setRevisionDialog({ ...dialog, successorSnapshot: nodes.find((row) => row.id === Number(dialog.successorId)) || dialog.successorSnapshot, error: "", conflict: false });
        try {
          const q = cwdQuery();
          const suffix = q ? "?" + q : "";
          // ETags are re-read on every attempt, including a retry after 409.
          const [oldDetail, newDetail] = await Promise.all([
            apiRaw("/api/dsh-trivium/nodes/" + dialog.oldId + "/detail" + suffix),
            apiRaw("/api/dsh-trivium/nodes/" + dialog.successorId + "/detail" + suffix),
          ]);
          if (!oldDetail.ok || !newDetail.ok) throw new Error(t("detailFailed"));
          if (refreshOnly) {
            setRevisionDialog((prev) => (prev ? { ...prev, error: "", conflict: false } : prev));
            await refreshRevisionView();
            setDetail((prev) => ({ ...prev, [dialog.oldId]: oldDetail.data, [dialog.successorId]: newDetail.data }));
            setRevisionBusy(false);
            return;
          }
          const result = await apiRaw("/api/dsh-trivium/nodes/" + dialog.oldId + "/supersede" + suffix, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              successorId: Number(dialog.successorId),
              reason: dialog.reason,
              // The same operationId is reused on retry, so a lost response
              // cannot create a second edge.
              operationId: dialog.operationId,
              expectedEtags: { old: oldDetail.data.etag, new: newDetail.data.etag },
            }),
          });
          if (!result.ok) {
            const conflict = result.status === 409;
            const code = (result.data && result.data.code) || "";
            setRevisionDialog((prev) =>
              prev
                ? {
                    ...prev,
                    // The friendly conflict line already says "changed elsewhere,
                    // refresh"; keep the server's own wording only when it adds a
                    // different reason (a cycle, a linear-chain limit, ...).
                    errorCode: code,
                    error: (result.data && (result.data.detail || result.data.message)) || t("supersedeFailed"),
                    conflict,
                  }
                : prev,
            );
            if (conflict) await refreshRevisionView();
            setRevisionBusy(false);
            return;
          }
          setRevisionNote(t("supersedeOk"));
          await refreshRevisionView();
          setRevisionDialog(null);
          setRevisionBusy(false);
        } catch (err) {
          setRevisionDialog((prev) => (prev ? { ...prev, error: String(err.message || err), conflict: false } : prev));
          setRevisionBusy(false);
        }
      };

      const revokeSupersession = async (oldId, successorId) => {
        setRevisionBusy(true);
        setRevisionNote("");
        try {
          const q = cwdQuery();
          const suffix = q ? "?" + q : "";
          const [oldDetail, newDetail] = await Promise.all([
            apiRaw("/api/dsh-trivium/nodes/" + oldId + "/detail" + suffix),
            apiRaw("/api/dsh-trivium/nodes/" + successorId + "/detail" + suffix),
          ]);
          const result = await apiRaw("/api/dsh-trivium/nodes/" + oldId + "/supersession/revoke" + suffix, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              successorId: Number(successorId),
              operationId: newOperationId(),
              expectedEtags: {
                old: oldDetail.data ? oldDetail.data.etag : undefined,
                new: newDetail.data ? newDetail.data.etag : undefined,
              },
            }),
          });
          setRevisionNote(
            result.ok
              ? t("revokeOk")
              : (result.data && (result.data.detail || result.data.message)) || t("revokeFailed"),
          );
          if (result.ok || result.status === 409) await refreshRevisionView();
        } catch (err) {
          setRevisionNote(t("revokeFailed") + ": " + String(err.message || err));
        } finally {
          setRevisionBusy(false);
        }
      };

      const loadNodeInfo = react.useCallback(
        async (id, which) => {
          const q = cwdQuery();
          const base = "/api/dsh-trivium/nodes/" + id;
          const generation = nodeInfoGeneration.current;
          const settle = (setter, row) => {
            if (generation === nodeInfoGeneration.current) setter((prev) => ({ ...prev, [id]: row }));
          };
          const setter = which === "detail" ? setDetail : which === "source" ? setSourceInfo : setHistoryInfo;
          try {
            if (which === "detail") settle(setter, await api(base + "/detail" + (q ? "?" + q : "")));
            else if (which === "source") settle(setter, await api(base + "/provenance" + (q ? "?" + q : "")));
            else if (which === "history") settle(setter, await api(base + "/history?" + (q ? q + "&" : "") + "limit=20"));
          } catch (err) {
            settle(setter, { error: String(err.message || err), status: 0 });
          }
        },
        [status],
      );

      const pickNodeTab = (id, next) => {
        setNodeTab(next);
        if (next === "source" && !sourceInfo[id]) loadNodeInfo(id, "source");
        if (next === "history" && !historyInfo[id]) loadNodeInfo(id, "history");
      };

      const loadTraces = react.useCallback(async () => {
        setTraceError("");
        try {
          const q = cwdQuery();
          const data = await api("/api/dsh-trivium/recall-traces" + (q ? "?" + q : ""));
          setTraces((data && data.traces) || []);
        } catch (err) {
          setTraceError(String(err.message || err));
          setTraces([]);
        }
      }, [status]);

      const previewSeq = react.useRef(0);
      const clearPreview = () => {
        previewSeq.current++;
        setPreview(null);
        setPreviewBusy(false);
      };
      const runPreview = async () => {
        const seq = ++previewSeq.current;
        setPreviewBusy(true);
        setTraceError("");
        try {
          const q = cwdQuery();
          const sessionId = traces.length ? traces[0].sessionId || "" : "";
          const data = await api("/api/dsh-trivium/recall-preview" + (q ? "?" + q : ""), {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ query: previewQuery, sessionId, mode: status ? status.recallMode : "auto" }),
          });
          if (seq !== previewSeq.current) return;
          setPreview(data);
          loadTraces();
        } catch (err) {
          if (seq === previewSeq.current) setTraceError(String(err.message || err));
        } finally {
          if (seq === previewSeq.current) setPreviewBusy(false);
        }
      };

      const loadCorrections = react.useCallback(async () => {
        try {
          const q = cwdQuery();
          setCorrections(await api("/api/dsh-trivium/corrections" + (q ? "?" + q : "")));
        } catch (err) {
          setCorrections({ ok: false, error: String(err.message || err), sessions: [] });
        }
      }, [status]);

      const loadTurn = react.useCallback(async () => {
        const scope = currentCwd();
        const generation = nodeInfoGeneration.current;
        try {
          const q = cwdQuery();
          const data = await api("/api/dsh-trivium/turn" + (q ? "?" + q : ""));
          if (scope === currentCwd() && generation === nodeInfoGeneration.current) setTurn(data);
        } catch (err) {
          if (scope === currentCwd() && generation === nodeInfoGeneration.current) {
            setTurn({ ok: false, error: String(err.message || err), sessions: [] });
          }
        }
      }, [status]);

      /**
       * What is waiting to be written. Unlike the other readers this one must
       * never fail loudly: a broken pending file is a diagnostic, not a reason
       * to take the page down.
       */
      const loadPending = react.useCallback(async (offset=0, handoffOffset=0) => {
        const seq = ++pendingSeq.current;
        const scope = currentCwd();
        const generation = nodeInfoGeneration.current;
        try {
          const q = cwdQuery();
          const page=Number.isSafeInteger(offset)&&offset>0 ? `reviewOffset=${offset}` : '';
          const handoffPage = handoffOffset > 0 ? `handoffOffset=${handoffOffset}` : '';
          const params=[q,page,handoffPage].filter(Boolean).join('&');
          const data = await api("/api/dsh-trivium/pending" + (params ? "?" + params : ""));
          if (seq === pendingSeq.current && scope === currentCwd() && generation === nodeInfoGeneration.current) setPending({...data, scope});
        } catch (err) {
          if (seq === pendingSeq.current && scope === currentCwd() && generation === nodeInfoGeneration.current) {
            setPending({ ok: false, error: String(err.message || err), windows: [], turns: 0 });
          }
        }
      }, [status]);

      const archiveCompletedHandoffs = async () => {
        const scope = pending?.scope, preview = pending?.handoffCapacity;
        const generation = nodeInfoGeneration.current;
        const current = () => scope === currentCwd() && generation === nodeInfoGeneration.current;
        if (!scope || !current() || !preview?.archivable || reviewBusy) return;
        setReviewBusy('archive'); setReviewError(''); setReviewNote('');
        try {
          if (!await askConfirm({title:L.handoffArchive,confirmLabel:L.handoffArchive,
            body:preview.archivable + ' · ' + L.handoffArchiveBody}) || !current()) return;
          const result = await api('/api/dsh-trivium/handoff/archive?cwd=' + encodeURIComponent(scope), {
            method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({etag:preview.etag}),
          });
          if (!current()) return;
          setReviewNote(L.handoffArchived + ' · ' + result.archived);
          await loadPending(pending.history?.offset,pending.handoffPage?.offset);
        } catch (err) {
          if (current()) setReviewError(String(err.message || err));
        } finally {
          if (current()) setReviewBusy('');
        }
      };

      const reviewCandidate = async (win, candidate, action) => {
        const scope = pending?.scope;
        const generation = nodeInfoGeneration.current;
        if (!scope || scope !== currentCwd() || reviewBusy) { setReviewError(L.pendingScope); return; }
        const key = `${win.sessionId}:${candidate.id}`;
        setReviewBusy(key); setReviewError(''); setReviewNote('');
        try {
          if (action === 'confirm' && !await askConfirm({title:L.pendingConfirm,confirmLabel:L.pendingConfirm,body:L.pendingConfirmBody + candidate.text})) return;
          if (scope !== currentCwd() || generation !== nodeInfoGeneration.current) return;
          const result = await api('/api/dsh-trivium/pending/review?cwd=' + encodeURIComponent(scope), {
            method:'POST',headers:{'content-type':'application/json'},
            body:JSON.stringify({sessionId:win.sessionId,candidateId:candidate.id,etag:win.etag,action,
              ...(win.handoff ? {origin:'handoff'} : {}),
              ...(action === 'verify' ? {evidence:win.reviewRetry?.evidence ?? reviewEvidence[key] ?? ''} : {})}),
          });
          if (scope !== currentCwd() || generation !== nodeInfoGeneration.current) return;
          const note = result.action === 'dismiss' ? L.pendingDismissed
            : win.handoff && result.reused ? L.pendingHandoffReused : L.pendingSaved;
          setReviewNote(result.settled ? note : L.pendingStill);
          if (result.warning) setReviewError(result.warning);
          await loadPending(pending.history?.offset,pending.handoffPage?.offset);
          if (result.settled) await load();
        } catch(err) {
          if (scope === currentCwd() && generation === nodeInfoGeneration.current) setReviewError(String(err.message || err));
        } finally {
          if (scope === currentCwd() && generation === nodeInfoGeneration.current) setReviewBusy('');
        }
      };

      const askConfirm = (options) =>
        new Promise((resolve) => {
          confirmResolveRef.current = resolve;
          confirmReturnRef.current = typeof document !== "undefined" ? document.activeElement : null;
          setConfirmAsk({ title: L.remove, confirmLabel: L.remove, ...(options || {}) });
        });

      const tasks = useTaskChanges(currentCwd, nodeInfoGeneration, entity.result);
      const documents = useDocumentEvidence(currentCwd, nodeInfoGeneration, askConfirm, () => {
        entity.clear();
        tasks.invalidateResume();
        clearPreview();
      });

      const loadProposals = react.useCallback(async () => {
        const seq = ++proposalSeq.current;
        const scope = currentCwd();
        /*
         * Blank the list while reading. If this request belongs to the workspace
         * the user just left, showing the old rows even for one frame is what made
         * "selector says B, card shows A" possible.
         */
        setProposals(null);
        setProposalNote("");
        try {
          const q = cwdQuery();
          const data = await api("/api/dsh-trivium/supersede-proposals" + (q ? "?" + q : ""));
          if (seq !== proposalSeq.current || scope !== currentCwd()) return;
          setProposals(data && Array.isArray(data.proposals)
            ? { ...data, scope }
            : { ok: true, proposals: [], scope });
        } catch (err) {
          if (seq !== proposalSeq.current || scope !== currentCwd()) return;
          setProposals({ ok: false, error: String(err.message || err), proposals: [], scope });
        }
      }, [status]);

      const settleProposal = async (proposal, action, target) => {
        /*
         * F88-01: the row must belong to the library the selector shows *now*. A
         * stale response can otherwise be acted on, and the request would hit the
         * wrong workspace — the server would happily answer 200 for a proposal the
         * user never saw.
         */
        const scope = proposals && proposals.scope ? proposals.scope : "";
        const generation = nodeInfoGeneration.current;
        if (scope && scope !== currentCwd()) {
          setProposalError(L.proposalScopeChanged);
          setProposals(null);
          await loadProposals();
          return;
        }
        const key = `${proposal.id}:${action}:${target ? target.id : ""}`;
        setProposalBusy(key);
        setProposalError("");
        try {
          const q = cwdQuery();
          const suffix = q ? "?" + q : "";
          let settled = null;
          if (action === "confirm") {
            /*
             * F87-01: the proposal endpoint re-checks the state (still pending,
             * target still listed and live) and the ETag inside the lock, so a
             * page that loaded before a reject cannot write the refused edge.
             */
            settled = await api(`/api/dsh-trivium/supersede-proposals/${proposal.id}/confirm${suffix}`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ targetId: target.id, etag: proposal.etag }),
            });
          } else {
            settled = await api(`/api/dsh-trivium/supersede-proposals/${proposal.id}/reject${suffix}`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ etag: proposal.etag }),
            });
          }
          /*
           * A1: the decision and its audit row are two outcomes. When the write
           * succeeded but the row did not, say so instead of reporting a clean
           * success (or a bare failure that hides the completed action).
           */
          if (scope !== currentCwd() || generation !== nodeInfoGeneration.current) return;
          if (settled && settled.warning) setProposalError(`${L.proposalAppliedAuditFailed} ${settled.warning}`);
          await loadProposals();
          // The edge changes the short map and the revision chain: refresh the
          // change log with it instead of leaving a stale list behind.
          await loadChanges();
          if (scope !== currentCwd() || generation !== nodeInfoGeneration.current) return;
          /*
           * Set after the reload: `loadProposals` clears the note on purpose, so a
           * refresh never shows a result that belongs to a previous list.
           */
          setProposalNote(
            action === "confirm"
              ? t("proposalDoneConfirm", { id: target.id, name: target.name || "" })
              : t("proposalDoneReject", { id: proposal.id }),
          );
        } catch (err) {
          if (scope === currentCwd() && generation === nodeInfoGeneration.current) {
            setProposalError(`${L.proposalFailed}: ${String(err.message || err)}`);
          }
        } finally {
          if (scope === currentCwd() && generation === nodeInfoGeneration.current) setProposalBusy("");
        }
      };

      const loadChanges = react.useCallback(async () => {
        const seq = ++changeSeq.current;
        const cwd = currentCwd();
        setChanges(null);
        setChangeError("");
        setChangesLoading(true);
        try {
          const q = cwdQuery();
          const data = await api("/api/dsh-trivium/changes" + (q ? "?" + q : ""));
          if (seq === changeSeq.current && cwd === currentCwd()) setChanges(data || { entries: [], trimmed: 0 });
        } catch (err) {
          if (seq === changeSeq.current && cwd === currentCwd()) {
            setChangeError(String(err.message || err));
            setChanges(null);
          }
        } finally {
          if (seq === changeSeq.current && cwd === currentCwd()) setChangesLoading(false);
        }
      }, [status]);

      const runIntegrity = async () => {
        setIntegrityBusy(true);
        try {
          const q = cwdQuery();
          setIntegrity(await api("/api/dsh-trivium/integrity" + (q ? "?" + q : "")));
        } catch (err) {
          setIntegrity({ ok: false, error: String(err.message || err) });
        } finally {
          setIntegrityBusy(false);
        }
      };

      react.useEffect(() => {
        // Both the context page (turn delivery, preview) and the activity page
        // (changes, corrections, traces) read from the same four endpoints.
        if (page === "context" || page === "runs") {
          loadTraces();
          loadCorrections();
          loadTurn();
          loadChanges();
          loadPending();
          loadProposals();
        }
      }, [page, loadTraces, loadCorrections, loadTurn, loadChanges, loadPending, loadProposals]);

      /*
       * Dialog accessibility: focus moves into the panel, Escape closes it, and
       * focus goes back to whatever opened it. The cleanup runs on unmount too,
       * so a relayout cannot strand focus inside a removed node.
       */
      const dialogOpen = Boolean(revisionDialog);
      react.useEffect(() => {
        if (!dialogOpen) return undefined;
        const previous = typeof document !== "undefined" ? document.activeElement : null;
        const node = dialogRef.current;
        if (node && typeof node.focus === "function") node.focus();
        return () => {
          if (previous && previous.isConnected !== false && typeof previous.focus === "function") previous.focus();
          else if (panelHeadingRef.current) panelHeadingRef.current.focus();
        };
      }, [dialogOpen]);

      /*
       * Destructive actions ask inside the panel, not through window.confirm:
       * the native dialog cannot name the object with our own markup, cannot be
       * reached with a real focus ring, and blocks the host renderer. Escape
       * cancels, Enter confirms, Tab stays inside, and focus returns to the
       * control that opened it.
       */
      const confirmOpen = Boolean(confirmAsk);
      react.useEffect(() => {
        if (!confirmOpen) return undefined;
        const node = confirmRef.current;
        const cancel = node && node.querySelector("button");
        if (cancel && typeof cancel.focus === "function") cancel.focus();
        else if (node && typeof node.focus === "function") node.focus();
        const previous = confirmReturnRef.current;
        return () => {
          if (previous && previous.isConnected !== false && typeof previous.focus === "function") previous.focus();
          else if (panelHeadingRef.current) panelHeadingRef.current.focus();
        };
      }, [confirmOpen]);

      const confirmKeyDown = (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          settleConfirm(false);
          return;
        }
        if (event.key === "Enter" && !(event.target && event.target.tagName === "BUTTON")) {
          event.preventDefault();
          settleConfirm(true);
          return;
        }
        if (event.key !== "Tab") return;
        const node = confirmRef.current;
        if (!node) return;
        const controls = [...node.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')]
          .filter((item) => item.getClientRects().length > 0);
        const first = controls[0];
        const last = controls[controls.length - 1];
        const active = typeof document !== "undefined" ? document.activeElement : null;
        if (!first) { event.preventDefault(); node.focus(); return; }
        if (active === node || !node.contains(active) || (event.shiftKey ? active === first : active === last)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      };

      const revisionKeyDown = (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          closeSupersede();
          return;
        }
        if (event.key !== "Tab") return;
        const node = dialogRef.current;
        if (!node) return;
        const controls = [...node.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')]
          .filter((item) => item.getClientRects().length > 0);
        const first = controls[0];
        const last = controls[controls.length - 1];
        const active = typeof document !== "undefined" ? document.activeElement : null;
        if (!first) { event.preventDefault(); node.focus(); return; }
        if (active === node || !node.contains(active) || (event.shiftKey ? active === first : active === last)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      };

      const reasonLabel = (code) => {
        const map = {
          budget: t("reasonBudget"),
          "over-budget": t("reasonBudget"),
          stale: t("reasonStale"),
          archived: t("reasonArchived"),
          hygiene: t("reasonHygiene"),
          dirty: t("reasonHygiene"),
          duplicate: t("reasonDuplicate"),
          "duplicate-node": t("reasonDuplicate"),
          "duplicate-in-turn": t("reasonDuplicate"),
          "already-in-map": t("reasonDuplicate"),
          revision: t("reasonRevision"),
          "no-current": t("reasonRevision"),
          invalid: t("reasonInvalid"),
          empty: t("reasonHygiene"),
        };
        return map[code] || code;
      };

      const tabButton = (key, label, active, onPick) =>
        jsx(
          "button",
          {
            type: "button",
            role: "tab",
            id: "trivium-tab-" + key,
            "aria-selected": active ? "true" : "false",
            tabIndex: active ? 0 : -1,
            style: active ? { ...ui.tab, ...ui.tabActive } : ui.tab,
            onClick: onPick,
            children: label,
          },
          key,
        );

      const tabBar = (active, onPick, items) =>
        jsx("div", {
          style: ui.tabRow,
          role: "tablist",
          "aria-label": L.tabsLabel,
          onKeyDown: (e) => {
            const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
            if (keys.indexOf(e.key) < 0) return;
            e.preventDefault();
            const idx = Math.max(0, items.findIndex((it) => it.key === active));
            let next = idx;
            if (e.key === "Home") next = 0;
            else if (e.key === "End") next = items.length - 1;
            else next = (idx + (e.key === "ArrowRight" ? 1 : -1) + items.length) % items.length;
            onPick(items[next].key);
            // Focus the tab that just became selected, so Tab leaves the strip.
            if (typeof document !== "undefined") {
              const el = document.getElementById("trivium-tab-" + items[next].key);
              if (el && typeof el.focus === "function") el.focus();
            }
          },
          children: items.map((item) => tabButton(item.key, item.label, active === item.key, () => onPick(item.key))),
        });

      /*
       * Page navigation (settings redesign). Four pages, one host entry point:
       * the host only gives a plugin one settings card, so the split has to live
       * inside it. These are plain tabs semantically — the same keyboard contract
       * as the detail tabs, with its own label so a screen reader does not
       * announce "memory view" twice.
       */
      const PAGE_KEYS = [
        { key: "memory", label: L.pageMemory },
        { key: "context", label: L.pageContext },
        { key: "runs", label: L.pageRuns },
        { key: "settings", label: L.pageSettings },
      ];
      const pageNav = () =>
        jsx("div", {
          style: ui.tabRow,
          role: "tablist",
          "aria-label": L.pagesLabel,
          onKeyDown: (e) => {
            const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
            if (keys.indexOf(e.key) < 0) return;
            e.preventDefault();
            const idx = Math.max(0, PAGE_KEYS.findIndex((it) => it.key === page));
            let next = idx;
            if (e.key === "Home") next = 0;
            else if (e.key === "End") next = PAGE_KEYS.length - 1;
            else next = (idx + (e.key === "ArrowRight" ? 1 : -1) + PAGE_KEYS.length) % PAGE_KEYS.length;
            setPage(PAGE_KEYS[next].key);
            if (typeof document !== "undefined") {
              const el = document.getElementById("trivium-tab-" + PAGE_KEYS[next].key);
              if (el && typeof el.focus === "function") el.focus();
            }
          },
          children: PAGE_KEYS.map((item) =>
            jsx(
              "button",
              {
                type: "button",
                role: "tab",
                id: "trivium-tab-" + item.key,
                "aria-selected": page === item.key ? "true" : "false",
                tabIndex: page === item.key ? 0 : -1,
                style: page === item.key ? { ...ui.tab, ...ui.tabActive } : ui.tab,
                onClick: () => setPage(item.key),
                children: item.label,
              },
              item.key,
            ),
          ),
        });

      /** A quiet group heading: the settings page is read top-down, not searched. */
      const settingsGroup = (label) =>
        jsx("div", {
          role: "heading",
          "aria-level": 3,
          style: {
            fontSize: 12,
            fontWeight: 650,
            letterSpacing: "0.04em",
            color: "var(--tvt-muted, inherit)",
            margin: "8px 0 -6px",
          },
          children: label,
        });

      /*
       * Ctrl/Cmd+K palette: the one place that does not require knowing which
       * page a control lives on. It only navigates — it never writes and never
       * toggles a setting — so a typo cannot change behaviour.
       */
      /** Keep Tab inside an open overlay; shared by the palette and the detail dialog. */
      const trapTabWithin = (node, event) => {
        if (!node || typeof node.querySelectorAll !== "function") return;
        const controls = [
          ...node.querySelectorAll(
            'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
          ),
        ].filter((item) => item.getClientRects().length > 0);
        const first = controls[0];
        const last = controls[controls.length - 1];
        const active = typeof document !== "undefined" ? document.activeElement : null;
        if (!first) {
          event.preventDefault();
          if (typeof node.focus === "function") node.focus();
          return;
        }
        if (active === node || !node.contains(active) || (event.shiftKey ? active === first : active === last)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      };

      const paletteEntries = () => [
        { id: "page-memory", label: L.pageMemory, hint: L.paletteHintPage, page: "memory" },
        { id: "page-context", label: L.pageContext, hint: L.paletteHintPage, page: "context" },
        { id: "page-runs", label: L.pageRuns, hint: L.paletteHintPage, page: "runs" },
        { id: "page-settings", label: L.pageSettings, hint: L.paletteHintPage, page: "settings" },
        { id: "sec-turn", label: L.turnTitle, hint: L.pageContext, page: "context" },
        { id: "sec-preview", label: L.recallSectionPreview, hint: L.pageContext, page: "context" },
        { id: "sec-changes", label: L.changesTitle, hint: L.pageRuns, page: "runs" },
        { id: "sec-recovery", label: L.recoveryTitle, hint: L.pageRuns, page: "runs" },
        { id: "sec-integrity", label: L.integrityTitle, hint: L.pageRuns, page: "runs" },
        { id: "sec-corrections", label: L.correctionsTitle, hint: L.pageRuns, page: "runs" },
        { id: "sec-import", label: L.importJson, hint: L.pageSettings, page: "settings" },
        { id: "sec-export", label: L.exportJson, hint: L.pageSettings, page: "settings" },
        { id: "sec-chips", label: L.chipsSetting, hint: L.pageSettings, page: "settings" },
        { id: "sec-locale", label: L.pluginLocale, hint: L.pageSettings, page: "settings" },
        { id: "sec-embed", label: L.embed, hint: L.pageSettings, page: "settings" },
        { id: "sec-recall", label: L.recall, hint: L.pageSettings, page: "settings" },
        { id: "sec-update", label: L.update, hint: L.pageSettings, page: "settings" },
      ];

      /** Substring first, then a loose subsequence so "jly" finds 记忆里… */
      const paletteMatch = (entry, needleRaw) => {
        const needle = String(needleRaw || "").trim().toLowerCase();
        if (!needle) return true;
        const text = (entry.label + " " + entry.hint).toLowerCase();
        if (text.includes(needle)) return true;
        let i = 0;
        for (const ch of text) {
          if (ch === needle[i]) i += 1;
          if (i === needle.length) return true;
        }
        return false;
      };

      const runPaletteEntry = (entry) => {
        if (!entry) return;
        setPage(entry.page);
        setPaletteOpen(false);
        setPaletteQuery("");
        setPaletteIndex(0);
      };

      const commandPalette = () => {
        const rows = paletteEntries().filter((entry) => paletteMatch(entry, paletteQuery));
        const active = Math.max(0, Math.min(paletteIndex, rows.length - 1));
        return jsxs("div", {
          style: {
            position: "fixed",
            inset: 0,
            zIndex: 60,
            background: "rgba(10, 20, 28, 0.42)",
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "center",
            paddingTop: "12vh",
          },
          onClick: (e) => {
            if (e.target === e.currentTarget) {
              setPaletteOpen(false);
              setPaletteQuery("");
            }
          },
          children: [
            jsxs("div", {
              role: "dialog",
              "aria-modal": "true",
              "aria-label": L.paletteTitle,
              ref: paletteRef,
              tabIndex: -1,
              style: {
                width: "min(560px, 92vw)",
                background: "var(--tvt-surface, Canvas)",
                color: "var(--tvt-ink, CanvasText)",
                border: "1px solid var(--tvt-line, rgba(127,127,127,0.35))",
                borderRadius: "var(--tvt-radius, 12px)",
                boxShadow: "0 20px 70px rgba(21,43,62,0.22)",
                padding: 14,
                display: "flex",
                flexDirection: "column",
                gap: 10,
              },
              onKeyDown: (e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  setPaletteOpen(false);
                  setPaletteQuery("");
                  return;
                }
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  if (!rows.length) return;
                  const step = e.key === "ArrowDown" ? 1 : -1;
                  setPaletteIndex((active + step + rows.length) % rows.length);
                  return;
                }
                if (e.key === "Enter") {
                  e.preventDefault();
                  runPaletteEntry(rows[active]);
                  return;
                }
                if (e.key === "Tab") {
                  trapTabWithin(paletteRef.current, e);
                }
              },
              children: [
                jsx("input", {
                  ref: paletteInputRef,
                  value: paletteQuery,
                  onChange: (e) => {
                    setPaletteQuery(e.target.value);
                    setPaletteIndex(0);
                  },
                  "aria-label": L.paletteTitle,
                  placeholder: L.palettePh,
                  style: ui.input,
                }),
                rows.length
                  ? jsx("div", {
                      role: "listbox",
                      "aria-label": L.paletteTitle,
                      style: { display: "flex", flexDirection: "column", gap: 2, maxHeight: 320, overflow: "auto" },
                      children: rows.map((entry, index) =>
                        jsxs(
                          "button",
                          {
                            type: "button",
                            role: "option",
                            "aria-selected": index === active ? "true" : "false",
                            onMouseEnter: () => setPaletteIndex(index),
                            onClick: () => runPaletteEntry(entry),
                            style: {
                              textAlign: "left",
                              border: 0,
                              borderRadius: 8,
                              padding: "7px 10px",
                              background: index === active ? "var(--tvt-tint, rgba(127,127,127,0.14))" : "transparent",
                              color: "inherit",
                              font: "inherit",
                              cursor: "pointer",
                              display: "flex",
                              justifyContent: "space-between",
                              gap: 10,
                            },
                            children: [
                              jsx("span", { children: entry.label }),
                              jsx("span", { style: { fontSize: 12, color: "var(--tvt-muted, inherit)" }, children: entry.hint }),
                            ],
                          },
                          entry.id,
                        ),
                      ),
                    })
                  : jsx("div", { style: ui.muted, children: L.paletteEmpty }),
                jsx("div", { style: { ...ui.hint, textAlign: "right" }, children: L.paletteHint }),
              ],
            }),
          ],
        });
      };

      /**
       * 900-1199px: the detail is a dialog over the list. Escape and the backdrop
       * both close it, Tab stays inside, and focus goes back to the row that
       * opened it (the row keeps focus because it is never unmounted).
       */
      const nodeDetailDialog = () => {
        const n = selectedNode;
        if (!n) return null;
        return jsxs("div", {
          style: {
            position: "fixed",
            inset: 0,
            zIndex: 55,
            background: "rgba(10, 20, 28, 0.42)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          },
          onClick: (e) => {
            if (e.target === e.currentTarget) setExpanded(null);
          },
          children: [
            jsxs("div", {
              role: "dialog",
              "aria-modal": "true",
              "aria-label": "#" + n.id + " " + n.type,
              ref: detailRef,
              tabIndex: -1,
              onKeyDown: (e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  setExpanded(null);
                  return;
                }
                if (e.key === "Tab") trapTabWithin(detailRef.current, e);
              },
              style: {
                width: "min(760px, 94vw)",
                maxHeight: "86vh",
                overflow: "auto",
                background: "var(--tvt-surface, Canvas)",
                color: "var(--tvt-ink, CanvasText)",
                border: "1px solid var(--tvt-line, rgba(127,127,127,0.35))",
                borderRadius: "var(--tvt-radius, 12px)",
                padding: 16,
                display: "flex",
                flexDirection: "column",
                gap: 10,
              },
              children: [
                jsxs("div", {
                  style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 },
                  children: [
                    jsx("div", {
                      style: ui.cardTitle,
                      children: "#" + n.id + " " + n.type + (n.name ? " · " + n.name : ""),
                    }),
                    jsx(Button, { variant: "outline", size: "sm", onClick: () => setExpanded(null), children: "✕" }),
                  ],
                }),
                nodeDetail(n),
              ],
            }),
          ],
        });
      };

      /**
       * The activity page opens with what the last run actually did. Every row
       * says "no record" rather than a zero: an unobserved value is not a
       * success, and `stuck` is only meaningful next to its `recovered` pair.
       */
      const diagnosticsCard = () => {
        const diagRow = (label, value, key) =>
          jsxs(
            "div",
            {
              style: { display: "flex", gap: 8, flexWrap: "wrap", fontSize: 12, alignItems: "baseline" },
              children: [
                jsx("span", { style: { ...ui.muted, minWidth: 96 }, children: label }),
                jsx("span", { children: value }),
              ],
            },
            key,
          );
        const extractInfo = status && status.lastExtract;
        const stuck = status && status.stuck;
        const recovered = status && status.recovered;
        const mapInfo = status && status.lastMapInjection;
        const fmt = (value) => String(value || "").replace("T", " ").slice(0, 19) || L.diagNone;
        return jsxs("div", {
          style: ui.card,
          "data-page-card": "diagnostics",
          children: [
            jsx("div", { style: ui.cardTitle, children: L.diagnosticsTitle }),
            jsx("div", { style: ui.hint, children: L.diagHint }),
            diagRow(
              L.diagExtract,
              extractInfo
                ? [
                    fmt(extractInfo.at),
                    extractInfo.reason || "",
                    extractInfo.skippedBy === "entity-link-failed" ? L.diagLinkRetry : L.diagApplied + " " + (extractInfo.applied ?? 0),
                    extractInfo.skippedBy && extractInfo.skippedBy !== "entity-link-failed" ? "· " + extractInfo.skippedBy : "",
                    extractInfo.llmFailed ? "· llm-failed" : "",
                    extractInfo.screenedOut ? "· " + L.diagScreen + " " + extractInfo.screenedOut : "",
                  ]
                    .filter(Boolean)
                    .join(" ")
                : L.diagNone,
              "extract",
            ),
            ...(extractInfo?.unresolvedLinks || []).map((link,index)=>diagRow(
              '#' + link.factId, [L.diagLinks[link.reason],link.name].filter(Boolean).join(' · '), 'link-' + index)),
            diagRow(L.diagStuck, stuck ? [fmt(stuck.at), stuck.kind || "", stuck.detail || ""].join(" ") : L.diagNone, "stuck"),
            diagRow(
              L.diagRecovered,
              recovered
                ? [fmt(recovered.at), recovered.kind || "", recovered.afterMs == null ? "" : String(recovered.afterMs) + "ms"].join(" ")
                : L.diagNone,
              "recovered",
            ),
            diagRow(
              L.diagMap,
              mapInfo
                ? [fmt(mapInfo.at), mapInfo.mode || "", mapInfo.reason || "", String(mapInfo.tokens ?? 0) + " " + t("estimate")].join(" ")
                : L.diagNone,
              "map",
            ),
          ],
        });
      };

      /** Last two path segments; the full path is shown next to the picker. */
      const workspaceLabel = (cwd) => {
        const parts = String(cwd || "").split(/[\\/]+/).filter(Boolean);
        return parts.length <= 2 ? parts.join("/") : parts.slice(-2).join("/");
      };

      const workspaceBar = () => {
        const list = Array.isArray(status && status.workspaces) ? status.workspaces.slice() : [];
        const known = new Set(list.map((w) => w.cwd));
        // The active library may not be in the host's open list yet.
        if (status && status.cwd && !known.has(status.cwd)) {
          list.unshift({ cwd: status.cwd, path: status.dbPath, nodeCount: status.nodeCount });
        }
        return jsxs("div", {
          style: ui.wsbar,
          children: [
            jsx("span", { style: ui.wsLabel, children: L.workspace }),
            list.length
              ? jsx("select", {
                  value: selectedCwd,
                  "aria-label": L.workspacePick,
                  style: { ...ui.input, width: "auto", maxWidth: 340, marginBottom: 0 },
                  onChange: (e) => switchWorkspace(e.target.value),
                  children: list.map((w) =>
                    jsx(
                      "option",
                      {
                        value: w.cwd,
                        style: ui.option,
                        children:
                          workspaceLabel(w.cwd) + "  ·  " + (w.cwd === status.cwd && status.dbHealth?.code
                            ? L.workspaceDbUnreadable : w.nodeCount ?? L.workspaceNotOpen),
                      },
                      w.cwd,
                    ),
                  ),
                })
              : jsx("span", { style: ui.muted, children: L.workspaceUnavailable }),
            status && status.dbPath ? jsx("span", { style: ui.wsPath, children: status.dbPath }) : null,
          ],
        });
      };

      const switchPrompt = () =>
        pendingSwitch
          ? jsxs("div", {
              style: ui.switchPrompt,
              role: "alertdialog",
              "aria-label": L.switchDirtyTitle,
              children: [
                jsx("div", {
                  children: t("switchDirty", { n: dirtyIds.length, target: workspaceLabel(pendingSwitch) }),
                }),
                switchNote ? jsx("div", { style: { ...ui.muted, marginTop: 4 }, children: switchNote }) : null,
                jsxs("div", {
                  style: { display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" },
                  children: [
                    jsx(Button, { variant: "primary", size: "sm", onClick: saveDraftsThenSwitch, children: L.saveThenSwitch }),
                    jsx(Button, {
                      variant: "outline",
                      size: "sm",
                      onClick: () => applyWorkspace(pendingSwitch),
                      children: L.discardThenSwitch,
                    }),
                    jsx(Button, {
                      variant: "outline",
                      size: "sm",
                      onClick: () => {
                        setPendingSwitch("");
                        setSwitchNote("");
                      },
                      children: L.cancel,
                    }),
                  ],
                }),
              ],
            })
          : null;

      const receiptActionLabel = (action) =>
        ({
          save: L.receiptSave,
          archive: L.receiptArchive,
          delete: L.receiptDelete,
          merge: L.receiptMerge,
          import: L.receiptImport,
          "import-external": L.receiptImportExternal,
          "sidecar-generate": L.receiptSidecarGenerate,
          "sidecar-delete": L.receiptSidecarDelete,
          supersede: L.receiptSupersede,
          revoke: L.receiptRevoke,
          settings: L.receiptSettings,
        })[action] || action;

      const receiptStateLabel = (state) =>
        ({
          pending: L.receiptPending,
          saved: L.receiptSaved,
          rejected: L.receiptRejected,
          waiting: L.receiptWaiting,
          partial: L.receiptPartial,
          failed: L.receiptFailed,
        })[state] || state;

      const receiptMark = (state) =>
        state === "saved" ? "✓" : state === "rejected" ? "✕" : state === "pending" ? "◌" : state === "waiting" ? "◷" : "↻";

      const receiptList = () =>
        receipts.length
          ? jsx("div", {
              style: { display: "flex", flexDirection: "column", gap: 6 },
              "aria-live": "polite",
              "aria-label": L.receiptsLabel,
              children: receipts.map((r) =>
                jsxs(
                  "div",
                  {
                    "data-receipt-state": r.state,
                    "data-receipt-action": r.action,
                    style: { ...ui.receiptRow, ...(ui.receiptStates[r.state] || {}) },
                    children: [
                      jsx("span", { "aria-hidden": "true", children: receiptMark(r.state) }),
                      jsxs("span", {
                        style: { flex: 1, minWidth: 0 },
                        children: [
                          jsx("strong", { children: receiptActionLabel(r.action) }),
                          " ",
                          jsx("span", { style: ui.muted, children: r.target }),
                          r.code ? jsx("span", { style: { ...ui.tag, marginLeft: 6 }, children: r.code }) : null,
                          jsx("span", { style: { ...ui.muted, marginLeft: 6 }, children: receiptStateLabel(r.state) }),
                          r.detail ? jsx("div", { style: { ...ui.muted, marginTop: 2, wordBreak: "break-word" }, children: r.detail }) : null,
                          r.recovery ? jsx("div", { style: { ...ui.muted, marginTop: 2 }, children: r.recovery }) : null,
                        ],
                      }),
                      jsx("button", {
                        type: "button",
                        style: ui.receiptClose,
                        "aria-label": L.receiptDismiss,
                        onClick: () => setReceipts((prev) => prev.filter((row) => row.id !== r.id)),
                        children: "×",
                      }),
                    ],
                  },
                  String(r.id),
                ),
              ),
            })
          : null;

      /**
       * Import preview: a read-only projection of what the commit would do.
       * Every number here came from the server's own plan; the panel never
       * re-derives identity or structure on its own.
       */
      const importPreviewPanel = () => {
        const pv = importPreview;
        if (!pv) return null;
        const shell = (children) =>
          jsxs("div", { style: ui.card, "data-import-preview": pv.state, children }, "import-preview");

        if (pv.state === "loading") {
          return shell([
            jsx("div", { style: ui.cardTitle, children: L.importPreviewTitle }),
            jsx("div", { style: ui.hint, children: L.importPreviewing }),
          ]);
        }
        if (pv.state === "stale") {
          return shell([
            jsx("div", { style: ui.cardTitle, children: L.importPreviewTitle }),
            jsx("div", { style: { ...ui.hint, fontWeight: 650 }, children: L.importPreviewStale }),
            jsx("div", { style: ui.hint, children: L.importPreviewStaleHint }),
            jsxs("div", {
              style: { display: "flex", gap: 8, flexWrap: "wrap" },
              children: [
                jsx(Button, {
                  variant: "outline",
                  size: "sm",
                  onClick: () => fileRef.current && fileRef.current.click(),
                  children: L.importPreviewAgain,
                }),
                jsx(Button, { variant: "outline", size: "sm", onClick: cancelImport, children: L.cancel }),
              ],
            }),
          ]);
        }

        const preview = pv.preview || {};
        const created = Array.isArray(preview.created) ? preview.created : [];
        const updated = Array.isArray(preview.updated) ? preview.updated : [];
        const archived = Array.isArray(preview.archived) ? preview.archived : [];
        const relations = preview.relations || { business: 0, revision: 0 };
        const nothing = !created.length && !updated.length && !archived.length && !relations.business && !relations.revision && !preview.documents;

        const line = (key, label, rows, extra) =>
          jsxs(
            "div",
            {
              style: { display: "flex", gap: 8, flexWrap: "wrap", fontSize: 12.5, alignItems: "baseline" },
              children: [
                jsx("strong", { children: label }),
                jsx("span", { children: String(rows.length) }),
                extra ? jsx("span", { style: ui.muted, children: extra }) : null,
                rows.length
                  ? jsx("span", {
                      style: ui.muted,
                      children: rows
                        .slice(0, 4)
                        .map((row) => "#" + (row.id ?? row.oldId) + " " + (row.name || row.uri || row.type || ""))
                        .join("  ·  "),
                    })
                  : null,
                rows.length > 4 ? jsx("span", { style: ui.muted, children: t("importMore", { n: rows.length - 4 }) }) : null,
              ],
            },
            key,
          );

        return shell([
          jsxs("div", {
            style: { display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" },
            children: [
              jsx("div", { style: ui.cardTitle, children: L.importPreviewTitle }),
              jsx("span", { style: { ...ui.tag, opacity: 0.8 }, children: L.importPreviewReadOnly }),
              jsx("span", { style: ui.muted, children: pv.name }),
            ],
          }),
          jsx("div", { style: ui.hint, children: L.importPreviewHint }),
          preview.documents ? jsx("div", {children: L.importDocuments + " " + preview.documents + " · " + L.importCitations + " " + preview.citations}) : null,
          nothing
            ? jsx("div", { style: ui.hint, children: L.importNothing })
            : jsxs("div", {
                style: { display: "flex", flexDirection: "column", gap: 4 },
                children: [
                  line("created", L.importCreated, created),
                  line("updated", L.importUpdated, updated, updated.some((row) => row.bodyChanged) ? L.importBodyChanged : ""),
                  line("archived", L.importArchived, archived),
                  jsxs("div", { style: { display: "flex", gap: 8, fontSize: 12.5, alignItems: "baseline" }, children: [
                    jsx("strong", { children: L.importRelations }),
                    jsx("span", { children: "+" + relations.business + " " + L.importBusinessEdges }),
                    jsx("span", { children: "+" + relations.revision + " " + L.importRevisionEdges }),
                  ] }),
                ],
              }),
          jsxs("div", {
            style: { display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 },
            children: [
              jsx(Button, { variant: "primary", size: "sm", disabled: busy, onClick: confirmImport, children: L.importConfirm }),
              jsx(Button, { variant: "outline", size: "sm", disabled: busy, onClick: cancelImport, children: L.cancel }),
            ],
          }),
        ]);
      };

      const budgetBar = (tokens, budget) => {
        const cap = turnBudgetValue(budget);
        const pct = cap ? Math.min(100, Math.round((Number(tokens) || 0) / cap * 100)) : 0;
        return jsxs("div", {
          style: ui.stack,
          children: [
            jsxs("div", {
              style: { ...ui.muted, display: "flex", justifyContent: "space-between", gap: 8 },
              children: [
                jsx("span", { children: L.recallBudget }),
                jsx("span", {
                  children:
                    (Number(tokens) || 0) + " / " + cap + " " + t("estimate"),
                }),
              ],
            }),
            jsx("div", {
              style: ui.bar,
              role: "progressbar",
              "aria-valuenow": pct,
              "aria-valuemin": 0,
              "aria-valuemax": 100,
              children: jsx("div", { style: { ...ui.barFill, width: pct + "%" } }),
            }),
          ],
        });
      };

      const sourceSection = (n) => {
        const info = sourceInfo[n.id];
        if (!info) return jsx("div", { style: ui.muted, children: L.detailLoading });
        if (info.error) return jsx("div", { style: ui.error, children: L.detailFailed + ": " + info.error });
        if (info.status === "missing") {
          return jsx("div", {
            style: ui.stack,
            children: [
              jsx("div", { style: ui.muted, children: L.sourceMissing }),
              jsx("div", { style: ui.muted, children: L.sourceNoJump }),
            ],
          });
        }
        const src = info.source || {};
        const rows = [
          [L.sourceKind, src.kind || src.via || ""],
          [L.sourceSession, src.sessionId || ""],
          [L.sourceCaptured, src.capturedAt || ""],
          [L.sourceImport, src.importPath || ""],
        ].filter((row) => row[1]);
        return jsxs("div", {
          style: ui.stack,
          children: [
            info.status === "unavailable"
              ? jsx("div", { style: ui.tag, children: L.sourceUnavailable })
              : null,
            ...rows.map((row) =>
              jsxs(
                "div",
                {
                  style: { ...ui.muted, display: "flex", gap: 8, flexWrap: "wrap" },
                  children: [
                    jsx("span", { style: { opacity: 0.8 }, children: row[0] }),
                    jsx("span", { children: row[1] }),
                  ],
                },
                "src-" + row[0],
              ),
            ),
            src.quote
              ? jsxs("div", {
                  style: ui.stack,
                  children: [
                    jsx("div", { style: ui.fieldLabel, children: L.sourceQuote }),
                    // Plain text node: stored markup is shown, never executed.
                    jsx("div", { style: { ...ui.muted, whiteSpace: "pre-wrap" }, children: src.quote }),
                  ],
                })
              : null,
            jsx("div", { style: ui.muted, children: info.jump ? "" : L.sourceNoJump }),
          ],
        });
      };

      const historySection = (n) => {
        const info = historyInfo[n.id];
        if (!info) return jsx("div", { style: ui.muted, children: L.detailLoading });
        if (info.error) return jsx("div", { style: ui.error, children: L.detailFailed + ": " + info.error });
        if (!info.nodes || !info.nodes.length) return jsx("div", { style: ui.muted, children: L.historyNone });
        return jsxs("div", {
          style: ui.stack,
          children: [
            info.nodes.length === 1 && !info.nextCursor && (info.total == null || info.total === 1)
              ? jsx("div", { style: ui.muted, children: L.historyNone }) : null,
            ...info.nodes.map((row) =>
              jsxs(
                "div",
                {
                  style: {
                    display: "flex",
                    flexDirection: "column",
                    gap: 2,
                    paddingBottom: 6,
                    borderBottom: "1px solid rgba(127,127,127,0.2)",
                  },
                  children: [
                    jsxs("div", {
                      style: { display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 12 },
                      children: [
                        jsx("span", { style: ui.tag, children: row.isCurrent ? L.historyCurrent : L.historyOlder }),
                        jsx("strong", { children: "#" + row.id + " " + row.type }),
                        row.expiryState === "expired" ? jsx("span", { style: ui.tag, children: L.expired }) : null,
                        row.relation && row.relation.reason
                          ? jsx("span", { style: ui.muted, children: L.historyReason + ": " + row.relation.reason })
                          : null,
                      ],
                    }),
                    jsx("div", { style: ui.muted, children: row.l0 }),
                  ],
                },
                "hist-" + row.id,
              ),
            ),
          ],
        });
      };

      const supersedeDialog = () => {
        const dialog = revisionDialog;
        if (!dialog) return null;
        const oldNode = nodes.find((x) => x.id === dialog.oldId) || dialog.oldSnapshot || { id: dialog.oldId };
        const candidates = nodes.filter(
          (x) => x.type === "decision" && x.id !== dialog.oldId && (x.revision || "current") === "current",
        );
        const currentChoice = candidates.find((x) => String(x.id) === String(dialog.successorId));
        const selectionUnavailable = Boolean(dialog.successorId && !currentChoice);
        const chosen = currentChoice || dialog.successorSnapshot;
        return jsx("div", {
          style: {
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.42)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            zIndex: 60,
          },
          onClick: (event) => {
            if (event.target === event.currentTarget) closeSupersede();
          },
          children: jsxs("div", {
            ref: dialogRef,
            role: "dialog",
            "aria-modal": "true",
            "aria-label": L.supersedeTitle,
            tabIndex: -1,
            onKeyDown: revisionKeyDown,
            style: {
              background: "Canvas",
              color: "inherit",
              border: "1px solid rgba(127,127,127,0.35)",
              borderRadius: 12,
              padding: 16,
              width: "100%",
              maxWidth: "min(560px, 100%)",
              boxSizing: "border-box",
              maxHeight: "86vh",
              overflow: "auto",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            },
            children: [
              jsx("div", { style: { fontSize: 15, fontWeight: 650 }, children: L.supersedeTitle }),
              jsx("div", { style: ui.hint, children: L.supersedeHint }),
              !candidates.length && !dialog.successorSnapshot
                ? jsx("div", { style: ui.muted, children: L.noSuccessor })
                : labeledInput(
                    L.supersedePick,
                    jsx("select", {
                      value: dialog.successorId,
                      onChange: (event) =>
                        setRevisionDialog((prev) => (prev ? { ...prev, successorId: event.target.value, error: "", conflict: false } : prev)),
                      disabled: revisionBusy,
                      style: ui.input,
                      children: [
                        jsx("option", { value: "", style: ui.option, children: L.supersedePick }, "none"),
                        selectionUnavailable && dialog.successorSnapshot
                          ? jsx("option", { value: dialog.successorId, disabled: true, style: ui.option, children: L.supersedeUnavailable + " #" + dialog.successorId }, "previous-selection")
                          : null,
                        ...candidates.map((row) =>
                          jsx(
                            "option",
                            { value: String(row.id), style: ui.option, children: "#" + row.id + " " + (row.name || row.text || "").slice(0, 48) },
                            String(row.id),
                          ),
                        ),
                      ],
                    }),
                  ),
              // The two existing decisions, side by side, never a generated one.
              jsxs("div", {
                style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 },
                children: [
                  jsxs("div", {
                    style: { ...ui.stack, border: "1px solid rgba(127,127,127,0.28)", borderRadius: 8, padding: 10 },
                    children: [
                      jsx("div", { style: ui.fieldLabel, children: dialog.conflict ? L.supersedeOriginal : L.supersedeOld }),
                      jsx("div", { style: { fontSize: 13 }, children: "#" + oldNode.id + " " + (oldNode.name || "") }),
                      jsx("div", { style: ui.muted, children: oldNode.text || "" }),
                    ],
                  }),
                  jsxs("div", {
                    style: { ...ui.stack, border: "1px solid rgba(127,127,127,0.28)", borderRadius: 8, padding: 10 },
                    children: [
                      jsx("div", { style: ui.fieldLabel, children: L.supersedeNew }),
                      jsx("div", { style: { fontSize: 13 }, children: chosen ? "#" + chosen.id + " " + (chosen.name || "") : "—" }),
                      jsx("div", { style: ui.muted, children: chosen ? chosen.text || "" : "" }),
                    ],
                  }),
                ],
              }),
              labeledInput(
                L.supersedeReason,
                jsx("textarea", {
                  value: dialog.reason,
                  maxLength: 240,
                  rows: 2,
                  disabled: revisionBusy,
                  onChange: (event) => setRevisionDialog((prev) => (prev ? { ...prev, reason: event.target.value } : prev)),
                  style: { ...ui.input, minHeight: 56, resize: "vertical" },
                }),
              ),
              dialog.error
                ? jsx("div", {
                    style: ui.error,
                    role: "alert",
                    children: dialog.conflict
                      ? dialog.errorCode === "etag" || dialog.errorCode === ""
                        ? L.supersedeConflict
                        : L.supersedeConflict + " " + dialog.error
                      : L.supersedeFailed + " " + dialog.error,
                  })
                : null,
              jsxs("div", {
                style: { display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" },
                children: [
                  dialog.conflict
                    ? jsx(Button, {
                        variant: "outline",
                        size: "sm",
                        disabled: revisionBusy,
                        onClick: () => submitSupersede(true),
                        children: L.supersedeRefresh,
                      })
                    : null,
                  jsx(Button, { variant: "outline", size: "sm", disabled: revisionBusy, onClick: closeSupersede, children: L.supersedeCancel }),
                  jsx(Button, {
                    variant: "primary",
                    size: "sm",
                    // Submitting twice would be two confirmations of one intent.
                    disabled: revisionBusy || !dialog.successorId || selectionUnavailable,
                    onClick: () => submitSupersede(false),
                    children: revisionBusy ? L.supersedeSaving : L.supersedeConfirm,
                  }),
                ],
              }),
            ],
          }),
        });
      };

      /**
       * "This turn": only what the ledger says was actually delivered. Separate
       * from the preview below, which is a hypothetical plan and never a history.
       */
      const turnSection = () => {
        const budget = turn?.budget ?? status?.turnTokenBudget ?? 300;
        const sessions = Array.isArray(turn && turn.sessions) ? turn.sessions : [];
        const current = sessions[0] || null;
        const records = current && Array.isArray(current.records) ? current.records : [];
        const spent = current ? Number(current.spent) || 0 : 0;
        return jsxs("div", {
          style: ui.card,
          "data-turn-section": current ? "live" : "empty",
          children: [
            jsx("div", { style: ui.cardTitle, children: L.turnTitle }),
            jsx("div", { style: ui.hint, children: L.turnHint }),
            budgetBar(spent, budget),
            sessions.length > 1 ? jsx("div", { style: ui.muted, children: t("turnOtherSessions", { n: sessions.length - 1 }) }) : null,
            current
              ? records.length
                ? jsx("div", {
                    style: { display: "flex", flexDirection: "column", gap: 4 },
                    children: records.map((row) =>
                      jsxs(
                        "div",
                        {
                          style: { display: "flex", gap: 8, fontSize: 12, alignItems: "baseline", flexWrap: "wrap" },
                          children: [
                            jsx("span", { style: ui.mono, children: "#" + row.id }),
                            jsx("span", { children: row.type || "" }),
                            jsx("span", { style: ui.muted, children: row.channel || "recall" }),
                            jsx("span", { style: ui.muted, children: String(row.tokens || 0) + " " + t("estimate") }),
                            jsx("span", { style: { ...ui.muted, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: row.l0 || "" }),
                          ],
                        },
                        "turn-" + row.id + "-" + String(row.channel || "") + "-" + String(row.at || ""),
                      ),
                    ),
                  })
                : jsx("div", { style: ui.muted, children: L.turnNoRecords })
              : jsx("div", { style: ui.muted, children: L.turnProcessOnly }),
            current && current.corrections && (current.corrections.pending || []).length
              ? jsx("div", {
                  style: ui.muted,
                  children: L.turnPendingCorrections + " " + current.corrections.pending.length,
                })
              : null,
            jsx("div", { style: ui.hint, children: L.turnCandidatesNote }),
          ],
        });
      };

      /**
       * The old "recall" tab mixed two different questions: what will be sent
       * next turn (a plan) and what the plugin has been doing (audit, recovery,
       * revision chain). They are now two pages, but they stay one function so
       * the data loading and the JSX cannot drift apart.
       *
       * @param scope - "context" (preview only) | "runs" (diagnostics only) | "all"
       */
      const recallPanel = (scope = "all") => {
        const showContext = scope !== "runs";
        const showRuns = scope !== "context";
        const plan = status && status.lastContextPlan;
        return jsxs("div", {
          style: ui.card,
          "data-page-card": scope,
          children: [
            ...(showContext
              ? [
            jsx("div", { style: ui.cardTitle, children: L.recallSectionPreview }),
            jsx("div", { style: ui.hint, children: L.recallBudgetHint }),
            budgetBar(plan ? plan.tokens : 0, plan ? plan.budget : status ? status.turnTokenBudget : 300),
            jsxs("div", {
              style: ui.toolbar,
              children: [
                jsx("input", {
                  value: previewQuery,
                  onChange: (e) => { clearPreview(); setPreviewQuery(e.target.value); },
                  placeholder: L.recallQueryPh,
                  style: { ...ui.input, flex: "1 1 180px", minWidth: 0 },
                  maxLength: 500,
                }),
                jsx(Button, {
                  variant: "outline",
                  size: "sm",
                  disabled: previewBusy,
                  onClick: runPreview,
                  children: previewBusy ? L.loading : L.recallRun,
                }),
              ],
            }),
            jsx("div", { style: ui.muted, children: L.recallSemanticOff }),
            traceError ? jsx("div", { style: ui.error, children: traceError }) : null,
            !plan
              ? jsx("div", { style: ui.muted, children: L.recallNoTrace })
              : jsxs("div", {
                  style: ui.stack,
                  children: [
                    jsx("div", { style: ui.fieldLabel, children: L.recallSelected }),
                    jsxs("div", {
                      style: { display: "flex", flexWrap: "wrap", gap: 6 },
                      children: plan.records.length
                        ? plan.records.map((row) =>
                            jsx(
                              "span",
                              {
                                style: ui.tag,
                                children:
                                  "#" + row.id + " " + row.type + " · " + (row.channels || [row.channel]).join("+"),
                              },
                              "plan-" + row.id,
                            ),
                          )
                        : jsx("span", { style: ui.muted, children: L.recallEmptyText }),
                    }),
                    plan.deferred && plan.deferred.length
                      ? jsx("div", { style: ui.muted, children: L.recallDeferred + ": #" + plan.deferred.map((d) => d.id).join(", #") })
                      : null,
                  ],
                }),
            preview
              ? jsxs("div", {
                  style: ui.stack,
                  children: [
                    budgetBar(preview.tokens, preview.budget),
                    jsx("div", { style: ui.fieldLabel, children: L.recallSelected }),
                    jsxs("div", {
                      style: { display: "flex", flexWrap: "wrap", gap: 6 },
                      children: preview.records.length
                        ? preview.records.map((row) =>
                            jsx(
                              "span",
                              { style: ui.tag, children: "#" + row.id + " " + row.type + " · " + row.channel },
                              "pv-" + row.id,
                            ),
                          )
                        : jsx("span", { style: ui.muted, children: L.recallEmptyText }),
                    }),
                    preview.dropped.length
                      ? jsxs("div", {
                          style: ui.stack,
                          children: [
                            jsx("div", { style: ui.fieldLabel, children: L.recallDropped }),
                            jsxs("div", {
                              style: { display: "flex", flexWrap: "wrap", gap: 6 },
                              children: preview.dropped.map((row, i) =>
                                jsx(
                                  "span",
                                  { style: ui.tag, children: "#" + (row.id ?? "?") + " " + reasonLabel(row.reason) },
                                  "drop-" + i,
                                ),
                              ),
                            }),
                          ],
                        })
                      : null,
                    jsx("div", { style: ui.fieldLabel, children: L.recallWillSend }),
                    jsx("pre", {
                      style: { ...ui.mono, margin: 0, padding: 8, border: "1px solid rgba(127,127,127,0.28)", borderRadius: 6, maxHeight: 220, overflow: "auto" },
                      children: (preview.text.pins + "\n" + preview.text.recall).trim() || L.recallEmptyText,
                    }),
                  ],
                })
              : null,
                ]
              : []),
            ...(showRuns
              ? [
            jsx("div", { style: { ...ui.cardTitle, marginTop: 6 }, children: L.maintenanceCheck }),
            jsx("div", { style: ui.hint, children: L.maintenanceCheckHint }),
            jsx("div", { style: ui.fieldLabel, children: L.integrityTitle }),
            jsxs("div", {
              style: ui.toolbar,
              children: [
                jsx(Button, {
                  variant: "outline",
                  size: "sm",
                  disabled: integrityBusy,
                  onClick: runIntegrity,
                  children: integrityBusy ? L.loading : L.integrityCheck,
                }),
                integrity
                  ? jsx("span", { style: ui.muted, children: integrity.ok ? L.integrityOk : L.integrityIssues })
                  : null,
              ],
            }),
            integrity && !integrity.ok && (integrity.issues || []).length
              ? jsx("div", {
                  style: ui.error,
                  children: integrity.issues.map((issue) => "#" + (issue.id ?? "?") + " " + issue.code).join(" · "),
                })
              : null,
            integrity && integrity.ok
              ? jsx("div", { style: ui.muted, children: L.integrityScanned + " " + integrity.nodes + " / " + integrity.edges })
              : null,
            jsx("div", { style: ui.fieldLabel, children: L.correctionsTitle }),
            jsx("div", { style: ui.hint, children: L.correctionsHint }),
            corrections === null
              ? null
              : !(corrections.sessions || []).length
                ? jsx("div", { style: ui.muted, children: L.correctionsNone })
                : jsxs("div", {
                    style: ui.stack,
                    children: corrections.sessions.map((session) =>
                      jsxs(
                        "div",
                        {
                          style: ui.stack,
                          children: [
                            jsx("div", {
                              style: ui.muted,
                              children: L.correctionsSession + " " + String(session.sessionId || "").slice(0, 12),
                            }),
                            ...(session.pending || []).map((row) =>
                              jsxs(
                                "div",
                                {
                                  style: { ...ui.muted, display: "flex", gap: 6, flexWrap: "wrap" },
                                  children: [
                                    jsx("span", { style: ui.tag, children: "#" + row.id }),
                                    jsx("span", { children: row.note || "" }),
                                    jsx("span", { children: row.blockedReason === "channels-off" ? L.correctionsOff : row.blockedReason === "budget" ? L.correctionsBudget : L.correctionsPending }),
                                  ],
                                },
                                "cp-" + session.sessionId + "-" + row.id,
                              ),
                            ),
                            ...(session.sent || []).slice(-3).map((row, i) =>
                              jsxs(
                                "div",
                                {
                                  style: { ...ui.muted, display: "flex", gap: 6, flexWrap: "wrap" },
                                  children: [
                                    jsx("span", { style: ui.tag, children: "✓ #" + row.id }),
                                    jsx("span", { children: row.note || "" }),
                                    jsx("span", { children: L.correctionsSent }),
                                  ],
                                },
                                "cs-" + session.sessionId + "-" + i,
                              ),
                            ),
                          ],
                        },
                        "corr-" + session.sessionId,
                      ),
                    ),
                  }),
            jsx("div", { style: ui.fieldLabel, children: L.recoveryTitle }),
            jsx("div", {
              style: ui.muted,
              children: (() => {
                const recovery = status && status.cwd === currentCwd() ? status.recovery : null;
                switch (recovery && recovery.state) {
                  case "running": return L.recoveryRunning;
                  case "running-timed-out": return L.recoveryTimedOut;
                  case "pending": return L.recoveryPending;
                  case "succeeded": return L.recoverySucceeded;
                  case "failed": return L.recoveryFailed;
                  default: return L.recoveryUnknown;
                }
              })(),
            }),
            status && status.cwd === currentCwd() && status.pendingPersistence && status.pendingPersistence.incomplete
              ? jsx("div", { style: ui.muted, role: "alert", children: L.pendingPersistenceIncomplete })
              : null,
            jsx(Button, { onClick: () => load({ keepFlags: true }), children: L.recoveryRefresh }),
            jsx("div", { style: ui.fieldLabel, children: L.changesTitle }),
            ((status && status.cwd === currentCwd() && status.audit && status.audit.incomplete) || (changes && changes.incomplete))
              ? jsx("div", { style: ui.muted, role: "alert", children: L.changesIncomplete })
              : null,
            changesLoading
              ? jsx("div", { style: ui.muted, children: L.changesLoading })
              : changeError
              ? jsx("div", { style: ui.muted, children: L.changesUnavailable })
              : !changes || !changes.entries || !changes.entries.length
                ? jsx("div", { style: ui.muted, children: L.changesEmpty })
                : jsxs("div", {
                    style: ui.stack,
                    children: [
                      changes.trimmed
                        ? jsx("div", { style: ui.muted, children: L.changesTrimmed })
                        : null,
                      ...changes.entries.map((row, index) =>
                        jsxs(
                          "div",
                          {
                            style: { ...ui.muted, display: "flex", gap: 8, flexWrap: "wrap" },
                            children: [
                              jsx("span", {
                                style: ui.tag,
                                children: ((changes.labels || {})[row.reason] || {})[uiLocale === "zh" ? "zh" : "en"] || row.reason,
                              }),
                              jsx("span", { children: String(row.at || "").replace("T", " ").slice(0, 19) }),
                              jsx("span", {
                                children: row.source
                                  ? `${row.source.role}${row.source.seq !== null && row.source.seq !== undefined ? " · #" + row.source.seq : ""}${row.source.messageId ? " · " + String(row.source.messageId).slice(0, 8) : ""}`
                                  : "—",
                              }),
                              jsx("span", { children: row.reason === "unlinked"
                                ? ['#'+row.nodeId, L.diagLinks[row.detail] || row.detail, row.preview].filter(Boolean).join(' · ')
                                : row.preview || row.detail || "" }),
                            ],
                          },
                          (row.opId || "row") + "-" + index,
                        ),
                      ),
                    ],
                  }),
            jsx("div", { style: ui.fieldLabel, children: L.recallRecent }),
            !traces.length
              ? jsx("div", { style: ui.muted, children: L.recallNoTrace })
              : jsxs("div", {
                  style: ui.stack,
                  children: traces.map((row) =>
                    jsxs(
                      "div",
                      {
                        style: { ...ui.muted, display: "flex", gap: 8, flexWrap: "wrap" },
                        children: [
                          jsx("span", { style: ui.tag, children: row.semantic === "ran" ? "semantic" : "semantic: off" }),
                          jsx("span", { children: row.query || "(empty)" }),
                          jsx("span", { children: (row.stages || []).map((s) => s.stage).join(" → ") || "—" }),
                          jsx("span", { children: row.tokens + " / " + row.budget + " " + t("estimate") }),
                        ],
                      },
                      row.traceId,
                    ),
                  ),
                }),
                ]
              : []),
          ],
        });
      };


      const load = react.useCallback(async (opts = {}) => {
        // A mutation may finish after the user changes filters. Its older
        // callback must refresh the current view, not resurrect its old query.
        const { type, q, showStale, showSuperseded, aboutId } = filtersRef.current;
        const seq = ++loadSeq.current;
        const wantCwd = opts.cwd != null ? opts.cwd : selectedCwdRef.current;
        setError("");
        try {
          const statusPath = "/api/dsh-trivium/status";
          const st = await api(wantCwd ? workspacePath(statusPath, wantCwd) : statusPath);
          if (seq !== loadSeq.current) return;
          // Trust the cwd the server inspected. An unknown path comes back
          // empty; never fall back to a different library behind the user's back.
          workspaceRef.current = st.cwd || "";
          selectedCwdRef.current = st.cwd || "";
          setSelectedCwd(st.cwd || "");
          setStatus(st);
          if (!opts.keepFlags) {
            editedFlags.current = {};
            setEmbeddingApiKey("");
            setRecallMode(st.recallMode || (st.autoRecall ? "auto" : st.anchorRecall ? "anchor" : "off"));
            setExtractEnabled(st.extractEnabled !== false);
            setToolRecovery(st.toolRecovery !== false);
            setTurnTokenBudget(String(st.turnTokenBudget ?? 300));
            setChipsEnabled(!!st.chipsEnabled);
            setSessionLayerEnabled(!!st.sessionLayerEnabled);
            setGitSidecarEnabled(st.gitSidecarEnabled === true);
            setPluginLocale(st.pluginLocale === "zh" || st.pluginLocale === "en" ? st.pluginLocale : "host");
            setPluginLocalePref(st.pluginLocale);
            setConfigPanelOpen(st.configPanelOpen === true);
            setEmbeddingEnabled(!!st.embeddingEnabled);
            setEmbeddingUrl(st.embeddingUrl || "");
            setEmbeddingModel(st.embeddingModel || "text-embedding-3-small");
            setEmbeddingQueryPrefix(st.embeddingQueryPrefix || "");
            setEmbeddingDimensions(String(st.embeddingDimensions ?? ""));
            setEmbeddingRequestDimensions(st.embeddingRequestDimensions === true);
            setEmbeddingApiKeySet(!!st.embeddingApiKeySet);
          }
          if (!st.cwd || st.dbHealth?.code) {
            setNodes([]);
            setBuddyFiles([]);
            return st;
          }
          const params = new URLSearchParams();
          params.set("cwd", st.cwd);
          if (type) params.set("type", type);
          if (q.trim()) params.set("q", q.trim());
          if (showStale) params.set("stale", "1");
          // Independent switch: revealing replaced versions is not the same
          // question as revealing expired ones.
          if (showSuperseded) params.set("superseded", "1");
          if (aboutId) params.set("about", String(aboutId));
          const qs = params.toString();
          const list = await api("/api/dsh-trivium/nodes" + (qs ? "?" + qs : ""));
          if (seq !== loadSeq.current) return;
          // The preceding status probe leaves a closed library closed. Reflect
          // initialization and sidecar imports from the subsequent real open.
          if (list.cwd === st.cwd && Number.isInteger(list.nodeCount)) {
            setStatus({ ...st, dbExists: true, dbHealth: { state: "ready" }, nodeCount: list.nodeCount,
              databaseDimensions: list.databaseDimensions,
              workspaces: st.workspaces?.map(w => w.cwd === st.cwd ? { ...w, nodeCount: list.nodeCount, open: true } : w) });
          }
          setNodes((list.nodes || []).map((node) => ({ ...node, workspaceCwd: st.cwd })));
          const wb = await api(workspacePath("/api/dsh-trivium/external", st.cwd));
          if (seq !== loadSeq.current) return;
          setBuddyFiles(wb.files || []);
          // Callers that need to report derived state (import receipts) get the
          // snapshot they just loaded instead of issuing a second GET.
          return st;
        } catch (err) {
          if (seq === loadSeq.current) setError(String(err.message || err));
        }
      }, [type, q, showStale, showSuperseded, aboutId]);

      react.useEffect(() => {
        load();
      }, [load]);

      const dirtyIds = Object.keys(edits).map(Number);
      const hasDrafts = dirtyIds.length > 0;

      /** Drop every read-only cache that belonged to the previous library. */
      const resetReadCaches = () => {
        setEmbeddingBackfillResult(null);
        clearReadResult();
        entity.reset();
        setReadSnapshotId("");
        setReadNodeId("");
        setReadName("");
        setNodes([]);
        setBuddyFiles([]);
        setBuddyNote("");
        setPending(null);
        pendingSeq.current += 1;
        setReviewBusy(''); setReviewNote(''); setReviewError(''); setReviewEvidence({});
        tasks.reset();
        documents.reset();
        setTurn(null);
        setReceipts([]);
        setProposalNote("");
        if (confirmResolveRef.current) settleConfirm(false);
        nodeInfoGeneration.current += 1;
        changeSeq.current += 1;
        // F88-01: proposals belong to a library, so switching drops them *and*
        // invalidates whatever request is still in flight.
        proposalSeq.current += 1;
        setProposals(null);
        setProposalBusy("");
        setProposalError("");
        setChanges(null);
        setChangeError("");
        setChangesLoading(page === "runs");
        setDetail({});
        setSourceInfo({});
        setHistoryInfo({});
        clearPreview();
        setPreviewQuery("");
        setTraces([]);
        setTraceError("");
        setCorrections(null);
        setIntegrity(null);
        setExpanded(null);
        setAboutId("");
        setNodeTab("content");
        setRevisionNote("");
        setMergeFrom({});
        // A preview belongs to the library it was computed against.
        setImportPreview(null);
      };

      const applyWorkspace = (next) => {
        selectedCwdRef.current = next || "";
        workspaceRef.current = next || "";
        setSelectedCwd(next || "");
        setPendingSwitch("");
        setSwitchNote("");
        setEdits({});
        resetReadCaches();
        load({ cwd: next || "" });
      };

      const switchWorkspace = (next) => {
        if (!next || next === currentCwd()) return;
        // A draft is the user's work: never drop it without an explicit choice.
        if (hasDrafts) {
          setPendingSwitch(next);
          return;
        }
        applyWorkspace(next);
      };

      const saveDraftsThenSwitch = async () => {
        if (!pendingSwitch) return;
        setSwitchNote(L.savingDrafts);
        try {
          for (const id of dirtyIds) {
            const node = nodes.find((row) => row.id === id);
            const draft = edits[id];
            if (!node || !draft) continue;
            const patch = { name: draft.name, text: draft.text };
            if (node.type === "entity") {
              patch.aliases = String(draft.aliases || "")
                .split(/[,，]/)
                .map((s) => s.trim())
                .filter(Boolean);
            }
            if (node.type === "decision") patch.until = draft.until;
            await api(workspacePath("/api/dsh-trivium/nodes/" + id), {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(patch),
            });
          }
          applyWorkspace(pendingSwitch);
        } catch (err) {
          setSwitchNote("");
          setError(String(err.message || err));
        }
      };

      const editOf = (n) =>
        edits[n.id] || {
          name: n.name || "",
          text: n.text || "",
          aliases: (n.aliases || []).join(", "),
          until: n.until || "",
        };

      // The panel can stay open while another host changes unrelated options.
      // Send only deliberate edits and serialize this panel's writes in click order.
      const editFlag = (key, value, set) => {
        editedFlags.current[key] = value;
        set(value);
      };

      const persistFlags = async (patch = {}, options = {}) => {
        Object.assign(editedFlags.current, patch);
        const draft = options.receipt ? { ...editedFlags.current } : { ...patch };
        if (!options.embedding) {
          delete draft.embeddingDimensions;
          delete draft.embeddingRequestDimensions;
        }
        const body = { ...draft };
        if ("turnTokenBudget" in draft) body.turnTokenBudget = turnBudgetValue(draft.turnTokenBudget);
        if ("embeddingDimensions" in draft) body.embeddingDimensions = Number(String(draft.embeddingDimensions).trim() || "1536");
        const seq = ++persistSeq.current;
        const rid = options.receipt === true
          ? pushReceipt({ action: "settings", target: t("settingsTarget"), state: "pending" })
          : 0;
        loadSeq.current += 1;
        setBusy(true);
        setSaved(false);
        try {
          const request = persistQueue.current.then(() => api("/api/dsh-trivium/settings", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          }));
          persistQueue.current = request.catch(() => {});
          const saved = await request;
          for (const [key, value] of Object.entries(draft)) {
            if (editedFlags.current[key] !== value) continue;
            delete editedFlags.current[key];
            if (key === "embeddingApiKey") setEmbeddingApiKey("");
          }
          if (rid) patchReceipt(rid, { state: "saved" });
          if (seq !== persistSeq.current) return;
          setChipsTab(saved.chipsEnabled === true);
          refreshChipView({ sessionLayerEnabled: saved.sessionLayerEnabled === true });
          setPluginLocalePref(saved.pluginLocale);
          setSaved(true);
          await load({ keepFlags: true });
        } catch (err) {
          if (rid) patchReceipt(rid, failureOf(err));
          if (seq === persistSeq.current) setError(String(err.message || err));
        } finally {
          if (seq === persistSeq.current) setBusy(false);
        }
      };

      /*
       * One receipt per write, produced by the real response:
       *   pending  -> the request is in flight (never shown as saved)
       *   saved    -> the server accepted it
       *   rejected -> 400/409 with the server's code
       *   failed   -> the request never reached the plugin (retry is safe)
       *   waiting  -> queued, e.g. a correction held until the next turn
       * Targets carry id/name/type only; bodies and keys never enter a receipt.
       */
      const RECEIPT_LIMIT = 20;

      const pushReceipt = (entry) => {
        const id = ++receiptSeq.current;
        setReceipts((prev) => [{ id, at: Date.now(), ...entry }].concat(prev).slice(0, RECEIPT_LIMIT));
        return id;
      };

      const patchReceipt = (id, patch) => {
        setReceipts((prev) => prev.map((row) => (row.id === id ? { ...row, ...patch } : row)));
      };

      const describeTarget = (node, fallbackId) => {
        if (!node) return "#" + fallbackId;
        const name = String(node.name || "").trim();
        const label = name || String(node.text || "").trim().slice(0, 40);
        return "#" + node.id + " · " + label + " · " + String(node.type || "");
      };

      const failureOf = (err) => {
        const status = Number(err && err.status) || 0;
        return {
          state: status ? "rejected" : "failed",
          code: (err && err.code) || (status ? "HTTP " + status : "network"),
          detail: String((err && err.message) || err),
        };
      };

      const settleConfirm = (ok) => {
        const resolve = confirmResolveRef.current;
        confirmResolveRef.current = null;
        setConfirmAsk(null);
        if (resolve) resolve(ok === true);
      };

      const confirmView = () => {
        if (!confirmAsk) return null;
        return jsx("div", {
          style: {
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.42)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            zIndex: 70,
          },
          onClick: (event) => {
            if (event.target === event.currentTarget) settleConfirm(false);
          },
          children: jsxs("div", {
            ref: confirmRef,
            role: "alertdialog",
            "aria-modal": "true",
            "aria-label": confirmAsk.title || L.remove,
            tabIndex: -1,
            onKeyDown: confirmKeyDown,
            style: {
              background: "Canvas",
              color: "inherit",
              border: "1px solid rgba(127,127,127,0.35)",
              borderRadius: 12,
              padding: 16,
              width: "100%",
              maxWidth: "min(440px, 100%)",
              boxSizing: "border-box",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            },
            children: [
              jsx("div", { style: { fontSize: 15, fontWeight: 650 }, children: confirmAsk.title || L.remove }),
              confirmAsk.body
                ? jsx("div", { style: { ...ui.hint, whiteSpace: "pre-wrap", fontSize: 13 }, children: confirmAsk.body })
                : null,
              jsxs("div", {
                style: { display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: 8, marginTop: 4 },
                children: [
                  jsx(Button, {
                    variant: "outline",
                    size: "sm",
                    onClick: () => settleConfirm(false),
                    children: L.cancel,
                  }),
                  jsx(Button, {
                    variant: "primary",
                    size: "sm",
                    onClick: () => settleConfirm(true),
                    children: confirmAsk.confirmLabel || L.remove,
                  }),
                ],
              }),
            ],
          }),
        });
      };

      const saveFlags = () => persistFlags({}, { receipt: true });

      const sidecarGenerate = async () => {
        const rid = pushReceipt({ action: "sidecar-generate", target: workspaceLabel(currentCwd()), state: "pending" });
        setBusy(true);
        setSaved(false);
        setError("");
        try {
          await api(workspacePath("/api/dsh-trivium/sidecar/generate"), { method: "POST" });
          patchReceipt(rid, { state: "saved" });
          setSaved(true);
          await load();
        } catch (err) {
          patchReceipt(rid, failureOf(err));
          setError(String(err.message || err));
        } finally {
          setBusy(false);
        }
      };

      const sidecarDelete = async () => {
        const confirmed = await askConfirm({
          title: t("gitSidecarDelete"),
          body: t("gitSidecarDeleteConfirm"),
        });
        if (!confirmed) return;
        const rid = pushReceipt({ action: "sidecar-delete", target: workspaceLabel(currentCwd()), state: "pending" });
        setBusy(true);
        setSaved(false);
        setError("");
        try {
          await api("/api/dsh-trivium/sidecar/delete", { method: "POST" });
          patchReceipt(rid, { state: "saved" });
          setSaved(true);
          await load();
        } catch (err) {
          patchReceipt(rid, failureOf(err));
          setError(String(err.message || err));
        } finally {
          setBusy(false);
        }
      };

      const act = async (id, op) => {
        const node = nodes.find((row) => row.id === Number(id));
        const scope = node && node.workspaceCwd;
        const generation = nodeInfoGeneration.current;
        if (!scope || scope !== currentCwd()) {
          setError(L.workspaceChanged);
          return;
        }
        if (op === "delete") {
          // Name the exact object: "1 item" is not enough for an irreversible act.
          const confirmed = await askConfirm({
            body: t("deleteConfirmObject", { target: describeTarget(node, id) }),
          });
          if (!confirmed) return;
        }
        if (scope !== currentCwd() || generation !== nodeInfoGeneration.current) return;
        const rid = pushReceipt({
          action: op === "archive" ? "archive" : "delete",
          target: describeTarget(node, id),
          state: "pending",
        });
        try {
          await api(workspacePath("/api/dsh-trivium/nodes/" + id + "/" + op, scope), { method: "POST" });
          patchReceipt(rid, { state: "saved" });
          if (scope === currentCwd()) await load();
        } catch (err) {
          patchReceipt(rid, failureOf(err));
          if (scope === currentCwd()) setError(String(err.message || err));
        }
      };

      const saveNode = async (n) => {
        const scope = n.workspaceCwd;
        if (!scope || scope !== currentCwd()) {
          setError(L.workspaceChanged);
          return;
        }
        const e = editOf(n);
        const rid = pushReceipt({ action: "save", target: describeTarget(n, n.id), state: "pending" });
        try {
          const patch = { name: e.name, text: e.text };
          if (n.type === "entity") {
            patch.aliases = String(e.aliases || "")
              .split(/[,，]/)
              .map((s) => s.trim())
              .filter(Boolean);
          }
          if (n.type === "decision") patch.until = e.until;
          await api(workspacePath("/api/dsh-trivium/nodes/" + n.id, scope), {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(patch),
          });
          patchReceipt(rid, { state: "saved" });
          if (scope !== currentCwd()) return;
          setEdits((prev) => {
            const next = { ...prev };
            delete next[n.id];
            return next;
          });
          await load();
        } catch (err) {
          patchReceipt(rid, failureOf(err));
          setError(String(err.message || err));
        }
      };

      const mergeIntoKeep = async (keepId) => {
        const dropId = mergeFrom[keepId];
        if (!dropId) return;
        const keep = nodes.find((row) => row.id === Number(keepId));
        const drop = nodes.find((row) => row.id === Number(dropId));
        const scope = keep && keep.workspaceCwd;
        if (!scope || scope !== currentCwd() || drop?.workspaceCwd !== scope) {
          setError(L.workspaceChanged);
          return;
        }
        const rid = pushReceipt({
          action: "merge",
          target: describeTarget(keep, keepId) + " ← " + describeTarget(drop, dropId),
          state: "pending",
        });
        try {
          await api(workspacePath("/api/dsh-trivium/nodes/" + keepId + "/merge", scope), {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ dropId: Number(dropId) }),
          });
          patchReceipt(rid, { state: "saved" });
          setMergeFrom((prev) => {
            const next = { ...prev };
            delete next[keepId];
            return next;
          });
          await load();
        } catch (err) {
          patchReceipt(rid, failureOf(err));
          setError(String(err.message || err));
        }
      };

      const exportJson = async () => {
        try {
          const data = await api(workspacePath("/api/dsh-trivium/export"));
          const blob = new Blob([JSON.stringify(data.graph, null, 2)], { type: "application/json" });
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = "trivium-memory.json";
          a.click();
          URL.revokeObjectURL(a.href);
        } catch (err) {
          setError(String(err.message || err));
        }
      };

      const exportMd = async () => {
        try {
          const resp = await fetch(workspacePath("/api/dsh-trivium/export.md"));
          const text = await resp.text();
          if (!resp.ok) {
            let message = "HTTP " + resp.status;
            try {
              message = JSON.parse(text).message || message;
            } catch {
              // keep
            }
            throw new Error(message);
          }
          const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = "MEMORY.md";
          a.click();
          URL.revokeObjectURL(a.href);
        } catch (err) {
          setError(String(err.message || err));
        }
      };

      const importBuddy = async () => {
        const rid = pushReceipt({ action: "import-external", target: workspaceLabel(currentCwd()), state: "pending" });
        setBusy(true);
        setBuddyNote("");
        try {
          const r = await api(workspacePath("/api/dsh-trivium/import-external"), {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: "{}",
          });
          setSaved(true);
          const note = t("importOk", {
            created: r.created || 0,
            merged: r.merged || 0,
            skipped: r.skipped || 0,
          });
          setBuddyNote(note);
          patchReceipt(rid, { state: "saved", detail: note });
          const st = await load();
          if (st && st.derived && st.derived.sidecar && st.derived.sidecar.ok === false) {
            patchReceipt(rid, { recovery: t("importDerivedFailed", { error: String(st.derived.sidecar.error || "") }) });
          }
        } catch (err) {
          /*
           * A2: a batch is not a transaction. When the server answers 500 because
           * it stopped half-way, "被拒绝" is a lie about what happened — part of the
           * file is already in the library. Report the count (0, a number, or
           * "unknown") and how to finish, and never imply nothing was written.
           */
          const body = err && err.body;
          if (body && body.partial) {
            const landed = body.newNodesBeforeFailure;
            const note = landed === 0
              ? t("importPartialZero", { retry: body.retryHint || "" })
              : Number.isFinite(landed)
                ? t("importPartialKnown", { n: landed, retry: body.retryHint || "" })
                : t("importPartialUnknown", { retry: body.retryHint || "" });
            setBuddyNote(note);
            patchReceipt(rid, { state: "partial", code: "partial", detail: note });
            await load();
            return;
          }
          patchReceipt(rid, failureOf(err));
          setError(String(err.message || err));
        } finally {
          setBusy(false);
        }
      };

      // Older hosts can return an unsupported Desktop command or an unpinned
      // Web command. Derive both instructions from the validated version.
      const updateSpec = !updateBusy && updateInfo?.newer && !updateInfo.error
        && /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(updateInfo.latest)
        ? "dsh-trivium@" + updateInfo.latest : "";
      const checkUpdate = async () => {
        setUpdateBusy(true);
        try {
          setUpdateInfo(await api("/api/dsh-trivium/update?force=1"));
        } catch (err) {
          setUpdateInfo({ ok: false, error: String(err.message || err) });
        } finally {
          setUpdateBusy(false);
        }
      };

      /**
       * Step 1 of an import: parse locally, then ask the server what the file
       * would do. The server runs the same plan the commit runs, without
       * writing; the answer carries a fingerprint of the live library.
       */
      const importJson = async (file) => {
        if (!file) return;
        const target = String(file.name || "JSON");
        const rid = pushReceipt({ action: "import", target, state: "pending", detail: L.importPreviewing });
        setImportPreview({ name: target, state: "loading" });
        setBusy(true);
        try {
          const text = await file.text();
          let graph;
          try {
            graph = JSON.parse(text);
          } catch {
            const bad = new Error(t("importBadJson"));
            bad.code = "BAD_JSON";
            throw bad;
          }
          const r = await api(workspacePath("/api/dsh-trivium/import"), {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ graph, preview: true }),
          });
          setImportPreview({ name: target, graph, preview: r.preview || {}, fingerprint: r.fingerprint || "", state: "ready" });
          patchReceipt(rid, { state: "waiting", detail: L.importPreviewReady });
        } catch (err) {
          setImportPreview(null);
          patchReceipt(rid, failureOf(err));
          setError(t("importFail") + "：" + String(err.message || err));
        } finally {
          setBusy(false);
          if (fileRef.current) fileRef.current.value = "";
        }
      };

      const cancelImport = () => {
        setImportPreview(null);
        setReceipts((prev) => prev.filter((row) => !(row.action === "import" && row.state === "waiting")));
      };

      const confirmImport = async () => {
        const pv = importPreview;
        if (!pv || !pv.graph) return;
        // The preview receipt said "waiting for confirmation"; that state is
        // over as soon as the user confirms or the commit is attempted.
        setReceipts((prev) => prev.filter((row) => !(row.action === "import" && row.state === "waiting")));
        const rid = pushReceipt({ action: "import", target: pv.name, state: "pending" });
        setBusy(true);
        try {
          const r = await api(workspacePath("/api/dsh-trivium/import"), {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ graph: pv.graph, expectFingerprint: pv.fingerprint }),
          });
          setSaved(true);
          setImportPreview(null);
          patchReceipt(rid, {
            state: "saved",
            detail: t("importCounts", {
              created: r.created || 0,
              merged: r.merged || 0,
              linked: r.linked || 0,
              revision: r.revisionLinked || 0,
            }) + (r.documents ? " · " + L.importDocuments + " " + r.documents + " · " + L.importCitations + " " + r.citations : ""),
          });
          const st = await load();
          /*
           * The graph is committed in one transaction; the sidecar and the text
           * index are derived. If the derived write failed the facts are still
           * there, so the receipt must say so and must not invite a re-import
           * (that would duplicate the write).
           */
          if (st && st.derived && st.derived.sidecar && st.derived.sidecar.ok === false) {
            patchReceipt(rid, { recovery: t("importDerivedFailed", { error: String(st.derived.sidecar.error || "") }) });
          }
        } catch (err) {
          patchReceipt(rid, failureOf(err));
          // The library moved between preview and confirm: keep the parsed file
          // but force a fresh preview instead of silently retrying.
          if (err && err.code === "STALE_PREVIEW") {
            setImportPreview({ ...pv, state: "stale" });
          } else {
            setError(t("importFail") + "：" + String(err.message || err));
          }
        } finally {
          setBusy(false);
        }
      };

      const backfill = async () => {
        const cwd = currentCwd();
        if (!cwd) return;
        setBusy(true);
        setEmbeddingBackfillResult(null);
        try {
          const r = await api(workspacePath("/api/dsh-trivium/embed-backfill", cwd), { method: "POST" });
          if (currentCwd() !== cwd) return;
          setEmbeddingBackfillResult(r);
          setSaved(r.ok && !r.failed && !r.skipped);
          setError(r.ok ? "" : String(r.message || "backfill failed"));
        } catch (err) {
          if (currentCwd() === cwd) setError(String(err.message || err));
        } finally {
          setBusy(false);
        }
      };

      if (!status && !error) return jsx("div", { children: L.loading });

      const radio = (value, label, hint) =>
        jsxs("label", {
          style: ui.radio,
          children: [
            jsx("input", {
              type: "radio",
              name: "dsh-trivium-recall",
              checked: recallMode === value,
              onChange: () => {
                setRecallMode(value);
                persistFlags({ recallMode: value });
              },
              style: { marginTop: 3 },
            }),
            jsxs("span", {
              children: [
                jsx("span", { style: { fontWeight: 600 }, children: label }),
                jsx("span", { style: { display: "block", ...ui.hint }, children: hint }),
              ],
            }),
          ],
        });

      const localeRadio = (value, label) =>
        jsxs("label", {
          style: ui.radio,
          children: [
            jsx("input", {
              type: "radio",
              name: "dsh-trivium-plugin-locale",
              checked: pluginLocale === value,
              onChange: () => {
                setPluginLocale(value);
                setPluginLocalePref(value);
                persistFlags({ pluginLocale: value });
              },
              style: { marginTop: 3 },
            }),
            jsx("span", { style: { fontWeight: 600 }, children: label }),
          ],
        });

      /**
       * One node's detail: content / source / history tabs plus the neighbour list.
       *
       * The same element is rendered in three containers (below 900px inline in the
       * row, 900-1199 in a dialog, 1200+ in the right column), so the page cannot
       * drift into three slightly different editors.
       */
      /**
       * Windows that lost the write lock or failed mid-run.
       *
       * Deferral is the design's answer to contention, and it is only safe while
       * the library is opened again. That makes the queue something the operator
       * has to be able to see: a deferral nobody can observe is indistinguishable
       * from a lost fact.
       */
      const pendingCard = () => {
        const data = pending;
        const windows = data && Array.isArray(data.windows) ? data.windows : [];
        const handoffPage = data?.handoffPage;
        const capacity = data?.handoffCapacity;
        const handoffLabel = row => `${L.pendingHandoff} · ${row.ticketId} · ${row.assignmentId} · ${row.workerId} · ${row.eventId}`;
        const row = (label, value, key) =>
          jsxs(
            "div",
            {
              style: { display: "flex", gap: 8, flexWrap: "wrap", fontSize: 12, alignItems: "baseline" },
              children: [jsx("span", { style: { ...ui.muted, minWidth: 96 }, children: label }), jsx("span", { children: value })],
            },
            key,
          );
        return jsxs("div", {
          style: ui.card,
          "data-page-card": "pending",
          children: [
            jsxs("div", {
              style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 },
              children: [
                jsx("div", { style: ui.cardTitle, children: L.pendingTitle }),
                jsx(Button, { variant: "outline", size: "sm", onClick: loadPending, children: L.pendingRefresh }),
              ],
            }),
            jsx("div", { style: ui.hint, children: L.pendingHint }),
            data?.handoffError ? jsx('div',{role:'alert',style:ui.hint,children:L.pendingHandoffUnreadable}) : null,
            capacity ? jsxs('div',{children:[
              jsx('div',{children:L.pendingHandoff + ' · ' + L.handoffSlots + ' ' + capacity.used + '/' + capacity.limit
                + ' · ' + L.handoffArchived + ' ' + capacity.archived}),
              capacity.warning ? jsx('div',{role:'alert',children:L.handoffNearLimit}) : null,
              capacity.archivable ? jsx(Button,{variant:'outline',size:'sm',disabled:!!reviewBusy,
                onClick:archiveCompletedHandoffs,children:L.handoffArchive + ' (' + capacity.archivable + ')'}) : null,
            ]}) : null,
            reviewError ? jsx('div',{role:'alert',style:ui.hint,children:reviewError}) : null,
            reviewNote ? jsx('div',{role:'status',style:ui.hint,children:reviewNote}) : null,
            data === null
              ? jsx("div", { style: ui.muted, children: L.loading })
              : data && data.ok === false
                ? jsx("div", { style: { ...ui.muted, color: "var(--tvt-bad, #b42318)" }, role: "alert", children: data.error || L.pendingEmpty })
                : windows.length === 0
                  ? (data?.handoffError ? null : jsx("div", { style: ui.muted, "data-pending-empty": "true", children: L.pendingEmpty }))
                  : jsxs("div", {
                      style: { display: "flex", flexDirection: "column", gap: 6, marginTop: 4 },
                      children: [
                        row(L.pendingTitle, `${windows.length} ${L.pendingWindows} · ${data.turns} ${L.pendingTurns}`, "counts"),
                        data.acknowledged
                          ? row(L.pendingAck, String(data.acknowledged), "ack")
                          : null,
                        row(L.pendingUpdated, data.updatedAt ? String(data.updatedAt).replace("T", " ").slice(0, 19) : L.diagNone, "at"),
                        ...windows.map((win, index) =>
                          jsxs(
                            "div",
                            {
                              style: { ...ui.muted, display: "flex", gap: 8, flexWrap: "wrap" },
                              children: [
                                jsx("span", { style: ui.tag, children: win.handoff ? handoffLabel(win.handoff) : String(win.sessionId || "").slice(0, 8) || "—" }),
                                jsx("span", { children: `${win.turns} ${L.pendingTurns}` }),
                                win.resume && L.pendingResume[win.resume]
                                  ? jsx("span", { children: L.pendingResume[win.resume] }) : null,
                                win.pendingLinks ? jsx("span",{children:L.diagLinks.pending+' · '+win.pendingLinks}) : null,
                                jsx("span", { children: win.preview || "" }),
                                ...(win.unverified?.length ? [jsx('details',{style:{width:'100%'},children:[
                                  jsx('summary',{children:L.pendingSources}),
                                  ...(win.evidence || []).map((source,i)=>jsx('div',{style:{whiteSpace:'pre-wrap'},children:`${source.role}: ${source.text}`},i)),
                                ]})] : []),
                                ...(win.unverified || []).map((candidate, i) => {
                                  const key=`${win.sessionId}:${candidate.id}`;
                                  const split = candidate.reason === 'candidate-too-long' && candidate.text.length > 2000;
                                  return jsxs('div', { style: { width: '100%',display:'flex',flexDirection:'column',gap:6 },'data-review-candidate':candidate.id,
                                    children:[
                                      jsx('div',{children:L.sourcePending + ' ' + candidate.type + ' · ' + candidate.name + ' · ' + candidate.text}),
                                      candidate.reason === 'candidate-too-long' ? jsx('div',{role:'note',style:ui.hint,children:split ? L.pendingSplit : L.pendingLong}) : null,
                                      win.handoff && candidate.reason === 'previous-memory-changed' ? jsx('div',{role:'note',style:ui.hint,children:L.pendingHandoffChanged}) : null,
                                      candidate.existingFacts?.length ? jsx('div',{role:'note',style:ui.hint,children:L.pendingExisting + candidate.existingFacts.map(f=>`#${f.id} ${f.type} ${f.name}`).join(' · ')}) : null,
                                      candidate.readIds?.length ? jsx('div',{role:'note',style:ui.hint,children:L.pendingReadOrigin + candidate.readIds.map(id=>`#${id}`).join(' · ')}) : null,
                                      candidate.quote ? jsx('div',{style:ui.hint,children:'“' + candidate.quote + '”'}) : null,
                                      ...(win.reviewRetry ? (win.reviewRetry.candidateId === candidate.id ? [
                                        jsx('div',{role:'note',children:win.reviewRetry.action === 'verify'
                                          ? L.pendingVerify + ' · ' + win.reviewRetry.evidence : L.pendingConfirm}),
                                        jsx(Button,{variant:'outline',size:'sm',disabled:!!reviewBusy,
                                          onClick:()=>reviewCandidate(win,candidate,win.reviewRetry.action),children:L.pendingRetry}),
                                      ] : []) : [
                                      jsx('textarea',{'aria-label':L.pendingEvidence,maxLength:2000,rows:2,placeholder:L.pendingEvidenceHint,
                                        value:reviewEvidence[key] || '',disabled:!!reviewBusy,
                                        onChange:event=>setReviewEvidence(prior=>({...prior,[key]:event.target.value}))}),
                                      jsxs('div',{style:{display:'flex',gap:8,flexWrap:'wrap'},children:[
                                        jsx(Button,{variant:'outline',size:'sm',disabled:split || !!reviewBusy || !(reviewEvidence[key] || '').trim(),onClick:()=>reviewCandidate(win,candidate,'verify'),children:L.pendingVerify}),
                                        jsx(Button,{variant:'outline',size:'sm',disabled:split || !!reviewBusy,onClick:()=>reviewCandidate(win,candidate,'confirm'),children:L.pendingConfirm}),
                                        jsx(Button,{variant:'outline',size:'sm',disabled:!!reviewBusy,onClick:()=>reviewCandidate(win,candidate,'dismiss'),children:L.pendingDismiss}),
                                      ]}),
                                      ]),
                                    ]}, i);
                                }),
                              ],
                            },
                            `${win.sessionId || "w"}-${index}`,
                          ),
                        ),
                      ],
                    }),
            handoffPage && handoffPage.total > handoffPage.limit ? jsxs('div',{style:{display:'flex',gap:8},children:[
              jsx(Button,{variant:'outline',size:'sm',disabled:!handoffPage.offset,onClick:()=>loadPending(data.history?.offset,Math.max(0,handoffPage.offset-handoffPage.limit)),children:L.pendingPrevious}),
              jsx('span',{children:`${L.pendingHandoff} ${handoffPage.offset+1}–${Math.min(handoffPage.total,handoffPage.offset+handoffPage.limit)} / ${handoffPage.total}`}),
              jsx(Button,{variant:'outline',size:'sm',disabled:handoffPage.offset+handoffPage.limit>=handoffPage.total,onClick:()=>loadPending(data.history?.offset,handoffPage.offset+handoffPage.limit),children:L.pendingNext}),
            ]}) : null,
            data?.history?.total ? jsxs('details',{'data-review-history':'true',children:[
              jsx('summary',{children:`${L.pendingHistory} (${data.history.total})`}),
              ...(data.history.entries || []).map((entry,i)=>jsxs('div',{style:{...ui.hint,marginTop:8},children:[
                jsx('div',{children:`${entry.at || '—'} · ${{dismiss:L.pendingDismiss,verify:L.pendingVerify,confirm:L.pendingConfirm}[entry.action] || entry.action} · ${entry.nodeId ? '#'+entry.nodeId : '—'}`}),
                entry.handoff ? jsx('div',{children:handoffLabel(entry.handoff) + (entry.reused ? ` · ${L.pendingHandoffReused}` : '')}) : null,
                jsx('div',{children:entry.candidate ? `${entry.candidate.type} · ${entry.candidate.name || ''} · ${entry.candidate.text}` : entry.candidateId}),
                entry.candidate?.quote?jsx('div',{children:'“'+entry.candidate.quote+'”'}):null,
                entry.evidence ? jsx('div',{style:{whiteSpace:'pre-wrap'},children:[L.pendingEvidence,' · ',entry.evidence]}) : null,
                ...(entry.sourceTurns || []).map((turn,j)=>jsx('div',{style:{whiteSpace:'pre-wrap'},children:`${turn.role}: ${String(turn.text || '').slice(0,360)}`},j)),
              ]},i)),
              jsxs('div',{style:{display:'flex',gap:8},children:[
                jsx(Button,{variant:'outline',size:'sm',disabled:!data.history.offset,onClick:()=>loadPending(Math.max(0,data.history.offset-data.history.limit),handoffPage?.offset),children:L.pendingPrevious}),
                jsx('span',{children:`${data.history.offset+1}–${Math.min(data.history.total,data.history.offset+data.history.limit)} / ${data.history.total}`}),
                jsx(Button,{variant:'outline',size:'sm',disabled:data.history.offset+data.history.limit>=data.history.total,onClick:()=>loadPending(data.history.offset+data.history.limit,handoffPage?.offset),children:L.pendingNext}),
              ]}),
            ]}) : null,
          ],
        });
      };

      /**
       * P route: replacements the extraction proposed and nobody confirmed.
       *
       * Every row offers the candidates as buttons, never a single "confirm":
       * when two live decisions answer to the same label, picking for the user is
       * the mistake this whole route exists to avoid.
       */
      const proposalCard = () => {
        const data = proposals;
        const rows = data && Array.isArray(data.proposals) ? data.proposals : [];
        return jsxs("div", {
          style: ui.card,
          "data-page-card": "proposals",
          children: [
            jsxs("div", {
              style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 },
              children: [
                jsx("div", { style: ui.cardTitle, children: L.proposalsTitle }),
                jsx(Button, { variant: "outline", size: "sm", onClick: loadProposals, children: L.pendingRefresh }),
              ],
            }),
            jsx("div", { style: ui.hint, children: L.proposalsHint }),
            proposalError
              ? jsx("div", { style: { ...ui.muted, color: "var(--tvt-bad, #b42318)" }, role: "alert", children: proposalError })
              : null,
            // A1: say what the decision did, in the card, and say whether its
            // audit row was written — the two outcomes can differ.
            proposalNote
              ? jsx("div", { style: ui.saved, role: "status", "data-proposal-result": "true", children: proposalNote })
              : null,
            data === null
              ? jsx("div", { style: ui.muted, children: L.loading })
              : data && data.ok === false
                ? jsx("div", { style: { ...ui.muted, color: "var(--tvt-bad, #b42318)" }, role: "alert", children: data.error })
                : rows.length === 0
                  ? jsx("div", { style: ui.muted, "data-proposals-empty": "true", children: L.proposalsEmpty })
                  : jsxs("div", {
                      style: { display: "flex", flexDirection: "column", gap: 10, marginTop: 4 },
                      children: rows.map((proposal, index) =>
                        jsxs(
                          "div",
                          {
                            style: {
                              display: "flex",
                              flexDirection: "column",
                              gap: 6,
                              // A hairline between proposals: two rows read as one
                              // block when the reject button of the first sits
                              // directly above the second id.
                              ...(index ? { borderTop: "1px solid var(--tvt-line, rgba(0,0,0,0.08))", paddingTop: 10 } : {}),
                            },
                            "data-proposal": String(proposal.id),
                            children: [
                            jsxs("div", { style: { display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }, children: [
                              jsxs("div", { style: { display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }, children: [
                                jsx("span", { style: ui.tag, children: `#${proposal.id}` }),
                                jsx("span", { style: { fontSize: 12, fontWeight: 600 }, children: proposal.name || proposal.type }),
                              ] }),
                              /*
                               * Rejecting is a decision about the whole proposal, so
                               * it belongs to the header. Under the last candidate it
                               * read as "keep this one candidate as it is".
                               */
                              jsx(Button, {
                                variant: "outline",
                                size: "sm",
                                disabled: proposalBusy === `${proposal.id}:reject:` || Boolean(proposalBusy),
                                onClick: () => settleProposal(proposal, "reject"),
                                children: proposalBusy === `${proposal.id}:reject:` ? L.proposalBusy : L.proposalReject,
                              }),
                            ] }),
                            jsx("div", { style: { ...ui.muted, fontSize: 12 }, children: proposal.text }),
                            proposal.sentence
                              ? jsx("div", { style: { ...ui.hint, fontSize: 12 }, children: `「${proposal.sentence}」` })
                              : null,
                            jsx("div", { style: { ...ui.muted, fontSize: 12, marginTop: 2 }, children: L.proposalsCandidate }),
                            ...(proposal.targets || []).map((target) => {
                              const key = `${proposal.id}:confirm:${target.id}`;
                              return jsxs(
                                "div",
                                {
                                  // Name on the left, action on the right: with two
                                  // candidates the buttons would otherwise float after
                                  // names of different lengths and stop lining up.
                                  style: { display: "flex", gap: 8, alignItems: "flex-start", justifyContent: "space-between", paddingLeft: 8 },
                                  "data-proposal-target": String(target.id),
                                  children: [
                                    /*
                                     * The label alone is not enough to choose: two
                                     * decisions can share a name, and the body is
                                     * what tells them apart. The API already sends
                                     * it; showing it here is the difference between
                                     * "pick #2 or #3" and a real choice.
                                     */
                                    jsxs("div", { style: { display: "flex", flexDirection: "column", gap: 2, minWidth: 0, flex: "1 1 auto" }, children: [
                                      jsx("span", { style: { ...ui.muted, fontSize: 12, fontWeight: 600 }, children: `#${target.id} ${target.name || ""}` }),
                                      target.text
                                        ? jsx("span", { style: { ...ui.hint, fontSize: 12, overflowWrap: "anywhere" }, children: target.text })
                                        : null,
                                    ] }),
                                    target.live
                                      ? jsx(Button, {
                                          variant: "primary",
                                          size: "sm",
                                          disabled: Boolean(proposalBusy),
                                          onClick: () => settleProposal(proposal, "confirm", target),
                                          children: proposalBusy === key ? L.proposalBusy : L.proposalConfirm,
                                        })
                                      : jsx("span", { style: { ...ui.hint, fontSize: 12 }, children: L.diagNone }),
                                  ],
                                },
                                key,
                              );
                            }),
                            ],
                          },
                          String(proposal.id),
                        ),
                      ),
                    }),
          ],
        });
      };

      const selectedNode = nodes.find((row) => row.id === expanded) || null;

      const nodeDetail = (n) => {
        const e = editOf(n);
        const peers = nodes.filter((x) => x.type === n.type && x.id !== n.id && x.type !== "workspace");
        const incoming = n.incoming || [];
        const outgoing = n.outgoing || [];
        const hasNeighbors = incoming.length + outgoing.length > 0;
        return jsxs(react.Fragment, {
          children: [
                            jsxs("div", {
                              style: { display: "flex", flexWrap: "wrap", gap: 8 },
                              children: [
                                jsx(Button, { variant: "outline", size: "sm", onClick: () => act(n.id, "archive"), children: L.archive }),
                                jsx(Button, { variant: "outline", size: "sm", onClick: () => act(n.id, "delete"), children: L.remove }),
                              ],
                            }),
                            n.type !== "workspace"
                              ? jsxs("div", {
                                  style: { display: "flex", flexDirection: "column", gap: 8 },
                                  children: [
                                    tabBar(
                                      nodeTab,
                                      (next) => pickNodeTab(n.id, next),
                                      [
                                        { key: "content", label: L.nodeTabContent },
                                        { key: "source", label: L.nodeTabSource },
                                        { key: "history", label: L.nodeTabHistory },
                                      ],
                                    ),
                                    ...(nodeTab === "content"
                                      ? [
                                    labeledInput(
                                      L.name,
                                      jsx("input", {
                                        value: e.name,
                                        onChange: (ev) =>
                                          setEdits((prev) => ({
                                            ...prev,
                                            [n.id]: { ...editOf(n), name: ev.target.value },
                                          })),
                                        style: ui.input,
                                      }),
                                    ),
                                    labeledInput(
                                      L.text,
                                      jsx("textarea", {
                                        value: e.text,
                                        onChange: (ev) =>
                                          setEdits((prev) => ({
                                            ...prev,
                                            [n.id]: { ...editOf(n), text: ev.target.value },
                                          })),
                                        rows: 3,
                                        style: { ...ui.input, minHeight: 72, resize: "vertical" },
                                      }),
                                    ),
                                    n.type === "entity"
                                      ? labeledInput(
                                          L.aliases,
                                          jsx("input", {
                                            value: e.aliases,
                                            onChange: (ev) =>
                                              setEdits((prev) => ({
                                                ...prev,
                                                [n.id]: { ...editOf(n), aliases: ev.target.value },
                                              })),
                                            placeholder: L.aliasesPh,
                                            style: ui.input,
                                          }),
                                        )
                                      : null,
                                    n.type === "decision"
                                      ? labeledInput(
                                          L.until,
                                          jsx("input", {
                                            value: e.until,
                                            onChange: (ev) =>
                                              setEdits((prev) => ({
                                                ...prev,
                                                [n.id]: { ...editOf(n), until: ev.target.value },
                                              })),
                                            placeholder: L.untilPh,
                                            style: ui.input,
                                          }),
                                        )
                                      : null,
                                    jsxs("div", {
                                      style: { display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" },
                                      children: [
                                        jsx(Button, {
                                          variant: "outline",
                                          size: "sm",
                                          onClick: () => saveNode(n),
                                          children: L.saveNode,
                                        }),
                                        peers.length
                                          ? jsxs(react.Fragment, {
                                              children: [
                                                jsx("select", {
                                                  value: mergeFrom[n.id] || "",
                                                  onChange: (ev) =>
                                                    setMergeFrom((prev) => ({ ...prev, [n.id]: ev.target.value })),
                                                  style: { ...ui.input, width: "auto", minWidth: 0, flex: "1 1 140px" },
                                                  children: [
                                                    jsx("option", { value: "", style: ui.option, children: L.mergePick }, "none"),
                                                    ...peers.map((p) =>
                                                      jsx(
                                                        "option",
                                                        {
                                                          value: String(p.id),
                                                          style: ui.option,
                                                          children:
                                                            "#" + p.id + " " + (p.name || p.text || "").slice(0, 40),
                                                        },
                                                        p.id,
                                                      ),
                                                    ),
                                                  ],
                                                }),
                                                jsx(Button, {
                                                  variant: "outline",
                                                  size: "sm",
                                                  disabled: !mergeFrom[n.id],
                                                  onClick: () => mergeIntoKeep(n.id),
                                                  children: L.merge,
                                                }),
                                              ],
                                            })
                                          : null,
                                      ],
                                    }),
                                      ]
                                      : []),
                                    ...(nodeTab === "source" ? [sourceSection(n)] : []),
                                    ...(nodeTab === "history" ? [historySection(n)] : []),
                                  ],
                                })
                              : null,
                            hasNeighbors
                              ? jsxs("div", {
                                  style: { fontSize: 12, opacity: 0.85, display: "flex", flexDirection: "column", gap: 2 },
                                  children: [
                                    jsx("div", { style: { fontWeight: 600 }, children: L.neighbors }),
                                    ...incoming.map((edge) =>
                                      jsx(
                                        "div",
                                        {
                                          children:
                                            "<-" +
                                            edge.label +
                                            "- #" +
                                            edge.from +
                                            (edge.type ? " " + edge.type : "") +
                                            (edge.l0 ? " " + edge.l0 : ""),
                                        },
                                        "in-" + edge.from + "-" + edge.label,
                                      ),
                                    ),
                                    ...outgoing.map((edge) =>
                                      jsx(
                                        "div",
                                        {
                                          children:
                                            edge.label +
                                            "-> #" +
                                            edge.to +
                                            (edge.type ? " " + edge.type : "") +
                                            (edge.l0 ? " " + edge.l0 : ""),
                                        },
                                        "out-" + edge.to + "-" + edge.label,
                                      ),
                                    ),
                                  ],
                                })
                              : null,
          ],
        });
      };

      // How many non-default narrowings are applied; the disclosure shows it so a
      // collapsed toolbar never silently hides "why is the list short".
      const activeFilters = (type ? 1 : 0) + (showStale ? 1 : 0) + (showSuperseded ? 1 : 0) + (aboutId ? 1 : 0);
      const dbHealth = status?.cwd === currentCwd() ? status?.dbHealth : null;
      const dbProblem = dbHealth?.code ? L.workspaceDbStates[dbHealth.state] || L.workspaceDbStates.unavailable : "";
      const showUpgradeGuide = ["prepareRequired", "migrationRequired", "upgradePending"].includes(dbHealth?.state);
      const showMoveGuide = ["missing", "relocationRequired", "relocationPending"].includes(dbHealth?.state);

      return jsxs("div", {
        ref: pageRef,
        style: { ...ui.page, ...themeVars(scheme) },
        "data-theme": scheme,
        "data-scheme": scheme,
        "data-layout": layout,
        children: [
          jsxs("div", {
            style: ui.header,
            children: [
              jsx("h2", { ref: panelHeadingRef, tabIndex: -1, style: ui.title, children: L.nav }),
              jsxs("div", {
                style: ui.actions,
                children: [
                  jsx(Button, { variant: "outline", size: "sm", onClick: load, children: L.refresh }),
                  jsx("input", {
                    type: "file",
                    accept: "application/json,.json",
                    ref: fileRef,
                    style: { display: "none" },
                    onChange: (e) => importJson(e.target.files && e.target.files[0]),
                  }),
                ],
              }),
            ],
          }),
          jsx("p", { style: ui.sub, children: L.sub }),
          status ? workspaceBar() : null,
          switchPrompt(),
          receiptList(),
          importPreviewPanel(),
          error ? jsx("div", { style: ui.error, children: error }) : null,
          dbProblem ? jsxs("div", { style: ui.error, role: "alert", title: dbHealth.detail, children: [dbProblem,
            showUpgradeGuide || showMoveGuide ? jsx("div", { children: jsx("a", {
              href: "https://github.com/QWQcool/dsh-trivium/blob/main/docs/" + (showMoveGuide ? L.workspaceMoveGuideFile : L.workspaceUpgradeGuideFile),
              target: "_blank", rel: "noreferrer", children: showMoveGuide ? L.workspaceMoveGuide : L.workspaceUpgradeGuide,
            }) }) : null,
          ] }) : null,
          status && status.derived && status.derived.sidecar && status.derived.sidecar.ok === false
            ? jsx("div", { style: ui.error, role: "alert", children: L.sidecarFailed + " " + String(status.derived.sidecar.error || "") })
            : null,
          status
            ? jsxs("div", {
                style: ui.meta,
                children: [
                  jsx("span", { children: L.nodes + "  " + (status.nodeCount ?? "—") }),
                  jsx("span", {
                    children:
                      L.tokens +
                      "  " +
                      (status.lastInjectTokens ?? 0) +
                      " / " +
                      (status.mapTokenBudget || 400),
                  }),
                ],
              })
            : null,
          pageNav(),
          paletteOpen ? commandPalette() : null,
          page === "context"
            ? jsxs("div", {
                style: { display: "flex", flexDirection: "column", gap: 14 },
                children: [readQueryCard(), entity.render(), tasks.render(), documents.render(), turnSection(), recallPanel("context")],
              })
            : page === "runs"
              ? jsxs("div", {
                  style: { display: "flex", flexDirection: "column", gap: 14 },
                  /*
                   * Replacement proposals and source-review candidates can be
                   * confirmed here; diagnostics remain observations only.
                   */
                  children: [proposalCard(), diagnosticsCard(), pendingCard(), recallPanel("runs")],
                })
              : page === "memory"
                ? jsxs("div", {
                    style: { display: "flex", gap: 14, alignItems: "flex-start", flexWrap: "wrap" },
                    children: [
                      jsxs("div", {
                        style: { ...ui.card, flex: "1 1 540px", minWidth: 0 },
                        children: [
              jsx("div", { style: ui.cardTitle, children: L.list }),
              jsxs("div", {
                style: { ...ui.toolbar, flexDirection: "column", alignItems: "stretch", gap: 8 },
                children: [
                  // Row one is the thing used on every visit, at full width.
                  jsxs("div", { style: { display: "flex", gap: 8, alignItems: "center" }, children: [
                    jsx("input", {
                      value: q,
                      onChange: (e) => setQ(e.target.value),
                      placeholder: L.search + "  " + L.searchPh,
                      style: { ...ui.input, flex: "1 1 auto", minWidth: 0 },
                    }),
                    // `flex: 0 0 auto` keeps the label on one line: the search
                    // field takes the slack, and a two-character label ("筛选")
                    // otherwise wraps into two rows at ~420px.
                    jsx("div", { style: { flex: "0 0 auto" }, children: jsx(Button, {
                      variant: "outline",
                      size: "sm",
                      "aria-expanded": filtersOpen,
                      onClick: () => setFiltersOpen((open) => !open),
                      children: filtersOpen
                        ? L.filtersHide
                        : activeFilters
                          ? t("filtersWithCount", { n: activeFilters })
                          : L.filters,
                    }) }),
                  ] }),
                  filtersOpen
                    ? jsxs("div", {
                        style: { display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" },
                        children: [
                          jsxs("label", {
                            style: { display: "flex", alignItems: "center", gap: 6, fontSize: 13 },
                            children: [
                              jsx("span", { style: ui.fieldLabel, children: L.filter }),
                              jsx("select", {
                                value: type,
                                onChange: (e) => setType(e.target.value),
                                style: { ...ui.input, width: "auto", minWidth: 0, maxWidth: 160 },
                                children: TYPES.map((t) =>
                                  jsx("option", { value: t, style: ui.option, children: t || L.all }, t || "all"),
                                ),
                              }),
                            ],
                          }),
                          jsxs("label", {
                            style: { display: "flex", alignItems: "center", gap: 6, fontSize: 13, whiteSpace: "nowrap" },
                            children: [
                              jsx("input", {
                                type: "checkbox",
                                checked: showStale,
                                onChange: (e) => setShowStale(e.target.checked),
                              }),
                              jsx("span", { children: L.showStale }),
                            ],
                          }),
                          jsxs("label", {
                            style: { display: "flex", alignItems: "center", gap: 6, fontSize: 13, whiteSpace: "nowrap" },
                            children: [
                              jsx("input", {
                                type: "checkbox",
                                checked: showSuperseded,
                                onChange: (e) => setShowSuperseded(e.target.checked),
                              }),
                              jsx("span", { children: L.showSuperseded }),
                            ],
                          }),
                        ],
                      })
                    : null,
                ],
              }),
              aboutId
                ? jsxs("div", {
                    style: { display: "flex", alignItems: "center", gap: 8, fontSize: 13 },
                    children: [
                      jsx("span", { children: L.aboutOn + " #" + aboutId }),
                      jsx(Button, {
                        variant: "outline",
                        size: "sm",
                        onClick: () => setAboutId(""),
                        children: L.clearAbout,
                      }),
                    ],
                  })
                : null,
              /*
               * The legend for archive/delete/merge is long and only matters when
               * those actions are on screen, which is now behind the disclosure and
               * the expanded row. Keeping it in the first screen pushed the list
               * down by two lines at ~420px.
               */
              filtersOpen ? jsx("div", { style: ui.hint, children: L.archiveHint }) : null,
              revisionNote ? jsx("div", { style: ui.saved, role: "status", children: revisionNote }) : null,
              !nodes.length && dbProblem ? null : !nodes.length
                ? jsx("div", {
                    style: { opacity: 0.7, fontSize: 13 },
                    children:
                      status && (status.nodeCount || 0) > 0 && (q.trim() || type || aboutId || showStale)
                        ? L.noMatch
                        : L.empty,
                  })
                : jsx("div", {
                    style: { display: "flex", flexDirection: "column", gap: 8 },
                    children: nodes.map((n) => {
                      const open = expanded === n.id;
                      const incoming = n.incoming || [];
                      const outgoing = n.outgoing || [];
                      const hasNeighbors = incoming.length + outgoing.length > 0;
                      const e = editOf(n);
                      const peers = nodes.filter((x) => x.type === n.type && x.id !== n.id && x.type !== "workspace");
                      return jsxs(
                        "div",
                        {
                          style: {
                            border: "1px solid rgba(127,127,127,0.28)",
                            borderRadius: 8,
                            padding: 10,
                            display: "flex",
                            flexDirection: "column",
                            gap: 8,
                            minWidth: 0,
                            overflowWrap: "anywhere",
                          },
                          children: [
                            jsxs("button", {
                              type: "button",
                              "aria-expanded": open,
                              style: { fontWeight: 600, cursor: "pointer", fontSize: 13, fontFamily: "inherit", textAlign: "left", color: "inherit", background: "transparent", border: 0, padding: 0, overflowWrap: "anywhere" },
                              onClick: () => {
                                setExpanded(open ? null : n.id);
                                // Detail is a small header: one request on expand,
                                // never on list load.
                                if (!open && !detail[n.id]) loadNodeInfo(n.id, "detail");
                              },
                              children: [
                                "#" + n.id + " " + n.type,
                                n.name ? " · " + n.name : "",
                                n.until ? " · " + L.until + " " + n.until : "",
                                n.stale ? " · " + L.expired : "",
                                // Superseded is a different axis from expired and
                                // gets its own label, never the expired one.
                                n.revision === "superseded" ? " · " + L.historySuperseded : "",
                                detail[n.id] && detail[n.id].revisionState === "unresolved"
                                  ? " · " + L.historyUnresolved
                                  : "",
                                n.dirty ? " · " + L.dirty : "",
                              ],
                            }),
                            jsx("div", { style: { fontSize: 13, opacity: 0.9, lineHeight: 1.4 }, children: n.text }),
                            // Bodies this node replaced when it was merged. Shown in
                            // the list, not behind the detail request: the whole
                            // point is that "what it said before" is one glance away.
                            n.history && n.history.length
                              ? jsxs("div", { style: { ...ui.stack, marginTop: 4, paddingLeft: 8, borderLeft: "2px solid rgba(128,128,128,0.35)" }, children: [
                                  jsx("div", { style: ui.fieldLabel, children: L.historyPrevious }),
                                  ...n.history.map((row, index) =>
                                    jsxs(
                                      "div",
                                      {
                                        style: { fontSize: 12, opacity: 0.75, display: "flex", gap: 8, flexWrap: "wrap" },
                                        children: [
                                          jsx("span", { style: ui.tag, children: String(row.at || "").slice(0, 10) }),
                                          jsx("span", { style: { overflowWrap: "anywhere" }, children: row.text }),
                                        ],
                                      },
                                      "prev-" + index,
                                    ),
                                  ),
                                  n.historyCount >= 3
                                    ? jsx("div", { style: { fontSize: 12, opacity: 0.6 }, children: L.historyTrimmed })
                                    : null,
                                ] })
                              : null,
                            n.path && n.path.length
                              ? jsx("div", {
                                  style: { fontSize: 12, opacity: 0.65, wordBreak: "break-all" },
                                  children: n.path.join("  |  "),
                                })
                              : null,
                            open && layout === "narrow" ? nodeDetail(n) : null,
                            n.type === "workspace"
                              ? null
                              : jsxs("div", {
                                  style: { display: "flex", gap: 8, flexWrap: "wrap" },
                                  children: [
                                    n.type === "decision"
                                      ? jsx(Button, {
                                          variant: "outline",
                                          size: "sm",
                                          onClick: () => openSupersede(n.id),
                                          children: L.supersede,
                                        })
                                      : null,
                                    n.type === "decision" && n.replacesId
                                      ? jsx(Button, {
                                          variant: "outline",
                                          size: "sm",
                                          disabled: revisionBusy,
                                          onClick: () => revokeSupersession(n.replacesId, n.id),
                                          children: L.revoke,
                                        })
                                      : null,
                                    n.supersededBy
                                      ? jsx(Button, {
                                          variant: "outline",
                                          size: "sm",
                                          onClick: () => {
                                            setExpanded(n.supersededBy);
                                            setNodeTab("content");
                                            loadNodeInfo(n.supersededBy, "detail");
                                          },
                                          children: L.historyViewCurrent,
                                        })
                                      : null,
                                    n.type === "entity"
                                      ? jsx(Button, {
                                          variant: "outline",
                                          size: "sm",
                                          onClick: () => setAboutId(String(n.id)),
                                          children: L.aboutThis,
                                        })
                                      : null,
                                  ],
                                }),
                          ],
                        },
                        String(n.id),
                      );
                    }),
                  }),
            ],
                      }),
                      // 1200+: the detail sits next to the list instead of pushing
                      // it down, and stays in view while the list scrolls.
                      layout === "wide" && selectedNode
                        ? jsxs("div", {
                            style: {
                              ...ui.card,
                              flex: "1 1 420px",
                              minWidth: 0,
                              position: "sticky",
                              top: 0,
                              maxHeight: "72vh",
                              overflow: "auto",
                            },
                            "data-detail-pane": "wide",
                            children: [
                              jsxs("div", {
                                style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 },
                                children: [
                                  jsx("div", {
                                    style: ui.cardTitle,
                                    children:
                                      "#" + selectedNode.id + " " + selectedNode.type + (selectedNode.name ? " · " + selectedNode.name : ""),
                                  }),
                                  jsx(Button, { variant: "outline", size: "sm", onClick: () => setExpanded(null), children: "✕" }),
                                ],
                              }),
                              nodeDetail(selectedNode),
                            ],
                          })
                        : null,
                    ],
                  })
                : null,
          layout === "medium" && selectedNode ? nodeDetailDialog() : null,
          /*
           * Everything below used to be one always-visible tail under the list.
           * It is the "settings" page now: data tools, update check, behaviour
           * switches and the read-only exports. Nothing was dropped — the same
           * cards render in the same order, only behind a page switch.
           */
          page === "settings"
            ? [
          // ---- 记忆行为 ---------------------------------------------------
          settingsGroup(L.groupBehaviour),
          jsxs("div", {
            style: ui.card,
            children: [
              jsx("div", { style: ui.cardTitle, children: L.recall }),
              jsx("div", { style: ui.hint, children: L.recallHint }),
              radio("off", L.recallOff, L.recallOffHint),
              radio("auto", L.recallAuto, L.recallAutoHint),
              radio("anchor", L.recallAnchor, L.recallAnchorHint),
              /*
               * The allowance counts L0 records plus their `about` paths, so it
               * decides how many neighbours survive: at 300 an anchor and one
               * neighbour already fill it. Kept as a text input so an empty box
               * can fall back to the engine default instead of sending NaN.
               */
              jsxs("div", {
                style: { display: "flex", flexDirection: "column", gap: 6, marginTop: 10 },
                children: [
                  jsxs("label", {
                    style: { display: "flex", alignItems: "center", gap: 8, fontSize: 12 },
                    children: [
                      jsx("span", { children: L.turnBudget }),
                      jsx("input", {
                        type: "number",
                        min: 0,
                        max: 2000,
                        step: 50,
                        value: turnTokenBudget,
                        onChange: (e) => editFlag("turnTokenBudget", e.target.value, setTurnTokenBudget),
                        onBlur: (e) => {
                          const v = turnBudgetValue(e.target.value);
                          setTurnTokenBudget(String(v));
                          persistFlags({ turnTokenBudget: v });
                        },
                        style: { width: 88 },
                      }),
                    ],
                  }),
                  jsx("div", { style: { ...ui.hint, paddingLeft: 0 }, children: L.turnBudgetHint }),
                ],
              }),
            ],
          }),
          jsxs("div", {
            style: ui.card,
            children: [
              jsxs("button", {
                type: "button",
                onClick: () => {
                  const on = !configPanelOpen;
                  setConfigPanelOpen(on);
                  persistFlags({ configPanelOpen: on });
                },
                style: {
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  width: "100%",
                  margin: 0,
                  padding: 0,
                  border: 0,
                  background: "transparent",
                  color: "inherit",
                  font: "inherit",
                  cursor: "pointer",
                  textAlign: "left",
                },
                children: [
                  jsx("span", { style: ui.cardTitle, children: L.configPanel }),
                  jsx("span", {
                    style: { fontSize: 12, color: "var(--tvt-muted, inherit)" },
                    children: configPanelOpen ? L.configPanelClose : L.configPanelOpen,
                  }),
                ],
              }),
              jsx("div", { style: ui.hint, children: L.configPanelHint }),
              configPanelOpen
                ? jsxs("div", {
                    style: { display: "flex", flexDirection: "column", gap: 12 },
                    children: [
                      jsxs("div", {
                        style: { display: "flex", flexDirection: "column", gap: 6 },
                        children: [
                          jsxs("label", {
                            style: ui.switch,
                            children: [
                              jsx("input", {
                                type: "checkbox",
                                checked: extractEnabled,
                                onChange: (e) => {
                                  const on = e.target.checked;
                                  setExtractEnabled(on);
                                  persistFlags({ extractEnabled: on });
                                },
                              }),
                              jsx("span", { children: L.extract }),
                            ],
                          }),
                          jsx("div", { style: { ...ui.hint, paddingLeft: 22 }, children: L.extractHint }),
                          jsxs("label", {
                            style: { ...ui.switch, fontWeight: 500, paddingLeft: 22, opacity: extractEnabled ? 1 : 0.5 },
                            children: [
                              jsx("input", {
                                type: "checkbox",
                                checked: toolRecovery,
                                disabled: !extractEnabled,
                                onChange: (e) => {
                                  const on = e.target.checked;
                                  setToolRecovery(on);
                                  persistFlags({ toolRecovery: on });
                                },
                              }),
                              jsx("span", { children: L.toolRecovery }),
                            ],
                          }),
                          jsx("div", { style: { ...ui.hint, paddingLeft: 22 }, children: L.toolRecoveryHint }),
                        ],
                      }),
                      jsxs("div", {
                        style: { display: "flex", flexDirection: "column", gap: 6 },
                        children: [
                          jsxs("label", {
                            style: ui.switch,
                            children: [
                              jsx("input", {
                                type: "checkbox",
                                checked: chipsEnabled,
                                onChange: (e) => {
                                  const on = e.target.checked;
                                  setChipsEnabled(on);
                                  persistFlags({ chipsEnabled: on });
                                },
                              }),
                              jsx("span", { children: L.chipsSetting }),
                            ],
                          }),
                          jsx("div", { style: { ...ui.hint, paddingLeft: 22 }, children: L.chipsSettingHint }),
                          jsxs("label", {
                            style: { ...ui.switch, fontWeight: 500, paddingLeft: 22, opacity: chipsEnabled ? 1 : 0.5 },
                            children: [
                              jsx("input", {
                                type: "checkbox",
                                checked: sessionLayerEnabled,
                                disabled: !chipsEnabled,
                                onChange: (e) => {
                                  const on = e.target.checked;
                                  setSessionLayerEnabled(on);
                                  persistFlags({ sessionLayerEnabled: on });
                                },
                              }),
                              jsx("span", { children: L.sessionLayer }),
                            ],
                          }),
                          jsx("div", { style: { ...ui.hint, paddingLeft: 22 }, children: L.sessionLayerHint }),
                        ],
                      }),
                      jsxs("div", {
                        style: { display: "flex", flexDirection: "column", gap: 6 },
                        children: [
                          jsxs("label", {
                            style: ui.switch,
                            onClick: (e) => {
                              e.preventDefault();
                              if (busy) return;
                              const on = !gitSidecarEnabled;
                              setGitSidecarEnabled(on);
                              persistFlags({ gitSidecarEnabled: on });
                            },
                            children: [
                              jsx("input", {
                                type: "checkbox",
                                checked: gitSidecarEnabled,
                                disabled: busy,
                                onChange: () => {},
                              }),
                              jsx("span", { children: L.gitSidecar }),
                            ],
                          }),
                          jsx("div", { style: { ...ui.hint, paddingLeft: 22 }, children: L.gitSidecarHint }),
                          jsxs("div", {
                            style: { display: "flex", flexWrap: "wrap", gap: 8, paddingLeft: 22 },
                            children: [
                              jsx(Button, {
                                type: "button",
                                variant: "outline",
                                size: "sm",
                                disabled: busy || !gitSidecarEnabled,
                                onClick: sidecarGenerate,
                                children: L.gitSidecarGenerate,
                              }),
                              jsx(Button, {
                                type: "button",
                                variant: "outline",
                                size: "sm",
                                disabled: busy || gitSidecarEnabled,
                                onClick: sidecarDelete,
                                children: L.gitSidecarDelete,
                              }),
                            ],
                          }),
                        ],
                      }),
                    ],
                  })
                : null,
              jsxs("div", {
                style: { display: "flex", flexWrap: "wrap", justifyContent: "flex-end", alignItems: "center", gap: 8 },
                children: [
                  jsx(Button, {
                    variant: "primary",
                    size: "sm",
                    disabled: busy,
                    onClick: saveFlags,
                    children: busy ? "…" : L.save,
                  }),
                ],
              }),
            ],
          }),
          // ---- 显示 -------------------------------------------------------
          settingsGroup(L.groupDisplay),
          jsxs("div", {
            style: ui.card,
            children: [
              jsx("div", { style: ui.cardTitle, children: L.pluginLocale }),
              jsx("div", { style: ui.hint, children: L.pluginLocaleHint }),
              localeRadio("host", L.pluginLocaleHost),
              localeRadio("zh", L.pluginLocaleZh),
              localeRadio("en", L.pluginLocaleEn),
            ],
          }),
          // ---- 数据 -------------------------------------------------------
          settingsGroup(L.groupData),
          jsxs("div", {
            style: ui.card,
            children: [
              jsx("div", { style: ui.cardTitle, children: L.maintenance }),
              jsx("div", { style: ui.hint, children: L.maintenanceHint }),
              jsxs("div", {
                style: { display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 },
                children: [
                  jsx(Button, { variant: "outline", size: "sm", onClick: exportJson, children: L.exportJson }),
                  jsx(Button, { variant: "outline", size: "sm", onClick: exportMd, children: L.exportMd }),
                  jsx(Button, {
                    variant: "outline",
                    size: "sm",
                    disabled: busy,
                    onClick: () => fileRef.current && fileRef.current.click(),
                    children: L.importJson,
                  }),
                ],
              }),
            ],
          }),
          jsxs("div", {
            style: ui.card,
            children: [
              jsx("div", { style: ui.cardTitle, children: L.markdown }),
              jsx("div", { style: ui.hint, children: L.markdownHint }),
              jsx("div", { style: { ...ui.cardTitle, marginTop: 8 }, children: L.external }),
              jsx("div", { style: ui.hint, children: L.externalHint }),
              jsx("div", {
                style: { ...ui.hint, wordBreak: "break-all" },
                children: (buddyFiles || []).some((f) => f.exists)
                  ? L.externalFound +
                    "  " +
                    buddyFiles
                      .filter((f) => f.exists)
                      .map((f) => (f.family ? f.family + " · " : "") + f.path)
                      .join(" · ")
                  : L.externalNone,
              }),
              jsx("div", {
                style: { display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" },
                children: jsx(Button, {
                  variant: "outline",
                  size: "sm",
                  disabled: busy || !(buddyFiles || []).some((f) => f.exists),
                  onClick: importBuddy,
                  children: L.externalImport,
                }),
              }),
              // Below the button: the receipt is the result of pressing it, and a
              // partial one has to read as a result, not as a warning above it.
              buddyNote ? jsx("div", { style: ui.saved, "data-import-note": "true", children: buddyNote }) : null,
            ],
          }),
          // ---- 向量 -------------------------------------------------------
          settingsGroup(L.groupVector),
          jsxs("div", {
            style: ui.card,
            children: [
              jsxs("div", {
                style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" },
                children: [
                  jsxs("label", {
                    style: ui.switch,
                    children: [
                      jsx("input", {
                        type: "checkbox",
                        checked: embeddingEnabled,
                        onChange: (e) => {
                          const on = e.target.checked;
                          setEmbeddingEnabled(on);
                          persistFlags({ embeddingEnabled: on });
                        },
                      }),
                      jsx("span", { children: L.embed }),
                    ],
                  }),
                  embeddingEnabled
                    ? jsx(Button, {
                        variant: "outline",
                        size: "sm",
                        disabled: busy,
                        onClick: backfill,
                        children: L.embedBackfill,
                      })
                    : null,
                ],
              }),
              jsx("div", {
                style: ui.hint,
                children:
                  L.embedHint +
                  " " +
                  (status && status.embeddingReady ? L.embedReady : L.embedWait),
              }),
              labeledInput(
                L.embedUrl,
                jsx("input", {
                  value: embeddingUrl,
                  onChange: (e) => editFlag("embeddingUrl", e.target.value, setEmbeddingUrl),
                  placeholder: "https://api.openai.com/v1/embeddings",
                  style: ui.input,
                }),
              ),
              jsxs("div", {
                style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 },
                children: [
                  labeledInput(
                    L.embedModel,
                    jsx("input", {
                      value: embeddingModel,
                      onChange: (e) => editFlag("embeddingModel", e.target.value, setEmbeddingModel),
                      placeholder: "text-embedding-3-small",
                      style: ui.input,
                    }),
                  ),
                  labeledInput(
                    L.embedKey,
                    jsx("input", {
                      type: "password",
                      value: embeddingApiKey,
                      onChange: (e) => editFlag("embeddingApiKey", e.target.value, setEmbeddingApiKey),
                      placeholder: embeddingApiKeySet ? L.savedKey : "",
                      style: ui.input,
                    }),
                  ),
                ],
              }),
              jsx("div", { style: ui.hint, children: L.embedKeyHint }),
              labeledInput(L.embedQueryPrefix, jsx("textarea", {
                value: embeddingQueryPrefix,
                onChange: (e) => editFlag("embeddingQueryPrefix", e.target.value, setEmbeddingQueryPrefix),
                rows: 2,
                maxLength: 2048,
                style: { ...ui.input, resize: "vertical" },
              })),
              jsx("div", { style: ui.hint, children: L.embedQueryPrefixHint }),
              labeledInput(L.embedDims, jsx("input", {
                type: "number", min: 1, max: 8192, step: 1, placeholder: "1536",
                value: embeddingDimensions, onChange: e => editFlag("embeddingDimensions", e.target.value, setEmbeddingDimensions), style: ui.input,
              })),
              jsx("div", { style: ui.hint, children: L.embedDimsHint }),
              status?.databaseDimensions ? jsx("div", { style: ui.hint,
                children: t("embedCurrentDims", { dimensions: status.databaseDimensions }),
              }) : null,
              jsxs("label", { style: ui.switch, children: [
                jsx("input", { type: "checkbox", checked: embeddingRequestDimensions,
                  onChange: e => editFlag("embeddingRequestDimensions", e.target.checked, setEmbeddingRequestDimensions),
                }),
                jsx("span", { children: L.embedRequestDims }),
              ] }),
              jsx("div", { style: ui.hint, children: L.embedRequestDimsHint }),
              embeddingBackfillResult ? jsx("div", { style: ui.hint, role: "status", children: t("embedBackfillResult", {
                embedded: embeddingBackfillResult.embedded || 0,
                failed: embeddingBackfillResult.failed || 0,
                skipped: embeddingBackfillResult.skipped || 0,
              }) }) : null,
              /*
               * An explicit save next to the fields. Before this the URL/model/key
               * were only persisted when some *other* toggle happened to call
               * persistFlags — the fields looked saved and were not.
               */
              jsx("div", {
                style: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 4 },
                children: [
                  jsx(Button, {
                    variant: "primary",
                    size: "sm",
                    disabled: busy,
                    onClick: () => persistFlags({}, { receipt: true, embedding: true }),
                    children: L.embedSave,
                  }),
                  jsx("span", { style: ui.hint, children: status && status.embeddingReady ? L.embedReady : L.embedWait }),
                ],
              }),
            ],
          }),
          // ---- 关于 -------------------------------------------------------
          settingsGroup(L.groupAbout),
          jsxs("div", {
            style: ui.card,
            children: [
              jsx("div", { style: ui.cardTitle, children: L.update }),
              jsx("div", { style: ui.hint, children: L.updateHint }),
              jsx("div", {
                style: ui.hint,
                children: updateBusy
                  ? L.updateChecking
                  : updateInfo
                    ? [
                        L.updateInstalled + "  " + (updateInfo.installed || status?.version || "—"),
                        L.updateLatest + "  " + (updateInfo.latest || "—"),
                        updateInfo.error
                          ? L.updateFailed
                          : updateInfo.newer
                            ? L.updateNewer
                            : L.updateCurrent,
                      ].join(" · ")
                    : L.updateInstalled + "  " + (status?.version || "—"),
              }),
              updateSpec ? jsxs("div", { children: [
                jsx("strong", { children: "Desktop" }),
                jsx("div", { children: t("updateDesktop", { spec: updateSpec }) }),
                jsx("strong", { children: "Web" }),
                jsx("code", { style: { display: "block", fontSize: 12, overflowWrap: "anywhere" },
                  children: "dsh plugin --profile web add " + updateSpec + " --ignore-scripts" }),
              ] }) : null,
              jsx("div", {
                style: { display: "flex", flexWrap: "wrap", gap: 8 },
                children: jsx(Button, {
                  variant: "outline",
                  size: "sm",
                  disabled: updateBusy,
                  onClick: checkUpdate,
                  children: updateBusy ? L.updateChecking : L.update,
                }),
              }),
            ],
          }),
            ]
            : null,
          // Dialogs stay outside the page switch: a supersede or confirm prompt
          // must survive a page change (or a background refresh) without losing
          // the object it is asking about.
          revisionDialog ? supersedeDialog() : null,
          confirmAsk ? confirmView() : null,
        ],
      });
    }

    function relTime(iso) {
      const at = Date.parse(iso);
      if (!Number.isFinite(at)) return "";
      const sec = Math.max(0, Math.round((Date.now() - at) / 1000));
      if (sec < 60) return t("justNow");
      if (sec < 3600) return t("minutesAgo", { n: Math.floor(sec / 60) });
      if (sec < 86400) return t("hoursAgo", { n: Math.floor(sec / 3600) });
      return t("daysAgo", { n: Math.floor(sec / 86400) });
    }

    function kindLabel(kind, current) {
      if (current || kind === "tail") return t("boxNext");
      if (kind === "fork") return t("boxFork");
      return t("boxCheck");
    }

    const GENERIC_BOX_NAMES = {
      当前: 1,
      已压缩: 1,
      分叉: 1,
      分叉点: 1,
      后续: 1,
      分支: 1,
      Current: 1,
      Compacted: 1,
      Fork: 1,
      Checkpoint: 1,
      Next: 1,
      Branch: 1,
    };
    const MAP_BOX_W = 220;
    const MAP_ARROW_W = 96;
    const MAP_PAD = 40;
    const MAP_BOX_H = 120;
    const MAP_KID_GAP = 16;
    const MAP_KID_H = 96;
    const MAP_FORK_WIRE = 28;
    const MAP_COL_H = MAP_PAD * 2 + MAP_BOX_H + 2 * (MAP_KID_H + MAP_KID_GAP + MAP_FORK_WIRE);

    let workspacesList = null;

    function customBoxTitle(node) {
      const name = String(node?.name || "").trim();
      if (!name || GENERIC_BOX_NAMES[name]) return "";
      const summary = String(node?.summary || "").replace(/\s+/g, " ").trim();
      if (name === summary) return "";
      if (summary.length > 48 && (name === summary.slice(0, 47) + "…" || name === summary.slice(0, 48))) return "";
      return name;
    }

    function isGenericCopy(value) {
      const text = String(value || "").replace(/\s+/g, " ").trim();
      return !text || !!GENERIC_BOX_NAMES[text];
    }

    function proseOf(raw) {
      return String(raw || "")
        .replace(/```[\s\S]*?```/g, " ")
        .replace(/^#{1,6}\s+/gm, "")
        .replace(/\*\*/g, "")
        .replace(/\s+/g, " ")
        .trim();
    }

    function boxBody(node, livePreview) {
      const custom = customBoxTitle(node);
      let raw = proseOf(node?.summary);
      if (isGenericCopy(raw)) raw = "";
      if (!raw && livePreview) raw = proseOf(livePreview);
      if (!raw && custom) raw = custom;
      return raw;
    }

    function lastUserPreview(chat) {
      const order = chat?.order || [];
      const nodes = chat?.nodes;
      if (!nodes || !order.length) return "";
      for (let i = order.length - 1; i >= 0; i -= 1) {
        const n = typeof nodes.get === "function" ? nodes.get(order[i]) : null;
        if (!n || (n.kind !== "user" && n.kind !== "steering")) continue;
        const data = n.data || {};
        const blocks = data.blocks || data.content || data.message?.content;
        let text = data.text || "";
        if (!text && Array.isArray(blocks)) {
          text = blocks
            .map((b) => (typeof b === "string" ? b : b.text || b.content || ""))
            .join(" ");
        }
        const s = proseOf(text);
        if (s && !s.startsWith("/")) return s.slice(0, 240);
      }
      return "";
    }

    function chatAnchorKey(chat, node) {
      const nodes = chat?.nodes;
      if (!nodes || typeof nodes.values !== "function") return "";
      const wantId = String(node?.compactionId || "");
      const wantSeq = Number(node?.atSeq);
      let best = "";
      let bestDist = Infinity;
      for (const n of nodes.values()) {
        const data = n.data || {};
        const id = String(data.id || data.compactionId || "");
        const seq = Number(n.anchorSeq ?? data.seq);
        if (wantId && id && id === wantId) return n.key;
        if (n.kind === "compaction" || n.kind === "manual-compaction") {
          if (Number.isFinite(seq) && Number.isFinite(wantSeq)) {
            if (seq === wantSeq) return n.key;
            const dist = Math.abs(seq - wantSeq);
            if (dist < bestDist) {
              bestDist = dist;
              best = n.key;
            }
          }
        }
      }
      return best;
    }

    function collectChatCompactions(chat) {
      const nodes = chat?.nodes;
      if (!nodes || typeof nodes.values !== "function") return [];
      const rows = [];
      const seen = new Set();
      for (const n of nodes.values()) {
        const kind = n.kind;
        const data = n.data || {};
        let seq;
        let summary = "";
        let compactionId = "";
        if (kind === "compaction") {
          seq = Number(n.anchorSeq ?? data.seq);
          summary = String(data.summary || "");
          compactionId = String(data.compactionId || data.id || "");
        } else if (kind === "manual-compaction") {
          const landed = data.compaction;
          if (!landed) continue;
          seq = Number(landed.seq ?? n.anchorSeq ?? data.command?.seq);
          summary = String(landed.summary || "");
          compactionId = String(landed.compactionId || data.command?.commandId || "");
        } else continue;
        if (!Number.isFinite(seq) || seen.has(seq)) continue;
        seen.add(seq);
        rows.push({ atSeq: seq, compactionId, summary });
      }
      return rows.sort((a, b) => a.atSeq - b.atSeq);
    }

    function lastChatSeq(chat) {
      const nodes = chat?.nodes;
      if (!nodes || typeof nodes.values !== "function") return null;
      let best = -1;
      for (const n of nodes.values()) {
        if (n.kind === "compaction" || n.kind === "manual-compaction") continue;
        const seq = Number(n.anchorSeq ?? n.data?.seq);
        if (Number.isFinite(seq) && seq > best) best = seq;
      }
      if (best < 0) {
        for (const n of nodes.values()) {
          const seq = Number(n.anchorSeq ?? n.data?.seq);
          if (Number.isFinite(seq) && seq > best) best = seq;
        }
      }
      return best >= 0 ? best : null;
    }

    function parentIdOf(row) {
      return String(row?.parentSessionId || row?.parentId || "");
    }

    function collectSessionForks(sessionId, byId, seedLengthOf) {
      const forks = [];
      const seen = new Set();
      const add = (childId, parentId) => {
        const child = String(childId || "");
        const parent = String(parentId || "");
        if (!child || !parent || seen.has(child + ":" + parent)) return;
        const row = byId[child];
        if (row?.origin === "subagent") return;
        seen.add(child + ":" + parent);
        const seed = typeof seedLengthOf === "function" ? seedLengthOf(child) : null;
        const n = Number(seed);
        forks.push({
          childSessionId: child,
          parentSessionId: parent,
          atSeq: Number.isFinite(n) && n > 0 ? n - 1 : undefined,
        });
      };
      const mine = String(sessionId || "");
      const rows = byId || {};
      add(mine, parentIdOf(rows[mine]));
      for (const id of Object.keys(rows)) {
        const parent = parentIdOf(rows[id]);
        if (parent && (parent === mine || id === mine)) add(id, parent);
      }
      return forks;
    }

    function scrollConversation({ key, bottom }) {
      let n = 0;
      const tick = () => {
        const host = document.querySelector("[data-conversation-scroll]");
        if (bottom && host) {
          host.scrollTop = host.scrollHeight;
          return;
        }
        const root = host || document;
        if (key) {
          for (const row of root.querySelectorAll("[data-chat-anchor-key]")) {
            if (row.dataset.chatAnchorKey === key) {
              row.scrollIntoView({ block: "center", inline: "nearest" });
              return;
            }
          }
        }
        if (n < 24) {
          n += 1;
          setTimeout(tick, 50);
        }
      };
      setTimeout(tick, 40);
    }

    function layoutChain(nodes, edges, sessionId, liveSessions) {
      const mine = (nodes || []).filter((n) => n.sessionId === sessionId);
      const checks = mine
        .filter((n) => n.kind === "checkpoint")
        .sort((a, b) => (a.atSeq || 0) - (b.atSeq || 0) || a.id - b.id);
      const tail = mine.find((n) => n.kind === "tail");
      const chain = tail ? checks.concat(tail) : checks;
      const byId = new Map((nodes || []).map((n) => [n.id, n]));
      const attachId = (cutId) => {
        const cut = byId.get(cutId);
        if (!cut || cut.kind !== "fork") return cutId;
        const seq = cut.atSeq || 0;
        const hit = [...checks].reverse().find((n) => (n.atSeq || 0) <= seq);
        return (hit || tail || cut).id;
      };
      const kids = new Map();
      for (const e of edges || []) {
        if (e.label !== "forks_from") continue;
        const child = byId.get(e.from);
        if (!child || child.sessionId === sessionId) continue;
        if (liveSessions && !liveSessions.has(String(child.sessionId))) continue;
        const to = attachId(e.to);
        const list = kids.get(to) || [];
        list.push(child);
        kids.set(to, list);
      }
      return { chain, kids };
    }

    function increasedForkTitle(title) {
      const text = String(title || "").trim();
      if (!text) return t("forkDefault");
      const ascii = /^(.*?)\((\d+)\)$/u.exec(text);
      if (ascii?.[1] != null && ascii[2] != null) return ascii[1] + "(" + (Number(ascii[2]) + 1) + ")";
      const fullWidth = /^(.*?)（(\d+)）$/u.exec(text);
      if (fullWidth?.[1] != null && fullWidth[2] != null) return fullWidth[1] + "（" + (Number(fullWidth[2]) + 1) + "）";
      return text + " (1)";
    }

    function nextForkTitle(byId, sourceId) {
      const row = byId?.[sourceId] || {};
      return increasedForkTitle(row.title || row.displayTitle || "");
    }

    function boxKicker(node, { current, child, sessionTitle }) {
      if (child) return sessionTitle || t("forkName");
      if (current || node?.kind === "tail") return t("boxNext");
      if (node?.atSeq != null && Number(node.atSeq) > 0) return "seq " + node.atSeq;
      return kindLabel(node?.kind, current);
    }

    function splitKids(list) {
      const above = [];
      const below = [];
      (list || []).forEach((kid, i) => {
        if (i % 2 === 0) above.push(kid);
        else below.push(kid);
      });
      return { above, below };
    }

    function chainWorldWidth(len) {
      const n = Math.max(1, len);
      return MAP_PAD * 2 + n * MAP_BOX_W + Math.max(0, n - 1) * MAP_ARROW_W;
    }

    function minPanX(chainLen, canvasW, scale) {
      return Math.min(0, (canvasW || 640) - chainWorldWidth(chainLen) * scale);
    }

    function centerPan(chainLen, canvas, scale) {
      const cw = canvas?.clientWidth || 640;
      const ch = canvas?.clientHeight || 260;
      const worldW = chainWorldWidth(Math.max(1, chainLen));
      const worldH = MAP_COL_H;
      return {
        x: (cw - worldW * scale) / 2,
        y: (ch - worldH * scale) / 2,
      };
    }

    function panToForkChild(nodes, edges, parentSessionId, childSessionId, canvas, scale, liveSessions) {
      const { chain, kids } = layoutChain(nodes, edges, parentSessionId, liveSessions);
      let col = Math.max(0, chain.length - 1);
      let foundKid = false;
      let split = { above: [], below: [] };
      for (let i = 0; i < chain.length; i += 1) {
        const list = kids.get(chain[i].id) || [];
        if (list.some((k) => k.sessionId === childSessionId)) {
          col = i;
          foundKid = true;
          split = splitKids(list);
          break;
        }
      }
      const cw = canvas?.clientWidth || 640;
      const ch = canvas?.clientHeight || 260;
      const x = MAP_PAD + col * (MAP_BOX_W + MAP_ARROW_W);
      const midY = MAP_PAD + (MAP_COL_H - MAP_PAD * 2 - MAP_BOX_H) / 2;
      const aboveH = foundKid && split.above.length ? MAP_KID_H + MAP_KID_GAP + MAP_FORK_WIRE : 0;
      const belowH = foundKid && split.below.length ? MAP_KID_H + MAP_KID_GAP + MAP_FORK_WIRE : 0;
      const y = midY - aboveH;
      const w = foundKid ? 188 : MAP_BOX_W;
      const h = MAP_BOX_H + aboveH + belowH;
      let nextScale = scale;
      if (w * nextScale > cw - 32) nextScale = Math.max(0.35, (cw - 32) / w);
      if ((y + h) * nextScale > ch - 24) {
        nextScale = Math.max(0.35, Math.min(nextScale, (ch - 24) / (y + h)));
      }
      const left = x * nextScale;
      const right = (x + w) * nextScale;
      const top = y * nextScale;
      const bottom = (y + h) * nextScale;
      let panX = 0;
      let panY = 0;
      if (right > cw - 16) panX = cw - 16 - right;
      if (left + panX < 16) panX = 16 - left;
      if (bottom > ch - 16) panY = ch - 16 - bottom;
      if (top + panY < 16) panY = 16 - top;
      return { pan: { x: panX, y: panY }, scale: nextScale };
    }

    function svgIcon(children) {
      return jsxs("svg", {
        width: 15,
        height: 15,
        viewBox: "0 0 16 16",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 1.6,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        "aria-hidden": true,
        children,
      });
    }

    function ForkIcon() {
      return svgIcon([
        jsx("circle", { cx: 3.2, cy: 8, r: 1.55, fill: "currentColor", stroke: "none" }, "a"),
        jsx("circle", { cx: 12.6, cy: 3.2, r: 1.55, fill: "currentColor", stroke: "none" }, "b"),
        jsx("circle", { cx: 12.6, cy: 12.8, r: 1.55, fill: "currentColor", stroke: "none" }, "c"),
        jsx("path", { d: "M4.7 8h2.1c1.6 0 2.4-.6 3.3-1.8L11.4 4.4" }, "d"),
        jsx("path", { d: "M6.8 8c1.6 0 2.4.6 3.3 1.8l1.3 1.8" }, "e"),
      ]);
    }

    function TrajectoryIcon() {
      return svgIcon([
        jsx("path", { d: "M1.8 11.6h2.3l1.7-7.2h3.1l1.4 4.4H14" }, "a"),
        jsx("circle", { cx: 14, cy: 8.8, r: 1.25, fill: "currentColor", stroke: "none" }, "b"),
      ]);
    }

    function ArrowH() {
      const w = MAP_ARROW_W;
      const y = 9;
      const head = w - 12;
      return jsxs("svg", {
        width: w,
        height: 18,
        viewBox: "0 0 " + w + " 18",
        "aria-hidden": true,
        children: [
          jsx("line", {
            x1: 1,
            y1: y,
            x2: head,
            y2: y,
            stroke: "currentColor",
            strokeWidth: 2.4,
            strokeLinecap: "round",
          }),
          jsx("polygon", {
            points: head + ",3 " + (w - 1) + "," + y + " " + head + ",15",
            fill: "currentColor",
          }),
        ],
      });
    }

    function ArrowV({ dir }) {
      const down = dir !== "up";
      const h = MAP_FORK_WIRE;
      const x = 9;
      const head = h - 10;
      return jsxs("svg", {
        width: 18,
        height: h,
        viewBox: "0 0 18 " + h,
        "aria-hidden": true,
        style: { flexShrink: 0, transform: down ? undefined : "rotate(180deg)" },
        children: [
          jsx("line", {
            x1: x,
            y1: 1,
            x2: x,
            y2: head,
            stroke: "currentColor",
            strokeWidth: 2.4,
            strokeLinecap: "round",
          }),
          jsx("polygon", {
            points: "3," + head + " " + x + "," + (h - 1) + " 15," + head,
            fill: "currentColor",
          }),
        ],
      });
    }

    function sharedChatStore(ctx) {
      try {
        const views = typeof ctx.slots.entries === "function" ? ctx.slots.entries("conversation.view") : [];
        const chat = (views || []).find((e) => e?.options?.id === "chat");
        if (chat?.store) return chat.store;
        const sessions = typeof ctx.slots.entries === "function" ? ctx.slots.entries("conversation.session") : [];
        return sessions?.[0]?.store;
      } catch {
        return undefined;
      }
    }

    const mapUi = {
      root: {
        display: "flex",
        flexDirection: "column",
        height: "100%",
        minHeight: 0,
        gap: 10,
        padding: "8px 4px 12px",
        position: "relative",
      },
      chipsHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" },
      chipsToolbar: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" },
      chipsActions: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" },
      chipsTitle: { fontSize: 13, fontWeight: 650 },
      hint: { fontSize: 12, opacity: 0.62 },
      chips: { display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" },
      chip: {
        display: "flex",
        alignItems: "center",
        gap: 6,
        fontSize: 12,
        cursor: "pointer",
        border: "1px solid rgba(127,127,127,0.28)",
        borderRadius: 999,
        padding: "4px 10px",
        maxWidth: 280,
      },
      chipSuggest: { borderColor: "currentColor", background: "rgba(127,127,127,0.08)" },
      suggest: { fontSize: 10, fontWeight: 650, opacity: 0.78, flexShrink: 0 },
      search: {
        width: 200,
        boxSizing: "border-box",
        fontSize: 13,
        padding: "6px 10px",
        borderRadius: 8,
        border: "1px solid rgba(127,127,127,0.28)",
        background: "transparent",
        color: "inherit",
      },
      inherit: { display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer", margin: 0 },
      chipPicked: { borderColor: "currentColor", background: "rgba(127,127,127,0.18)" },
      draftBox: {
        width: "100%",
        minHeight: 96,
        boxSizing: "border-box",
        fontSize: 13,
        padding: "8px 10px",
        borderRadius: 8,
        border: "1px solid rgba(127,127,127,0.28)",
        background: "transparent",
        color: "inherit",
        resize: "vertical",
        fontFamily: "inherit",
      },
      actionBtn: {
        fontSize: 13,
        padding: "6px 14px",
        borderRadius: 8,
        border: "1px solid rgba(127,127,127,0.35)",
        background: "rgba(127,127,127,0.10)",
        color: "inherit",
        cursor: "pointer",
        flexShrink: 0,
      },
      dangerBtn: {
        fontSize: 13,
        padding: "6px 14px",
        borderRadius: 8,
        border: "1px solid rgba(180,60,60,0.45)",
        background: "transparent",
        color: "inherit",
        cursor: "pointer",
        flexShrink: 0,
      },
      titleRow: { display: "flex", alignItems: "center", gap: 6, minWidth: 0 },
      title: {
        fontSize: 14,
        fontWeight: 700,
        lineHeight: 1.3,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
        minWidth: 0,
        flex: 1,
      },
      titleInput: {
        flex: 1,
        minWidth: 0,
        boxSizing: "border-box",
        fontSize: 13,
        fontWeight: 700,
        padding: "3px 6px",
        borderRadius: 6,
        border: "1px solid currentColor",
        background: "transparent",
        color: "inherit",
      },
      ghostBtn: {
        fontSize: 10,
        padding: "1px 6px",
        borderRadius: 6,
        border: "1px solid rgba(127,127,127,0.35)",
        background: "transparent",
        color: "inherit",
        cursor: "pointer",
        flexShrink: 0,
        opacity: 0.85,
      },
      iconRow: {
        position: "absolute",
        right: 8,
        bottom: 8,
        zIndex: 3,
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        pointerEvents: "auto",
      },
      iconBtn: {
        width: 32,
        height: 32,
        boxSizing: "border-box",
        padding: 0,
        borderRadius: 7,
        border: "1px solid rgba(127,127,127,0.35)",
        background: "rgba(127,127,127,0.12)",
        color: "inherit",
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        pointerEvents: "auto",
        position: "relative",
        zIndex: 4,
      },
      canvas: {
        flex: 1,
        minHeight: 260,
        overflow: "hidden",
        position: "relative",
        cursor: "grab",
        border: "1px solid rgba(127,127,127,0.22)",
        borderRadius: 10,
        touchAction: "none",
      },
      world: {
        transformOrigin: "0 0",
        display: "inline-flex",
        padding: "0 " + MAP_PAD + "px",
        alignItems: "stretch",
        gap: 0,
      },
      col: {
        display: "grid",
        gridTemplateRows: "minmax(0,1fr) auto minmax(0,1fr)",
        justifyItems: "center",
        minHeight: MAP_COL_H,
        width: MAP_BOX_W,
      },
      kidStack: {
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "flex-end",
        gap: MAP_KID_GAP,
        paddingBottom: MAP_KID_GAP,
        width: "100%",
        minHeight: 0,
      },
      kidStackBelow: {
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "flex-start",
        gap: MAP_KID_GAP,
        paddingTop: MAP_KID_GAP,
        width: "100%",
        minHeight: 0,
      },
      row: { display: "flex", alignItems: "stretch" },
      arrow: {
        display: "grid",
        gridTemplateRows: "minmax(0,1fr) auto minmax(0,1fr)",
        width: MAP_ARROW_W,
        flexShrink: 0,
      },
      arrowMid: {
        height: MAP_BOX_H,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "currentColor",
      },
      forkArrow: {
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "currentColor",
        opacity: 0.92,
      },
      box: {
        width: 220,
        minHeight: MAP_BOX_H,
        position: "relative",
        borderRadius: 10,
        padding: "10px 12px 40px",
        border: "1px solid rgba(127,127,127,0.35)",
        cursor: "default",
        display: "flex",
        flexDirection: "column",
        gap: 4,
        background: "transparent",
        textAlign: "left",
        pointerEvents: "auto",
        zIndex: 1,
      },
      boxMain: {
        flex: 1,
        minWidth: 0,
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        gap: 4,
        cursor: "pointer",
      },
      boxCurrent: { boxShadow: "0 0 0 2px currentColor", borderColor: "currentColor" },
      boxKid: { width: 188, minHeight: MAP_KID_H, padding: "8px 10px 36px", opacity: 0.92 },
      kicker: { fontSize: 11, opacity: 0.62, fontWeight: 650 },
      summary: {
        fontSize: 13,
        lineHeight: 1.4,
        display: "-webkit-box",
        WebkitLineClamp: 3,
        WebkitBoxOrient: "vertical",
        overflow: "hidden",
      },
      error: { color: "#c44", fontSize: 13 },
      foldBtn: {
        fontSize: 12,
        padding: "3px 10px",
        borderRadius: 8,
        border: "1px solid rgba(127,127,127,0.35)",
        background: "transparent",
        color: "inherit",
        cursor: "pointer",
        flexShrink: 0,
      },
      overlay: {
        position: "absolute",
        inset: 0,
        zIndex: 20,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(0,0,0,0.28)",
      },
      dialog: {
        width: 360,
        maxWidth: "92%",
        borderRadius: 12,
        border: "1px solid rgba(127,127,127,0.35)",
        background: "var(--dsw-alias-bg-base, #fff)",
        padding: "14px 16px 12px",
        display: "flex",
        flexDirection: "column",
        gap: 10,
        boxShadow: "0 8px 28px rgba(0,0,0,0.18)",
      },
      dialogTitle: { fontSize: 14, fontWeight: 650 },
      dialogRow: { display: "flex", justifyContent: "flex-end", gap: 8 },
    };

    function EpisodeBox({ node, current, child, sessionTitle, onJump, onFork, onInspect, onRename, canSetView, busy, livePreview }) {
      const [editing, setEditing] = react.useState(false);
      const [draft, setDraft] = react.useState("");
      const customTitle = customBoxTitle(node);
      const canRename = typeof onRename === "function" && Number.isFinite(Number(node?.id));
      const startEdit = (e) => {
        e.stopPropagation();
        e.preventDefault();
        if (!canRename) return;
        setDraft(customTitle);
        setEditing(true);
      };
      const commitEdit = () => {
        if (!editing) return;
        setEditing(false);
        const next = String(draft || "").trim();
        if (next === customTitle) return;
        onRename(node, next);
      };
      const stopIcon = (e) => {
        e.stopPropagation();
      };
      const inspectBtn = jsx("button", {
        type: "button",
        title: t("trajectory"),
        "aria-label": t("trajectory"),
        "data-map-inspect": "1",
        style: mapUi.iconBtn,
        onPointerDown: stopIcon,
        onPointerUp: stopIcon,
        onClick: (e) => {
          stopIcon(e);
          if (typeof onInspect === "function") onInspect(node);
        },
        children: jsx(TrajectoryIcon, {}),
      });
      const forkBtn = jsx("button", {
        type: "button",
        title: t("fork"),
        "aria-label": t("fork"),
        "data-map-fork": "1",
        disabled: !!busy,
        style: { ...mapUi.iconBtn, ...(busy ? { opacity: 0.4 } : {}) },
        onPointerDown: stopIcon,
        onPointerUp: stopIcon,
        onClick: (e) => {
          stopIcon(e);
          onFork(node);
        },
        children: jsx(ForkIcon, {}),
      });
      const openChatBtn =
        !canSetView
          ? jsx("button", {
              type: "button",
              title: t("openChat"),
              "aria-label": t("openChat"),
              "data-map-open": "1",
              style: mapUi.iconBtn,
              onPointerDown: stopIcon,
              onPointerUp: stopIcon,
              onClick: (e) => {
                stopIcon(e);
                onJump(node);
              },
              children: t("chatShort"),
            })
          : null;
      const titleNode = editing
        ? jsx("input", {
            value: draft,
            autoFocus: true,
            "aria-label": t("boxTitle"),
            style: mapUi.titleInput,
            onPointerDown: (e) => e.stopPropagation(),
            onClick: (e) => e.stopPropagation(),
            onChange: (e) => setDraft(e.target.value),
            onKeyDown: (e) => {
              e.stopPropagation();
              if (e.key === "Enter") {
                e.preventDefault();
                commitEdit();
              }
              if (e.key === "Escape") {
                e.preventDefault();
                setEditing(false);
              }
            },
            onBlur: commitEdit,
          })
        : jsx("div", {
            style: mapUi.title,
            title: t("renameHint"),
            onClick: (e) => e.stopPropagation(),
            onDoubleClick: startEdit,
            children: customTitle,
          });
      const body = boxBody(node, !child && (current || node.kind === "tail") ? livePreview : "");
      const jump = (e) => {
        if (e) e.stopPropagation();
        if (editing) return;
        onJump(node);
      };
      return jsxs("div", {
        "data-map-box": child ? "child" : current ? "current" : "main",
        "data-map-session": String(node.sessionId || ""),
        "data-map-kind": String(node.kind || ""),
        onPointerDown: (e) => e.stopPropagation(),
        onPointerUp: (e) => e.stopPropagation(),
        style: {
          ...mapUi.box,
          ...(current ? mapUi.boxCurrent : {}),
          ...(child ? mapUi.boxKid : {}),
        },
        children: [
          jsxs("div", {
            role: "button",
            tabIndex: 0,
            "data-map-jump": "1",
            style: mapUi.boxMain,
            onClick: jump,
            onKeyDown: (e) => {
              if (editing) return;
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onJump(node);
              }
            },
            children: [
              jsxs("div", {
                style: mapUi.titleRow,
                children: [
                  jsxs("div", {
                    style: { ...mapUi.kicker, flex: 1, minWidth: 0 },
                    title: canRename ? t("renameHint") : undefined,
                    onDoubleClick: startEdit,
                    children: [
                      boxKicker(node, { current, child, sessionTitle }),
                    ],
                  }),
                  canRename
                    ? jsx("button", {
                        type: "button",
                        style: mapUi.ghostBtn,
                        onPointerDown: stopIcon,
                        onClick: startEdit,
                        children: t("rename"),
                      })
                    : null,
                ],
              }),
              customTitle || editing ? titleNode : null,
              jsx("div", { style: mapUi.summary, children: body || t("noSummary") }),
              jsx("div", { style: mapUi.hint, children: relTime(node.createdAt) }),
            ],
          }),
          jsxs("div", {
            style: mapUi.iconRow,
            onPointerDown: stopIcon,
            onClick: stopIcon,
            children: [inspectBtn, forkBtn, openChatBtn],
          }),
        ],
      });
    }

    let pendingSessionNav = null;

    function SessionMapView({ sessionId, useSessions, useSession, fork, open, renameSession, actions, seedLengthOf }) {
      useT();
      const canSetView = typeof actions?.setView === "function";
      const chat = useSession((s) => s.chat);
      const cwd = useSessions((s) => (sessionId == null ? "" : s.byId[sessionId]?.cwd || ""));
      const sessionById = useSessions((s) => s.byId);
      const [archivedIds, setArchivedIds] = react.useState([]);
      const lineageKey = useSessions((s) => {
        const byId = s.byId || {};
        const kids = [];
        for (const id of Object.keys(byId)) {
          if (byId[id]?.parentSessionId === sessionId) kids.push(id);
        }
        kids.sort();
        return String(byId[sessionId]?.parentSessionId || "") + ":" + kids.join(",") + ":" + archivedIds.join(",");
      });
      const [nodes, setNodes] = react.useState([]);
      const [edges, setEdges] = react.useState([]);
      const [chips, setChips] = react.useState([]);
      const [pinIds, setPinIds] = react.useState([]);
      const [clipped, setClipped] = react.useState(false);
      const [error, setError] = react.useState("");
      const [busy, setBusy] = react.useState(false);
      const [scale, setScale] = react.useState(1);
      const [pan, setPan] = react.useState({ x: 0, y: 0 });
      const [chipQuery, setChipQuery] = react.useState("");
      const [inheritPins, setInheritPins] = react.useState(false);
      const [chipsOpen, setChipsOpen] = react.useState(true);
      const [sessionLayer, setSessionLayer] = react.useState(false);
      const [chipSelect, setChipSelect] = react.useState(false);
      const [pickedIds, setPickedIds] = react.useState([]);
      const [draftOpen, setDraftOpen] = react.useState(false);
      const [draftText, setDraftText] = react.useState("");
      const [forkDraft, setForkDraft] = react.useState(null);
      const [backfillNote, setBackfillNote] = react.useState("");
      const canvasRef = react.useRef(null);
      const dragRef = react.useRef(null);
      const userMovedRef = react.useRef(false);

      react.useEffect(() => {
        const list = workspacesList;
        if (!list || typeof list.subscribe !== "function" || typeof list.getSnapshot !== "function") {
          return undefined;
        }
        const pull = () => {
          try {
            const ids = list.getSnapshot()?.archivedSessionIds || [];
            setArchivedIds(Array.from(ids, String));
          } catch {
            setArchivedIds([]);
          }
        };
        pull();
        return list.subscribe(pull);
      }, []);

      const liveSessions = react.useMemo(() => {
        const archived = new Set(archivedIds);
        const live = new Set();
        for (const id of Object.keys(sessionById || {})) {
          if (!archived.has(id)) live.add(id);
        }
        if (sessionId) live.add(String(sessionId));
        return live;
      }, [archivedIds, sessionById, sessionId]);

      const qs = react.useMemo(() => {
        const params = new URLSearchParams();
        if (cwd) params.set("cwd", cwd);
        if (sessionId) params.set("sessionId", String(sessionId));
        const s = params.toString();
        return s ? "?" + s : "";
      }, [cwd, sessionId]);

      const load = react.useCallback(async () => {
        if (!sessionId) return { nodes: [], edges: [] };
        try {
          const st = await api("/api/dsh-trivium/status");
          const layer = !!st.sessionLayerEnabled;
          setSessionLayer(layer);
          let map = { nodes: [], edges: [] };
          if (layer) {
            map = await api("/api/dsh-trivium/map" + qs);
            setNodes(map.nodes || []);
            setEdges(map.edges || []);
          } else {
            setNodes([]);
            setEdges([]);
          }
          const chipResp = await api("/api/dsh-trivium/chips" + qs);
          setChips(chipResp.chips || []);
          const pinResp = await api("/api/dsh-trivium/pins" + qs);
          setPinIds(pinResp.ids || []);
          setClipped(!!pinResp.clipped);
          setError("");
          return map;
        } catch (err) {
          setError(String(err.message || err));
          return { nodes: [], edges: [] };
        }
      }, [qs, sessionId]);

      const applyMap = (resp) => {
        if (Array.isArray(resp?.nodes)) setNodes(resp.nodes);
        if (Array.isArray(resp?.edges)) setEdges(resp.edges);
      };

      const syncCheckpoints = async () => {
        if (!sessionId || busy) return;
        setBusy(true);
        setError("");
        try {
          const compactations = collectChatCompactions(chat);
          const forks = collectSessionForks(sessionId, sessionById, seedLengthOf);
          const resp = await api("/api/dsh-trivium/map/backfill" + qs, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ sessionId, compactations, forks }),
          });
          applyMap(resp);
          const checks = Number(resp.checkpoints) || 0;
          const forkN = Number(resp.forks) || 0;
          if (!checks && !forkN) {
            setBackfillNote(t("backfillNone"));
          } else {
            setBackfillNote(t("backfillOk", { checks, forks: forkN }));
          }
        } catch (err) {
          setError(String(err.message || err));
        } finally {
          setBusy(false);
        }
      };

      const cutCheckpoint = async () => {
        if (!sessionId || busy) return;
        const atSeq = lastChatSeq(chat);
        if (atSeq == null) {
          setError(t("cutNeedTurn"));
          return;
        }
        setBusy(true);
        setError("");
        try {
          const resp = await api("/api/dsh-trivium/map/cut" + qs, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              sessionId,
              atSeq,
              summary: lastUserPreview(chat),
            }),
          });
          applyMap(resp);
          if (resp.created) {
            setBackfillNote(t("cutOk", { seq: atSeq }));
          } else {
            setBackfillNote(t("cutDup", { seq: atSeq }));
          }
        } catch (err) {
          setError(String(err.message || err));
        } finally {
          setBusy(false);
        }
      };

      react.useEffect(() => {
        load();
      }, [load, lineageKey]);

      react.useEffect(
        () =>
          subscribeChipView((hint) => {
            if (hint && typeof hint.sessionLayerEnabled === "boolean") {
              const layer = hint.sessionLayerEnabled;
              setSessionLayer(layer);
              if (!layer) {
                setNodes([]);
                setEdges([]);
              }
            }
            load();
          }),
        [load],
      );

      const { chain, kids } = react.useMemo(
        () => layoutChain(nodes, edges, sessionId, liveSessions),
        [nodes, edges, sessionId, liveSessions],
      );

      react.useEffect(() => {
        userMovedRef.current = false;
        setScale(1);
      }, [sessionId]);

      react.useEffect(() => {
        const nav = pendingSessionNav;
        if (!nav || nav.sessionId !== sessionId) return undefined;
        pendingSessionNav = null;
        if (nav.view && typeof actions?.setView === "function") actions.setView(nav.view);
        if (nav.view === "chat") {
          scrollConversation({ bottom: !!nav.bottom, key: nav.key || "" });
        }
        return undefined;
      }, [sessionId]);

      react.useEffect(() => {
        const el = canvasRef.current;
        if (!el) return undefined;
        const place = () => {
          if (userMovedRef.current) return;
          setPan(centerPan(chain.length, el, 1));
        };
        place();
        const ro = typeof ResizeObserver === "function" ? new ResizeObserver(place) : null;
        if (ro) ro.observe(el);
        return () => {
          if (ro) ro.disconnect();
        };
      }, [chain.length, lineageKey, nodes, edges, sessionId]);

      react.useEffect(() => {
        const el = canvasRef.current;
        if (!el) return undefined;
        const onWheel = (e) => {
          e.preventDefault();
          userMovedRef.current = true;
          const factor = e.deltaY > 0 ? 0.92 : 1.08;
          setScale((s) => Math.min(2.4, Math.max(0.35, s * factor)));
        };
        el.addEventListener("wheel", onWheel, { passive: false });
        return () => el.removeEventListener("wheel", onWheel);
      }, []);

      const onPointerDown = (e) => {
        if (e.button !== 0) return;
        if (e.target !== e.currentTarget && e.target.closest?.("[data-map-box]")) return;
        dragRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
        e.currentTarget.setPointerCapture?.(e.pointerId);
      };
      const onPointerMove = (e) => {
        const drag = dragRef.current;
        if (!drag) return;
        userMovedRef.current = true;
        setPan({ x: drag.panX + (e.clientX - drag.x), y: drag.panY + (e.clientY - drag.y) });
      };
      const onPointerUp = () => {
        dragRef.current = null;
      };

      const openSession = (id, nav) => {
        if (typeof open !== "function") {
          setError(t("forkOpenFail"));
          return false;
        }
        try {
          pendingSessionNav = nav;
          open(id);
          return true;
        } catch (err) {
          pendingSessionNav = null;
          setError(String(err.message || err));
          return false;
        }
      };

      const jumpToChat = (node) => {
        if (node.sessionId && node.sessionId !== sessionId) {
          openSession(node.sessionId, { sessionId: node.sessionId, view: "chat", bottom: true });
          return;
        }
        if (typeof actions?.setView !== "function") {
          setError(t("chatViewFail"));
          return;
        }
        const toEnd = node.kind === "tail" || !!node.current || !Number(node.atSeq);
        actions.setView("chat");
        if (typeof actions.select === "function") {
          if (toEnd) actions.select(null);
          else actions.select({ turnSeq: Number(node.atSeq) });
        }
        scrollConversation({
          bottom: toEnd,
          key: toEnd ? "" : chatAnchorKey(chat, node),
        });
      };

      const jumpToTrajectory = (node) => {
        if (node?.sessionId && node.sessionId !== sessionId) {
          openSession(node.sessionId, { sessionId: node.sessionId, view: "trajectory" });
          return;
        }
        if (typeof actions?.setView === "function") {
          actions.setView("trajectory");
        } else {
          setError(t("trajViewFail"));
        }
      };

      const renameBox = async (node, name) => {
        if (!Number.isFinite(Number(node?.id))) return;
        try {
          await api("/api/dsh-trivium/episodes/" + node.id + (cwd ? "?cwd=" + encodeURIComponent(cwd) : ""), {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ name }),
          });
          await load();
        } catch (err) {
          setError(String(err.message || err));
        }
      };

      const forkBox = async (node, title) => {
        if (busy) return;
        setBusy(true);
        setError("");
        try {
          if (typeof fork !== "function") throw new Error(t("noFork"));
          const sourceId = String(node.sessionId || sessionId);
          const opts = { sessionId: sourceId, increaseTitle: true };
          if (!node.current && node.kind !== "tail" && Number.isFinite(Number(node.atSeq))) {
            opts.atSeq = Number(node.atSeq);
          }
          const childId = await fork(opts);
          const wanted = String(title || "").trim();
          if (childId && wanted && typeof renameSession === "function") {
            try {
              await renameSession(childId, wanted);
            } catch (err) {
              setError(t("renameFail", { err: String(err.message || err) }));
            }
          }
          if (inheritPins && childId) {
            await api("/api/dsh-trivium/pins" + (cwd ? "?cwd=" + encodeURIComponent(cwd) : ""), {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ sessionId: childId, inherit: true, inheritFrom: sourceId }),
            });
          }
          const snap = await load();
          userMovedRef.current = true;
          const next = panToForkChild(
            snap.nodes || [],
            snap.edges || [],
            sessionId,
            childId,
            canvasRef.current,
            scale,
            liveSessions,
          );
          setPan(next.pan);
          setScale(next.scale);
          if (childId) openSession(childId, { sessionId: childId, view: "chat", bottom: true });
        } catch (err) {
          setError(String(err.message || err));
        } finally {
          setBusy(false);
          setForkDraft(null);
        }
      };

      const askFork = (node) => {
        if (busy) return;
        const sourceId = String(node?.sessionId || sessionId);
        setForkDraft({
          node,
          title: nextForkTitle(sessionById, sourceId),
        });
      };

      const togglePin = async (id, on) => {
        const next = on ? pinIds.concat(id).filter((x, i, a) => a.indexOf(x) === i) : pinIds.filter((x) => x !== id);
        try {
          const pin = await api("/api/dsh-trivium/pins" + (cwd ? "?cwd=" + encodeURIComponent(cwd) : ""), {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ sessionId, ids: next }),
          });
          setPinIds(pin.ids || next);
          setClipped(!!pin.clipped);
        } catch (err) {
          setError(String(err.message || err));
        }
      };

      const qsPins = cwd ? "?cwd=" + encodeURIComponent(cwd) : "";

      const applyChipPayload = (payload) => {
        if (Array.isArray(payload.chips)) setChips(payload.chips);
        if (Array.isArray(payload.pinIds)) setPinIds(payload.pinIds);
        if (payload.clipped != null) setClipped(!!payload.clipped);
      };

      const togglePicked = (id) => {
        setPickedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.concat(id)));
      };

      const runChipBatch = async (action) => {
        if (!pickedIds.length || busy) return;
        if (action === "delete") {
          const confirmed = await askConfirm({ body: t("deleteConfirm", { n: pickedIds.length }) });
          if (!confirmed) return;
        }
        setBusy(true);
        setError("");
        try {
          const resp = await api("/api/dsh-trivium/chips/batch" + qsPins, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ sessionId, action, ids: pickedIds }),
          });
          applyChipPayload(resp);
          setPickedIds([]);
          setChipSelect(false);
        } catch (err) {
          setError(String(err.message || err));
        } finally {
          setBusy(false);
        }
      };

      const submitChipDraft = async () => {
        const text = draftText.trim();
        if (!text || busy) return;
        setBusy(true);
        setError("");
        try {
          const resp = await api("/api/dsh-trivium/chips" + qsPins, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ sessionId, text, pin: true }),
          });
          applyChipPayload(resp);
          setDraftText("");
          setDraftOpen(false);
        } catch (err) {
          setError(String(err.message || err));
        } finally {
          setBusy(false);
        }
      };

      const pinSet = new Set(pinIds);
      const visibleChips = react.useMemo(() => {
        const needle = chipQuery.trim().toLowerCase();
        if (!needle) return chips;
        return chips.filter((c) =>
          [c.name, c.text, c.type, c.l0].some((s) => String(s || "").toLowerCase().includes(needle)),
        );
      }, [chips, chipQuery]);

      const boxProps = {
        onJump: jumpToChat,
        onFork: askFork,
        onInspect: jumpToTrajectory,
        onRename: renameBox,
        canSetView,
        busy,
        livePreview: lastUserPreview(chat),
      };

      const showChips = !sessionLayer || chipsOpen;

      return jsxs("div", {
        "data-map-build": "sessions-inject",
        style: mapUi.root,
        children: [
          jsxs("div", {
            style: mapUi.chipsHead,
            children: [
              jsx("div", { style: mapUi.chipsTitle, children: t("chips") }),
              jsx("div", {
                style: mapUi.hint,
                children:
                  backfillNote ||
                  t("chipsHint", { n: chips.length, pins: pinIds.length }),
              }),
              jsxs("div", {
                style: mapUi.chipsActions,
                children: [
                  sessionLayer
                    ? jsx("button", {
                        type: "button",
                        style: mapUi.actionBtn,
                        disabled: busy,
                        title: t("cutTitle"),
                        onClick: cutCheckpoint,
                        children: busy ? t("cutting") : t("cutBtn"),
                      })
                    : null,
                  sessionLayer
                    ? jsx("button", {
                        type: "button",
                        style: mapUi.actionBtn,
                        disabled: busy,
                        title: t("updateTitle"),
                        onClick: syncCheckpoints,
                        children: busy ? t("updating") : t("updateBtn"),
                      })
                    : null,
                  sessionLayer
                    ? jsx("button", {
                        type: "button",
                        style: mapUi.actionBtn,
                        onClick: () => setChipsOpen((v) => !v),
                        children: chipsOpen ? t("collapse") : t("expand"),
                      })
                    : null,
                ],
              }),
            ],
          }),
          showChips
            ? jsxs("div", {
                style: { display: "flex", flexDirection: "column", gap: 8 },
                children: [
                  jsxs("div", {
                    style: mapUi.chipsToolbar,
                    children: [
                      jsx("input", {
                        type: "search",
                        placeholder: t("searchChips"),
                        value: chipQuery,
                        onChange: (e) => setChipQuery(e.target.value),
                        style: mapUi.search,
                      }),
                      sessionLayer
                        ? jsxs("label", {
                            style: mapUi.inherit,
                            children: [
                              jsx("input", {
                                type: "checkbox",
                                checked: inheritPins,
                                onChange: (e) => setInheritPins(e.target.checked),
                              }),
                              t("inheritPins"),
                            ],
                          })
                        : null,
                      jsxs("div", {
                        style: mapUi.chipsActions,
                        children: [
                          jsx("button", {
                            type: "button",
                            style: mapUi.actionBtn,
                            onClick: () => {
                              setDraftOpen((v) => !v);
                              setChipSelect(false);
                              setPickedIds([]);
                            },
                            children: draftOpen ? t("cancelAdd") : t("addChip"),
                          }),
                          jsx("button", {
                            type: "button",
                            style: mapUi.actionBtn,
                            onClick: () => {
                              setChipSelect((v) => !v);
                              setPickedIds([]);
                              setDraftOpen(false);
                            },
                            children: chipSelect ? t("cancelSelect") : t("select"),
                          }),
                          chipSelect
                            ? jsx("button", {
                                type: "button",
                                style: mapUi.actionBtn,
                                disabled: !pickedIds.length || busy,
                                onClick: () => runChipBatch("archive"),
                                children: t("archive") + (pickedIds.length ? " " + pickedIds.length : ""),
                              })
                            : null,
                          chipSelect
                            ? jsx("button", {
                                type: "button",
                                style: mapUi.dangerBtn,
                                disabled: !pickedIds.length || busy,
                                onClick: () => runChipBatch("delete"),
                                children: t("remove") + (pickedIds.length ? " " + pickedIds.length : ""),
                              })
                            : null,
                        ],
                      }),
                    ],
                  }),
                  jsx("div", {
                    style: mapUi.hint,
                    children: chipSelect
                      ? t("chipSelectHint")
                      : clipped
                        ? t("chipClipped")
                        : sessionLayer
                          ? t("chipPinHintMap")
                          : t("chipPinHint"),
                  }),
                  draftOpen
                    ? jsxs("div", {
                        style: { display: "flex", flexDirection: "column", gap: 6 },
                        children: [
                          jsx("textarea", {
                            value: draftText,
                            onChange: (e) => setDraftText(e.target.value),
                            placeholder: t("chipDraftPh"),
                            style: mapUi.draftBox,
                          }),
                          jsx("button", {
                            type: "button",
                            style: { ...mapUi.actionBtn, alignSelf: "flex-start" },
                            disabled: busy || !draftText.trim(),
                            onClick: submitChipDraft,
                            children: t("writePin"),
                          }),
                        ],
                      })
                    : null,
                  visibleChips.length
                    ? jsx("div", {
                        style: mapUi.chips,
                        children: visibleChips.map((c) => {
                          const picked = pickedIds.includes(c.id);
                          return jsxs(
                            chipSelect ? "button" : "label",
                            {
                              type: chipSelect ? "button" : undefined,
                              style: {
                                ...mapUi.chip,
                                ...(c.suggested ? mapUi.chipSuggest : {}),
                                ...(chipSelect && picked ? mapUi.chipPicked : {}),
                              },
                              onClick: chipSelect
                                ? (e) => {
                                    e.preventDefault();
                                    togglePicked(c.id);
                                  }
                                : undefined,
                              children: [
                                chipSelect
                                  ? jsx("input", {
                                      type: "checkbox",
                                      checked: picked,
                                      readOnly: true,
                                      tabIndex: -1,
                                      style: { pointerEvents: "none" },
                                    })
                                  : jsx("input", {
                                      type: "checkbox",
                                      checked: pinSet.has(c.id),
                                      onChange: (e) => togglePin(c.id, e.target.checked),
                                    }),
                                c.suggested ? jsx("span", { style: mapUi.suggest, children: t("suggested") }) : null,
                                jsx("span", {
                                  style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
                                  children: (c.type || "") + " · " + (c.l0 || c.name || "#" + c.id),
                                }),
                              ],
                            },
                            String(c.id),
                          );
                        }),
                      })
                    : jsx("div", {
                        style: mapUi.hint,
                        children: chips.length
                          ? t("noChipMatch")
                          : t("noChips"),
                      }),
                ],
              })
            : null,
          error ? jsx("div", { style: mapUi.error, children: error }) : null,
          sessionLayer
            ? jsx("div", {
            ref: canvasRef,
            style: mapUi.canvas,
            onPointerDown,
            onPointerMove,
            onPointerUp,
            onPointerCancel: onPointerUp,
            children: jsx("div", {
              style: {
                ...mapUi.world,
                transform: "translate(" + pan.x + "px, " + pan.y + "px) scale(" + scale + ")",
              },
              children:
                chain.length === 0
                  ? jsxs("div", {
                      style: mapUi.col,
                      children: [
                        jsx("div", { style: mapUi.kidStack }),
                        jsx(EpisodeBox, {
                          node: { kind: "tail", summary: "", atSeq: undefined, current: true },
                          current: true,
                          ...boxProps,
                        }),
                        jsx("div", { style: mapUi.kidStackBelow }),
                      ],
                    })
                  : chain.map((node, i) => {
                      const split = splitKids(kids.get(node.id) || []);
                      return jsxs(
                        "div",
                        {
                          style: mapUi.row,
                          children: [
                            jsxs("div", {
                              style: mapUi.col,
                              children: [
                                jsxs("div", {
                                  style: mapUi.kidStack,
                                  children: [
                                    split.above.map((kid) =>
                                      jsx(
                                        EpisodeBox,
                                        {
                                          node: kid,
                                          child: true,
                                          sessionTitle:
                                            (sessionById?.[kid.sessionId] || {}).displayTitle ||
                                            (sessionById?.[kid.sessionId] || {}).title,
                                          ...boxProps,
                                        },
                                        "k" + kid.id,
                                      ),
                                    ),
                                    split.above.length
                                      ? jsx("div", { style: mapUi.forkArrow, children: jsx(ArrowV, { dir: "up" }) })
                                      : null,
                                  ],
                                }),
                                jsx(EpisodeBox, {
                                  node,
                                  current: !!node.current || node.kind === "tail",
                                  ...boxProps,
                                }),
                                jsxs("div", {
                                  style: mapUi.kidStackBelow,
                                  children: [
                                    split.below.length
                                      ? jsx("div", { style: mapUi.forkArrow, children: jsx(ArrowV, { dir: "down" }) })
                                      : null,
                                    split.below.map((kid) =>
                                      jsx(
                                        EpisodeBox,
                                        {
                                          node: kid,
                                          child: true,
                                          sessionTitle:
                                            (sessionById?.[kid.sessionId] || {}).displayTitle ||
                                            (sessionById?.[kid.sessionId] || {}).title,
                                          ...boxProps,
                                        },
                                        "k" + kid.id,
                                      ),
                                    ),
                                  ],
                                }),
                              ],
                            }),
                            i < chain.length - 1
                              ? jsxs("div", {
                                  style: mapUi.arrow,
                                  children: [
                                    jsx("div", {}),
                                    jsx("div", { style: mapUi.arrowMid, children: jsx(ArrowH, {}) }),
                                    jsx("div", {}),
                                  ],
                                })
                              : null,
                          ],
                        },
                        String(node.id),
                      );
                    }),
            }),
          })
            : null,
          forkDraft
            ? jsx("div", {
                style: mapUi.overlay,
                onPointerDown: (e) => e.stopPropagation(),
                children: jsxs("form", {
                  style: mapUi.dialog,
                  onSubmit: (e) => {
                    e.preventDefault();
                    if (forkDraft?.node) forkBox(forkDraft.node, forkDraft.title);
                  },
                  children: [
                    jsx("div", { style: mapUi.dialogTitle, children: t("forkDialog") }),
                    jsx("div", {
                      style: mapUi.hint,
                      children: t("forkDialogHint"),
                    }),
                    jsx("input", {
                      autoFocus: true,
                      value: forkDraft.title,
                      "aria-label": t("newSessionName"),
                      onChange: (e) => setForkDraft({ ...forkDraft, title: e.target.value }),
                      style: { ...mapUi.titleInput, flex: "none", width: "100%" },
                    }),
                    jsxs("div", {
                      style: mapUi.dialogRow,
                      children: [
                        jsx("button", {
                          type: "button",
                          style: mapUi.foldBtn,
                          onClick: () => setForkDraft(null),
                          children: t("cancel"),
                        }),
                        jsx("button", {
                          type: "submit",
                          style: mapUi.foldBtn,
                          disabled: busy,
                          children: busy ? t("forking") : t("fork"),
                        }),
                      ],
                    }),
                  ],
                }),
              })
            : null,
        ],
      });
    }

    function registerChipView(ctx, sessions) {
      return ctx.slots.inject(
        "conversation.view",
        () => {
          const chatStore = sharedChatStore(ctx);
          return ctx.slots.register(
            {
              name: "conversation.view",
              id: "chips",
              order: 20,
              label: () => t("chipTab"),
              ...(chatStore ? { store: chatStore } : {}),
              inject: () => ({
                fork: (opts) => sessions.fork(opts),
                open: (id) => sessions.open(id),
                seedLengthOf: (id) => {
                  try {
                    const face = sessions.binding?.(id)?.session;
                    // DSH 0.1.5 dropped header.seedLength; the live session exposes
                    // the fork-inherited prefix length as inheritedEventCount.
                    const seed = face?.inheritedEventCount ?? face?.header?.seedLength;
                    const n = Number(seed);
                    return Number.isFinite(n) && n > 0 ? n : null;
                  } catch {
                    return null;
                  }
                },
                renameSession: async (id, title) => {
                  const face = sessions.binding?.(id)?.session;
                  if (!face || typeof face.rename !== "function") {
                    throw new Error(t("noRename"));
                  }
                  const result = await face.rename(title);
                  if (result && result.ok === false) {
                    const err = result.error || {};
                    throw new Error(err.message || err.code || "rename failed");
                  }
                  return result;
                },
              }),
            },
            SessionMapView,
          );
        },
      );
    }

    /** Read the host locale service when it is reachable. Never throws. */
    function readHostLocaleFrom(hostCtx) {
      try {
        const svc = hostCtx && hostCtx.locale;
        const snap = svc && typeof svc.getLocale === "function" ? svc.getLocale() : null;
        if (snap && snap.active) {
          setHostLocale(snap.active);
          return true;
        }
        return false;
      } catch {
        // host may not expose locale
        return false;
      }
    }

    function apply(ctx) {
      workspacesList = ctx.workspaces?.list || null;
      const sessions = ctx.sessions;
      readHostLocaleFrom(ctx);
      try {
        ctx.on("locale/change", (snap) => {
          if (snap && snap.active) setHostLocale(snap.active);
        });
      } catch {
        // ignore
      }
      // The locale service is provided by its own plugin during boot, so it can
      // arrive after this plugin applied, and an undeclared service is not a
      // supported `ctx` property read. `ctx.inject` starts the callback once the
      // dependency exists, so "follow host" no longer depends on composition
      // order. Same pattern as `ctx.inject(["webServer"], …)` in lib/index.js.
      try {
        if (typeof ctx.inject === "function") {
          ctx.inject(["locale"], (localeCtx) => readHostLocaleFrom(localeCtx));
        }
      } catch {
        // host may not support injection
      }
      ctx.slots.inject(
        "settings.section",
        () =>
          ctx.slots.register(
            {
              name: "settings.section",
              id: "dsh-trivium",
              order: 62,
              label: () => L.nav,
              inject: () => ({}),
            },
            TriviumCard,
          ),
        "dsh-trivium: settings section",
      );
      chipUi.ctx = ctx;
      chipUi.sessions = sessions;
      syncChipsTabFromServer();
    }

    exports.apply = apply;
    exports.inject = ["slots", "sessions", "workspaces"];
    // Test-only probe over the locale resolution above (no behaviour of its own).
    // The client module system resolves package-name specifiers only, so this
    // choice cannot live in a separate requireable file; scripts/smoke-p13.mjs
    // loads this bundle with a stubbed __ModuleLoader__/require and reads these.
    exports.__locale = {
      FALLBACK_UI_LOCALE,
      normalizeLocale,
      resolvedUiLocale,
      setHostLocale,
      setPluginLocalePref,
      readHostLocaleFrom,
      snapshot: () => ({ uiLocale, hostLocale, pluginLocalePref }),
    };
    return module.exports;
  },
});
