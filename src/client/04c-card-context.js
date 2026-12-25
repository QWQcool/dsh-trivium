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
                      style: { ...ui.mono, margin: 0, padding: 10, border: "1px solid var(--tvt-line, rgba(127,127,127,0.28))", background: "var(--tvt-subtle, transparent)", borderRadius: 8, maxHeight: 220, overflow: "auto" },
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
            setRecallMode(st.recallMode === "auto" || (!st.recallMode && st.autoRecall) ? "auto" : "off");
            setExtractEnabled(st.extractEnabled !== false);
            setToolRecovery(st.toolRecovery !== false);
            setTurnTokenBudget(String(st.turnTokenBudget ?? 300));
            setChipsEnabled(!!st.chipsEnabled);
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
        setCreateOpen(false);
        setCreateName("");
        setCreateText("");
        setCreateAliases("");
        setCreateUntil("");
        setCopiedNodeId(0);
        setAboutId("");
        setNodeTab("content");
        setRevisionNote("");
        setMergeFrom({});
        // A preview belongs to the library it was computed against.
        setImportPreview(null);
        setSidecarConflict(null);
        setSidecarBusy("");
        setSidecarNote("");
        setWizardCopied(false);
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
          refreshChipView();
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

