# TriviumDB 0.9.5 upgrade, recovery and rollback

[简体中文](tdb-0.9.5-upgrade.md) · [Isolated Web verification](reviews/TDB-0.9.5-UPGRADE-2026-12-08.md)

Main pins `triviumdb@0.9.5`. The published npm package `dsh-trivium@0.9.7` uses 0.9.4. Check `dependencies.triviumdb` in the package manifest. TDB 0.9.5 opens format-15 libraries created by 0.9.4 directly. The plugin checks for a retained copy of the complete library before the first writable open. [Upstream 0.9.5 notes](https://github.com/Astrmira/TriviumDB/blob/v0.9.5/docs/changes/0.9.5.md)

## Prepare the target package and workspace

1. Run `npm pack --ignore-scripts` from the matching main checkout. Store that archive in its own directory and keep it available through upgrade or rollback. The examples use `D:/packages/tdb-0.9.5/dsh-trivium-0.9.7.tgz`.
2. Stop all Desktop processes including the tray, Web hosts, routers and workers using the workspace. Copy the complete `.dsh`, any existing `.dsh-trivium-upgrade` and the matching settings file outside the workspace. Keep the main database, vectors, WAL, snapshots and related state as a group.
3. Run the following commands outside the source checkout with the host's `DSH_HOME` and `DSH_TRIVIUM_SETTINGS`. Substitute the verified archive path and the workspace root. Use the same absolute workspace path for upgrade, recovery and rollback. Switching between a Windows long path and its 8.3 alias can trigger relocation detection.

```sh
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.7.tgz" -- dsh-trivium-upgrade status "D:/projects/Atlas"
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.7.tgz" -- dsh-trivium-upgrade check "D:/projects/Atlas"
```

For `activeFormat: 15`, `check` reads the stored dimension and node count. Confirm `mode: direct`, `checked: true` and format 15 for both source and target. If `prepareRequired: true`, run the following commands. For a library already prepared or created with 0.9.5, follow its current status. A fresh workspace can proceed to installation. Resolve legacy formats, missing files and interrupted operations using the matching workflow. [Legacy migration](kernel-upgrade.md#english) · [Workspace moves](workspace-maintenance.md#english)

```sh
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.7.tgz" -- dsh-trivium-upgrade prepare "D:/projects/Atlas"
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.7.tgz" -- dsh-trivium-upgrade status "D:/projects/Atlas"
```

After preparation, confirm `mode: direct`, `phase: active`, `targetKernel: "0.9.5"`, `prepareRequired: false` and an existing `before` directory. The CLI verifies the complete copy. The live library stays at its original path.

## Replace the plugin and check the first write

Replace the plugin in its existing profile. Use the first command for Web. For Desktop, fully exit the app and use the bundled pnpm in the actual Desktop profile, usually `~/.dsh/profiles/desktop`.

```sh
dsh plugin --profile web add "file:D:/packages/tdb-0.9.5/dsh-trivium-0.9.7.tgz" --ignore-scripts
pnpm add "file:D:/packages/tdb-0.9.5/dsh-trivium-0.9.7.tgz" --save-exact --ignore-scripts
```

Confirm that the profile resolves TDB 0.9.5. Open the original workspace and check familiar nodes and edges, snapshot IDs, document citation ranges and text, pending items, review history and handoff receipts. Make an identifiable write and read it after restarting. Check that an earlier snapshot still returns its captured content.

## Interrupted operations

| State | Action |
|---|---|
| `prepareRequired: true` or 409 `WORKSPACE_UPGRADE_PREPARE_REQUIRED` | Stop the host and run `prepare` with the target package. Recheck `status`. |
| `phase: preparing` | Rerun `prepare` with the same target package. The CLI reuses a complete `before` copy that passes verification. To cancel during preparation, run `rollback` with that tool. |
| `phase: rolling-back` | Keep hosts stopped and rerun `rollback` with the same target package. Web reports `WORKSPACE_UPGRADE_IN_PROGRESS`. If the newer group is already in `after`, resuming restores a working copy of `before`. |
| `UPGRADE_BUSY` | Confirm that the operation process exited and retry once the lock file is more than 30 seconds old. |
| File verification or layout error | Retain both file groups in place and inspect `status` and the error. Recover from a complete matching group. |

## Roll back to TDB 0.9.4

Stop all hosts. Use the **same package containing TDB 0.9.5** to restore the complete older library before replacing the plugin.

```sh
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.7.tgz" -- dsh-trivium-upgrade rollback "D:/projects/Atlas"
npm exec --yes --package="D:/packages/tdb-0.9.5/dsh-trivium-0.9.7.tgz" -- dsh-trivium-upgrade status "D:/projects/Atlas"
```

Confirm `phase: rolled-back` and `activeFormat: 15` and check the retained directories. A completed rollback restores the working library to the point captured by `prepare`. The original group remains in `before` and the newer complete `.dsh` is retained in `after`. Newer writes, snapshots, citations, pending items and receipts remain in `after` for separate reconciliation.

Reinstall the published `dsh-trivium@0.9.7` in the existing profile. For Web use `dsh plugin --profile web add dsh-trivium@0.9.7 --ignore-scripts`. For Desktop, fully exit the app and run the bundled `pnpm add dsh-trivium@0.9.7 --save-exact --ignore-scripts` in the original profile. Confirm TDB 0.9.4. Run `status` and `check` with the older CLI to confirm `prepareRequired: false` and readability. Start the host, verify the original data and confirm a write survives a restart. [0.9.7 publication receipt](release-0.9.7.en.md#publication-receipt)
