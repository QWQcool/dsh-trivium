# dsh-trivium 0.9.6 candidate acceptance · 2026-11-30

Candidate only. npm latest remains 0.9.5; no publication receipt or tag.

- Windows x64 / Node v24.15.0: `node scripts/run-all.mjs` 115/115 logical cases; version/document check P91 14/14.
- Strict clean installs from the published baseline and the local candidate archive with DSH peer packages pinned to 0.2.2-rc.5. Baseline resolved 0.9.5 / TDB 0.9.3; candidate resolved 0.9.6 / TDB 0.9.4. All five CLI help checks and the four public entry points passed; the browser entry point was checked using a loader stub, not browser rendering.
- Official 0.2.2-rc.5 in isolated DSH Web profiles loaded the installed packages: 8/8 completed turns, 10 tool calls, 2 historical reads, 26 requests to a deterministic loopback provider. This confirms host wiring and tool behavior, not external model quality.
- On identical TDB 0.9.4 kernels, the final installed candidate preserved candidate order, delivered row IDs and observed-document fingerprints for all seven paired retrieval scenarios; near the cap it used 1199 estimated tokens against a 1200 limit and omitted optional labels instead of dropping rows.
- Published baseline created a persistent format-15 fixture. Candidate refused first writable open, allowed read-only parity, then `check` reported checked/not committed without changing original hashes. `prepare` enabled writable reopen and a persisted edit. `rollback` restored the original file hashes; the published baseline reopened the restored graph and produced the same tool results as before.
- [The independent Pelorus gate](PELORUS-RELEASE-GATE-2026-11-30.md) did not justify exposing ANN in runtime; code, fixtures and model files are not in the npm archive. The repository retains only the reproducibility scripts, synthetic fixture and report.
- No real user data, relay or paid model calls. No manual browser UI verification or Linux/macOS run in this release check.

Archive `dsh-trivium-0.9.6.tgz`: 74 entries, 393744 bytes; SHA-1 `2f448d97a33867faf6372a75bd56020b2d62f12e`; SHA-256 `e3616680c7eacfd5440124a09ac65d6d85c7ae882a915fcb27ce6151deadcd4f`.
