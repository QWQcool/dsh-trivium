# dsh-trivium: TriviumDB 0.9.4 upgrade candidate (unpublished)

This candidate moves the kernel from 0.9.3 to [TriviumDB 0.9.4](https://github.com/Astrmira/TriviumDB/releases/tag/v0.9.4). It does not include the retrieval UX prototype or enable ANN by default. Upstream changes include corrections to exact cosine ranking, overlapping keyword matching, WAL operations and snapshots. Keyword candidates may change even with embeddings disabled.

## Existing libraries: back up, check and prepare before switching plugins

1. Fully stop Desktop, tray, Web, Router, Workers, and any read-only processes using each workspace. Back up the **entire `.dsh` directory** outside the workspace. Do not copy just `trivium.tdb`: retain the database file group (including WALs where present), JSONL, source data, checkpoints and other plugin state. Also retain a separate complete copy of any existing `.dsh-trivium-upgrade` directory. Keep these copies out of Git.
2. With the **new plugin candidate's CLI (bundled TDB 0.9.4)**, run `status` and the read-only `check`. Commands below use the installed candidate source after `npm ci`. Pass the workspace root containing `.dsh`, not the database pathname. After publication, the corresponding plugin package's `dsh-trivium-upgrade` can be used instead. Do not run this `prepare` using the earlier plugin that still ships kernel 0.9.3.
3. For format 15 with `prepareRequired: true`, run `prepare` and check `status` again. Confirm `mode: direct`, `phase: active`, `targetKernel: "0.9.4"`, `prepareRequired: false` and the retained `before` path. Keep both backups. Stop on a failed check, unfamiliar format or active lock; do not remove locks or edit kernel markers. **Format 13 is not covered** by this procedure; use the matching official offline converter and migration procedure. This candidate did not revalidate that path.
4. Replace the plugin in the original DSH profile only after these checks. Reopen the original workspace, verify known IDs, revisions and references, then test a controlled write and a restart. A newly created empty workspace does not need old-library preparation.

```sh
node scripts/upgrade-kernel.mjs status  "D:/projects/my-project"
node scripts/upgrade-kernel.mjs check   "D:/projects/my-project"
node scripts/upgrade-kernel.mjs prepare "D:/projects/my-project"
node scripts/upgrade-kernel.mjs status  "D:/projects/my-project"
```

## Roll back the library before reinstalling the previous plugin

Fully stop every host. Keep the backup and journal. Use **the candidate's CLI** to roll back, then confirm `phase: rolled-back` and the original format before reinstalling the previous compatible plugin in the same profile. `before` retains the original group; the upgraded `.dsh` is kept separately in `after`. **Post-upgrade writes are not merged into the restored older library.** If validation or rollback fails, retain both file groups and the journal. Do not manually combine their files or overwrite your independent backup.

```sh
node scripts/upgrade-kernel.mjs rollback "D:/projects/my-project"
node scripts/upgrade-kernel.mjs status   "D:/projects/my-project"
# Only when the previous plugin was 0.9.5. Substitute desktop for web when appropriate.
dsh plugin --profile web add dsh-trivium@0.9.5 --ignore-scripts
```

## Candidate verification scope

Windows x64 / Node 24.15.0: 115 offline regressions and 31 isolated DSH Web HTTP checks passed. A separate synthetic format-15 fixture created on 0.9.3 passed read-only preflight, in-place preparation, write and reopen, byte-hash restoration, and reopen by the original 0.9.3 plugin. No user workspace was touched. These checks do not establish production performance, broader platform compatibility or recall gains.
