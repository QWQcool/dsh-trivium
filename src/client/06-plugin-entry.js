    function registerChipView(ctx) {
      return ctx.slots.inject(
        "conversation.view",
        () =>
          ctx.slots.register(
            {
              name: "conversation.view",
              id: "chips",
              order: 20,
              label: () => t("chipTab"),
              inject: () => ({}),
            },
            ChipsView,
          ),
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
