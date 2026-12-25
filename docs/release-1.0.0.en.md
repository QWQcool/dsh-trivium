# dsh-trivium 1.0.0 release notes

[简体中文](release-1.0.0.md)

`dsh-trivium@1.0.0` is the first 1.0 stable release, pinned to the latest stable kernel `triviumdb@0.9.5` (format 15). Upgrading from `0.9.8` keeps the same `.tdb` storage format; when upgrading from `0.9.7` or earlier, retain the complete workspace library and follow [TDB 0.9.5 upgrade and rollback](tdb-0.9.5-upgrade.en.md).

This release passed 132 offline regression cases, documentation link/version gates, tarball content audits, and isolated clean-consumer verification on Windows / Node 24 with real DSH peer dependencies. The multi-session blind evaluation suite v2 ships in source for on-demand paid runs and is not claimed as a paid model pass for this offline release.

## Added

- **Manual memory creation in the Memory tab**: Added `POST /api/dsh-trivium/nodes` (protected by the per-workspace write lock, write-hygiene secret/spam gate, and bounded change log) together with an inline **+ New memory** composer in the Memory tab supporting `preference`, `decision`, `entity` (with aliases), and `experience` (with optional `until` deadlines on decisions).
- **Batch pending review and Git JSONL conflict recovery**: Added `POST /api/dsh-trivium/pending/review-batch` for per-window batch confirm/dismiss (keeping per-window ETag checks, workspace locks, and audit receipts), `GET /api/dsh-trivium/sidecar/conflict`, and `POST /api/dsh-trivium/sidecar/adopt` (CAS-checked via `expectedFileHash`), plus a copyable maintenance command wizard embedded in upgrade/relocation alerts.
- **1.0 stable read export and host discovery**: Added the zero-`@deepseek-ai/*` subpath export `dsh-trivium/read` (`READ_CONTRACT_VERSION = 1`) and runtime host discovery (`lib/host-discovery.js`, stored beside the settings file under `trivium-hosts/` without touching `<workspace>/.dsh/`), establishing the read/lock contract for 1.1.0 single-package MCP support.
- **Blind multi-session evaluation suite v2**: Added frozen fixtures and offline runner `scripts/memory-eval-agent-v2.mjs` covering 3 sessions, active `ctx_remember`, compaction boundaries, extraction timeout retry, 2-hop `supersedes` chains, document review closure, and Prompt Cache hit rate tracking.

## Improved

- **1.0 Frontend UI overhaul**: Added scoped CSS and unified light/dark theme tokens (`:hover`, `:focus-visible`, subtle card elevation, soft tinted alert banners, and theme-matched dialog surfaces); upgraded the header with a live KPI status strip (library health dot, node count, map budget gauge, active recall pill, and clickable pending-review / proposal attention badge) plus a visible `Ctrl+K` quick-jump button; added Memory type filter pills, color-coded type and status badges, selected-row accent framing, one-click Copy `#ID`, clickable neighbor graph jumps in node detail, and full light/dark theme integration in the lightweight Chips view.
- **Resume review stratification and opening-map navigation hints**: `ctx_find(resume:true)` places rows awaiting review after confirmed facts with explicit `unverified: true` markers and tighter guidance to prevent answering null values as confirmed; the opening short map adds compact navigation hints (`#id`, `#id[resume]`, `review=N`) only when duplicate entity names, task checkpoints, or hidden review items exist (zero extra tokens on ordinary workspaces).
- **Modular architecture**: Split `lib/client.js` into 10 source modules under `src/client/*.js` assembled deterministically into one host bundle (`npm run build:client` / `npm run check:client`), and split `lib/extract.js` into 5 acyclic ES modules with full backward export compatibility.

## Removed

