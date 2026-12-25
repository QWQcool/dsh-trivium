      const confirmView = () => {
        if (!confirmAsk) return null;
        return jsx("div", {
          style: {
            ...ui.dialogBackdrop,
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
              ...ui.dialogSurface,
              width: "100%",
              maxWidth: "min(440px, 100%)",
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

      const createNode = async () => {
        const scope = currentCwd();
        if (!scope) {
          setError(L.workspaceUnavailable);
          return;
        }
        const name = createName.trim();
        const text = createText.trim();
        if (!text && !(createType === "entity" && name)) {
          setError(L.newMemoryEmpty);
          return;
        }
        const rid = pushReceipt({
          action: "create",
          target: (name || text).slice(0, 48) + " · " + createType,
          state: "pending",
        });
        setCreateBusy(true);
        setError("");
        try {
          const payload = { type: createType, name, text };
          if (createType === "entity" && createAliases.trim()) payload.aliases = createAliases;
          if (createType === "decision" && createUntil.trim()) payload.until = createUntil;
          const resp = await api(workspacePath("/api/dsh-trivium/nodes", scope), {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload),
          });
          patchReceipt(rid, { state: "saved", target: "#" + resp.id + " · " + (name || text).slice(0, 40) + " · " + createType });
          if (scope !== currentCwd()) return;
          setCreateOpen(false);
          setCreateName("");
          setCreateText("");
          setCreateAliases("");
          setCreateUntil("");
          await load();
          if (resp && resp.id) {
            setExpanded(resp.id);
            setNodeTab("content");
            loadNodeInfo(resp.id, "detail");
          }
        } catch (err) {
          patchReceipt(rid, failureOf(err));
          if (scope === currentCwd()) setError(String(err.message || err));
        } finally {
          setCreateBusy(false);
        }
      };

      const jumpToNode = (targetId) => {
        const id = Number(targetId);
        if (!Number.isSafeInteger(id) || id <= 0) return;
        setPage("memory");
        if (!nodes.some((row) => row.id === id) && (q.trim() || type || aboutId)) {
          setQ("");
          setType("");
          setAboutId("");
        }
        setExpanded(id);
        setNodeTab("content");
        loadNodeInfo(id, "detail");
      };

      const copyNodeId = async (id) => {
        try {
          if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
            await navigator.clipboard.writeText("#" + id);
          }
          setCopiedNodeId(id);
          setTimeout(() => setCopiedNodeId((cur) => (cur === id ? 0 : cur)), 1800);
        } catch {
          // ignore clipboard failures in restricted webviews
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
        const totalUnverified = windows.reduce((sum, win) => sum + (Array.isArray(win.unverified) ? win.unverified.length : 0), 0);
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
          className: "tvt-card",
          style: ui.card,
          "data-page-card": "pending",
          "data-pending-candidates": String(totalUnverified),
          children: [
            jsxs("div", {
              style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 },
              children: [
                jsx("div", { style: ui.cardTitle, children: totalUnverified ? `${L.pendingTitle} (${totalUnverified})` : L.pendingTitle }),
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
                              style: { ...ui.innerCard, fontSize: 12 },
                              children: [
                                jsxs("div", {
                                  style: { ...ui.muted, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" },
                                  children: [
                                    jsx("span", { style: ui.tag, children: win.handoff ? handoffLabel(win.handoff) : String(win.sessionId || "").slice(0, 8) || "—" }),
                                    jsx("span", { children: `${win.turns} ${L.pendingTurns}` }),
                                    win.resume && L.pendingResume[win.resume]
                                      ? jsx("span", { style: statusBadgeStyle("warn"), children: L.pendingResume[win.resume] }) : null,
                                    win.pendingLinks ? jsx("span", { style: statusBadgeStyle("muted"), children: L.diagLinks.pending + " · " + win.pendingLinks }) : null,
                                    jsx("span", { style: { color: "var(--tvt-ink, inherit)" }, children: win.preview || "" }),
                                  ],
                                }),
                                ...(win.unverified?.length ? [jsx('details',{className:'tvt-details',style:{width:'100%',fontSize:12},children:[
                                  jsx('summary',{style:{cursor:'pointer',color:'var(--tvt-muted, inherit)',fontWeight:550},children:L.pendingSources}),
                                  ...(win.evidence || []).map((source,i)=>jsx('div',{style:{whiteSpace:'pre-wrap',marginTop:4,padding:'6px 8px',borderRadius:6,background:'var(--tvt-surface, transparent)',border:'1px solid var(--tvt-line, rgba(127,127,127,0.2))'},children:`${source.role}: ${source.text}`},i)),
                                ]})] : []),
                                ...(!win.handoff && !win.reviewRetry && (win.unverified?.length || 0) >= 2 ? (() => {
                                  const allCands = win.unverified || [];
                                  const confirmable = allCands.filter(c => !(c.reason === 'candidate-too-long' && String(c.text || '').length > 2000));
                                  return [jsxs('div', { style: { width: '100%', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }, 'data-pending-batch': 'true', children: [
                                    confirmable.length ? jsx(Button, {
                                      variant: 'primary', size: 'sm', disabled: !!reviewBusy,
                                      onClick: () => reviewWindowBatch(win, confirmable, 'confirm'),
                                      children: `${L.pendingBatchConfirm} (${confirmable.length})`,
                                    }) : null,
                                    jsx(Button, {
                                      variant: 'outline', size: 'sm', disabled: !!reviewBusy,
                                      onClick: () => reviewWindowBatch(win, allCands, 'dismiss'),
                                      children: `${L.pendingBatchDismiss} (${allCands.length})`,
                                    }),
                                  ] }, 'batch')];
                                })() : []),
                                ...(win.unverified || []).map((candidate, i) => {
                                  const key=`${win.sessionId}:${candidate.id}`;
                                  const split = candidate.reason === 'candidate-too-long' && candidate.text.length > 2000;
                                  return jsxs('div', {
                                    style: {
                                      width: '100%',
                                      boxSizing: 'border-box',
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: 6,
                                      padding: '10px 12px',
                                      borderRadius: 8,
                                      border: '1px solid var(--tvt-line, rgba(127,127,127,0.28))',
                                      background: 'var(--tvt-surface, transparent)',
                                    },
                                    'data-review-candidate': candidate.id,
                                    children:[
                                      jsxs('div', {
                                        style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, color: 'var(--tvt-ink, inherit)', fontSize: 13 },
                                        children: [
                                          jsx('span', { style: statusBadgeStyle('warn'), children: L.sourcePending }),
                                          jsx('span', { style: typeBadgeStyle(candidate.type), children: candidate.type }),
                                          candidate.name ? jsx('strong', { children: '· ' + candidate.name }) : null,
                                          jsx('span', { children: '· ' + candidate.text }),
                                        ],
                                      }),
                                      candidate.reason === 'candidate-too-long' ? jsx('div',{role:'note',style:ui.hint,children:split ? L.pendingSplit : L.pendingLong}) : null,
                                      win.handoff && candidate.reason === 'previous-memory-changed' ? jsx('div',{role:'note',style:ui.hint,children:L.pendingHandoffChanged}) : null,
                                      candidate.existingFacts?.length ? jsx('div',{role:'note',style:ui.hint,children:L.pendingExisting + candidate.existingFacts.map(f=>`#${f.id} ${f.type} ${f.name}`).join(' · ')}) : null,
                                      candidate.readIds?.length ? jsx('div',{role:'note',style:ui.hint,children:L.pendingReadOrigin + candidate.readIds.map(id=>`#${id}`).join(' · ')}) : null,
                                      candidate.quote ? jsx('div',{style:{...ui.hint,paddingLeft:8,borderLeft:'2px solid var(--tvt-line-strong, rgba(127,127,127,0.35))'},children:'“' + candidate.quote + '”'}) : null,
                                      ...(win.reviewRetry ? (win.reviewRetry.candidateId === candidate.id ? [
                                        jsx('div',{role:'note',children:win.reviewRetry.action === 'verify'
                                          ? L.pendingVerify + ' · ' + win.reviewRetry.evidence : L.pendingConfirm}),
                                        jsx(Button,{variant:'outline',size:'sm',disabled:!!reviewBusy,
                                          onClick:()=>reviewCandidate(win,candidate,win.reviewRetry.action),children:L.pendingRetry}),
                                      ] : []) : [
                                      jsx('textarea',{className:'tvt-input',style:{...ui.input,minHeight:54,resize:'vertical'},'aria-label':L.pendingEvidence,maxLength:2000,rows:2,placeholder:L.pendingEvidenceHint,
                                        value:reviewEvidence[key] || '',disabled:!!reviewBusy,
                                        onChange:event=>setReviewEvidence(prior=>({...prior,[key]:event.target.value}))}),
                                      jsxs('div',{style:{display:'flex',gap:8,flexWrap:'wrap'},children:[
                                        jsx(Button,{variant:'outline',size:'sm',disabled:split || !!reviewBusy || !(reviewEvidence[key] || '').trim(),onClick:()=>reviewCandidate(win,candidate,'verify'),children:L.pendingVerify}),
                                        jsx(Button,{variant:'primary',size:'sm',disabled:split || !!reviewBusy,onClick:()=>reviewCandidate(win,candidate,'confirm'),children:L.pendingConfirm}),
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
          className: "tvt-card",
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
                              ...ui.innerCard,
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
                              style: { display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" },
                              children: [
                                jsx(Button, { variant: "outline", size: "sm", onClick: () => copyNodeId(n.id), children: copiedNodeId === n.id ? L.copiedId : L.copyId }),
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
                                        className: "tvt-input",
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
                                        className: "tvt-input",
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
                                  style: { ...ui.innerCard, gap: 6, marginTop: 4 },
                                  "data-node-neighbors": "true",
                                  children: [
                                    jsx("div", { style: { fontSize: 12, fontWeight: 650, color: "var(--tvt-muted, inherit)" }, children: L.neighbors }),
                                    jsxs("div", {
                                      style: { display: "flex", flexDirection: "column", gap: 4 },
                                      children: [
                                        ...incoming.map((edge) =>
                                          jsx(
                                            "button",
                                            {
                                              type: "button",
                                              className: "tvt-neighbor-btn",
                                              title: t("neighborJump", { id: edge.from }),
                                              onClick: () => jumpToNode(edge.from),
                                              style: {
                                                textAlign: "left",
                                                fontSize: 12,
                                                fontFamily: "inherit",
                                                color: "var(--tvt-ink, inherit)",
                                                background: "var(--tvt-surface, transparent)",
                                                border: "1px solid var(--tvt-line, rgba(127,127,127,0.28))",
                                                borderRadius: 7,
                                                padding: "4px 8px",
                                                cursor: "pointer",
                                              },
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
                                            "button",
                                            {
                                              type: "button",
                                              className: "tvt-neighbor-btn",
                                              title: t("neighborJump", { id: edge.to }),
                                              onClick: () => jumpToNode(edge.to),
                                              style: {
                                                textAlign: "left",
                                                fontSize: 12,
                                                fontFamily: "inherit",
                                                color: "var(--tvt-ink, inherit)",
                                                background: "var(--tvt-surface, transparent)",
                                                border: "1px solid var(--tvt-line, rgba(127,127,127,0.28))",
                                                borderRadius: 7,
                                                padding: "4px 8px",
                                                cursor: "pointer",
                                              },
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
                                    }),
                                  ],
                                })
                              : null,
          ],
        });
      };

      // How many non-default narrowings are applied; the disclosure shows it so a
      // collapsed toolbar never silently hides "why is the list short".
      const activeFilters = (type ? 1 : 0) + (showStale ? 1 : 0) + (showSuperseded ? 1 : 0) + (aboutId ? 1 : 0);
