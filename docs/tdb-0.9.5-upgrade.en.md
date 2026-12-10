# TriviumDB 0.9.5 upgrade, recovery and rollback

[简体中文](tdb-0.9.5-upgrade.md) · [Isolated Web verification](reviews/TDB-0.9.5-UPGRADE-2026-12-08.md)

The published npm package `dsh-trivium@0.9.8` pins `triviumdb@0.9.5`. The previous release `dsh-trivium@0.9.7` uses 0.9.4. Check `dependencies.triviumdb` in the package manifest. TDB 0.9.5 opens format-15 libraries created by 0.9.4 directly. The plugin checks for a retained copy of the complete library before the first writable open. [Upstream 0.9.5 notes](https://github.com/Astrmira/TriviumDB/blob/v0.9.5/docs/changes/0.9.5.md)

## Prepare the target package and workspace

1. In a separate directory, run `npm pack dsh-trivium@0.9.8 --ignore-scripts` to download the verified release archive from npm. Keep it available through upgrade or rollback. The examples use `D:/packages/tdb-0.9.5/dsh-trivium-0.9.8.tgz`.
2. Stop all Desktop processes including the tray, Web hosts, routers and workers using the workspace. Copy the complete `.dsh`, any existing `.dsh-trivium-upgrade` and the matching settings file outside the workspace. Keep the main database, vectors, WAL, snapshots and related state as a group.
3. Run the following commands outside the source checkout with the host's `DSH_HOME` and `DSH_TRIVIUM_SETTINGS`. Substitute the verified archive path and the workspace root. Use the same absolute workspace path for upgrade, recovery and rollback. Switching between a Windows long path and its 8.3 alias can trigger relocation detection.

```sh
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.8.tgz" -- dsh-trivium-upgrade status "D:/projects/Atlas"
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.8.tgz" -- dsh-trivium-upgrade check "D:/projects/Atlas"
```

For `activeFormat: 15`, `check` reads the stored dimension and node count. Confirm `mode: direct`, `checked: true` and format 15 for both source and target. If `prepareRequired: true`, run the following commands. For a library already prepared or created with 0.9.5, follow its current status. A fresh workspace can proceed to installation. Resolve legacy formats, missing files and interrupted operations using the matching workflow. [Legacy migration](kernel-upgrade.md#english) · [Workspace moves](workspace-maintenance.md#english)

```sh
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.8.tgz" -- dsh-trivium-upgrade prepare "D:/projects/Atlas"
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.8.tgz" -- dsh-trivium-upgrade status "D:/projects/Atlas"
```

After preparation, confirm `mode: direct`, `phase: active`, `targetKernel: "0.9.5"`, `prepareRequired: false` and an existing `before` directory. The CLI verifies the complete copy. The live library stays at its original path.

The 0.9.8 CLI records this workspace’s last applied JSONL digest and the corresponding graph digest during preparation or migration. Before writing the new kernel marker, the plugin checks the complete retained group against the journal and checks for the coordination file on direct upgrades. Running `status` at this stage also verifies the group. Large libraries may take longer on this first check. Later ordinary opens use the marker. If you see `UPGRADE_DATA_CHANGED`, keep hosts stopped, restore the matching retained group and rerun `status`.

**Workspaces already on TDB 0.9.5** need their own pre-update copy and the original plugin package. Repeating `prepare` for an active direct upgrade to the same kernel reuses its historical `before`. To undo just this plugin update, restore the copy taken for this update and the previous package containing 0.9.5. Use the 0.9.4 rollback below only after confirming that the retained group came from 0.9.4. Both kernels use format 15.

## Replace the plugin and check the first write

Replace the plugin in its existing profile. Use the first command for Web. For Desktop, fully exit the app and use the bundled pnpm in the actual Desktop profile, usually `~/.dsh/profiles/desktop`.

```sh
dsh plugin --profile web add "file:D:/packages/tdb-0.9.5/dsh-trivium-0.9.8.tgz" --ignore-scripts
pnpm add "file:D:/packages/tdb-0.9.5/dsh-trivium-0.9.8.tgz" --save-exact --ignore-scripts
```

Confirm that the profile resolves plugin 0.9.8 and TDB 0.9.5. Open the original workspace and check familiar nodes and edges, snapshot IDs, document citation ranges and text, pending items, review history and handoff receipts. Make an identifiable write and read it after restarting. Check that an earlier snapshot still returns its captured content.

## Interrupted operations

| State | Action |
|---|---|
| `prepareRequired: true` or 409 `WORKSPACE_UPGRADE_PREPARE_REQUIRED` | Stop the host and run `prepare` with the target package. Recheck `status`. |
| `phase: preparing` | Rerun `prepare` with the same target package. The CLI reuses a complete `before` copy that passes verification. To cancel during preparation, run `rollback` with that tool. |
| `phase: rolling-back` | Keep hosts stopped and rerun `rollback` with the same target package. Web reports `WORKSPACE_UPGRADE_IN_PROGRESS`. If the newer group is already in `after`, resuming restores a working copy of `before`. |
| `UPGRADE_BUSY` | Confirm that the operation process exited and retry once the lock file is more than 30 seconds old. |
| Settings write failure or `SETTINGS_BUSY` during rollback | Keep hosts stopped. Check the settings location and permissions, wait for any writer to finish and rerun `rollback` with the same package. The journal reaches `rolled-back` after restoring this workspace's sync baseline. |
| `UPGRADE_SIDECAR_BASELINE_REQUIRED` | An older journal lacks a baseline and the retained group includes JSONL. Append `--previous-settings "D:/saved/trivium.json"` to the rollback command, supplying the settings saved before that upgrade. The original workspace's file digest must match the retained JSONL. Older file-only settings are supported. The tool journals the verified baseline before continuing the exchange. If the settings write then fails, rerun `rollback`. |
| File verification or layout error | Retain both file groups in place and inspect `status` and the error. Recover from a complete matching group. |

If no baseline matches (including a never-synced workspace or a pending pull at preparation), stop the hosts and save the current library, upgrade directory and settings separately. Restore a complete independent backup from one point in time to the original path, including `.dsh`, the corresponding upgrade directory if present and matching settings. Reinstall the plugin package used then. Settings are shared across workspaces. Merge just this workspace's entries and both sync digests to preserve other projects' changes. Move any unreviewed JSONL outside the workspace before reopening for writes. Check local facts and reconcile the file using the conflict steps below. If the complete backup is missing, keep both groups for manual reconciliation.

## Roll back to TDB 0.9.4

Stop all hosts. Use the **same package containing TDB 0.9.5** to restore the complete older library before replacing the plugin.

```sh
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.8.tgz" -- dsh-trivium-upgrade rollback "D:/projects/Atlas"
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.8.tgz" -- dsh-trivium-upgrade status "D:/projects/Atlas"
```

Confirm `phase: rolled-back` and `activeFormat: 15` and check the retained directories. A completed rollback restores the working library to the point captured by `prepare`. The original group remains in `before` and the newer complete `.dsh` is retained in `after`. Newer writes, snapshots, citations, pending items and receipts remain in `after` for separate reconciliation.

Rollback restores the workspace sync baseline, including its absence at preparation time. Relocated projects use the new path. If a Git pull was pending before preparation, the older plugin may archive local facts when importing that snapshot. Resolve conflicting changes before switching and check fact status and links after the first writable reopen.

Reinstall the published `dsh-trivium@0.9.7` in the existing profile. For Web use `dsh plugin --profile web add dsh-trivium@0.9.7 --ignore-scripts`. For Desktop, fully exit the app and run the bundled `pnpm add dsh-trivium@0.9.7 --save-exact --ignore-scripts` in the original profile. Confirm TDB 0.9.4. Run `status` and `check` with the older CLI to confirm `prepareRequired: false` and readability. Start the host, verify the original data and confirm a write survives a restart. [0.9.7 publication receipt](release-0.9.7.en.md#publication-receipt)

## Resolve Git JSONL conflicts

For a project inside the system temporary directory, set the same dedicated `DSH_HOME` for the host and upgrade tool before first use. The default global settings skip temporary project registration, so that combination keeps its sync baseline only in the current process.

Version 0.9.8 checks the on-disk version before automatic output. An external change pauses output. If only the file changed, reopen to import it. When both sides diverge from their sync baseline the panel reports a conflict and preserves both versions across restarts. Turning off the Git sidecar only disables automatic output. Stop the host during pulls or manual file replacement to avoid simultaneous replacements by external tools.

1. Stop the host and separately save the incoming `.dsh/trivium.jsonl` and complete local library elsewhere. Review added, changed and archived facts and links.
2. Open the workspace with 0.9.8, enable Git sidecar and explicitly choose **Generate** to replace JSONL from the local graph and establish a baseline. Stop here to keep the local version.
3. To merge, stop the host and apply the desired changes from the saved incoming file to the generated file, preserving the node URIs and links you need. To accept the complete incoming snapshot, replace the generated file with the saved incoming copy. Reopen and verify. Snapshot imports may archive omitted local nodes and remove omitted business links.
