# Retrieval UX paired smoke evaluation | 2026-11-30

Windows x64, Node 24.15.0, DSH Web 0.2.2-rc.5 and the same native TriviumDB 0.9.3 in both arms. Baseline: `ed11c0a`. Prototype: `6147bfb`. Four fresh synthetic café workspaces per arm. Embeddings, background extraction and automatic recall were disabled; the actual opening memory map stayed enabled and matched across the pairs. External provider: DeepSeek official `deepseek-flash`, thinking disabled, temperature 0. The external request was restricted to the synthetic question, opening memory map and memory tool exchange. Both arms received the same instructions and only the ordinary `ctx_find` and `ctx_read` schemas. This is not a free-choice test of all DSH tools.

| Case | Baseline | Prototype |
| --- | --- | --- |
| Current ordering | Correct pickup-only answer citing #202 | Same; ordinary search also supplied the #201 → #202 pointer |
| Historical reason | Explicitly read and correctly cited #201; also mentioned #202 | Same; explicit read returned the superseded marker and current ID |
| Graph-linked accessibility | Used #203 to give large type and high contrast | Same; the candidate carried the graph retrieval label |
| Missing latte price | Said the price was not recorded; listed unrelated memory IDs as context | Same; no invented price in either response |

Eight turns completed, with 20 official provider requests (10 per arm). A preceding five-request exploratory turn was excluded from scoring. It used the broad tool schema, attempted scoped search and reached its per-turn request limit rather than submitting an answer. Aggregate: 25 official requests. No provider spend total was independently verified. Model-supplied background citations were not counted as price evidence. No observed improvement in answer correctness; this small, guided comparison verifies evidence presentation and preservation, not general model quality, free-choice ranking, or a reduction in irrelevant citations.

The TDB 0.9.4 dependency and migration instructions are deliberately on a separate, unpublished candidate branch.
