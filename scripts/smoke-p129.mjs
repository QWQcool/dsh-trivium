import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const entry = process.env.PELORUS_TEST_ENTRY
  ? resolve(process.env.PELORUS_TEST_ENTRY)
  : fileURLToPath(new URL("./pelorus-experiment.mjs", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "dsh-ann-cli-test-"));
try {
  const temp = join(root, "scratch");
  const workspace = join(root, ".dsh");
  mkdirSync(temp);
  mkdirSync(workspace);
  const sentinel = join(workspace, "trivium.tdb");
  writeFileSync(sentinel, "not-a-database");
  const input = join(root, "vectors.json");
  const env = { ...process.env, TMPDIR: temp, TEMP: temp, TMP: temp, DSH_HOME: workspace, DSH_TRIVIUM_SETTINGS: join(workspace, "settings.json") };
  function call(...args) {
    const p = spawnSync(process.execPath, [entry, ...args], { cwd: root, env, encoding: "utf8", timeout: 20000 });
    assert.ifError(p.error);
    assert.deepEqual(readdirSync(temp), [], "no persistent or leaked temporary index");
    assert.deepEqual(readdirSync(workspace), ["trivium.tdb"]);
    assert.equal(readFileSync(sentinel, "utf8"), "not-a-database");
    return p;
  }
  function refusal(code, ...args) {
    const p = call(...args);
    assert.equal(p.status, 1, p.stderr);
    assert.equal(p.stdout, "");
    assert.equal(JSON.parse(p.stderr).code, code);
  }
  assert.match(call("--help").stdout, /--enable-experimental/);
  refusal("PELORUS_DISABLED", "--input", "missing.json");
  refusal("PELORUS_DISABLED", "--demo");
  refusal("PELORUS_INPUT_INVALID", "--enable-experimental", "--demo", "--demo");
  const report = call("--enable-experimental", "--demo");
  assert.equal(report.status, 0, report.stderr);
  const demo = JSON.parse(report.stdout);
  assert.equal(demo.experimental, true);
  assert.equal(demo.candidatesOnly, true);
  assert.equal(demo.annRecallVsExact, 1);
  assert.deepEqual(demo.ann.map(x => x.id), demo.exact.map(x => x.id));
  assert.equal(demo.exact[0].id, "espresso");
  assert.equal(demo.cosine[0].id, "coffee");
  const good = { curvature: 1 / 384, topK: 1, vectors: [{ id: "alpha", vector: [2, 1] }, { id: "beta", vector: [-2, 1] }], query: [2, 1] };
  writeFileSync(input, JSON.stringify(good));
  const accepted = call("--enable-experimental", "--input", input);
  assert.equal(accepted.status, 0, accepted.stderr);
  assert.equal(JSON.parse(accepted.stdout).ann[0].id, "alpha");
  assert.deepEqual(JSON.parse(readFileSync(input, "utf8")), good);
  for (const bad of [
    { ...good, curvature: 0 }, { ...good, curvature: 1, query: [1, 0] },
    { ...good, query: [0, 0] }, { ...good, query: [2] },
    { ...good, query: [2, "1"] }, { ...good, topK: 21 },
    { ...good, vectors: [good.vectors[0], good.vectors[0]] },
    { ...good, vectors: [{ id: "bad\n", vector: [2, 1] }] },
  ]) {
    writeFileSync(input, JSON.stringify(bad));
    refusal("PELORUS_INPUT_INVALID", "--enable-experimental", "--input", input);
  }
  console.log("Pelorus CLI: default refusal, genuine ANN / exact / cosine, custom curvature, input limits, isolation and cleanup passed.");
} finally {
  rmSync(root, { recursive: true, force: true });
}
