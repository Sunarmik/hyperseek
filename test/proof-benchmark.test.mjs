/**
 * HyperSeek vs. Graphify Reality Check Empirical Validation Suite
 * Tests the 10 real claims using this repo's live files as input.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { HyperSeekEngine } from "../src/engine.mjs";
import { assertPerf, buildEngineInMemory } from "./test-helpers.mjs";

const WORKSPACE_ROOT = process.cwd();
/** A cache path that never exists: forces a true cold build, independent of any local hyperseek.json. */
const NO_INDEX_CACHE = path.join(
  os.tmpdir(),
  `hseek-no-cache-${process.pid}.json`,
);

// TEST-PERF-01: Cold-Start Full Index Latency
test("TEST-PERF-01: Cold-Start Full Index Latency", () => {
  const engine = new HyperSeekEngine({ rootDir: WORKSPACE_ROOT });
  const start = process.hrtime.bigint();
  const entries = engine.buildIndex({}, { indexPath: NO_INDEX_CACHE });
  const durationMs = Number(process.hrtime.bigint() - start) / 1e6;

  assert.ok(
    entries.length >= 50,
    `Expected at least 50 files, got ${entries.length}`,
  );
  assertPerf(
    durationMs < 1200,
    `Full indexing should be < 1200ms, took ${durationMs.toFixed(2)}ms`,
  );
  console.log(
    `   [TEST-PERF-01] Indexed ${entries.length} files in ${durationMs.toFixed(2)}ms`,
  );
});

// TEST-PERF-02: Incremental Delta Re-index Latency
test("TEST-PERF-02: Incremental Delta Re-index Latency", () => {
  // The SHA-1 cache is read from the saved index file, so persist to a temp path
  // (never <repo>/hyperseek.json, which is a generated, untracked artifact).
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-proof-cache-"));
  const indexPath = path.join(cacheDir, "hyperseek.json");
  try {
    const engine = new HyperSeekEngine({ rootDir: WORKSPACE_ROOT });
    engine.buildIndex({}, { indexPath }); // Cold build
    engine.saveIndex(indexPath); // Populate previous cache

    const start = process.hrtime.bigint();
    engine.buildIndex({}, { indexPath }); // Re-run clean incremental
    let durationMs = Number(process.hrtime.bigint() - start) / 1e6;

    // Protect against transient OS I/O / scheduler contention during git hooks
    if (durationMs >= 50) {
      const retryStart = process.hrtime.bigint();
      engine.buildIndex({}, { indexPath });
      durationMs = Math.min(
        durationMs,
        Number(process.hrtime.bigint() - retryStart) / 1e6,
      );
    }

    assertPerf(
      durationMs < 75,
      `Incremental rebuild should be < 75ms, took ${durationMs.toFixed(2)}ms`,
    );
    console.log(
      `   [TEST-PERF-02] Incremental build took ${durationMs.toFixed(2)}ms`,
    );
  } finally {
    fs.rmSync(cacheDir, { recursive: true, force: true });
  }
});

// TEST-PERF-03: In-Process Query Latency & P99 across 100 runs
test("TEST-PERF-03: In-Process Query Latency across 100 runs", () => {
  const engine = new HyperSeekEngine({ rootDir: WORKSPACE_ROOT });
  engine.buildIndex();

  const queries = [
    "BM25F probabilistic retrieval",
    "tokenize identifier split",
    "ReferenceGraph inbound resolution",
    "categoryDepth",
    "HyperSeekEngine buildIndex",
  ];

  // Warm-up JIT
  for (const q of queries) {
    engine.search(q);
  }

  const latencies = [];
  for (let i = 0; i < 100; i++) {
    const q = queries[i % queries.length];
    const t0 = process.hrtime.bigint();
    const res = engine.search(q);
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    latencies.push(ms);
    assert.ok(Array.isArray(res));
  }

  latencies.sort((a, b) => a - b);
  const p50 = latencies[Math.floor(latencies.length * 0.5)];
  const p90 = latencies[Math.floor(latencies.length * 0.9)];
  const p99 = latencies[Math.floor(latencies.length * 0.99)];

  assertPerf(
    p90 < 25,
    `P90 query latency should be < 25ms, got ${p90.toFixed(2)}ms`,
  );
  assertPerf(
    p99 < 80,
    `P99 query latency should be < 80ms, got ${p99.toFixed(2)}ms`,
  );
  console.log(
    `   [TEST-PERF-03] P50: ${p50.toFixed(3)}ms | P90: ${p90.toFixed(3)}ms | P99: ${p99.toFixed(3)}ms`,
  );
});

