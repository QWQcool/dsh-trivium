# dsh-trivium 0.9.7 candidate verification

[中文升级与回退](../release-0.9.7.md) · [English upgrade and downgrade](../release-0.9.7.en.md)

## Verified archives

Prepared on 2026-12-03 on Windows x64 with Node 24.15.0 and npm 11.12.1. Both packages use TriviumDB 0.9.4. npm `latest` at preparation time was 0.9.6. The local candidate is stored under `.tmp/releases/0.9.7/` and excluded from Git. Use the verified archive for a future release. Recheck its digest if the file is copied or rebuilt.

| Archive | SHA-256 |
|---|---|
| `dsh-trivium-0.9.7.tgz`, 420,511 bytes, 78 files | `8645d2cdebaf32529c85dafd842f69b76b687030a6846a805c251498a9726869` |
| `dsh-trivium-0.9.6.tgz` from npm | `e1f1c39ec23b6b8df8893a24d8e12cfbab4311a72957eaa62eaec12258a15397` |

Candidate npm integrity is `sha512-frmrI+3j62HPgudfDnFLrdKQdqVs2Cs43mn9Z4napBtl/bndl+Ry9IQETzQjCK0Xr9yLsdE9er/esG57Xobovw==`. SHA-1 is `d96b547f065dd424d67438e4d68de1a808f23f52`. All 78 files matched the checkout byte for byte. A fresh `npm pack --ignore-scripts --dry-run --json` reproduced the integrity value.

## Regression and installation

The final full `npm test` run passed **129/129** logical cases. The first run passed 128/129. Test p28 still waited for the legacy message `llm failed`. It now waits for the current attempt to release the writer lock, checks the persisted `EXTRACT_PROVIDER_ERROR` code and verifies retention of the original and amended turns. The correction only affected the test. The archive digest stayed identical.

A clean consumer outside the checkout installed the archive with `--strict-peer-deps --ignore-scripts` and the official `@deepseek-ai/dsh-llm` and `@deepseek-ai/dsh-tools` peers at 0.2.2-rc.5. All 13 package checks passed. The native binding loaded, all four tools registered, all package exports loaded with a client loader stub, and all six CLI entry points accepted `--help`. The documented local `npm exec` invocation returned offline status in a separate empty workspace.

The installed package also passed the controlled update panel checks (p26, 22/22), deferred association recovery (p141) and large-library writes (p142). The panel guides Desktop users to the application and offers Web users an exact version command. Recovery tests cover restart, replay, interruptions on both sides of an edge write, changed facts, ambiguous targets and subsequent transcript segments.

## Isolated Web

The official Windows Harness 0.2.2-rc.5 Web CLI installed the archives into disposable profiles. The runner used separate settings, document roots and synthetic workspaces. The 85 checks counted below are HTTP requests with response assertions. Offline checks and process restarts are additional. UI coverage used a controlled renderer. This run used synthetic extraction replies and left the production Desktop profile and user libraries untouched.

| Run | HTTP checks | Observations |
|---|---:|---|
| Fresh install and task resume | 23 | The host loaded the candidate. A seeded 12,003-node fixture exercised name reuse, bounded context, document review flags, workspace isolation and restart. |
| In-place round trip | 49 | The same profile and writable library went from 0.9.6 to 0.9.7, back to 0.9.6, then to 0.9.7 and through a final restart. Each replacement passed offline status and check on format 15, with `prepareRequired:false`. |
| Workspace maintenance | 13 | The installed CLI prepared the fixture, relocated the workspace and rebound a source directory. After restart a revised document flagged the affected fact and retained the original citation and quote. |

During the round trip each version read the preceding write. A frozen snapshot continued to show the initial text. The checkpoint, pending candidate, dismissal history, original document reference and quote survived the switches. All four durable handoff receipts replayed without duplicate writes. A ninth entity deferred by the batch limit acquired its decision edge after reopening. The older plugin found the decision by entity and the upgraded plugin returned it in task resume.

The downgrade exercised completed batches on the same kernel. Finish new extraction progress and maintenance operations before switching back. Older completed records without saved association targets need manual review. The earlier five-question model comparison covers two reading workflows. Its token counts are recorded [separately](TASK-RESUME-2026-12-03.md).

## Batch write comparison

We ran the first `distill` call in [p142](../../scripts/smoke-p142.mjs) against each unpacked archive, alternating versions three times in fresh processes. Each run used a fresh 8-dimensional library with 20,001 nodes, the same fixed model reply and six successful inserts. Timing covers extraction and writes after seeding. The complete regression was also running on this machine.

| Per batch | npm 0.9.6 | Candidate 0.9.7 |
|---|---:|---:|
| `get` | 480,084 | 12 |
| `getIncomingEdges` | 120,015 | 0 |
| `allNodeIds` | 12 | 0 |
| `getPayload` | 0 | 6 |
| `nodeCount` / `indexedLookup` | 0 / 0 | 1 / 1 |
| `tql` | 12 | 11 |
| Elapsed ms | 5,390 / 5,788 / 5,228 | 1,052 / 1,105 / 892 |

The counts measure calls to these seven SDK methods. A projected query can still read many rows. Timings depend on library contents and machine load. The separate development baseline immediately before this optimization already used fewer `get` calls (360,063) than the published 0.9.6 archive. Review hints also passed sparse IDs beyond the first 10,000 nodes, archival and the eight-match display cap.

## Reproduction

Run from the matching checkout with dependencies installed. Substitute absolute paths to both verified archives. On Windows the runner locates the installed Harness or accepts its directory in `DSH_ACCEPTANCE_APP`. Each invocation creates and removes its own synthetic profile.

```sh
npm test
node scripts/verify-memory-evidence-live.mjs --task-resume --tarball "D:/packages/dsh-trivium-0.9.7.tgz"
node scripts/verify-memory-evidence-live.mjs --workspace-maintenance --tarball "D:/packages/dsh-trivium-0.9.7.tgz"
node scripts/verify-memory-evidence-live.mjs --roundtrip "D:/packages/dsh-trivium-0.9.6.tgz" "D:/packages/dsh-trivium-0.9.7.tgz"
```
