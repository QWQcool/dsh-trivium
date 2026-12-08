# dsh-trivium 0.9.7 release notes

[中文](release-0.9.7.md) · [Package verification](reviews/RELEASE-CANDIDATE-0.9.7-2026-12-03.md)

npm `latest` now serves 0.9.7. Versions 0.9.6 and 0.9.7 both use `triviumdb@0.9.4`. A working format-15 library on 0.9.6 normally needs only a plugin replacement.

## Changes since 0.9.6

- **Extraction and recovery.** Separate decisions from one message retain their own evidence. Long messages are segmented and overflow can resume locally. A decision can now acquire its entity link when the entity arrives in a later batch. Malformed replies remain pending for retry. Long candidates go to review. Segmentation can increase model calls and local queue size. Recover previously lost material from the original conversation.
- **Task resume.** Under **Context → Task memory changes**, enter an entity ID or name and select **Resume task**. Models can request `ctx_find({entity_name:"Atlas",query:"release decision",resume:true})`. This returns current facts, replacement and retirement IDs and review flags. Saving a checkpoint remains explicit. The panel retains disputed titles, text and deadlines for review. Both workflows answered and cited all five fixed questions correctly. TDB reads fell from 67 to 34 per question and measured input fell 7.8% across the five questions. [API](read-api.md#跨会话续接) · [Evaluation limits](reviews/TASK-RESUME-2026-12-03.md)
- **Large libraries.** Name and alias lookups reuse a per-library index. Snapshot workers can page through names. Document writes query the highest ID on demand. Extraction reuses candidate data across a batch and avoids redundant reads and revision checks. Review hints can find matches beyond the first 10,000 nodes. Dense graph scopes and document catalogs retain separate budgets.
- **Workspace maintenance.** Diagnostics can inspect closed libraries read-only. Concurrent settings writers merge under a lock. The upgrade CLI adds `relocate`, `sources` and `rebind` for resumable project moves and directory rebinding with historical citations. [Maintenance guide](workspace-maintenance.md#english)
- **Removal and compatibility.** The update panel removes the unsupported Desktop CLI instruction. Custom clients should use `commands.web` for Web and direct Desktop users to the app. All four model tools, existing CLI entry points, database format and defaults are retained.

**Measured scope.** We wrote six decisions into a synthetic library of 20,001 nodes three times per package. From 0.9.6 to 0.9.7, `db.get()` calls per batch fell from 480,084 to 12 and median elapsed time fell from 5.39 to 1.05 seconds. The writer still reads candidate fields in pages by type. In isolated Web, an entity deferred to the next batch was linked to its decision after reopening. Version 0.9.6 could also retrieve it after downgrade. Check the extraction history for missing or ambiguous targets and changed facts. Older completed batches that lack a saved link target require manual review. [Checksums and test scope](reviews/RELEASE-CANDIDATE-0.9.7-2026-12-03.md)

## Upgrade from 0.9.6

1. Identify the active profile, workspaces and settings file. Stop Desktop including the tray process, Web, routers and workers using them. Keep a copy of settings, each complete workspace `.dsh` and any `.dsh-trivium-upgrade` outside the workspace. For a fresh workspace without an existing database, proceed to installation.
2. Check each existing workspace with the 0.9.7 CLI. Substitute its absolute path below and use the same `DSH_HOME` and `DSH_TRIVIUM_SETTINGS` as the host.

```sh
npm exec --yes --package=dsh-trivium@0.9.7 -- dsh-trivium-upgrade status "D:/projects/Atlas"
npm exec --yes --package=dsh-trivium@0.9.7 -- dsh-trivium-upgrade check "D:/projects/Atlas"
```

3. Proceed for format 15 after a successful check with `prepareRequired:false` and no unfinished operation. If `prepareRequired:true`, run `prepare` with the same tool, verify the retained `before` group and recheck `status`. Format 13 requires separate official offline migration. Resolve other formats, locks or interrupted operations first. [Kernel preparation and recovery](release-tdb-0.9.4-candidate.en.md) · [Legacy migration](kernel-upgrade.md)
4. Replace the plugin directly in its existing profile. Skip uninstall. For Web use the first command. Electron manages Desktop. After offline preparation, use **Plugins** in the app if the target version is selectable. For a local archive or an exact version, fully exit Desktop, enter the actual Desktop profile (default `~/.dsh/profiles/desktop`) and run the second command using the app's bundled pnpm. Choose the one command for your host.

```sh
dsh plugin --profile web add dsh-trivium@0.9.7 --ignore-scripts
pnpm add dsh-trivium@0.9.7 --save-exact --ignore-scripts
```

To install from the GitHub Release archive, verify its SHA-256 against the receipt below. Use `file:D:/packages/dsh-trivium-0.9.7.tgz` as the install spec and keep the file available. Restart and verify the version, workspace, familiar facts and citations. Write an identifiable test record and read it after reopening.

## Failure recovery and downgrade to 0.9.6

- If installation fails, keep hosts stopped and check the version actually installed in the original profile. Resolve busy, unsupported format or missing file states first. Retain complete file groups, locks and journals. Resume interrupted moves in the same settings environment following `status`.
- Before downgrading, finish pending batches and moves with 0.9.7, review long candidates and retain the latest complete groups and settings. Version 0.9.6 cannot resume new segmentation and link progress. For rebound sources restore paths recognized by the older plugin or pause imports to avoid creating a duplicate source. Remove `resume` from callers and use separate reads.
- Stop all hosts and reinstall `dsh-trivium@0.9.6` in the same profile. For Web run `dsh plugin --profile web add dsh-trivium@0.9.6 --ignore-scripts`. For Desktop select 0.9.6 in the app as above or, after exit, use the bundled `pnpm add dsh-trivium@0.9.6 --save-exact --ignore-scripts`. Restart and verify previous and recent writes, references, pending items and receipts.
- **Keep the live library for a plugin-only downgrade.** Kernel `rollback` restores the historical `before` group and sets aside newer writes in `after` for separate reconciliation. If triggered by mistake or recovery stalls, stop writes, retain both groups and the journal, and follow the kernel guide to restore a complete matching group.

## Publication receipt

- npm published `0.9.7` to `latest` at `2026-12-08T03:27:30.811Z`.
- GitHub published the release at `2026-12-08T03:30:24Z`. The tag `v0.9.7` points to the tested source commit `7976dc99934b83d6691abf83e6ad772d32897a41`.
- The tested archive, npm download and GitHub Release attachment match byte for byte. The archive contains 78 files and is 420,511 bytes. The bundled READMEs retain the wording from packaging. The repository READMEs record the stable release.
- The release uses the December 3 acceptance results. All 129 regression cases passed. Isolated Web passed 85 checks, including 49 for the round trip through 0.9.6.

| Checksum | Value |
|---|---|
| SHA-256 | `8645d2cdebaf32529c85dafd842f69b76b687030a6846a805c251498a9726869` |
| SHA-1 | `d96b547f065dd424d67438e4d68de1a808f23f52` |
| npm integrity | `sha512-frmrI+3j62HPgudfDnFLrdKQdqVs2Cs43mn9Z4napBtl/bndl+Ry9IQETzQjCK0Xr9yLsdE9er/esG57Xobovw==` |

[npm](https://www.npmjs.com/package/dsh-trivium/v/0.9.7) · [GitHub Release](https://github.com/QWQcool/dsh-trivium/releases/tag/v0.9.7) · [Structured receipt](reviews/NPM-RELEASE-0.9.7-2026-12-08.json)