- **Trimmed shipped CLIs from 6 to 3**: Removed experimental/transitional CLIs `dsh-trivium-pelorus`, `dsh-trivium-prefs` (and `lib/consumer-preferences.js`), and `dsh-trivium-clear-until`. The three core maintenance CLIs remain: `dsh-trivium-check`, `dsh-trivium-query`, and `dsh-trivium-upgrade`.
- **Removed inactive prototypes and legacy routes**: Removed the unintegrated `lib/inherit.js` directory-inheritance prototype (`inherit` / `parent` scopes return `SCOPE_NOT_IMPLEMENTED`), the disproven `identityMerge` similarity auto-merge toggle (legacy `identityMerge: true` is ignored), and the duplicate legacy HTTP endpoints `/api/dsh-trivium/workbuddy` and `/api/dsh-trivium/import-workbuddy` (superseded by `/api/dsh-trivium/import-external`).
- **Retired the Session Layer plot canvas while keeping Chips**: Removed `lib/episode.js`, `/api/dsh-trivium/map*`, `/api/dsh-trivium/episodes/:id`, `sessionLayerEnabled`, and the legacy SVG plot canvas. The title-bar **Chips** memory whitelist stays as a lightweight view (`05-chips-view.js`).
- **Folded advanced queries and simplified recall injection**: Folded the TQL / named-query / snapshot card into a collapsible **Advanced queries** disclosure at the bottom of the Context tab (all backend read APIs and CLIs remain intact); simplified injection policy from 3 modes to 2 (`off` default / `auto`), retiring `anchor` / `anchorRecall`.

## Compatibility, upgrade and rollback

- **Backward-compatible data and settings**: `1.0.0` shares `triviumdb@0.9.5` (format 15) with `0.9.8`. Historical `episode` rows in existing `.tdb` files remain intact and safely excluded from default `ctx_find`, short maps, Chips, and Git JSONL sidecars. Legacy settings with `recallMode: "anchor"` or `anchorRecall: true` degrade cleanly to `off`; legacy `identityMerge` and `sessionLayerEnabled` flags are ignored.
- **New workspaces**: Run `dsh plugin --profile web add dsh-trivium@1.0.0 --ignore-scripts` and restart the host.
- **Existing workspaces**: Stop all hosts and workers, and retain a complete backup of `.dsh` and settings. When upgrading from `0.9.7` or earlier, run `status`, `check`, and `prepare` as documented in [TDB 0.9.5 upgrade and rollback](tdb-0.9.5-upgrade.en.md) before replacing in place (skip uninstall). Workspaces already on `0.9.8` (TDB 0.9.5) can replace in place after taking a backup.
- **Rollback**: To revert from `1.0.0` to `0.9.8`, stop all hosts, restore the pre-upgrade `.dsh` and settings backup, and reinstall `dsh-trivium@0.9.8`. To roll back format 15 to `0.9.7` (TDB 0.9.4), follow `dsh-trivium-upgrade rollback`.

## Publication receipt

npm published `1.0.0` as `latest` at `2026-12-25T08:16:51.027Z`. Local tag `v1.0.0` points to the tested source commit `e54826f5eed8ac8898ed611cf62ef60e1ad234ce`.

The tested archive and the npm download are byte-identical. The package contains 83 files and weighs 434,136 bytes. The bundled README reflects the candidate at packaging time; the repository tracks the published version.

| Check | Value |
|---|---|
| SHA-256 | `dd949f20261938fa8bf83b608d8f36291d972823b05f21cb70624d8b24b64e1a` |
| SHA-1 | `70d80a1107a80d35246af195269b2f99b9867f03` |
| npm integrity | `sha512-2PRBTjDpws9Afi9ofcm1F/LvGmnccDOSJfDu+m7kMkdPqhhEFQgmboF1V6fYIUzPdg/3BQKC1Y+mdz4HCgvt9w==` |

[npm](https://www.npmjs.com/package/dsh-trivium/v/1.0.0) · [Machine-readable receipt](reviews/NPM-RELEASE-1.0.0-2026-12-25.json)