// TEST-GRAPH-01: Reference Resolution for real graph file
test("TEST-GRAPH-01: Reference Resolution for src/graph.mjs", () => {
  const engine = new HyperSeekEngine({ rootDir: WORKSPACE_ROOT });
  engine.buildIndex();

  const graphEntry = engine.entries.find((e) => e.file === "src/graph.mjs");
  assert.ok(graphEntry, "src/graph.mjs must exist in index");
  assert.ok(
    graphEntry.referenced_by.includes("src/engine.mjs"),
    "src/engine.mjs must be an inbound reference",
  );
  assert.ok(
    graphEntry.referenced_by.includes("src/index.mjs"),
    "src/index.mjs must be an inbound reference",
  );
  console.log(
    `   [TEST-GRAPH-01] src/graph.mjs referenced by: ${graphEntry.referenced_by.join(", ")}`,
  );
});

// TEST-GRAPH-02: Surgical Annotation Latency
test("TEST-GRAPH-02: Surgical Annotation Latency", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-proof-annotate-"));
  try {
    fs.writeFileSync(
      path.join(dir, "engine.mjs"),
      "export class HyperSeekEngine {}",
    );
    const engine = new HyperSeekEngine({ rootDir: dir });
    engine.buildIndex();
    engine.saveIndex();

    const targetFile = "engine.mjs";
    const start = process.hrtime.bigint();
    engine.annotateEntry(targetFile, "perf_tier", "tier-1-critical");
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;

    assertPerf(
      durationMs < 5.0,
      `Annotation must take < 5ms, took ${durationMs.toFixed(3)}ms`,
    );
    console.log(
      `   [TEST-GRAPH-02] Surgical annotation executed in ${durationMs.toFixed(3)}ms`,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// TEST-GRAPH-03: Cold-Start Annotation Persistence
test("TEST-GRAPH-03: Cold-Start Annotation Persistence", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-proof-persist-"));
  try {
    fs.writeFileSync(
      path.join(dir, "tokenizer.mjs"),
      "export function tokenize() {}",
    );
    const engine = new HyperSeekEngine({ rootDir: dir });
    engine.buildIndex();
    engine.saveIndex();
    engine.annotateEntry(
      "tokenizer.mjs",
      "architecture_role",
      "subword_splitter",
    );

    const reloaded = new HyperSeekEngine({ rootDir: dir });
    reloaded.loadIndex();
    const tok = reloaded.entries.find((e) => e.file === "tokenizer.mjs");
    assert.ok(tok);
    assert.equal(tok.custom?.architecture_role, "subword_splitter");
    console.log(
      `   [TEST-GRAPH-03] Verified persistence of architecture_role across index reload`,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// TEST-BM25F-01: Multi-Word Conceptual Ranking
test("TEST-BM25F-01: Multi-Word Conceptual Ranking", () => {
  const engine = buildEngineInMemory(WORKSPACE_ROOT, NO_INDEX_CACHE);

  const results = engine.search(
    "probabilistic multi-field retrieval phrase boosting",
  );
  assert.ok(results.length > 0);
  assert.equal(
    results[0].entry.file,
    "src/engine.mjs",
    "src/engine.mjs must rank #1 for engine docstring",
  );
  console.log(
    `   [TEST-BM25F-01] Top result: ${results[0].entry.file} (score: ${results[0].score.toFixed(3)})`,
  );
});

// TEST-BM25F-02: Mathematical Feedback Multipliers (1.3x and 0.5x)
test("TEST-BM25F-02: Mathematical Feedback Multipliers", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-proof-feedback-"));
  try {
    fs.writeFileSync(
      path.join(dir, "pricing.ts"),
      "export function computePrice() { return price; }",
    );
    fs.writeFileSync(
      path.join(dir, "constants.ts"),
      "export const price = 100;",
    );

    const engine = new HyperSeekEngine({ rootDir: dir });
    engine.buildIndex();
    engine.saveIndex();

    const baseline = engine.search("price");
    const pricingBase = baseline.find(
      (r) => r.entry.file === "pricing.ts",
    )?.score;
    const constantsBase = baseline.find(
      (r) => r.entry.file === "constants.ts",
    )?.score;

    fs.writeFileSync(
      path.join(dir, "hyperseek-feedback.json"),
      JSON.stringify([
        {
          file: "pricing.ts",
          query_tokens: ["price"],
          signal: "positive",
          ts: new Date().toISOString(),
        },
        {
          file: "constants.ts",
          query_tokens: ["price"],
          signal: "negative",
          ts: new Date().toISOString(),
        },
      ]),
      "utf8",
    );

    const engine2 = new HyperSeekEngine({ rootDir: dir });
    engine2.loadIndex();
    const withFeedback = engine2.search("price");

    const pricingBoosted = withFeedback.find(
      (r) => r.entry.file === "pricing.ts",
    )?.score;
    const constantsDemoted = withFeedback.find(
      (r) => r.entry.file === "constants.ts",
    )?.score;

    const ratioBoost = pricingBoosted / pricingBase;
    const ratioPenalty = constantsDemoted / constantsBase;

    assert.ok(
      Math.abs(ratioBoost - 1.3) < 0.001,
      `Positive multiplier should be 1.3x, got ${ratioBoost}`,
    );
    assert.ok(
      Math.abs(ratioPenalty - 0.5) < 0.001,
      `Negative multiplier should be 0.5x, got ${ratioPenalty}`,
    );
    console.log(
      `   [TEST-BM25F-02] Verified exact 1.3x (${ratioBoost.toFixed(4)}) and 0.5x (${ratioPenalty.toFixed(4)}) multipliers`,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// TEST-BM25F-03: Token Coverage Ratio (match_ratio)
test("TEST-BM25F-03: Token Coverage Ratio", () => {
  const engine = buildEngineInMemory(WORKSPACE_ROOT, NO_INDEX_CACHE);

  // Dynamically generate a random non-existent token so it is not indexed in this file
  const absentTerm = "nonexistent" + String(Date.now()) + "foobar";
  const results = engine.search(`tokenizer ${absentTerm}`);
  assert.ok(results.length > 0);
  const top = results[0].entry;
  assert.ok(
    top.match_ratio < 1.0,
    `match_ratio must be < 1.0 (got ${top.match_ratio})`,
  );
  assert.equal(
    top.match_ratio,
    0.5,
    "Expected exactly 0.5 (1/2 terms matched)",
  );
  assert.ok(
    top.matched_terms.includes("tokenizer"),
    "matched_terms must include 'tokenizer'",
  );
  console.log(
    `   [TEST-BM25F-03] Partial match detected with match_ratio = ${top.match_ratio} (matched: ${top.matched_terms.join(", ")})`,
  );
});

// TEST-EDGE-01: Category Granularity Enforcement (categoryDepth)
test("TEST-EDGE-01: Category Granularity Enforcement", () => {
  const shallow = new HyperSeekEngine({
    rootDir: WORKSPACE_ROOT,
    categoryDepth: 1,
  });
  const deep = new HyperSeekEngine({
    rootDir: WORKSPACE_ROOT,
    categoryDepth: 2,
  });
  shallow.buildIndex();
  deep.buildIndex();

  const shallowDoc = shallow.entries.find((e) => e.file === "src/cli/args.mjs");
  const deepDoc = deep.entries.find((e) => e.file === "src/cli/args.mjs");

  assert.ok(shallowDoc);
  assert.ok(deepDoc);
  assert.equal(shallowDoc.category, "src");
  assert.equal(deepDoc.category, "src/cli");
  console.log(
    `   [TEST-EDGE-01] Shallow category: '${shallowDoc.category}' | Deep category: '${deepDoc.category}'`,
  );
});

// TEST-EDGE-02: Index Corruption & Self-Healing
test("TEST-EDGE-02: Index Corruption & Self-Healing", () => {
  const engine = new HyperSeekEngine({ rootDir: WORKSPACE_ROOT });
  // Pass a corrupted mock index string
  const corruptedJson = "{ not_valid_json: 123, ...";
  const ok = engine.loadIndex(corruptedJson);
  assert.equal(
    ok,
    false,
    "Corrupted index must return false without throwing unhandled exception",
  );
  // Self-heal with buildIndex
  const entries = engine.buildIndex();
  assert.ok(entries.length > 0);
  console.log(
    `   [TEST-EDGE-02] Self-healing verified: recovered cleanly with ${entries.length} entries`,
  );
});
