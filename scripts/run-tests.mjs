#!/usr/bin/env node
/**
 * Single source of truth for which test files run.
 * Used by `npm test` locally and in CI.
 * Does not rely on shell glob expansion (Node 18/20 `node --test` does not expand globs).
 *
 *   node scripts/run-tests.mjs          # default suite: correctness only, files run in parallel
 *   node scripts/run-tests.mjs --perf   # bench mode (npm run bench): HSEEK_PERF=1, serial, wall-clock budgets enforced
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/**
 * @param {string} cwd repository root
 * @returns {string[]} repo-relative test file paths, sorted
 */
export function listTestFiles(cwd = process.cwd()) {
  const files = [];
  const addDir = (relDir) => {
    const full = path.join(cwd, relDir);
    if (!fs.existsSync(full)) return;
    for (const name of fs.readdirSync(full).sort()) {
      if (name.endsWith(".test.mjs")) files.push(path.join(relDir, name));
    }
  };
  addDir("test");
  return files;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = listTestFiles();
  if (files.length === 0) {
    console.error("❌ No test files found under test/.");
    process.exit(1);
  }
  const perf = process.argv.includes("--perf");
  const passthrough = process.argv.slice(2).filter((a) => a !== "--perf");
  // Bench mode runs serially so timing budgets don't compete with sibling test files for CPU.
  const concurrency = perf ? ["--test-concurrency=1"] : [];
  const env = perf ? { ...process.env, HSEEK_PERF: "1" } : process.env;
  const run = spawnSync(process.execPath, ["--test", ...concurrency, ...passthrough, ...files], { stdio: "inherit", env });
  process.exit(run.status ?? 1);
}
