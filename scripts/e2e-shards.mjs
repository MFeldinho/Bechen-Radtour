import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const specDir = resolve(root, "tests/e2e");

function mappingPath(argv) {
  const flag = argv.indexOf("--mapping");
  if (flag === -1) return resolve(specDir, "shards.json");
  const value = argv[flag + 1];
  if (!value) {
    console.error("missing --mapping path");
    process.exit(1);
  }
  return resolve(value);
}

function loadMapping(path) {
  const parsed = JSON.parse(readFileSync(path, "utf8"));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("shard mapping must be an object");
  }
  return parsed;
}

function specFiles(dir = specDir, prefix = "") {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (entry.name === "game.spec.ts-snapshots" || entry.name === "node_modules") continue;
      found.push(...specFiles(resolve(dir, entry.name), relative));
      continue;
    }
    if (/\.(spec|test)\.(ts|js|mts|cts|mjs|cjs)$/.test(entry.name)) found.push(relative);
  }
  return found.sort();
}

function check(mapping) {
  const errors = [];
  const assigned = new Map();
  const shards = Object.keys(mapping).sort();
  if (shards.join(",") !== "1,2,3") {
    errors.push(`expected shards 1,2,3, got ${shards.join(",") || "(none)"}`);
  }
  for (const shard of shards) {
    const files = mapping[shard];
    if (!Array.isArray(files) || files.length === 0) {
      errors.push(`shard ${shard} has no files`);
      continue;
    }
    for (const file of files) {
      if (typeof file !== "string" || file.includes("\\") || file.includes("..") || !/\.(spec|test)\.(ts|js|mts|cts|mjs|cjs)$/.test(file)) {
        errors.push(`shard ${shard} has invalid file ${JSON.stringify(file)}`);
        continue;
      }
      if (!existsSync(resolve(specDir, file))) {
        errors.push(`assigned file missing: ${file}`);
      }
      const previous = assigned.get(file);
      if (previous) {
        errors.push(`${file} assigned to shards ${previous} and ${shard}`);
      } else {
        assigned.set(file, shard);
      }
    }
  }
  for (const file of specFiles()) {
    if (!assigned.has(file)) errors.push(`unassigned test file: ${file}`);
  }
  for (const file of assigned.keys()) {
    if (!specFiles().includes(file)) errors.push(`assigned file is not a spec: ${file}`);
  }
  return errors;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const argv = process.argv.slice(2);
const command = argv[0] === "filters" || argv[0] === "check" ? argv[0] : "check";

try {
  const mapping = loadMapping(mappingPath(argv));
  if (command === "check") {
    const errors = check(mapping);
    if (errors.length) {
      for (const error of errors) console.error(error);
      process.exit(1);
    }
    console.log("shard mapping ok");
    process.exit(0);
  }
  if (command === "filters") {
    const shard = argv.find((arg) => /^[123]$/.test(arg));
    if (!shard || !Array.isArray(mapping[shard])) {
      console.error("usage: node scripts/e2e-shards.mjs filters <1|2|3>");
      process.exit(1);
    }
    const errors = check(mapping);
    if (errors.length) {
      for (const error of errors) console.error(error);
      process.exit(1);
    }
    for (const file of mapping[shard]) {
      console.log(`tests/e2e/${escapeRegex(file)}$`);
    }
    process.exit(0);
  }
  console.error("usage: node scripts/e2e-shards.mjs check|filters");
  process.exit(1);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
