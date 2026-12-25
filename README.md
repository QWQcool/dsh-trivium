# dsh-trivium — In-process graph memory for DeepSeek Harness

<p align="center">
  <img width="820" alt="dsh-trivium cover" src="docs/cover.png">
</p>

In-process graph memory for DeepSeek Harness, powered by **TriviumDB**. One `.dsh/trivium.tdb` per workspace — no extra server, quiet by default, fully human-editable.

> **Quick install (new workspaces)**: `dsh plugin --profile web add dsh-trivium@1.0.0 --ignore-scripts` → restart **dsh web** → open a workspace (**Settings → Trivium memory** is ready; the title-bar **Chips** whitelist stays off until enabled).
>
> **Upgrading an existing library?** Stop all hosts, retain the complete `.dsh` directory and settings, and follow the upgrade guide. [1.0.0 with TDB 0.9.5](docs/tdb-0.9.5-upgrade.en.md) · [0.9.7 with TDB 0.9.4](https://github.com/QWQcool/dsh-trivium/blob/main/docs/release-tdb-0.9.4-candidate.en.md)

[**English**](README.md) | [中文版](README.zh-CN.md)

The published npm package is **1.0.0**. It stays on stable `triviumdb@0.9.5` (format 15), ships a redesigned 1.0 panel UI with inline **+ New memory**, batch pending review, Git JSONL conflict preview/adopt, stratified `ctx_find(resume: true)` review output, the zero-DSH-dependency `dsh-trivium/read` public read export, and a focused 1.0 surface (3 core CLIs, 2-way recall mode, lightweight Chips whitelist). [Release notes, upgrade and rollback](docs/release-1.0.0.en.md)

---

## Why dsh-trivium

Trivium is a **graph memory kernel**, not a journal, calendar, or chat companion. It stores structured **nodes and edges**, injects as little as possible by default, and gives humans explicit control over corrections, revisions, and conflicts.

- **Quiet by default, four tools only** — A new session injects one compact opening short map (≤400 estimated tokens) on the first eligible human step. The model expands details on demand through `ctx_find`, `ctx_read`, `ctx_remember`, and `ctx_link`. No fifth tool, no extra background daemon, no extra title-bar nav until you turn **Chips** on.
- **Redesigned 1.0 panel** — Scoped light/dark design system, live header KPI status strip (library health dot, node count, map budget gauge, recall mode pill, clickable pending/proposal alert), visible **Ctrl/Cmd+K** quick-jump trigger, inline **+ New memory**, type filter pills, color-coded badges, and clickable neighbor graph jumps.
- **Human-verifiable reliability** — Source-verified extraction with batch pending review, linear decision revision chains (`supersedes`) protected by ETags and per-workspace locks, document evidence citations with per-item resolution, and write-hygiene guards against malformed text and rule-detectable credentials.
- **Team-friendly & scriptable** — Optional `.dsh/trivium.jsonl` Git sidecar with dual-change conflict diff preview and explicit keep/adopt recovery, live read-only TQL + isolated snapshots, 3 focused maintenance CLIs, and the stable `dsh-trivium/read` subpath export.

---

## Installation

Install [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) and initialize your profile. Node must satisfy `^22.19.0 || >=24`. `dsh-trivium@1.0.0` pins stable `triviumdb@0.9.5`. [Host validation & docs index](docs/README.md)

```sh
dsh plugin --profile web add dsh-trivium@1.0.0 --ignore-scripts
```

Restart **dsh web**. Memory lives inside each workspace:

```text
<workspace>/.dsh/trivium.tdb      # local binary store (gitignore this)
<workspace>/.dsh/trivium.jsonl    # optional Git exchange snapshot (business facts only)
```

Commit `trivium.jsonl` if you use Git sidecar sync; ignore the binary store and local runtime files:

```gitignore
.dsh/trivium.tdb
.dsh/trivium.tdb*
.dsh/trivium-kernel
.dsh/trivium-pending.json
.dsh/trivium-pending-reviews.json
.dsh/trivium-handoff.json
.dsh/trivium.task-checkpoints.json
.dsh-trivium-upgrade/
.dsh/trivium-changes.jsonl*
```

> If you launch DSH with [Dsh_BatStart](https://github.com/QWQcool/Dsh_BatStart), the plugin is installed automatically.

### AI-era quick install

Copy this to your assistant:

```text
On DeepSeek Harness, run: dsh plugin --profile web add dsh-trivium@1.0.0 --ignore-scripts
Then restart dsh web. Settings will show "Trivium memory". The title-bar tab is
"Chips" and is off by default; turn it on under Settings → Trivium memory → Settings
(Chips / memory whitelist). Toggles save immediately; no second restart needed.
```

### Local source checkout

```sh
npm ci
npm run build:client   # rebuilds lib/client.js from src/client/*.js
node scripts/link-dsh.mjs
npm test               # runs all 132 offline regression cases in isolated subprocesses
```

`npm test` requires no DSH host and never touches your real `~/.dsh/trivium.json`. Filter by substring or topic: `npm test -- p153` or `npm test -- retrieval`. See [DEVELOPMENT.md](docs/DEVELOPMENT.md).

---

## Updating & Rollback

`1.0.0` and `0.9.8` both use **TriviumDB 0.9.5 (format 15)**. Upgrading from `0.9.8` requires no database format migration (take a backup and replace in place). Upgrading from `0.9.7` (TDB 0.9.4) or older formats should follow [TDB 0.9.5 upgrade and rollback](docs/tdb-0.9.5-upgrade.en.md).

1. Stop every host using the workspace, including the Desktop tray process and any workers. Save the complete `.dsh` directory, any `.dsh-trivium-upgrade` directory, and the active settings file together.
2. When upgrading from `0.9.7` or earlier, run the `1.0.0` upgrade CLI with the host's settings:
   ```sh
   npm exec --yes --package=dsh-trivium@1.0.0 -- dsh-trivium-upgrade status "D:/projects/Atlas"
   npm exec --yes --package=dsh-trivium@1.0.0 -- dsh-trivium-upgrade check "D:/projects/Atlas"
   ```
   Run `prepare` when requested for format 15, or follow [legacy migration](docs/kernel-upgrade.md#english) for older formats.
3. Replace the plugin directly in the original profile (**skip uninstall**, because legacy `0.8.9` uninstall hooks may remove memory):
   - **Web**: `dsh plugin --profile web add dsh-trivium@1.0.0 --ignore-scripts`
   - **Desktop**: update to `1.0.0` in **Plugins**, or with Desktop fully closed run `pnpm add dsh-trivium@1.0.0 --save-exact --ignore-scripts` using the bundled pnpm inside `~/.dsh/profiles/desktop`.
4. Restart the host and verify the installed version and existing workspace nodes.

**Legacy setting compatibility in 1.0.0**:
- Historical `episode` nodes left in older `.tdb` stores remain intact and safely excluded from default `ctx_find`, opening maps, Chips, and Git JSONL sidecars.
- Legacy `recallMode: "anchor"` / `anchorRecall: true` degrades cleanly to `off`; legacy `identityMerge` and `sessionLayerEnabled` flags are ignored.

### Uninstall

> **0.9.2+ retains all memory on uninstall.** If you are still on `0.8.9`, upgrade in place first before uninstalling.

```sh
dsh plugin --profile web remove dsh-trivium
```

Restart **dsh web**. Uninstall keeps your settings file and workspace `.dsh/trivium.*` data so reinstalling resumes cleanly; delete specific files manually if you want a full wipe. To disable without uninstalling, add to `cordis.patch.yml`:

```yaml
- id: dsh-trivium
  disabled: true
```

---

## Permissions & Data

The plugin runs inside the DSH process and opens no standalone port or service.

| Surface / File | Access | Notes |
|---|---|---|
| `<workspace>/.dsh/trivium.tdb*` | read/write | TriviumDB binary file group (single-writer per workspace). |
| `<workspace>/.dsh/trivium.jsonl` | read/write (opt-in) | Git exchange sidecar (off by default). Business nodes & edges only; no embeddings, episodes, or local sources. |
| Active settings file | read/write | `DSH_TRIVIUM_SETTINGS`, else `$DSH_HOME/trivium.json`, else `~/.dsh/trivium.json`. Stores toggles, chip pins, and optional embedding API key. |
| `<settingsDir>/trivium-hosts/` | read/write | Loopback host discovery descriptors (kept outside `<workspace>/.dsh/` to preserve upgrade fingerprints). |
| `.dsh/trivium-pending*.json`, `trivium-changes.jsonl`, `trivium.task-checkpoints.json`, `trivium-handoff.json` | read/write | Deferred extraction windows, pending review receipts, bounded change log, task baselines, and local worker handoff queue. |
| Model extraction | on (default) | Uses the current DSH session's provider/model when available (network traffic & model charges may apply); falls back to local rules without a model service. |
| Remote embeddings | off (default) | Sends node/query text to your configured OpenAI-compatible URL only when explicitly enabled. Official DeepSeek chat API has no embeddings endpoint; keyword + graph search works without it. |
| Update check | manual | **Check for updates** fetches npm package metadata only (no workspace or conversation data). |

> Disable **Extract** and **Embedding** in Settings to prevent plugin-initiated model or embedding calls.

---

## Core Features

### 1. Cross-session graph & four agent tools

Nodes use `entity`, `preference`, `decision`, and `experience`. Business edges are `about`, `decided`, `broke`, and `fixed`.

| Tool | What it does |
|---|---|
| `ctx_find` | Keyword, optional vector, and graph search returning L0 summaries and paths (`<-label-id` for incoming). Supports `entity_name` / `entity_id`, compact task packs, change cursors, `include_stale`, and `resume: true` (stratifies unverified review rows after confirmed facts with `unverified: true`). |
| `ctx_read` | Reads full node text, metadata, and incoming edges by integer ID. |
| `ctx_remember` | Explicit manual write with optional `until` deadline (`YYYY-MM-DD`, weekdays like `Friday` / `周五`, `周末`, `下周` — dates in prose are never auto-turned into expiry). |
| `ctx_link` | Creates a directed business edge between two nodes. |

**Opening short map & turn budget**:
- The opening short map (≤400 estimated tokens) rides the first eligible human step. In `1.0.0`, it adds compact navigation hints (`#id` on duplicate entity names, `#id[resume]` on checkpointed entities, `review=N` when review items exist) with zero extra tokens on ordinary workspaces.
- When Chips or `autoRecall` is enabled, corrections for delivered facts, checked chips, and recall share one per-turn budget (default **300** estimated tokens, configurable **0–2000**; `0` pauses all three without disabling the opening map). Token budgets are length estimates, not billing caps.

### 2. Redesigned 1.0 Settings panel (`Settings → Trivium memory`)

One host card organized into four focused pages, paired with a live **KPI status strip** (health dot, node count, map budget gauge, recall mode pill, clickable pending/proposal alert) and a **Ctrl/Cmd+K** quick-jump button:

| Page | Capabilities |
|---|---|
| **Memory** (default) | Full-text search, **quick type filter pills**, collapsible expired/replaced filters, inline **+ New memory** (`POST /api/dsh-trivium/nodes`), color-coded type & status badges, inline/dialog/split detail editor (responsive at `<720` / `720–999` / `≥1000 px`), one-click **Copy `#ID`**, **clickable neighbor jumps**, merge, archive, delete, and decision replacement (`Replace…`). |
| **Context** | **Task memory changes & resume**, **Entity-scoped search** (separate lexical & opt-in semantic channels + explicit memory pack), **Document evidence & exact-revision source search**, **Delivered this turn** ledger, **Read-only recall probe**, and collapsible **Advanced queries (TQL & snapshots)** at the bottom. |
| **Activity** | **Supersede proposals** (human confirmation/rejection with ETag checks), **Runtime diagnostics** (last extract, stuck/recovered, last map injection — unobserved fields read *no record*), **Pending windows & batch source review** (verify with excerpt, batch confirm/dismiss, review history), revision integrity check, pending corrections, recovery status, bounded change log, and recall traces. |
| **Settings** | **2-way injection policy** (`Off` default / `autoRecall`), per-turn token budget, extraction & tool-recovery toggles, **Chips** toggle, **Git sidecar** (with **conflict diff preview** and explicit **Keep local / Adopt file** controls + copyable **maintenance command wizard** on upgrade/relocation alerts), plugin language (`Follow host` / `中文` / `English`), JSON round-trip & Markdown projection, one-shot strict import from `MEMORY.md` / `CLAUDE.md` / `AGENTS.md`, optional embedding configuration (`embeddingDimensions` default `1536`, existing DB widths preserved), and update check. |

### 3. Lightweight Chips whitelist

Off by default. Enabling **Chips (memory whitelist)** in Settings adds a **Chips** tab next to **Conversation / Trajectory** (synced with host light/dark themes):
- Lists active `preference`, `decision`, and `entity` items; check items to pin L0 summaries into the next turn within the shared turn budget.
- Supports quick search, single-paste add, and batch archive/delete.
- Pins are per-session and start empty on new or forked sessions. (The legacy Session Layer SVG canvas was retired in `1.0.0`.)

### 4. Linear decision revisions (`supersedes`)

New decisions supersede older ones rather than silently overwriting them:
- Linear chain (≤32 hops, no cycles or fan-in/fan-out), validated inside the per-workspace lock with dual-node ETags.
- Bodies inside a revision chain are protected history (`REVISION_PROTECTED` / `REVISION_LINKED`); names, aliases, deadlines, and source notes stay editable.
- Automatic extraction records replacement **proposals** (`supersedeMode: "propose"` by default) for explicit human confirmation or rejection in **Activity**; automatic recall always projects forward to the current head without reviving archived/expired chains.

### 5. Live TQL, snapshots & `dsh-trivium/read` public export

- **Live HTTP read API**: `POST /api/dsh-trivium/query?cwd=...` runs parameterized read-only TQL or named selectors against the host's open workspace; `POST /api/dsh-trivium/snapshots?cwd=...` captures an isolated point-in-time snapshot. See [docs/read-api.md](docs/read-api.md).
- **Programmatic read export (`dsh-trivium/read`)**: New in `1.0.0` — zero `@deepseek-ai/*` runtime dependencies (`READ_CONTRACT_VERSION = 1`), designed for scripts, external tools, and upcoming `1.1.0` MCP integration:

```js
import { READ_CONTRACT_VERSION, listNodes, findHostForWorkspace } from "dsh-trivium/read";

const host = findHostForWorkspace("/path/to/workspace");
console.log({ READ_CONTRACT_VERSION, runningHost: host?.baseUrl || null });
```

### 6. Maintenance CLIs (3 shipped binaries)

| Command | Purpose |
|---|---|
| `npx dsh-trivium-check <workspace\|--snapshot dir> [--json]` | Read-only integrity audit for `supersedes` cycles, forks, duplicate URIs, and dangling endpoints (exit `0` clean, `2` issues, `1` cannot open). |
| `npx dsh-trivium-query --snapshot <dir> --tql '<query>'` | Bounded read-only TQL against an isolated snapshot in a separate process; outputs JSON. |
| `npx dsh-trivium-upgrade <status\|check\|prepare\|migrate\|rollback\|relocate\|sources> <workspace>` | Format checks, pre-upgrade retention backups, kernel migration/rollback, and workspace relocation updates. |

---

## UI Tour

> The screenshots below were captured on DSH Web (`0.8.4` / `0.7.1`) and illustrate the four-page structure and conversation surfaces. `1.0.0` refines the visual design with scoped light/dark theme tokens, the header KPI strip, quick type filter pills, inline **+ New memory**, clickable neighbor links, and a lightweight Chips-only view (retiring the legacy plot canvas).

### Conversation (`ctx_find`) & Trajectory

<img width="560" alt="ctx_find auth" src="docs/screenshots/02-ctx-find.png">
<img width="560" alt="Trajectory" src="docs/screenshots/03-trajectory.png">

### Settings — Memory, Context, Activity & Settings

<img width="560" alt="Memory page" src="docs/screenshots/10-settings-memory.png">
<img width="560" alt="Context page" src="docs/screenshots/11-settings-context.png">
<img width="560" alt="Activity page" src="docs/screenshots/12-settings-activity.png">
<img width="560" alt="Settings page" src="docs/screenshots/13-settings-page.png">

### Command palette (`Ctrl/Cmd+K`) & Chips tab

<img width="560" alt="Command palette" src="docs/screenshots/14-command-palette.png">
<img width="560" alt="Chips tab" src="docs/screenshots/07-chips.png">

---

## Verification & Boundaries

| Layer | Verified Result | Reference |
|---|---|---|
| Offline regression (`npm test`) | **132/132 passed** in isolated subprocesses (Windows / Node 24) | [CURRENT-STATE.md](docs/CURRENT-STATE.md) |
| Documentation & link gate (`npm run test:docs`) | **14/14 passed** | [smoke-p91.mjs](scripts/smoke-p91.mjs) |
| Clean-consumer tarball check | **13/13 passed** with real DSH peers (`0.2.2-rc.1`), 3 bin CLIs & `dsh-trivium/read` | [NPM-RELEASE-1.0.0](docs/reviews/NPM-RELEASE-1.0.0-2026-12-25.json) |
| Isolated DSH Web acceptance (`0.9.8` baseline) | Official DSH `0.2.2-rc.5` clean install, graph transfer, handoff archival & round-trip TDB 0.9.5 upgrade | [RC-0.9.8.md](docs/reviews/RC-0.9.8.md) |
| Historical model / write-latency / embedding studies | Preserved with original dates, limits, and retractions | [docs/README.md](docs/README.md) · [HISTORY.md](docs/HISTORY.md) |

**Known limitations**:
- **Single-writer `.tdb`**: Do not open the same `.dsh/trivium.tdb` from two Node processes concurrently. Use snapshots or the running host's HTTP API for concurrent reads.
- **Window width**: Designed for **900 px and up** (below that, the host settings sidebar compresses the plugin column).
- **Write hygiene**: Rule-based secret/spam screening cannot catch arbitrary unlabeled secrets — do not rely on it as sole credential protection.
- **Git sidecar**: Track `trivium.jsonl`, never `.tdb`. Dual-side changes pause automatic writes and surface diff preview + keep/adopt controls in Settings.
- **No automatic semantic merging**: Vector similarity overlaps between same and conflicting facts ([IDENTITY-CORPUS.md](docs/IDENTITY-CORPUS.md)), so automatic similarity merging was permanently removed in `1.0.0`.

---

## Changelog

- [1.0.0](docs/release-1.0.0.en.md) — 1.0 UI overhaul with inline **+ New memory** (`POST /nodes`), KPI status strip, clickable neighbor jumps, batch pending review, Git JSONL conflict preview/adopt, maintenance wizard, stratified resume review, `dsh-trivium/read` public export, and major 1.0 slimming (3 core CLIs, retired Session Layer canvas & legacy prototypes, 2-way recall mode) on stable TDB `0.9.5`.
- [0.9.8](docs/release-0.9.8.en.md) — Upgrades to TDB `0.9.5`, per-citation document review, v2 document graph transfer, and Git JSONL conflict protection.
- [0.9.7](docs/release-0.9.7.en.md) — Cross-session task resume, cross-batch entity link recovery, and resumable workspace relocation.
- [0.9.6](docs/release-0.9.6.en.md) — Current-revision pointers and TDB `0.9.4`.
- [0.9.5](docs/release-0.9.5.en.md) — Extraction compatibility for providers rejecting reasoning `off`, human-step map delivery, and stored vector width preservation.
- [0.9.4](docs/release-0.9.4.en.md) — Task change baselines, exact-revision document source search, and grouped duplicate citations.
- [0.9.3](docs/release-0.9.3.en.md) — First-write upgrade guard, bilingual document evidence retrieval, and directory import.
- [0.9.2](docs/release-0.9.2.en.md) — Memory-preserving uninstall, TDB `0.9.2` migration/rollback, and extraction echo suppression.
- [0.9.1](docs/release-0.9.1.en.md) — Named entity lookup, compact task packs with change cursors, document excerpts, and local Worker handoff.
- [0.9.0](docs/release-0.9.0.en.md) — Source-checked extraction, pending-source review, explicit entity search, and batched writes.
- Earlier releases (`0.4.x`–`0.8.9`): see [docs/README.md](docs/README.md) and [docs/HISTORY-through-0.9.7.md](docs/HISTORY-through-0.9.7.md).

---

## Troubleshooting

| Symptom | What to do |
|---|---|
| Settings has no **Trivium memory** | Confirm the target profile (`web` / `desktop`), **restart** the host, and open a workspace. Reloading the browser tab alone is not enough. |
| Title bar has no **Chips** | Turn on **Chips (memory whitelist)** under **Settings → Trivium memory → Settings**. Toggles save immediately; switch back to the conversation without restarting. |
| `ctx_find` returns nothing | New sessions inject the short map only; the model calls `ctx_find` on demand. You can also click **+ New memory** in Memory, **Add** on Chips, or tell the model “remember: …”. Chitchat and one-off edits are skipped by default. |
| `.tdb` is locked / won't open | Run one DSH host per workspace. Do not open the same `.tdb` concurrently from a second Node process. |
| Git sidecar conflict alert | Open **Settings → Trivium memory** and use **Inspect conflict** to review local vs file counts, then choose **Keep local & overwrite file** or **Adopt external file**. |
| Upgrade or relocation alert | Expand the embedded **Maintenance commands** wizard in the alert banner to copy exact `dsh-trivium-upgrade` commands for the active workspace. |
| Embedding enabled but search unchanged | Failures gracefully fall back to keyword + graph. Verify your OpenAI-compatible URL and click **Save embedding settings** (restart `dsh web` if needed). |
| Desktop shows main-process `EPIPE: broken pipe` | Host-side `electron-updater` log issue when started from a terminal that closed; launch Desktop from the Start menu instead. |

---

## Release info

See [UNRELEASED.md](docs/UNRELEASED.md) for post-1.0 development status and [ROADMAP.md](docs/ROADMAP.md) for `1.1.0` plans (single-package `dsh-trivium-mcp`).

- GitHub: https://github.com/QWQcool/dsh-trivium
- Published package: `1.0.0` · [npm](https://www.npmjs.com/package/dsh-trivium/v/1.0.0) · [Release notes & receipt](docs/release-1.0.0.en.md)
- Kernel: `triviumdb@0.9.5` (format 15) · Node `^22.19.0 || >=24`
- License: MIT (depends on [TriviumDB](https://github.com/Astrmira/TriviumDB), Apache-2.0)

## Acknowledgements

Parts of the write hygiene gate, npm update check, host-locale UI switching, and Claude Code / Codex file discovery were adapted from [dsh-auto-memory](https://github.com/Aik358/dsh-auto-memory) (Aik358).
