/** p153 — 1.0 manual node creation API, status attention counts, and upgraded UI contracts. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = mkdtempSync(join(tmpdir(), "trivium-p153-"));
process.env.DSH_HOME = join(root, "home");
process.env.DSH_TRIVIUM_SETTINGS = join(root, "settings.json");

const s = await import("../lib/store.js");
const e = await import("../lib/extract.js");
const { registerMemoryApi } = await import("../lib/server.js");
const { acquireWorkspaceLock } = await import("../lib/workspace-lock.js");
const { readChanges } = await import("../lib/change-log.js");
const { writeUiSettings } = await import("../lib/settings.js");

const cwd = join(root, "ws-p153");
writeUiSettings({ embeddingDimensions: 8 });

let server;
try {
  // 1) Backend POST /api/dsh-trivium/nodes + status pending/proposal counts + lock guard.
  const db = await s.openWorkspaceDb(cwd);
  let handler;
  const ctx = {
    effect: (fn) => fn(),
    webServer: { register: (entry) => { handler = entry.handler; return () => {}; } },
  };
  registerMemoryApi(ctx, { liveOptions: () => ({}), status: {} });
  server = createServer((req, res) => {
    handler(req, res).catch((err) => {
      res.statusCode = 500;
      res.end(String(err));
    });
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const reqJson = async (method, path, body) => {
    const resp = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { "content-type": "application/json", origin: baseUrl },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: resp.status, data: await resp.json() };
  };

  // Reject unsupported type, empty text, and secrets.
  const badType = await reqJson("POST", `/api/dsh-trivium/nodes?cwd=${encodeURIComponent(cwd)}`, {
    type: "workspace",
    text: "not allowed",
  });
  assert.equal(badType.status, 400);
  assert.equal(badType.data.code, "INVALID_TYPE");

  const empty = await reqJson("POST", `/api/dsh-trivium/nodes?cwd=${encodeURIComponent(cwd)}`, {
    type: "preference",
    text: "   ",
  });
  assert.equal(empty.status, 400);
  assert.equal(empty.data.code, "EMPTY_TEXT");

  const secret = await reqJson("POST", `/api/dsh-trivium/nodes?cwd=${encodeURIComponent(cwd)}`, {
    type: "preference",
    text: "Use API key sk-1234567890abcdef1234567890abcdef1234567890 in headers.",
  });
  assert.equal(secret.status, 400);
  assert.equal(secret.data.code, "DIRTY");

  // Create preference, entity (with aliases), and decision (with until).
  const pref = await reqJson("POST", `/api/dsh-trivium/nodes?cwd=${encodeURIComponent(cwd)}`, {
    type: "preference",
    name: "包管理器",
    text: "本项目统一使用 pnpm 安装依赖。",
  });
  assert.equal(pref.status, 200);
  assert.equal(pref.data.ok, true);
  assert.ok(Number.isSafeInteger(pref.data.id) && pref.data.id > 0);
  assert.equal(pref.data.payload.source?.kind, "manual");
  assert.equal(pref.data.payload.source?.via, "panel");

  const ent = await reqJson("POST", `/api/dsh-trivium/nodes?cwd=${encodeURIComponent(cwd)}`, {
    type: "entity",
    name: "AuthGateway",
    text: "负责鉴权与令牌签发。",
    aliases: "鉴权网关, auth-gw, AuthGateway",
  });
  assert.equal(ent.status, 200);
  assert.deepEqual(ent.data.payload.aliases, ["鉴权网关", "auth-gw"]);

  const dec = await reqJson("POST", `/api/dsh-trivium/nodes?cwd=${encodeURIComponent(cwd)}`, {
    type: "decision",
    name: "发布窗口",
    text: "本周发布窗口暂定在周四晚。",
    until: "2099-12-31",
  });
  assert.equal(dec.status, 200);
  assert.equal(dec.data.payload.until, "2099-12-31");
  assert.ok(dec.data.payload.untilAt);

  // Change log records manual writes.
  assert.ok(readChanges(cwd).entries.filter((row) => row.reason === "written").length >= 3);

  // Workspace write lock contention returns 409.
  const held = acquireWorkspaceLock(cwd, { owner: "p153-test" });
  assert.equal(held.ok, true);
  try {
    const busy = await reqJson("POST", `/api/dsh-trivium/nodes?cwd=${encodeURIComponent(cwd)}`, {
      type: "preference",
      text: "锁占用期间不可写入。",
    });
    assert.equal(busy.status, 409);
    assert.equal(busy.data.code, "WORKSPACE_WRITE_BUSY");
  } finally {
    held.release();
  }

  // /status reports pendingReviewCount and proposalCount accurately.
  const turns = [{ role: "user", text: "日志保留 30 天。", seq: 1, recorded: true, messageId: "m1" }];
  await e.savePending(cwd, {
    sessionId: "p153-s1",
    turns,
    unverified: [{ type: "decision", name: "日志", text: "日志保留 30 天。", quote: "日志", reason: "source-unverified" }],
    sourceReviewKey: e.sourceReviewKey(turns),
  });
  s.insertNode(db, {
    type: "decision",
    name: "发布窗口改期",
    text: "发布窗口改为周五。",
    review: "supersede-proposed",
    proposedSupersedes: [dec.data.id],
  });
  const st = await reqJson("GET", `/api/dsh-trivium/status?cwd=${encodeURIComponent(cwd)}`);
  assert.equal(st.status, 200);
  assert.equal(st.data.pendingReviewCount, 1);
  assert.equal(st.data.proposalCount, 1);
  console.log("ok POST /api/dsh-trivium/nodes enforces guards/lock and /status reports KPI attention counts");

  // 2) VM UI verification of upgraded 1.0 Memory Library, KPI strip, Ctrl+K trigger, quick-create, neighbor jump, and Chips theming.
  const clientSrc = readFileSync(fileURLToPath(new URL("../lib/client.js", import.meta.url)), "utf8");
  const createRuntime = () => {
    const hooks = [];
    const effects = [];
    const seenDeps = [];
    let cursor = 0;
    return {
      react: {
        useState(init) {
          const i = cursor++;
          if (!(i in hooks)) hooks[i] = typeof init === "function" ? init() : init;
          return [hooks[i], (next) => { hooks[i] = typeof next === "function" ? next(hooks[i]) : next; }];
        },
        useRef(init) {
          const i = cursor++;
          if (!(i in hooks)) hooks[i] = { current: init === undefined ? null : init };
          return hooks[i];
        },
        useMemo(fn) { cursor += 1; return fn(); },
        useCallback(fn, deps) {
          const i = cursor++;
          const prior = hooks[i];
          if (!prior || !Array.isArray(deps) || !Array.isArray(prior.deps) || deps.length !== prior.deps.length || deps.some((v, j) => !Object.is(v, prior.deps[j]))) {
            hooks[i] = { fn, deps };
          }
          return hooks[i].fn;
        },
        useEffect(fn, deps) { effects.push({ index: cursor++, fn, deps }); },
        Fragment: "Fragment",
      },
      begin: () => { cursor = 0; effects.length = 0; },
      pending: () => effects.slice(),
      depsUnchanged(index, deps) {
        const prev = seenDeps[index];
        if (!Array.isArray(deps) || !Array.isArray(prev) || prev.length !== deps.length) return false;
        seenDeps[index] = deps.slice();
        return prev.every((v, j) => Object.is(v, deps[j]));
      },
      markDeps(index, deps) { seenDeps[index] = Array.isArray(deps) ? deps.slice() : null; },
    };
  };
  const element = (type, props, key) => ({ type, props: props || {}, key });
  const walk = (node, out = { nodes: [], text: [] }) => {
    if (node == null || node === false) return out;
    if (typeof node === "string" || typeof node === "number") { out.text.push(String(node)); return out; }
    if (Array.isArray(node)) { for (const child of node) walk(child, out); return out; }
    out.nodes.push(node);
    if (node.props && node.props.children !== undefined) walk(node.props.children, out);
    return out;
  };
  const settle = async () => { for (let i = 0; i < 8; i += 1) await new Promise((r) => setImmediate(r)); };

  const requests = [];
  let createdCount = 0;
  const nodesData = [
    {
      id: 10,
      type: "decision",
      name: "发布窗口",
      text: "周四发布。",
      outgoing: [{ label: "about", to: 11, type: "entity", l0: "AuthGateway" }],
      incoming: [],
    },
    {
      id: 11,
      type: "entity",
      name: "AuthGateway",
      text: "统一鉴权服务。",
      outgoing: [],
      incoming: [{ label: "about", from: 10, type: "decision", l0: "发布窗口" }],
    },
  ];
  const fetchMock = async (url, opts) => {
    const href = String(url);
    requests.push({ href, method: opts?.method || "GET", body: opts?.body ? JSON.parse(opts.body) : null });
    if (href.includes("/api/dsh-trivium/status")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          cwd: "/ws/ui",
          dbPath: "/ws/ui/.dsh/trivium.tdb",
          nodeCount: nodesData.length,
          pendingReviewCount: 2,
          proposalCount: 1,
          workspaces: [{ cwd: "/ws/ui", path: "/ws/ui/.dsh/trivium.tdb", nodeCount: nodesData.length }],
          version: "1.0.0-rc",
          lastInjectTokens: 120,
          mapTokenBudget: 400,
          turnTokenBudget: 300,
          recallMode: "off",
          extractEnabled: true,
          chipsEnabled: true,
          gitSidecarEnabled: false,
          pluginLocale: "zh",
        }),
      };
    }
    if (href.includes("/api/dsh-trivium/nodes") && opts?.method === "POST" && !/\/nodes\/\d+/.test(href)) {
      createdCount += 1;
      const body = JSON.parse(opts.body);
      const id = 20 + createdCount;
      nodesData.unshift({ id, type: body.type, name: body.name || "", text: body.text });
      return { ok: true, status: 200, json: async () => ({ ok: true, id, payload: body, nodeCount: nodesData.length }) };
    }
    if (href.includes("/api/dsh-trivium/nodes") && !/\/nodes\/\d+/.test(href)) {
      return { ok: true, status: 200, json: async () => ({ ok: true, cwd: "/ws/ui", nodeCount: nodesData.length, nodes: nodesData }) };
    }
    if (href.includes("/api/dsh-trivium/chips")) {
      return { ok: true, status: 200, json: async () => ({ ok: true, chips: [{ id: 10, type: "decision", name: "发布窗口", l0: "周四发布。" }] }) };
    }
    if (href.includes("/api/dsh-trivium/pins")) {
      return { ok: true, status: 200, json: async () => ({ ok: true, ids: [10], clipped: false }) };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, files: [], windows: [], proposals: [], entries: [], sessions: [] }) };
  };

  let registration = null;
  const win = {
    __ModuleLoader__: { load(def) { registration = def; } },
    innerWidth: 1440,
    addEventListener() {},
    removeEventListener() {},
    matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }),
  };
  const sandbox = { window: win, fetch: fetchMock, setTimeout, clearTimeout, console, URLSearchParams, document: { getElementById: () => null } };
  vm.createContext(sandbox);
  vm.runInContext(clientSrc, sandbox, { filename: "lib/client.js" });
  const runtime = createRuntime();
  const loaded = registration.factory((spec) => {
    if (spec === "react") return runtime.react;
    if (spec === "react/jsx-runtime") return { jsx: element, jsxs: element, Fragment: "Fragment" };
    if (spec === "@deepseek-ai/dsh-client-ui-primitives") return { Button: (p) => element("button", p) };
    throw new Error("unexpected require: " + spec);
  });
  let settingsComp = null;
  let chipsComp = null;
  loaded.apply({
    workspaces: { list: null },
    sessions: Object.assign((sel) => sel({ byId: { s1: { cwd: "/ws/ui" } } }), { getState: () => ({ byId: { s1: { cwd: "/ws/ui" } } }) }),
    slots: {
      inject: (_k, body) => body(),
      register: (entry, comp) => {
        if (entry === "settings.section" || entry?.id === "trivium-memory" || !settingsComp) settingsComp = comp;
        if (entry?.id === "chips") chipsComp = comp;
        return { dispose() {} };
      },
    },
    on: () => {},
  });
  loaded.__locale.setPluginLocalePref("zh");

  const renderSettings = () => {
    runtime.begin();
    const tree = settingsComp({});
    for (const eff of runtime.pending()) {
      if (runtime.depsUnchanged(eff.index, eff.deps)) continue;
      runtime.markDeps(eff.index, eff.deps);
      eff.fn();
    }
    return tree;
  };
  let tree = renderSettings();
  for (let i = 0; i < 8; i += 1) { await settle(); tree = renderSettings(); }

  const allNodes = walk(tree).nodes;
  assert.equal(tree.props["data-trivium-root"], "true");
  assert.equal(tree.props["data-scheme"], "dark");
  assert.ok(allNodes.some((n) => n.type === "style" && n.props["data-trivium-styles"] === "1"));
  assert.ok(allNodes.some((n) => n.props["data-kpi-strip"] === "true"));
  const attentionBtn = allNodes.find((n) => n.props["data-kpi-attention"] === "true");
  assert.ok(attentionBtn && walk(attentionBtn).text.join(" ").includes("待核对 2"));

  // Click Ctrl+K trigger button opens palette.
  const kbdBtn = allNodes.find((n) => n.props["data-palette-trigger"] === "true");
  assert.ok(kbdBtn);
  kbdBtn.props.onClick();
  tree = renderSettings();
  assert.ok(walk(tree).nodes.some((n) => n.props.role === "dialog" && n.props["aria-label"] === "查找设置或操作"));
  // Close palette by clicking backdrop.
  const paletteBackdrop = walk(tree).nodes.find((n) => n.type === "div" && n.props.style?.zIndex === 60 && typeof n.props.onClick === "function");
  paletteBackdrop.props.onClick({ target: "same", currentTarget: "same" });
  tree = renderSettings();

  // Type filter pills exist and clicking "决策" triggers type=decision query.
  const pillsBar = walk(tree).nodes.find((n) => n.props["data-type-filter-pills"] === "true");
  assert.ok(pillsBar);
  const decisionPill = walk(pillsBar).nodes.find((n) => n.type === "button" && n.props.children === "决策");
  assert.ok(decisionPill);
  decisionPill.props.onClick();
  await settle();
  tree = renderSettings();
  await settle();
  tree = renderSettings();
  assert.ok(requests.some((r) => r.href.includes("/api/dsh-trivium/nodes") && r.href.includes("type=decision")));
  // Reset back to All.
  const allPill = walk(walk(tree).nodes.find((n) => n.props["data-type-filter-pills"] === "true")).nodes.find((n) => n.type === "button" && n.props.children === "全部");
  allPill.props.onClick();
  await settle();
  tree = renderSettings();

  // Expand node #10 and click neighbor #11 to jump!
  const row10Btn = walk(tree).nodes.find((n) => n.type === "button" && walk(n).text.join(" ").startsWith("#10 "));
  assert.ok(row10Btn);
  row10Btn.props.onClick();
  tree = renderSettings();
  const neighborBlock = walk(tree).nodes.find((n) => n.props["data-node-neighbors"] === "true");
  assert.ok(neighborBlock);
  const neighborBtn = walk(neighborBlock).nodes.find((n) => n.type === "button" && String(n.props.children).includes("#11"));
  assert.ok(neighborBtn);
  neighborBtn.props.onClick();
  tree = renderSettings();
  const widePane = walk(tree).nodes.find((n) => n.props["data-detail-pane"] === "wide");
  assert.ok(widePane && walk(widePane).text.join(" ").includes("#11 entity"));

  // Open inline create form, fill, and submit manual memory.
  const createToggle = walk(tree).nodes.find((n) => n.props["data-create-memory-toggle"] === "true");
  assert.ok(createToggle);
  createToggle.props.onClick();
  tree = renderSettings();
  const form = walk(tree).nodes.find((n) => n.props["data-create-memory-form"] === "true");
  assert.ok(form);
  const formTextarea = walk(form).nodes.find((n) => n.type === "textarea");
  formTextarea.props.onChange({ target: { value: "以后发布前先检查 tarball。" } });
  tree = renderSettings();
  const submitBtn = walk(walk(tree).nodes.find((n) => n.props["data-create-memory-form"] === "true")).nodes.find(
    (n) => (n.type === "button" || typeof n.type === "function") && n.props.children === "写入记忆",
  );
  assert.ok(submitBtn && !submitBtn.props.disabled);
  await submitBtn.props.onClick();
  await settle();
  tree = renderSettings();
  assert.ok(requests.some((r) => r.method === "POST" && r.href.includes("/api/dsh-trivium/nodes") && r.body?.text === "以后发布前先检查 tarball。"));

  // Click KPI attention pill jumps straight to Runs tab!
  const attn = walk(tree).nodes.find((n) => n.props["data-kpi-attention"] === "true");
  attn.props.onClick();
  tree = renderSettings();
  const runsTab = walk(tree).nodes.find((n) => n.props.role === "tab" && n.props.children === "运行记录");
  assert.equal(runsTab.props["aria-selected"], "true");

  // Verify ChipsView registers with themeVars and scoped styles.
  assert.ok(chipsComp, "ChipsView should register when status.chipsEnabled is true");
  const chipRuntime = createRuntime();
  const chipLoaded = registration.factory((spec) => {
    if (spec === "react") return chipRuntime.react;
    if (spec === "react/jsx-runtime") return { jsx: element, jsxs: element, Fragment: "Fragment" };
    if (spec === "@deepseek-ai/dsh-client-ui-primitives") return { Button: (p) => element("button", p) };
    throw new Error("unexpected require: " + spec);
  });
  let chipViewComp = null;
  chipLoaded.apply({
    workspaces: { list: null },
    sessions: Object.assign((sel) => sel({ byId: { s1: { cwd: "/ws/ui" } } }), { getState: () => ({ byId: { s1: { cwd: "/ws/ui" } } }) }),
    slots: {
      inject: (_k, body) => body(),
      register: (entry, comp) => { if (entry?.id === "chips") chipViewComp = comp; return { dispose() {} }; },
    },
    on: () => {},
  });
  for (let i = 0; i < 6 && !chipViewComp; i += 1) await settle();
  assert.ok(chipViewComp);
  const useSessionsMock = (sel) => sel({ byId: { s1: { cwd: "/ws/ui" } } });
  const renderChips = () => {
    chipRuntime.begin();
    const t = chipViewComp({ sessionId: "s1", useSessions: useSessionsMock });
    for (const eff of chipRuntime.pending()) {
      if (chipRuntime.depsUnchanged(eff.index, eff.deps)) continue;
      chipRuntime.markDeps(eff.index, eff.deps);
      eff.fn();
    }
    return t;
  };
  let chipTree = renderChips();
  for (let i = 0; i < 6; i += 1) { await settle(); chipTree = renderChips(); }
  assert.equal(chipTree.props["data-chips-view"], "true");
  assert.equal(chipTree.props["data-scheme"], "dark");
  assert.ok(walk(chipTree).nodes.some((n) => n.type === "style" && n.props["data-trivium-styles"] === "1"));
  assert.ok(walk(chipTree).nodes.some((n) => n.props["data-pinned"] === "true"));

  console.log("ok 1.0 upgraded UI renders scoped CSS, KPI strip, Ctrl+K trigger, quick-create, neighbor jump, and themed ChipsView");
} finally {
  if (server) await new Promise((done) => server.close(done));
  s.closeAll();
  rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
