# Pelorus ANN experiment

> Historical record: the experimental `dsh-trivium-pelorus` CLI was removed in the 1.0.0 slimming pass. This document is kept only for traceability from the [0.9.6 release notes](release-0.9.6.en.md) and the [evidence gate](reviews/PELORUS-RELEASE-GATE-2026-11-30.md).

[简体中文](pelorus-experiment.md)

Off unless you opt in per invocation. This command never opens a DSH workspace, downloads weights, sends your data to a model, changes settings or replaces normal memory search.

After 0.9.6 is published:

```sh
npx --yes --package=dsh-trivium@0.9.6 dsh-trivium-pelorus --enable-experimental --demo
```

To use your own vectors, replace `--demo` with `--input vectors.json`. The schema (values are illustrative):

```json
{"curvature":1,"topK":2,"vectors":[{"id":"a","vector":[0.3,0.1]},{"id":"b","vector":[-0.3,0.1]}],"query":[0.2,0.1]}
```

Use one encoder and its trained curvature for every vector and the query. The stored float32 coordinates must be nonzero and satisfy `curvature * squaredNorm < 1`. No projection or normalization is performed on Pelorus inputs. Limits: 16 MiB, 4,096 rows, 1,536 dimensions, 1,048,576 total coordinates, `topK` 1–20 (default 5). IDs must be unique ASCII labels (letters/digits, dot, underscore, colon, hyphen).

JSON output reports ANN, full hyperbolic scan, and cosine top results. `annRecallVsExact` is neighbor overlap against the full scan, not answer accuracy. The lists contain candidates, not verified evidence. The temporary index is removed on normal exit or handled errors; a forcibly interrupted process may leave it in your OS temp directory. The CLI does not set a persistent flag.

[Pelorus kernel docs](https://github.com/Astrmira/TriviumDB/blob/v0.9.4/docs/pelorus.md) · [English/Chinese evidence gate](reviews/PELORUS-RELEASE-GATE-2026-11-30.md)
