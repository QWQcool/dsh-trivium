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
        bg: "#f4f7f9",
        surface: "#ffffff",
        subtle: "#f7fafc",
        ink: "#182630",
        muted: "#5a6c78",
        line: "#dce4ea",
        lineStrong: "#c1cfd9",
        accent: "#1b7368",
        accentHover: "#155d54",
        tint: "#e6f4f0",
        blue: "#2e6299",
        blueBg: "#eaf2fb",
        purple: "#68489c",
        purpleBg: "#f2ecfb",
        amber: "#945b10",
        amberBg: "#fef5e7",
        teal: "#1b7368",
        tealBg: "#e6f4f0",
        warn: "#8a5612",
        warnBg: "#fdf4e3",
        warnLine: "#e7c98f",
        danger: "#b43232",
        dangerBg: "#fdf0f0",
        dangerLine: "#eabdbd",
        ok: "#1b7a4b",
        okBg: "#eaf7f0",
        shadow: "0 1px 2px rgba(15, 29, 40, 0.05), 0 4px 14px rgba(15, 29, 40, 0.04)",
        dialogShadow: "0 20px 56px rgba(15, 29, 40, 0.22), 0 4px 12px rgba(15, 29, 40, 0.08)",
        overlay: "rgba(14, 24, 33, 0.44)",
      },
      dark: {
        bg: "#131b22",
        surface: "#1b2630",
        subtle: "#212f3b",
        ink: "#e6eef3",
        muted: "#9ab0be",
        line: "#2e3f4d",
        lineStrong: "#455c6e",
        accent: "#6fd3bd",
        accentHover: "#8be0cd",
        tint: "#1b3835",
        blue: "#8fc0f2",
        blueBg: "#1c3147",
        purple: "#c3a6f5",
        purpleBg: "#2c2342",
        amber: "#f2c272",
        amberBg: "#3b2f1c",
        teal: "#6fd3bd",
        tealBg: "#1b3835",
        warn: "#f2c679",
        warnBg: "#382d1b",
        warnLine: "#695027",
        danger: "#f49797",
        dangerBg: "#3d2124",
        dangerLine: "#75383c",
        ok: "#6cd49c",
        okBg: "#1a3629",
        shadow: "0 1px 2px rgba(0, 0, 0, 0.28), 0 6px 18px rgba(0, 0, 0, 0.2)",
        dialogShadow: "0 24px 64px rgba(0, 0, 0, 0.54), 0 4px 16px rgba(0, 0, 0, 0.28)",
        overlay: "rgba(5, 10, 15, 0.62)",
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
        "--tvt-line-strong": t.lineStrong,
        "--tvt-accent": t.accent,
        "--tvt-accent-hover": t.accentHover,
        "--tvt-tint": t.tint,
        "--tvt-blue": t.blue,
        "--tvt-blue-bg": t.blueBg,
        "--tvt-purple": t.purple,
        "--tvt-purple-bg": t.purpleBg,
        "--tvt-amber": t.amber,
        "--tvt-amber-bg": t.amberBg,
        "--tvt-teal": t.teal,
        "--tvt-teal-bg": t.tealBg,
        "--tvt-warn": t.warn,
        "--tvt-warn-bg": t.warnBg,
        "--tvt-warn-line": t.warnLine,
        "--tvt-danger": t.danger,
        "--tvt-danger-bg": t.dangerBg,
        "--tvt-danger-line": t.dangerLine,
        "--tvt-ok": t.ok,
        "--tvt-ok-bg": t.okBg,
        "--tvt-shadow": t.shadow,
        "--tvt-dialog-shadow": t.dialogShadow,
        "--tvt-overlay": t.overlay,
        "--tvt-radius": "12px",
        // 1 while the tokens are present; the old opacity stays the fallback so
        // the same style still reads correctly outside the card.
        "--tvt-dim": "1",
      };
    }

    const TRIVIUM_STYLES = `
      [data-trivium-root] .tvt-card {
        box-shadow: var(--tvt-shadow, none);
        transition: border-color 140ms ease, box-shadow 140ms ease;
      }
      [data-trivium-root] .tvt-tab {
        transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
      }
      [data-trivium-root] .tvt-tab:hover:not([aria-selected="true"]) {
        border-color: var(--tvt-line-strong, currentColor);
        color: var(--tvt-ink, inherit);
        background: var(--tvt-subtle, rgba(127,127,127,0.08));
      }
      [data-trivium-root] .tvt-tab:focus-visible,
      [data-trivium-root] .tvt-pill:focus-visible,
      [data-trivium-root] .tvt-kbd-btn:focus-visible,
      [data-trivium-root] .tvt-neighbor-btn:focus-visible,
      [data-trivium-root] .tvt-node-trigger:focus-visible,
      [data-chips-view] .tvt-chip-item:focus-within {
        outline: 2px solid var(--tvt-accent, currentColor);
        outline-offset: 2px;
      }
      [data-trivium-root] .tvt-pill {
        transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
      }
      [data-trivium-root] .tvt-pill:hover {
        border-color: var(--tvt-line-strong, currentColor);
        color: var(--tvt-ink, inherit);
      }
      [data-trivium-root] .tvt-node-row {
        transition: border-color 140ms ease, background-color 140ms ease, box-shadow 140ms ease;
      }
      [data-trivium-root] .tvt-node-row:hover {
        border-color: var(--tvt-line-strong, rgba(127,127,127,0.5));
        background: var(--tvt-subtle, rgba(127,127,127,0.04));
      }
      [data-trivium-root] .tvt-node-row[data-selected="true"] {
        border-color: var(--tvt-accent, currentColor);
        background: var(--tvt-tint, rgba(127,127,127,0.1));
        box-shadow: inset 3px 0 0 var(--tvt-accent, currentColor);
      }
      [data-trivium-root] .tvt-input:focus,
      [data-chips-view] .tvt-input:focus {
        outline: none;
        border-color: var(--tvt-accent, currentColor);
        box-shadow: 0 0 0 2px var(--tvt-tint, rgba(127,127,127,0.18));
      }
      [data-trivium-root] .tvt-kbd-btn {
        transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
      }
      [data-trivium-root] .tvt-kbd-btn:hover {
        border-color: var(--tvt-accent, currentColor);
        color: var(--tvt-ink, inherit);
        background: var(--tvt-tint, rgba(127,127,127,0.1));
      }
      [data-trivium-root] .tvt-neighbor-btn {
        transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;
      }
      [data-trivium-root] .tvt-neighbor-btn:hover {
        border-color: var(--tvt-accent, currentColor);
        background: var(--tvt-tint, rgba(127,127,127,0.12));
        color: var(--tvt-accent, inherit);
      }
      [data-trivium-root] .tvt-attention-btn {
        transition: filter 120ms ease, transform 120ms ease;
      }
      [data-trivium-root] .tvt-attention-btn:hover {
        filter: brightness(0.96);
      }
      [data-trivium-root] .tvt-details > summary {
        list-style: none;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      [data-trivium-root] .tvt-details > summary::-webkit-details-marker { display: none; }
      [data-trivium-root] .tvt-details > summary::after {
        content: "▸";
        font-size: 12px;
        color: var(--tvt-muted, inherit);
        transition: transform 140ms ease;
      }
      [data-trivium-root] .tvt-details[open] > summary::after {
        transform: rotate(90deg);
      }
      [data-chips-view] .tvt-chip-item {
        transition: border-color 140ms ease, background-color 140ms ease, color 140ms ease;
      }
      [data-chips-view] .tvt-chip-item:hover {
        border-color: var(--tvt-line-strong, currentColor);
      }
      [data-chips-view] .tvt-chip-item[data-pinned="true"] {
        border-color: var(--tvt-accent, currentColor);
        background: var(--tvt-tint, rgba(127,127,127,0.14));
      }
    `;

    function typeBadgeStyle(nodeType) {
      const map = {
        entity: { color: "var(--tvt-blue, inherit)", background: "var(--tvt-blue-bg, transparent)", borderColor: "transparent" },
        preference: { color: "var(--tvt-purple, inherit)", background: "var(--tvt-purple-bg, transparent)", borderColor: "transparent" },
        decision: { color: "var(--tvt-amber, inherit)", background: "var(--tvt-amber-bg, transparent)", borderColor: "transparent" },
        experience: { color: "var(--tvt-teal, inherit)", background: "var(--tvt-teal-bg, transparent)", borderColor: "transparent" },
        workspace: { color: "var(--tvt-muted, inherit)", background: "var(--tvt-subtle, transparent)", borderColor: "var(--tvt-line, rgba(127,127,127,0.3))" },
      };
      return {
        display: "inline-flex",
        alignItems: "center",
        fontSize: 11,
        fontWeight: 600,
        lineHeight: "18px",
        padding: "0 8px",
        borderRadius: 999,
        border: "1px solid transparent",
        whiteSpace: "nowrap",
        ...(map[nodeType] || map.workspace),
      };
    }

    function statusBadgeStyle(kind) {
      const map = {
        warn: { color: "var(--tvt-warn, inherit)", background: "var(--tvt-warn-bg, transparent)", borderColor: "var(--tvt-warn-line, transparent)" },
        danger: { color: "var(--tvt-danger, inherit)", background: "var(--tvt-danger-bg, transparent)", borderColor: "var(--tvt-danger-line, transparent)" },
        ok: { color: "var(--tvt-ok, inherit)", background: "var(--tvt-ok-bg, transparent)", borderColor: "transparent" },
        muted: { color: "var(--tvt-muted, inherit)", background: "var(--tvt-subtle, transparent)", borderColor: "var(--tvt-line, rgba(127,127,127,0.3))" },
      };
      return {
        display: "inline-flex",
        alignItems: "center",
        fontSize: 11,
        fontWeight: 550,
        lineHeight: "18px",
        padding: "0 7px",
        borderRadius: 999,
        border: "1px solid transparent",
        whiteSpace: "nowrap",
        ...(map[kind] || map.muted),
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
        padding: "16px 18px 22px",
        // Wide enough for the list + detail split at 1280; the host modal keeps
        // its own nav column, so the width still has to be fluid below that.
        maxWidth: 1200,
        width: "100%",
        minWidth: 0,
        boxSizing: "border-box",
        background: "var(--tvt-bg, transparent)",
        color: "var(--tvt-ink, inherit)",
        borderRadius: "var(--tvt-radius, 0px)",
        fontSize: 14,
        lineHeight: 1.6,
      },
      header: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" },
      title: { margin: 0, fontSize: 20, lineHeight: "30px", fontWeight: 700, letterSpacing: "-0.015em", color: "var(--tvt-ink, inherit)" },
      actions: { display: "flex", alignItems: "center", gap: 8, flexShrink: 0 },
      kbdBtn: {
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "4px 10px",
        fontSize: 12,
        fontFamily: "inherit",
        borderRadius: 8,
        border: "1px solid var(--tvt-line, rgba(127,127,127,0.32))",
        background: "var(--tvt-surface, transparent)",
        color: "var(--tvt-muted, inherit)",
        cursor: "pointer",
      },
      kbd: {
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
        fontSize: 11,
        padding: "0 5px",
        borderRadius: 5,
        border: "1px solid var(--tvt-line, rgba(127,127,127,0.3))",
        background: "var(--tvt-subtle, transparent)",
        color: "var(--tvt-ink, inherit)",
      },
      sub: { margin: 0, fontSize: 13, color: "var(--tvt-muted, inherit)", opacity: "var(--tvt-dim, 0.72)", lineHeight: 1.55 },
      meta: {
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 8,
        fontSize: 12,
        color: "var(--tvt-muted, inherit)",
      },
      kpiChip: {
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "4px 10px",
        borderRadius: 999,
        border: "1px solid var(--tvt-line, rgba(127,127,127,0.28))",
        background: "var(--tvt-surface, transparent)",
        color: "var(--tvt-ink, inherit)",
        fontSize: 12,
        lineHeight: "18px",
      },
      kpiDot: {
        width: 7,
        height: 7,
        borderRadius: 999,
        flexShrink: 0,
      },
      card: {
        border: "1px solid var(--tvt-line, rgba(127,127,127,0.28))",
        background: "var(--tvt-surface, transparent)",
        borderRadius: "var(--tvt-radius, 12px)",
        boxShadow: "var(--tvt-shadow, none)",
        padding: "16px 18px",
        display: "flex",
        flexDirection: "column",
        gap: 10,
        minWidth: 0,
      },
      innerCard: {
        border: "1px solid var(--tvt-line, rgba(127,127,127,0.26))",
        background: "var(--tvt-subtle, transparent)",
        borderRadius: 10,
        padding: "10px 12px",
        display: "flex",
        flexDirection: "column",
        gap: 8,
        minWidth: 0,
      },
      cardTitle: { fontSize: 14, fontWeight: 650, letterSpacing: "-0.005em", color: "var(--tvt-ink, inherit)" },
      hint: { fontSize: 12, color: "var(--tvt-muted, inherit)", opacity: "var(--tvt-dim, 0.68)", lineHeight: 1.5 },
      switch: { display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontWeight: 600, fontSize: 13 },
      radio: { display: "flex", alignItems: "flex-start", gap: 8, cursor: "pointer", margin: 0 },
      field: { display: "flex", flexDirection: "column", gap: 4 },
      fieldLabel: { fontSize: 12, fontWeight: 550, color: "var(--tvt-muted, inherit)", opacity: "var(--tvt-dim, 0.8)" },
      input: {
        width: "100%",
        boxSizing: "border-box",
        minHeight: 34,
        padding: "6px 10px",
        border: "1px solid var(--tvt-line, rgba(127,127,127,0.35))",
        borderRadius: 8,
        background: "var(--tvt-surface, transparent)",
        color: "var(--tvt-ink, inherit)",
        fontSize: 13,
        fontFamily: "inherit",
      },
      // Native popup menus may use a different surface than the host's dark
      // page. Keep the host foreground/background pair together, with system
      // colors as a matched fallback when a host lacks these theme variables.
      option: { color: "var(--dsw-alias-label-primary, CanvasText)", backgroundColor: "var(--dsw-alias-bg-base, Canvas)" },
      toolbar: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 },
      error: {
        color: "var(--tvt-danger, #c44)",
        background: "var(--tvt-danger-bg, rgba(180,50,50,0.08))",
        border: "1px solid var(--tvt-danger-line, rgba(180,50,50,0.3))",
        borderLeftWidth: 3,
        borderLeftColor: "var(--tvt-danger, #c44)",
        borderRadius: 10,
        padding: "10px 12px",
        fontSize: 13,
        lineHeight: 1.5,
      },
      saved: {
        fontSize: 12,
        color: "var(--tvt-ok, inherit)",
        background: "var(--tvt-ok-bg, transparent)",
        padding: "4px 10px",
        borderRadius: 8,
        display: "inline-block",
      },
      /*
       * Segmented pill navigation scoped by theme variables with clean fallbacks.
       */
      tabRow: {
        display: "flex",
        flexWrap: "wrap",
        gap: 6,
        alignItems: "center",
        padding: 4,
        borderRadius: 12,
        border: "1px solid var(--tvt-line, rgba(127,127,127,0.28))",
        background: "var(--tvt-surface, transparent)",
      },
      tab: {
        appearance: "none",
        border: "1px solid transparent",
        background: "transparent",
        color: "var(--tvt-muted, inherit)",
        borderRadius: 8,
        padding: "5px 14px",
        fontSize: 13,
        fontWeight: 550,
        lineHeight: "20px",
        cursor: "pointer",
      },
      tabActive: {
        borderColor: "var(--tvt-accent, currentColor)",
        color: "var(--tvt-accent, inherit)",
        fontWeight: 650,
        background: "var(--tvt-tint, rgba(127,127,127,0.16))",
      },
      filterPill: {
        appearance: "none",
        border: "1px solid var(--tvt-line, rgba(127,127,127,0.28))",
        background: "var(--tvt-surface, transparent)",
        color: "var(--tvt-muted, inherit)",
        borderRadius: 999,
        padding: "3px 11px",
        fontSize: 12,
        fontWeight: 550,
        lineHeight: "18px",
        cursor: "pointer",
      },
      filterPillActive: {
        borderColor: "var(--tvt-accent, currentColor)",
        background: "var(--tvt-tint, rgba(127,127,127,0.16))",
        color: "var(--tvt-accent, inherit)",
        fontWeight: 650,
      },
      nodeRow: {
        border: "1px solid var(--tvt-line, rgba(127,127,127,0.28))",
        borderRadius: 10,
        padding: "11px 13px",
        display: "flex",
        flexDirection: "column",
        gap: 7,
        minWidth: 0,
        overflowWrap: "anywhere",
        background: "var(--tvt-surface, transparent)",
      },
      bar: { height: 6, borderRadius: 999, background: "var(--tvt-line, rgba(127,127,127,0.22))", overflow: "hidden" },
      barFill: { height: "100%", borderRadius: 999, background: "var(--tvt-accent, currentColor)", transition: "width 180ms ease" },
      tag: {
        fontSize: 11,
        padding: "1px 8px",
        borderRadius: 999,
        border: "1px solid var(--tvt-line, rgba(127,127,127,0.3))",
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
      muted: { fontSize: 12, color: "var(--tvt-muted, inherit)", opacity: "var(--tvt-dim, 0.72)", lineHeight: 1.45 },
      focusable: { outlineOffset: 2 },
      // Workspace strip: the one control that must stay visible above the
      // daily list, because every request is scoped to it.
      wsbar: {
        display: "flex",
        alignItems: "center",
        gap: 10,
        flexWrap: "wrap",
        fontSize: 12,
        padding: "8px 12px",
        border: "1px solid var(--tvt-line, rgba(127,127,127,0.28))",
        background: "var(--tvt-surface, transparent)",
        borderRadius: 10,
      },
      wsLabel: { fontWeight: 600, color: "var(--tvt-muted, inherit)", whiteSpace: "nowrap" },
      wsPath: {
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
        fontSize: 11,
        color: "var(--tvt-muted, inherit)",
        opacity: 0.78,
        wordBreak: "break-all",
      },
      switchPrompt: {
        border: "1px solid var(--tvt-warn-line, rgba(180,140,20,0.55))",
        borderLeftWidth: 3,
        borderLeftColor: "var(--tvt-warn, #8a5612)",
        background: "var(--tvt-warn-bg, rgba(180,140,20,0.08))",
        color: "var(--tvt-ink, inherit)",
        borderRadius: 10,
        padding: "10px 12px",
        fontSize: 12.5,
        lineHeight: 1.45,
      },
      dialogBackdrop: {
        position: "fixed",
        inset: 0,
        background: "var(--tvt-overlay, rgba(10, 20, 28, 0.45))",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      },
      dialogSurface: {
        background: "var(--tvt-surface, Canvas)",
        color: "var(--tvt-ink, CanvasText)",
        border: "1px solid var(--tvt-line, rgba(127,127,127,0.35))",
        borderRadius: "var(--tvt-radius, 12px)",
        boxShadow: "var(--tvt-dialog-shadow, 0 20px 60px rgba(0,0,0,0.25))",
        padding: 18,
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      },
      receiptRow: {
        display: "flex",
        alignItems: "flex-start",
        gap: 8,
        border: "1px solid var(--tvt-line, rgba(127,127,127,0.28))",
        background: "var(--tvt-surface, transparent)",
        borderRadius: 10,
        padding: "8px 11px",
        fontSize: 12.5,
      },
      receiptStates: {
        pending: { borderStyle: "dashed", borderColor: "var(--tvt-line-strong, rgba(127,127,127,0.4))" },
        saved: { borderColor: "var(--tvt-ok, rgba(27,122,75,0.4))", background: "var(--tvt-ok-bg, transparent)" },
        rejected: { borderColor: "var(--tvt-danger-line, rgba(180,50,50,0.45))", background: "var(--tvt-danger-bg, transparent)" },
        waiting: { borderStyle: "dotted", borderColor: "var(--tvt-warn-line, rgba(180,140,20,0.5))", background: "var(--tvt-warn-bg, transparent)" },
        partial: { borderStyle: "dashed", borderColor: "var(--tvt-warn-line, rgba(180,140,20,0.55))", background: "var(--tvt-warn-bg, transparent)" },
        failed: { borderColor: "var(--tvt-danger-line, rgba(180,50,50,0.5))", background: "var(--tvt-danger-bg, transparent)" },
      },
      receiptClose: {
        appearance: "none",
        border: 0,
        background: "transparent",
        color: "inherit",
        cursor: "pointer",
        fontSize: 14,
        lineHeight: "16px",
        opacity: 0.65,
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

