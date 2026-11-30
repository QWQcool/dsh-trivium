# dsh-trivium 0.9.6 release notes

[简体中文](release-0.9.6.md)

Published on npm under `latest`.

## Changes

- Pins the runtime kernel to `triviumdb@0.9.4`.
- `ctx_find` labels graph-only candidates and preserves a current-revision pointer for superseded records where the response budget permits. It drops optional annotations before dropping records.
- `ctx_read` preserves the original text of superseded decisions and supplies a separate current-revision pointer. This does not rewrite or rerank memories, add a tool or alter default switches.
- Adds the [opt-in Pelorus ANN CLI](pelorus-experiment.en.md) for a synthetic demo or user-supplied vectors. It compares ANN, exact hyperbolic search and cosine in a temporary index; it does not open the workspace or change normal search.

## Existing libraries: prepare and roll back

1. Stop all hosts using the workspace. Back up both the complete `.dsh` and any existing `.dsh-trivium-upgrade/`.
2. After installing the candidate and before restarting the host, run `dsh-trivium-upgrade status <workspace>` and `dsh-trivium-upgrade check <workspace>`. If a format-15 library requires first-write preparation, run `dsh-trivium-upgrade prepare <workspace>`. Format 13 requires the official offline converter instead.
3. Confirm `phase: active`, `targetKernel: 0.9.4`, `prepareRequired: false`, and a retained `before` backup before opening the workspace. Confirm that stored memory and vector width are as expected.
4. To roll back, stop the hosts and run the candidate's `dsh-trivium-upgrade rollback <workspace>` before reinstalling 0.9.5. New writes are retained under `after` and are not automatically replayed onto the old store.

[Full preparation, migration and rollback instructions](release-tdb-0.9.4-candidate.en.md).


[Candidate acceptance record](reviews/RELEASE-CANDIDATE-0.9.6-2026-11-30.md).

## Publication receipt

- Published to npm `latest` at `2026-11-30T10:30:55.656Z`.
- GitHub Release published at `2026-11-30T10:38:52Z`; `v0.9.6` points to `c56516d65e1963597d345d11299b329be3334d7c`.
- The npm and GitHub tarballs match byte for byte: 75 entries, 396540 bytes. SHA-1 `8ca2c75345123766684d1861c9d3950e0b291eb3`; SHA-256 `e1f1c39ec23b6b8df8893a24d8e12cfbab4311a72957eaa62eaec12258a15397`.
- The sealed and tested tarball was published unchanged. Bundled READMEs retain the wording at seal time; repository READMEs record verified publication.
- [npm](https://www.npmjs.com/package/dsh-trivium/v/0.9.6) · [GitHub Release](https://github.com/QWQcool/dsh-trivium/releases/tag/v0.9.6)
