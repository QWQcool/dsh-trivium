    const chipViewUi = {
      root: {
        display: "flex",
        flexDirection: "column",
        height: "100%",
        minHeight: 0,
        gap: 10,
        padding: "12px 14px 16px",
        position: "relative",
        boxSizing: "border-box",
        background: "var(--tvt-bg, transparent)",
        color: "var(--tvt-ink, inherit)",
        borderRadius: "var(--tvt-radius, 10px)",
      },
      chipsHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" },
      chipsToolbar: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" },
      chipsActions: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" },
      chipsTitle: { fontSize: 14, fontWeight: 650, color: "var(--tvt-ink, inherit)" },
      hint: { fontSize: 12, color: "var(--tvt-muted, inherit)", opacity: "var(--tvt-dim, 0.72)" },
      chips: { display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" },
      chip: {
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontSize: 12,
        cursor: "pointer",
        border: "1px solid var(--tvt-line, rgba(127,127,127,0.28))",
        background: "var(--tvt-surface, transparent)",
        color: "var(--tvt-ink, inherit)",
        borderRadius: 999,
        padding: "5px 11px",
        maxWidth: 300,
      },
      search: {
        width: 220,
        boxSizing: "border-box",
        fontSize: 13,
        padding: "6px 10px",
        borderRadius: 8,
        border: "1px solid var(--tvt-line, rgba(127,127,127,0.28))",
        background: "var(--tvt-surface, transparent)",
        color: "var(--tvt-ink, inherit)",
      },
      chipPicked: { borderColor: "var(--tvt-accent, currentColor)", background: "var(--tvt-tint, rgba(127,127,127,0.18))" },
      draftBox: {
        width: "100%",
        minHeight: 96,
        boxSizing: "border-box",
        fontSize: 13,
        padding: "8px 10px",
        borderRadius: 8,
        border: "1px solid var(--tvt-line, rgba(127,127,127,0.28))",
        background: "var(--tvt-surface, transparent)",
        color: "var(--tvt-ink, inherit)",
        resize: "vertical",
        fontFamily: "inherit",
      },
      actionBtn: {
        fontSize: 12.5,
        fontWeight: 550,
        padding: "6px 12px",
        borderRadius: 8,
        border: "1px solid var(--tvt-line, rgba(127,127,127,0.35))",
        background: "var(--tvt-surface, rgba(127,127,127,0.08))",
        color: "var(--tvt-ink, inherit)",
        cursor: "pointer",
        flexShrink: 0,
      },
      dangerBtn: {
        fontSize: 12.5,
        fontWeight: 550,
        padding: "6px 12px",
        borderRadius: 8,
        border: "1px solid var(--tvt-danger-line, rgba(180,60,60,0.45))",
        background: "var(--tvt-danger-bg, transparent)",
        color: "var(--tvt-danger, inherit)",
        cursor: "pointer",
        flexShrink: 0,
      },
      error: {
        fontSize: 12,
        padding: "8px 10px",
        borderRadius: 8,
        border: "1px solid var(--tvt-danger-line, rgba(200,70,70,0.45))",
        background: "var(--tvt-danger-bg, transparent)",
        color: "var(--tvt-danger, inherit)",
      },
    };

    function ChipsView({ sessionId, useSessions }) {
      useT();
      const [scheme, setScheme] = react.useState(detectColorScheme);
      react.useEffect(() => watchColorScheme(setScheme), []);
      const cwd = typeof useSessions === "function"
        ? useSessions((s) => (sessionId == null ? "" : s.byId[sessionId]?.cwd || ""))
        : "";
      const [chips, setChips] = react.useState([]);
      const [pinIds, setPinIds] = react.useState([]);
      const [clipped, setClipped] = react.useState(false);
      const [error, setError] = react.useState("");
      const [busy, setBusy] = react.useState(false);
      const [chipQuery, setChipQuery] = react.useState("");
      const [chipSelect, setChipSelect] = react.useState(false);
      const [pickedIds, setPickedIds] = react.useState([]);
      const [draftOpen, setDraftOpen] = react.useState(false);
      const [draftText, setDraftText] = react.useState("");

      const qs = react.useMemo(() => {
        const params = new URLSearchParams();
        if (cwd) params.set("cwd", cwd);
        if (sessionId) params.set("sessionId", String(sessionId));
        const s = params.toString();
        return s ? "?" + s : "";
      }, [cwd, sessionId]);

      const load = react.useCallback(async () => {
        if (!sessionId) return;
        try {
          const chipResp = await api("/api/dsh-trivium/chips" + qs);
          setChips(chipResp.chips || []);
          const pinResp = await api("/api/dsh-trivium/pins" + qs);
          setPinIds(pinResp.ids || []);
          setClipped(!!pinResp.clipped);
          setError("");
        } catch (err) {
          setError(String(err.message || err));
        }
      }, [qs, sessionId]);

      react.useEffect(() => {
        load();
      }, [load]);

      react.useEffect(() => subscribeChipView(() => load()), [load]);

      const qsPins = cwd ? "?cwd=" + encodeURIComponent(cwd) : "";

      const applyChipPayload = (payload) => {
        if (Array.isArray(payload.chips)) setChips(payload.chips);
        if (Array.isArray(payload.pinIds)) setPinIds(payload.pinIds);
        if (payload.clipped != null) setClipped(!!payload.clipped);
      };

      const togglePin = async (id, on) => {
        const next = on ? pinIds.concat(id).filter((x, i, a) => a.indexOf(x) === i) : pinIds.filter((x) => x !== id);
        try {
          const pin = await api("/api/dsh-trivium/pins" + qsPins, {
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

      const togglePicked = (id) => {
        setPickedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.concat(id)));
      };

      const runChipBatch = async (action) => {
        if (!pickedIds.length || busy) return;
        if (action === "delete" && typeof window !== "undefined" && typeof window.confirm === "function") {
          if (!window.confirm(t("deleteConfirm", { n: pickedIds.length }))) return;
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

      return jsxs("div", {
        "data-chips-view": "true",
        "data-scheme": scheme,
        style: { ...chipViewUi.root, ...themeVars(scheme) },
        children: [
          jsx("style", { "data-trivium-styles": "1", children: TRIVIUM_STYLES }),
          jsxs("div", {
            style: chipViewUi.chipsHead,
            children: [
              jsx("div", { style: chipViewUi.chipsTitle, children: t("chips") }),
              jsx("span", {
                style: ui.kpiChip,
                children: t("chipsHint", { n: chips.length, pins: pinIds.length }),
              }),
            ],
          }),
          jsxs("div", {
            style: { display: "flex", flexDirection: "column", gap: 8 },
            children: [
              jsxs("div", {
                style: chipViewUi.chipsToolbar,
                children: [
                  jsx("input", {
                    className: "tvt-input",
                    type: "search",
                    placeholder: t("searchChips"),
                    value: chipQuery,
                    onChange: (e) => setChipQuery(e.target.value),
                    style: chipViewUi.search,
                  }),
                  jsxs("div", {
                    style: chipViewUi.chipsActions,
                    children: [
                      jsx("button", {
                        type: "button",
                        style: chipViewUi.actionBtn,
                        onClick: () => {
                          setDraftOpen((v) => !v);
                          setChipSelect(false);
                          setPickedIds([]);
                        },
                        children: draftOpen ? t("cancelAdd") : t("addChip"),
                      }),
                      jsx("button", {
                        type: "button",
                        style: chipViewUi.actionBtn,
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
                            style: chipViewUi.actionBtn,
                            disabled: !pickedIds.length || busy,
                            onClick: () => runChipBatch("archive"),
                            children: t("archive") + (pickedIds.length ? " " + pickedIds.length : ""),
                          })
                        : null,
                      chipSelect
                        ? jsx("button", {
                            type: "button",
                            style: chipViewUi.dangerBtn,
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
                style: chipViewUi.hint,
                children: chipSelect ? t("chipSelectHint") : clipped ? t("chipClipped") : t("chipPinHint"),
              }),
              draftOpen
                ? jsxs("div", {
                    style: { display: "flex", flexDirection: "column", gap: 6 },
                    children: [
                      jsx("textarea", {
                        value: draftText,
                        onChange: (e) => setDraftText(e.target.value),
                        placeholder: t("chipDraftPh"),
                        style: chipViewUi.draftBox,
                      }),
                      jsx("button", {
                        type: "button",
                        style: { ...chipViewUi.actionBtn, alignSelf: "flex-start" },
                        disabled: busy || !draftText.trim(),
                        onClick: submitChipDraft,
                        children: t("writePin"),
                      }),
                    ],
                  })
                : null,
              visibleChips.length
                ? jsx("div", {
                    style: chipViewUi.chips,
                    children: visibleChips.map((c) => {
                      const picked = pickedIds.includes(c.id);
                      const pinned = pinSet.has(c.id);
                      return jsxs(
                        chipSelect ? "button" : "label",
                        {
                          className: "tvt-chip-item",
                          "data-pinned": pinned ? "true" : "false",
                          type: chipSelect ? "button" : undefined,
                          style: {
                            ...chipViewUi.chip,
                            ...(chipSelect && picked ? chipViewUi.chipPicked : {}),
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
                                  checked: pinned,
                                  onChange: (e) => togglePin(c.id, e.target.checked),
                                }),
                            c.type ? jsx("span", { style: typeBadgeStyle(c.type), children: c.type }) : null,
                            jsx("span", {
                              style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
                              children: c.l0 || c.name || "#" + c.id,
                            }),
                          ],
                        },
                        String(c.id),
                      );
                    }),
                  })
                : jsx("div", {
                    style: chipViewUi.hint,
                    children: chips.length ? t("noChipMatch") : t("noChips"),
                  }),
            ],
          }),
          error ? jsx("div", { style: chipViewUi.error, children: error }) : null,
        ],
      });
    }

