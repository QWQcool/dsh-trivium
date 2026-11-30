#!/usr/bin/env node
import { closeSync, constants, fstatSync, mkdtempSync, openSync, readSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const help = [
  "Usage: dsh-trivium-pelorus --enable-experimental (--demo | --input <vectors.json>)",
  "Runs opt-in, local Pelorus ANN, exact hyperbolic search and cosine on the same vectors.",
  "JSON fields: curvature, topK (optional), vectors [{id, vector}], query [coordinate, ...].",
  "The command never opens a workspace or calls an embedding/model service.",
].join("\n");
const fileLimit = 16 * 1024 * 1024;
const maxRows = 4096;
const maxDimensions = 1536;
const maxCoordinates = 1024 * 1024;
const maxTopK = 20;
const demo = {
  curvature: 1,
  topK: 3,
  vectors: [
    { id: "coffee", vector: [0.22, 0.02] },
    { id: "espresso", vector: [0.55, 0.04] },
    { id: "latte", vector: [0.56, 0.12] },
    { id: "tea", vector: [-0.18, 0.05] },
    { id: "black-tea", vector: [-0.48, 0.13] },
  ],
  query: [0.50, 0.07],
};
function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}
const invalid = (message) => fail("PELORUS_INPUT_INVALID", message);
function flags(args) {
  if (args.length === 1 && (args[0] === "--help" || args[0] === "-h")) return { help: true };
  if (!args.includes("--enable-experimental"))
    fail("PELORUS_DISABLED", "This experiment is off. To run it once, pass --enable-experimental; see --help.");
  if (args.length === 2 && args.includes("--demo")) return { demo: true };
  if (args.length === 3 && args.filter(x => x === "--enable-experimental").length === 1) {
    const pair = args.filter(x => x !== "--enable-experimental");
    if (pair[0] === "--input" && pair[1] && !pair[1].startsWith("--")) return { path: pair[1] };
  }
  return invalid("Select exactly one of --demo and --input; see --help.");
}
function readInput(path) {
  // Open only the explicit path. Bound actual bytes even if the file changes while reading.
  let fd;
  try {
    fd = openSync(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > fileLimit)
      return invalid("Input must be a regular JSON file no larger than 16 MiB.");
    const buffer = Buffer.allocUnsafe(stat.size + 1);
    let read = 0;
    while (read < buffer.length) {
      const n = readSync(fd, buffer, read, buffer.length - read, read);
      if (!n) break;
      read += n;
    }
    if (read > stat.size) return invalid("Input changed while reading.");
    return JSON.parse(buffer.subarray(0, read).toString("utf8").replace(/^\uFEFF/, ""));
  } catch (error) {
    if (error.code === "PELORUS_INPUT_INVALID") throw error;
    return invalid("Cannot read the selected JSON file.");
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}
function validate(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return invalid("Expected a JSON object.");
  const { curvature, vectors, query, topK = 5 } = raw;
  if (!Number.isFinite(curvature) || curvature < 1e-6 || curvature > 1e6)
    return invalid("curvature must be between 0.000001 and 1000000.");
  if (!Array.isArray(vectors) || !vectors.length || vectors.length > maxRows)
    return invalid("vectors must have 1–4096 rows.");
  const dim = query?.length;
  if (!Array.isArray(query) || !dim || dim > maxDimensions || (vectors.length + 1) * dim > maxCoordinates)
    return invalid("Use 1–1536 dimensions and at most 1048576 total coordinates.");
  if (!Number.isInteger(topK) || topK < 1 || topK > maxTopK)
    return invalid("topK must be an integer from 1 to 20.");
  function vector(xs) {
    if (!Array.isArray(xs) || xs.length !== dim || !xs.every(Number.isFinite))
      return invalid("All vectors must have the query width and finite numeric coordinates.");
    const v = xs.map(Math.fround);
    const norm2 = v.reduce((s, x) => s + x * x, 0);
    if (!(norm2 > 0 && curvature * norm2 < 1))
      return invalid("Each float32 vector must be nonzero and satisfy curvature * squared norm < 1.");
    return { v, norm: Math.sqrt(norm2) };
  }
  const ids = new Set();
  const rows = vectors.map((row) => {
    if (!row || typeof row.id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(row.id) || ids.has(row.id))
      return invalid("IDs must be unique and 1–80 characters (ASCII letters/digits, dot, underscore, colon, hyphen).");
    ids.add(row.id);
    return { id: row.id, ...vector(row.vector) };
  });
  return { dim, rows, query: vector(query), curvature, k: Math.min(topK, rows.length) };
}
async function run({ dim, rows, query, curvature, k }) {
  const { TriviumDB } = await import("triviumdb");
  const root = resolve(tmpdir());
  const temp = mkdtempSync(join(root, "dsh-trivium-pelorus-"));
  let db;
  try {
    db = new TriviumDB(join(temp, "experiment.tdb"), { dim, dtype: "f32", autoBuildQuiver: false, syncMode: "off" });
    rows.forEach((row, index) => db.insertWithId(index + 1, row.v, {}));
    const request = (value) => JSON.parse(db.pelorusRequest(JSON.stringify(value)));
    request({ operation: "build", config: { curvature, navigation: "exact" } });
    const search = (exact) => {
      const { hits } = request({ operation: "search", vector: query.v, options: { exact, top_k: k } });
      const seen = new Set();
      return hits.map(({ id, distance }) => {
        const index = Number(id) - 1;
        if (!rows[index] || seen.has(index) || !Number.isFinite(distance))
          fail("PELORUS_RESULT_INVALID", "Pelorus returned an invalid candidate.");
        seen.add(index);
        return { id: rows[index].id, distance };
      });
    };
    const ann = search(false);
    const exact = search(true);
    const cosine = rows.map((row, index) => ({
      id: row.id, index,
      similarity: Math.max(-1, Math.min(1, row.v.reduce((s, x, i) => s + x * query.v[i], 0) / (row.norm * query.norm))),
    })).sort((a, b) => b.similarity - a.similarity || a.index - b.index)
      .slice(0, k).map(({ id, similarity }) => ({ id, similarity }));
    const found = new Set(exact.map(({ id }) => id));
    return { ok: true, experimental: true, candidatesOnly: true, rows: rows.length, dimensions: dim, curvature,
      topK: k, ann, exact, cosine, annRecallVsExact: exact.length ? ann.filter(({ id }) => found.has(id)).length / exact.length : null };
  } finally {
    try { db?.close(); } finally {
      if (dirname(resolve(temp)) !== root) fail("PELORUS_CLEANUP", "Temporary index cleanup refused.");
      rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
    }
  }
}

try {
  const choice = flags(process.argv.slice(2));
  if (choice.help) console.log(help);
  else console.log(JSON.stringify(await run(validate(choice.demo ? demo : readInput(choice.path)))));
} catch (error) {
  const code = typeof error.code === "string" && error.code.startsWith("PELORUS_") ? error.code : "PELORUS_FAILED";
  // Do not echo arbitrary input, paths, vectors, or native error strings.
  console.error(JSON.stringify({ ok: false, code, message: code === "PELORUS_FAILED" ? "The local Pelorus experiment failed." : error.message }));
  process.exitCode = 1;
}
