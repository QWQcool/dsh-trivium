# Reproduce the independent Pelorus release gate

This directory is research evidence only, excluded from the npm package. The fixture was written for this test; it contains no workspace data.

From the checkout, install dependencies with `npm ci`. In an isolated Python environment, install `numpy scipy tokenizers onnxruntime`. Into this directory download:

- From [HiT revision f3b5d9a](https://huggingface.co/Hierarchy-Transformers/HiT-MiniLM-L6-WordNetNoun/tree/f3b5d9a77c876b050b4c17d86ec12a0e325aa1ca), put `config.json`, `tokenizer.json`, `model.safetensors`, and `1_Pooling/config.json` in `hit-model/`; save the last file as `hit-model/1_Pooling-config.json`. SHA-256 of the weights: `cadb1fa740570b64ea1d683b48f58033b12bd18cbe81a40896b4683498e94bb2`.
- From [MiniLM revision d83dd37](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/tree/d83dd3760b5bfe921f2fe125446b17bf0b7eda8c), put `tokenizer.json` here and save `onnx/model_quint8_avx2.onnx` as `minilm.onnx`. The tested ONNX SHA-256 is `b941bf19f1f1283680f449fa6a7336bb5600bdcd5f84d10ddc5cd72218a0fd21`; check hashes before running.

From the checkout root, run:

```sh
python docs/reviews/pelorus-gate-2026-11-30/gate2-encode.py
node docs/reviews/pelorus-gate-2026-11-30/gate2.mjs .
```

This produces derived vectors and overwrites the test result in this directory. Only the frozen synthetic fixture and checked result are versioned; the database is in a fresh OS temporary directory. The encoder runs entirely offline and does not use evidence labels.
