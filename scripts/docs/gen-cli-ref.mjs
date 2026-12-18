#!/usr/bin/env node
/**
 * HyperSeek CLI Reference Generator.
 * Renders the command registry into canonical markdown documentation.
 *
 * Usage:
 *   node scripts/docs/gen-cli-ref.mjs           # writes website/docs/07-cli-reference.md
 *   node scripts/docs/gen-cli-ref.mjs --check   # verifies website/docs/07-cli-reference.md has not drifted
 *   node scripts/docs/gen-cli-ref.mjs --stdout  # writes to stdout
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderCliReference } from "../../src/docs.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const TARGET_FILE = path.join(ROOT, "website", "docs", "07-cli-reference.md");

const PREAMBLE_MARKER = "## Commands & Usage Syntax";

export function generateDoc(existingContent = "") {
  const preamble = (existingContent && existingContent.includes(PREAMBLE_MARKER))
    ? existingContent.slice(0, existingContent.indexOf(PREAMBLE_MARKER))
    : "# CLI Command Reference\n\n";
  return `${preamble}## Commands & Usage Syntax\n${renderCliReference({ commandsOnly: true })}`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const isCheck = args.includes("--check");
  const isStdout = args.includes("--stdout");

  const existing = fs.existsSync(TARGET_FILE) ? fs.readFileSync(TARGET_FILE, "utf8") : "";
  const generated = generateDoc(existing);

  if (isStdout) {
    process.stdout.write(generated);
    process.exit(0);
  }

  if (isCheck) {
    if (existing !== generated) {
      console.error(`❌ Drift detected in ${path.relative(ROOT, TARGET_FILE)}! Run 'node scripts/docs/gen-cli-ref.mjs' to regenerate.`);
      process.exit(1);
    }
    console.log(`✅ ${path.relative(ROOT, TARGET_FILE)} is up to date.`);
    process.exit(0);
  }

  fs.writeFileSync(TARGET_FILE, generated, "utf8");
  console.log(`✅ Generated ${path.relative(ROOT, TARGET_FILE)} from CLI command registry.`);
}
