# dsh-trivium 0.9.8 release notes

[简体中文](release-0.9.8.md) · [Acceptance record](reviews/RC-0.9.8.md)

Upgrading from 0.9.7 moves TriviumDB from 0.9.4 to 0.9.5. Check each existing format-15 library with the target package and run `prepare` when prompted before replacing the plugin.

The release passed 133 offline cases and an isolated Web upgrade and rollback. In the final model comparison, 20 of 21 replies met both answer and citation requirements. The resume group returned a null value marked as answered for one fact awaiting review. [Results by round](reviews/AGENT-0.9.8.md)

## Added

- Resolve or reopen individual document reviews. Historical citations and decisions remain available. A later change to the fact or source can require review again.
- JSON graph transfer includes managed v2 documents, fragments, citations and review records. Preview shows counts. Import remaps local IDs for citations and replacement proposals. Conflicting sources and unresolved references block the transaction. Keep the full workspace for directory bindings, snapshots, settings and queues.
- Local handoff supports capacity reporting and explicit archival of completed deliveries. Archived entries retain their identity, history and individual receipts in the same file. Disk usage can still grow. [Two-worker example](../scripts/example-handoff.mjs)

## Improved

- Extraction checks numbers, units, identifiers and negation. It distinguishes identical wording about separate subjects and handles new statements after archival. Interrupted manual reviews can resume the original action.
- Search guidance prefers a known entity ID for projects with matching names. Generating Git identifiers and remapping proposal IDs preserve applicable citations and review decisions.
- Ordinary memory search and management exclude internal document nodes. Entity packs, change cursors and task resume account for review state. Recall preview shares candidate selection with live recall and runs locally without embeddings.
- Automatic Git JSONL writes pause on external changes. Rollback restores the workspace sync baseline. The first writable upgrade checks the retained file group.
- Name lookup after writes, dense entity reads, review pagination and bulk import indexing do less repeated work. Graph import planning and panel logic are easier to maintain. [Scale measurements](reviews/LARGE-098.md) · [Model comparison](reviews/AGENT-0.9.8.md)

## Removed and compatibility

Removed the preview-only three-hit cap and ordinary memory actions on internal document nodes. All four model tools remain available. Historical duplicates, incorrect facts and damaged references require individual review. Finish interrupted reviews before downgrading. Older versions count archived deliveries towards the inbox limit and may flag resolved citations again.

Handoff-only routers retire the generic `map` operation. Write-only workers receive delivery status and empty `outcomes` on replay. Read full receipts centrally or through a registered reader. Version 0.9.7 counts archived entries towards the 4096-entry limit.

## Installation, recovery and rollback

1. Install `dsh-trivium@0.9.8` directly for a new workspace. For existing libraries, stop Desktop, tray, Web and workers. Retain the entire workspace library, upgrade directory and settings. Run `status` and `check` using the target package and the original absolute path. For format 15 run `prepare` when requested. Follow the matching migration guide for older formats.
2. Verify the retained group and replace the plugin directly in the original profile. Skip uninstall because legacy hooks can remove data. Reopen and verify the version, facts, relationships, citations, snapshots and pending work.
3. If interrupted, stop all hosts and resume the operation indicated by status. To revert, run `rollback` using 0.9.8, verify the restored group, then replace the plugin with 0.9.7. The `after` directory retains newer writes for separate reconciliation. Check active status and edges after the first writable reopen. For libraries without a matching retained group, restore the independent pre-upgrade copy.

Workspaces already using TDB 0.9.5 may retain an earlier upgrade journal. Check the date and kernel of the retained group. To return to the immediately preceding 0.9.5 setup, restore the independent copy of its full group, settings and plugin. The package includes [commands, older journal handling and Git conflict recovery](tdb-0.9.5-upgrade.en.md).

## Publication receipt

npm published `0.9.8` as `latest` at `2026-12-10T07:41:48.689Z`. GitHub published the release at `2026-12-10T07:42:47Z`. Tag `v0.9.8` points to the tested source commit `d54acbaf434fb4625485236a366be1e31ad45d7c`.

The tested archive, npm download and GitHub asset are byte-identical. The package contains 83 files and weighs 448,815 bytes. The bundled README reflects the candidate at packaging time. The repository tracks the published version.

| Check | Value |
|---|---|
| SHA-256 | `25ed97e9681f867edc43e8ef822da4e3d6b3c4e6793daefac4767376ad5d9fd4` |
| SHA-1 | `8e14f20f578b8f88b928bb089072368dd18a6d4b` |
| npm integrity | `sha512-lTzp9vcIDLwe0/W6ObWgHCZyJ6duUOrZpCmiO6lj1nRBdSPNLvKfVKdzbBzhKLXS1pxod3S4u6CrFBUsN20yfw==` |

[npm](https://www.npmjs.com/package/dsh-trivium/v/0.9.8) · [GitHub Release](https://github.com/QWQcool/dsh-trivium/releases/tag/v0.9.8) · [Machine-readable receipt](reviews/NPM-RELEASE-0.9.8-2026-12-10.json)
