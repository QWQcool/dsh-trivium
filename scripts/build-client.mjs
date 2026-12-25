#!/usr/bin/env node
/** Deterministically assemble lib/client.js from modular src/client/*.js slices. */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC_DIR = join(ROOT, "src", "client");
const OUT_FILE = join(ROOT, "lib", "client.js");
const checkOnly = process.argv.includes("--check");

const parts = readdirSync(SRC_DIR)
  .filter((name) => name.endsWith(".js"))
  .sort();

if (!parts.length) {
  console.error("No source parts found in src/client/");
  process.exit(1);
}

const assembled = parts.map((name) => readFileSync(join(SRC_DIR, name), "utf8")).join("");

if (checkOnly) {
  const current = readFileSync(OUT_FILE, "utf8");
  if (current !== assembled) {
    console.error("lib/client.js is out of sync with src/client/*.js. Run: node scripts/build-client.mjs");
    process.exit(1);
  }
  console.log(`ok lib/client.js matches ${parts.length} src/client parts (${Buffer.byteLength(assembled, "utf8")} bytes)`);
} else {
  writeFileSync(OUT_FILE, assembled, "utf8");
  console.log(`built lib/client.js from ${parts.length} src/client parts (${Buffer.byteLength(assembled, "utf8")} bytes)`);
}
