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
      const [createOpen, setCreateOpen] = react.useState(false);
      const [createType, setCreateType] = react.useState("preference");
      const [createName, setCreateName] = react.useState("");
      const [createText, setCreateText] = react.useState("");
      const [createAliases, setCreateAliases] = react.useState("");
      const [createUntil, setCreateUntil] = react.useState("");
      const [createBusy, setCreateBusy] = react.useState(false);
      const [copiedNodeId, setCopiedNodeId] = react.useState(0);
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
      const [sidecarConflict, setSidecarConflict] = react.useState(null);
      const [sidecarBusy, setSidecarBusy] = react.useState("");
      const [sidecarNote, setSidecarNote] = react.useState("");
      const [wizardCopied, setWizardCopied] = react.useState(false);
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

      const reviewWindowBatch = async (win, candidates, action) => {
        const scope = pending?.scope;
        const generation = nodeInfoGeneration.current;
        if (!scope || scope !== currentCwd() || reviewBusy || !candidates.length) {
          setReviewError(L.pendingScope);
          return;
        }
        const key = `batch:${win.sessionId}:${action}`;
        setReviewBusy(key);
        setReviewError('');
        setReviewNote('');
        try {
          const confirmTitle = action === 'confirm' ? L.pendingBatchConfirm : L.pendingBatchDismiss;
          const confirmBody = t(action === 'confirm' ? 'pendingBatchConfirmBody' : 'pendingBatchDismissBody', { n: candidates.length });
          if (!(await askConfirm({ title: confirmTitle, confirmLabel: confirmTitle, body: confirmBody }))) return;
          if (scope !== currentCwd() || generation !== nodeInfoGeneration.current) return;
          const result = await api('/api/dsh-trivium/pending/review-batch?cwd=' + encodeURIComponent(scope), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              sessionId: win.sessionId,
              etag: win.etag,
              action,
              candidateIds: candidates.map(c => c.id),
            }),
          });
          if (scope !== currentCwd() || generation !== nodeInfoGeneration.current) return;
          setReviewNote(t('pendingBatchDone', { n: result.settledCount || 0 }));
          if (result.warning) setReviewError(result.warning);
          await loadPending(pending.history?.offset, pending.handoffPage?.offset);
          if (result.settledCount) await load();
        } catch (err) {
          if (scope === currentCwd() && generation === nodeInfoGeneration.current) setReviewError(String(err.message || err));
        } finally {
          if (scope === currentCwd() && generation === nodeInfoGeneration.current) setReviewBusy('');
        }
      };

      const inspectSidecarConflict = async () => {
        const scope = currentCwd();
        const generation = nodeInfoGeneration.current;
        if (!scope || sidecarBusy) return;
        setSidecarBusy("inspect");
        setSidecarNote("");
        try {
          const res = await apiRaw(workspacePath("/api/dsh-trivium/sidecar/conflict", scope));
          if (scope !== currentCwd() || generation !== nodeInfoGeneration.current) return;
          if (res.ok && res.data?.ok) {
            setSidecarConflict(res.data);
          } else {
            setSidecarConflict(null);
            setSidecarNote(String(res.data?.message || res.error || "Unable to inspect sidecar."));
          }
        } catch (err) {
          if (scope === currentCwd() && generation === nodeInfoGeneration.current) setSidecarNote(String(err.message || err));
        } finally {
          if (scope === currentCwd() && generation === nodeInfoGeneration.current) setSidecarBusy("");
        }
      };

      const keepLocalSidecar = async () => {
        const scope = currentCwd();
        if (!scope || sidecarBusy) return;
        const confirmed = await askConfirm({
          title: L.sidecarKeepLocal,
          confirmLabel: L.sidecarKeepLocal,
          body: L.sidecarKeepLocalConfirm,
        });
        if (!confirmed || scope !== currentCwd()) return;
        setSidecarBusy("keep");
        setSidecarNote("");
        try {
          await api(workspacePath("/api/dsh-trivium/sidecar/generate", scope), { method: "POST" });
          if (scope !== currentCwd()) return;
          setSidecarConflict(null);
          await load();
        } catch (err) {
          if (scope === currentCwd()) setSidecarNote(String(err.message || err));
        } finally {
          if (scope === currentCwd()) setSidecarBusy("");
        }
      };

      const adoptSidecar = async () => {
        const scope = currentCwd();
        const generation = nodeInfoGeneration.current;
        if (!scope || sidecarBusy) return;
        setSidecarBusy("adopt");
        setSidecarNote("");
        try {
          let previewData = sidecarConflict;
          if (!previewData || previewData.cwd !== scope) {
            const probe = await apiRaw(workspacePath("/api/dsh-trivium/sidecar/conflict", scope));
            if (scope !== currentCwd() || generation !== nodeInfoGeneration.current) return;
            if (!probe.ok || !probe.data?.ok) {
              setSidecarNote(String(probe.data?.message || probe.error || "Unable to inspect sidecar."));
              return;
            }
            previewData = probe.data;
            setSidecarConflict(previewData);
          }
          const confirmed = await askConfirm({
            title: L.sidecarAdoptFile,
            confirmLabel: L.sidecarAdoptFile,
            body: t("sidecarAdoptFileConfirm", {
              local: previewData.localNodes,
              file: previewData.fileNodes,
              onlyLocal: previewData.onlyLocal,
              onlyFile: previewData.onlyFile,
              modified: previewData.modified,
            }),
          });
          if (!confirmed || scope !== currentCwd() || generation !== nodeInfoGeneration.current) return;
          await api(workspacePath("/api/dsh-trivium/sidecar/adopt", scope), {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ expectedFileHash: previewData.fileHash }),
          });
          if (scope !== currentCwd() || generation !== nodeInfoGeneration.current) return;
          setSidecarConflict(null);
          setSidecarNote(L.sidecarAdopted);
          await load();
        } catch (err) {
          if (scope === currentCwd() && generation === nodeInfoGeneration.current) setSidecarNote(String(err.message || err));
        } finally {
          if (scope === currentCwd() && generation === nodeInfoGeneration.current) setSidecarBusy("");
        }
      };

      const copyMaintenanceCommands = async (text) => {
        try {
          if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
            await navigator.clipboard.writeText(text);
          }
          setWizardCopied(true);
          setTimeout(() => setWizardCopied(false), 1800);
        } catch {
          setWizardCopied(false);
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
                className: "tvt-tab",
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
            ...ui.dialogBackdrop,
            zIndex: 60,
            alignItems: "flex-start",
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
                ...ui.dialogSurface,
                width: "min(560px, 92vw)",
                padding: 14,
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
            ...ui.dialogBackdrop,
            zIndex: 55,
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
                ...ui.dialogSurface,
                width: "min(760px, 94vw)",
                maxHeight: "86vh",
                overflow: "auto",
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
