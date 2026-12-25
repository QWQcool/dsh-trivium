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
                  className: "tvt-input",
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
          create: L.receiptCreate,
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
            ...ui.dialogBackdrop,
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
              ...ui.dialogSurface,
              width: "100%",
              maxWidth: "min(560px, 100%)",
              maxHeight: "86vh",
              overflow: "auto",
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
                    style: ui.innerCard,
                    children: [
                      jsx("div", { style: ui.fieldLabel, children: dialog.conflict ? L.supersedeOriginal : L.supersedeOld }),
                      jsx("div", { style: { fontSize: 13, fontWeight: 600 }, children: "#" + oldNode.id + " " + (oldNode.name || "") }),
                      jsx("div", { style: ui.muted, children: oldNode.text || "" }),
                    ],
                  }),
                  jsxs("div", {
                    style: ui.innerCard,
                    children: [
                      jsx("div", { style: ui.fieldLabel, children: L.supersedeNew }),
                      jsx("div", { style: { fontSize: 13, fontWeight: 600 }, children: chosen ? "#" + chosen.id + " " + (chosen.name || "") : "—" }),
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
