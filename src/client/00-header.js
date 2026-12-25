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

