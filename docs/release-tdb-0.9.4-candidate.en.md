# dsh-trivium 0.9.6: TriviumDB 0.9.4 upgrade and rollback

dsh-trivium 0.9.6 moves the kernel from 0.9.3 to [TriviumDB 0.9.4](https://github.com/Astrmira/TriviumDB/releases/tag/v0.9.4). Retrieval annotations ship in 0.9.6. ANN is an independent opt-in experiment. Upstream changes include corrections to exact cosine ranking, overlapping keyword matching, WAL operations and snapshots. Keyword candidates may change even with embeddings disabled.

This guide covers a kernel change. Plugin versions 0.9.6 and 0.9.7 both use TDB 0.9.4. To switch between them while retaining the current library, follow the [plugin upgrade and downgrade instructions](release-0.9.7.en.md). Kernel rollback restores an earlier point in time.

## Existing libraries: back up, check and prepare before switching plugins

1. Fully stop Desktop, tray, Web, Router, Workers, and any read-only processes using each workspace. Back up the **entire `.dsh` directory** outside the workspace. Do not copy just `trivium.tdb`: retain the database file group (including WALs where present), JSONL, source data, checkpoints and other plugin state. Also retain a separate complete copy of any existing `.dsh-trivium-upgrade` directory. Keep these copies out of Git.
2. Leave the original profile in place. Use the commands below, pinned to `dsh-trivium@0.9.6`, for `status` and read-only `check`. Pass the workspace root containing `.dsh`, not a database filename. Do not prepare with an older CLI bundled with TDB 0.9.3.
3. For format 15 with `prepareRequired: true`, run `prepare` and check `status` again. Confirm `mode: direct`, `phase: active`, `targetKernel: "0.9.4"`, `prepareRequired: false` and the retained `before` path. Keep both backups. Stop on a failed check, unfamiliar format or active lock; do not remove locks or edit kernel markers. **Format 13 is not covered** by this procedure; use the matching official offline converter and migration procedure. This release did not revalidate that path.
4. Replace the plugin in the original DSH profile only after these checks. Reopen the original workspace, verify known IDs, revisions and references, then test a controlled write and a restart. A newly created empty workspace does not need old-library preparation.

```sh
npx --yes --registry=https://registry.npmjs.org/ --package=dsh-trivium@0.9.6 dsh-trivium-upgrade status  "D:/projects/my-project"
npx --yes --registry=https://registry.npmjs.org/ --package=dsh-trivium@0.9.6 dsh-trivium-upgrade check   "D:/projects/my-project"
# Run the next line only if status shows activeFormat: 15 and prepareRequired: true.
npx --yes --registry=https://registry.npmjs.org/ --package=dsh-trivium@0.9.6 dsh-trivium-upgrade prepare "D:/projects/my-project"
npx --yes --registry=https://registry.npmjs.org/ --package=dsh-trivium@0.9.6 dsh-trivium-upgrade status  "D:/projects/my-project"
```

## Replace the plugin in the original profile

- For Web, keep the host closed and run `dsh plugin --profile web add dsh-trivium@0.9.6 --ignore-scripts`.
- Electron manages the Desktop profile. Use the app's Plugins page if it lets you select the target version before opening a workspace. Otherwise quit the app including the tray, go to the actual Desktop profile directory (normally `~/.dsh/profiles/desktop`) and use the bundled pnpm to run `pnpm add dsh-trivium@0.9.6 --save-exact --ignore-scripts`. Verify the installed version before opening the workspace.

## Roll back the library before reinstalling the previous plugin

Fully stop every host. Keep the backup and journal. Use the pinned **dsh-trivium 0.9.6 CLI** to roll back, then confirm `phase: rolled-back` and the original format before reinstalling the previous compatible plugin in the same profile. `before` retains the original group; the upgraded `.dsh` is kept separately in `after`. **Post-upgrade writes are not merged into the restored older library.** If validation or rollback fails, retain both file groups and the journal. Do not manually combine their files or overwrite your independent backup.

```sh
npx --yes --registry=https://registry.npmjs.org/ --package=dsh-trivium@0.9.6 dsh-trivium-upgrade rollback "D:/projects/my-project"
npx --yes --registry=https://registry.npmjs.org/ --package=dsh-trivium@0.9.6 dsh-trivium-upgrade status   "D:/projects/my-project"
```

After confirming recovery, repeat the Web or Desktop replacement steps above with the version that matches the restored library, for example `dsh-trivium@0.9.5`.

## Verification scope

The npm-published 0.9.6 CLI was verified on an isolated synthetic format-15 TDB 0.9.3 library for check, prepare, rollback and reopen with the previous plugin. See the [full release acceptance record](reviews/RELEASE-CANDIDATE-0.9.6-2026-11-30.md).
