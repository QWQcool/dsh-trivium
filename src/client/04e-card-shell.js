      const dbHealth = status?.cwd === currentCwd() ? status?.dbHealth : null;
      const dbProblem = dbHealth?.code ? L.workspaceDbStates[dbHealth.state] || L.workspaceDbStates.unavailable : "";
      const showUpgradeGuide = ["prepareRequired", "migrationRequired", "upgradePending"].includes(dbHealth?.state);
      const showMoveGuide = ["missing", "relocationRequired", "relocationPending"].includes(dbHealth?.state);
      const pkgSpec = status?.version ? `dsh-trivium@${status.version}` : "dsh-trivium";
      const safeCwd = String(currentCwd() || "").replace(/"/g, '\\"');
      const maintenanceCommands = showMoveGuide
        ? [
            `npm exec --yes --package=${pkgSpec} -- dsh-trivium-upgrade status "${safeCwd}"`,
            `npm exec --yes --package=${pkgSpec} -- dsh-trivium-upgrade relocate "${safeCwd}" --from "<old-workspace-path>"`,
            `npm exec --yes --package=${pkgSpec} -- dsh-trivium-upgrade sources "${safeCwd}"`,
          ].join("\n")
        : showUpgradeGuide
          ? [
              `npm exec --yes --package=${pkgSpec} -- dsh-trivium-upgrade status "${safeCwd}"`,
              `npm exec --yes --package=${pkgSpec} -- dsh-trivium-upgrade check "${safeCwd}"`,
              `npm exec --yes --package=${pkgSpec} -- dsh-trivium-upgrade prepare "${safeCwd}"`,
            ].join("\n")
          : "";

      return jsxs("div", {
        ref: pageRef,
        style: { ...ui.page, ...themeVars(scheme) },
        "data-trivium-root": "true",
        "data-theme": scheme,
        "data-scheme": scheme,
        "data-layout": layout,
        children: [
          jsx("style", { "data-trivium-styles": "1", children: TRIVIUM_STYLES }),
          jsxs("div", {
            style: ui.header,
            children: [
              jsx("h2", { ref: panelHeadingRef, tabIndex: -1, style: ui.title, children: L.nav }),
              jsxs("div", {
                style: ui.actions,
                children: [
                  jsxs("button", {
                    type: "button",
                    className: "tvt-kbd-btn",
                    "data-palette-trigger": "true",
                    style: ui.kbdBtn,
                    onClick: () => {
                      setPaletteOpen(true);
                      setPaletteQuery("");
                      setPaletteIndex(0);
                    },
                    children: [
                      jsx("span", { children: L.quickJump }),
                      jsx("kbd", { style: ui.kbd, children: "Ctrl+K" }),
                    ],
                  }),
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
            maintenanceCommands ? jsxs("details", {
              "data-maintenance-wizard": "true",
              style: { marginTop: 8 },
              children: [
                jsx("summary", { style: { cursor: "pointer", fontWeight: 500 }, children: L.maintenanceWizardTitle }),
                jsx("div", { style: { ...ui.hint, marginTop: 4 }, children: L.maintenanceWizardHint }),
                jsx("pre", { style: { whiteSpace: "pre-wrap", wordBreak: "break-all", fontSize: 11, margin: "6px 0", padding: 8, borderRadius: 6, background: "var(--tvt-subtle, rgba(0,0,0,0.06))", border: "1px solid var(--tvt-line, transparent)" }, children: maintenanceCommands }),
                jsx(Button, { variant: "outline", size: "sm", onClick: () => copyMaintenanceCommands(maintenanceCommands), children: wizardCopied ? L.maintenanceCopied : L.maintenanceCopy }),
              ],
            }) : null,
          ] }) : null,
          status && status.derived && status.derived.sidecar && status.derived.sidecar.ok === false
            ? jsxs("div", {
                style: ui.error,
                role: "alert",
                children: [
                  jsx("div", { children: L.sidecarFailed + " " + String(status.derived.sidecar.error || "") }),
                  jsxs("div", {
                    "data-sidecar-conflict-actions": "true",
                    style: { display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 },
                    children: [
                      jsx(Button, { variant: "outline", size: "sm", disabled: !!sidecarBusy, onClick: inspectSidecarConflict, children: L.sidecarInspect }),
                      gitSidecarEnabled ? jsx(Button, { variant: "outline", size: "sm", disabled: !!sidecarBusy, onClick: keepLocalSidecar, children: L.sidecarKeepLocal }) : null,
                      jsx(Button, { variant: "outline", size: "sm", disabled: !!sidecarBusy, onClick: adoptSidecar, children: L.sidecarAdoptFile }),
                    ],
                  }),
                  sidecarConflict ? jsx("div", {
                    "data-sidecar-conflict-summary": "true",
                    style: { marginTop: 6, fontSize: 12 },
                    children: t("sidecarConflictSummary", {
                      local: sidecarConflict.localNodes,
                      file: sidecarConflict.fileNodes,
                      onlyLocal: sidecarConflict.onlyLocal,
                      onlyFile: sidecarConflict.onlyFile,
                      modified: sidecarConflict.modified,
                    }),
                  }) : null,
                  sidecarNote ? jsx("div", { role: "status", style: { marginTop: 4, fontSize: 12 }, children: sidecarNote }) : null,
                ],
              })
            : null,
          status
            ? (() => {
                const mapSpent = Number(status.lastInjectTokens) || 0;
                const mapCap = Number(status.mapTokenBudget) || 400;
                const mapPct = mapCap ? Math.min(100, Math.round((mapSpent / mapCap) * 100)) : 0;
                const pendingCnt = Number(status.pendingReviewCount) || 0;
                const proposalCnt = Number(status.proposalCount) || 0;
                return jsxs("div", {
                  style: ui.meta,
                  "data-kpi-strip": "true",
                  children: [
                    jsxs("span", {
                      style: ui.kpiChip,
                      children: [
                        jsx("span", {
                          style: { ...ui.kpiDot, background: dbProblem ? "var(--tvt-danger, #c44)" : "var(--tvt-ok, #1b7a4b)" },
                        }),
                        jsx("span", { children: dbProblem ? L.kpiIssue : L.kpiReady }),
                      ],
                    }),
                    jsx("span", { style: ui.kpiChip, children: L.nodes + "  " + (status.nodeCount ?? "—") }),
                    jsxs("span", {
                      style: ui.kpiChip,
                      children: [
                        jsx("span", { children: L.tokens + "  " + mapSpent + " / " + mapCap }),
                        jsx("span", {
                          style: { ...ui.bar, width: 42, display: "inline-block" },
                          children: jsx("span", { style: { ...ui.barFill, width: mapPct + "%", display: "block" } }),
                        }),
                      ],
                    }),
                    jsx("span", {
                      style: {
                        ...ui.kpiChip,
                        ...(recallMode === "auto"
                          ? { borderColor: "var(--tvt-accent, currentColor)", background: "var(--tvt-tint, transparent)", color: "var(--tvt-accent, inherit)" }
                          : { color: "var(--tvt-muted, inherit)" }),
                      },
                      children: recallMode === "auto" ? L.kpiRecallAuto : L.kpiRecallOff,
                    }),
                    pendingCnt > 0 || proposalCnt > 0
                      ? jsx("button", {
                          type: "button",
                          className: "tvt-attention-btn",
                          "data-kpi-attention": "true",
                          title: L.kpiReviewAction,
                          onClick: () => setPage("runs"),
                          style: {
                            ...ui.kpiChip,
                            cursor: "pointer",
                            fontFamily: "inherit",
                            fontWeight: 600,
                            borderColor: "var(--tvt-warn-line, rgba(180,140,20,0.45))",
                            background: "var(--tvt-warn-bg, transparent)",
                            color: "var(--tvt-warn, inherit)",
                          },
                          children: [
                            pendingCnt > 0 ? t("kpiPending", { n: pendingCnt }) : "",
                            proposalCnt > 0 ? t("kpiProposals", { n: proposalCnt }) : "",
                          ].filter(Boolean).join(" · "),
                        })
                      : null,
                  ],
                });
              })()
            : null,
          pageNav(),
          paletteOpen ? commandPalette() : null,
          page === "context"
            ? jsxs("div", {
                style: { display: "flex", flexDirection: "column", gap: 14 },
                children: [
                  tasks.render(),
                  entity.render(),
                  documents.render(),
                  turnSection(),
                  recallPanel("context"),
                  jsxs("details", {
                    className: "tvt-card tvt-details",
                    "data-advanced-queries": "true",
                    style: ui.card,
                    children: [
                      jsx("summary", { style: { ...ui.cardTitle, cursor: "pointer" }, children: L.advancedQueriesTitle }),
                      jsx("div", { style: { ...ui.hint, margin: "6px 0 10px" }, children: L.advancedQueriesHint }),
                      readQueryCard(),
                    ],
                  }),
                ],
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
                        className: "tvt-card",
                        style: { ...ui.card, flex: "1 1 540px", minWidth: 0 },
                        children: [
              jsxs("div", {
                style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" },
                children: [
                  jsx("div", { style: ui.cardTitle, children: L.list }),
                  jsx(Button, {
                    variant: createOpen ? "outline" : "primary",
                    size: "sm",
                    "data-create-memory-toggle": "true",
                    disabled: !currentCwd() || !!dbProblem,
                    onClick: () => setCreateOpen((open) => !open),
                    children: createOpen ? L.cancel : "+ " + L.newMemory,
                  }),
                ],
              }),
              createOpen
                ? jsxs("div", {
                    style: ui.innerCard,
                    "data-create-memory-form": "true",
                    children: [
                      jsx("div", { style: { fontSize: 13, fontWeight: 650 }, children: L.newMemoryTitle }),
                      jsx("div", { style: ui.hint, children: L.newMemoryHint }),
                      jsxs("div", {
                        style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 8 },
                        children: [
                          labeledInput(
                            L.newMemoryType,
                            jsx("select", {
                              className: "tvt-input",
                              value: createType,
                              disabled: createBusy,
                              onChange: (e) => setCreateType(e.target.value),
                              style: ui.input,
                              children: ["preference", "decision", "entity", "experience"].map((kind) =>
                                jsx("option", { value: kind, style: ui.option, children: (L.typeLabels && L.typeLabels[kind]) ? `${L.typeLabels[kind]} (${kind})` : kind }, kind),
                              ),
                            }),
                          ),
                          labeledInput(
                            L.name,
                            jsx("input", {
                              className: "tvt-input",
                              value: createName,
                              maxLength: 160,
                              disabled: createBusy,
                              placeholder: L.newMemoryNamePh,
                              onChange: (e) => setCreateName(e.target.value),
                              style: ui.input,
                            }),
                          ),
                        ],
                      }),
                      labeledInput(
                        L.text,
                        jsx("textarea", {
                          className: "tvt-input",
                          value: createText,
                          maxLength: 2000,
                          rows: 3,
                          disabled: createBusy,
                          placeholder: L.newMemoryTextPh,
                          onChange: (e) => setCreateText(e.target.value),
                          style: { ...ui.input, minHeight: 72, resize: "vertical" },
                        }),
                      ),
                      createType === "entity"
                        ? labeledInput(
                            L.aliases,
                            jsx("input", {
                              className: "tvt-input",
                              value: createAliases,
                              disabled: createBusy,
                              placeholder: L.aliasesPh,
                              onChange: (e) => setCreateAliases(e.target.value),
                              style: ui.input,
                            }),
                          )
                        : null,
                      createType === "decision"
                        ? labeledInput(
                            L.until,
                            jsx("input", {
                              className: "tvt-input",
                              value: createUntil,
                              maxLength: 80,
                              disabled: createBusy,
                              placeholder: L.untilPh,
                              onChange: (e) => setCreateUntil(e.target.value),
                              style: ui.input,
                            }),
                          )
                        : null,
                      jsxs("div", {
                        style: { display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" },
                        children: [
                          jsx(Button, {
                            variant: "outline",
                            size: "sm",
                            disabled: createBusy,
                            onClick: () => setCreateOpen(false),
                            children: L.cancel,
                          }),
                          jsx(Button, {
                            variant: "primary",
                            size: "sm",
                            disabled: createBusy || (!createText.trim() && !(createType === "entity" && createName.trim())),
                            onClick: createNode,
                            children: createBusy ? "…" : L.newMemorySubmit,
                          }),
                        ],
                      }),
                    ],
                  })
                : null,
              jsxs("div", {
                style: { ...ui.toolbar, flexDirection: "column", alignItems: "stretch", gap: 8 },
                children: [
                  // Row one is the thing used on every visit, at full width.
                  jsxs("div", { style: { display: "flex", gap: 8, alignItems: "center" }, children: [
                    jsx("input", {
                      className: "tvt-input",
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
                  jsx("div", {
                    "data-type-filter-pills": "true",
                    style: { display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" },
                    children: ["", "entity", "preference", "decision", "experience"].map((kind) => {
                      const active = type === kind;
                      const label = (L.typeLabels && L.typeLabels[kind || "all"]) || kind || L.all;
                      return jsx(
                        "button",
                        {
                          type: "button",
                          className: "tvt-pill",
                          "aria-pressed": active ? "true" : "false",
                          onClick: () => setType(kind),
                          style: active ? { ...ui.filterPill, ...ui.filterPillActive } : ui.filterPill,
                          children: label,
                        },
                        "pill-" + (kind || "all"),
                      );
                    }),
                  }),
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
                          className: "tvt-node-row",
                          "data-selected": open ? "true" : "false",
                          style: ui.nodeRow,
                          children: [
                            jsxs("button", {
                              type: "button",
                              className: "tvt-node-trigger",
                              "aria-expanded": open,
                              style: {
                                display: "flex",
                                flexWrap: "wrap",
                                alignItems: "center",
                                gap: 6,
                                fontWeight: 600,
                                cursor: "pointer",
                                fontSize: 13,
                                fontFamily: "inherit",
                                textAlign: "left",
                                color: "inherit",
                                background: "transparent",
                                border: 0,
                                padding: 0,
                                overflowWrap: "anywhere",
                              },
                              onClick: () => {
                                setExpanded(open ? null : n.id);
                                // Detail is a small header: one request on expand,
                                // never on list load.
                                if (!open && !detail[n.id]) loadNodeInfo(n.id, "detail");
                              },
                              children: [
                                jsx("span", { style: { fontFamily: ui.mono.fontFamily, fontSize: 12, color: "var(--tvt-muted, inherit)" }, children: "#" + n.id }),
                                jsx("span", { style: typeBadgeStyle(n.type), children: n.type }),
                                n.name ? jsx("span", { style: { fontWeight: 650, color: "var(--tvt-ink, inherit)" }, children: "· " + n.name }) : null,
                                n.until ? jsx("span", { style: statusBadgeStyle("muted"), children: L.until + " " + n.until }) : null,
                                n.stale ? jsx("span", { style: statusBadgeStyle("warn"), children: L.expired }) : null,
                                n.revision === "superseded" ? jsx("span", { style: statusBadgeStyle("muted"), children: L.historySuperseded }) : null,
                                detail[n.id] && detail[n.id].revisionState === "unresolved"
                                  ? jsx("span", { style: statusBadgeStyle("warn"), children: L.historyUnresolved })
                                  : null,
                                n.dirty ? jsx("span", { style: statusBadgeStyle("danger"), children: L.dirty }) : null,
                              ],
                            }),
                            jsx("div", { style: { fontSize: 13, color: "var(--tvt-ink, inherit)", opacity: 0.92, lineHeight: 1.5 }, children: n.text }),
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
                            className: "tvt-card",
                            style: {
                              ...ui.card,
                              flex: "1 1 420px",
                              minWidth: 0,
                              position: "sticky",
                              top: 0,
                              maxHeight: "74vh",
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

