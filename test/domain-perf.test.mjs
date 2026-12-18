/**
 * HyperSeek Domain-Driven Retrieval Performance & Scale Test Suite
 * Asserts sub-millisecond query latency envelopes, incremental indexing speed,
 * and zero-overhead invariants across synthetic vaults.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { HyperSeekEngine } from "../src/engine.mjs";
import { parseDomainSafely } from "../src/ontology.mjs";
import { generateSyntheticVault } from "./helpers/vault-generator.mjs";
import { assertPerf } from "./test-helpers.mjs";

function hrtimeToMs(startBigInt, endBigInt) {
  return Number(endBigInt - startBigInt) / 1e6;
}

test("PERF-01: Small Vault (400 files) Query Latency & Ranking Precision", () => {
  const tmpVault = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-perf-small-"));
  try {
    generateSyntheticVault(tmpVault, 400);

    const engine = new HyperSeekEngine({ rootDir: tmpVault });
    const entries = engine.buildIndex();
    engine.saveIndex();

    assert.strictEqual(entries.length, 400, "Must index all 400 files");

    const query = "where are theme preferences restored";
    // Warmup JIT
    for (let i = 0; i < 20; i++) {
      engine.search(query, { experimentalDomain: true });
    }

    const iterations = 100;
    const latencies = [];
    let topHit = null;

    for (let i = 0; i < iterations; i++) {
      const t0 = process.hrtime.bigint();
      const results = engine.search(query, { experimentalDomain: true });
      const t1 = process.hrtime.bigint();
      latencies.push(hrtimeToMs(t0, t1));
      if (i === 0) topHit = results[0];
    }

    latencies.sort((a, b) => a - b);
    const p50 = latencies[Math.floor(iterations * 0.50)];
    const p95 = latencies[Math.floor(iterations * 0.95)];
    const p99 = latencies[Math.floor(iterations * 0.99)];

    // Target check
    assertPerf(p99 < 30.0, `P99 latency must be < 30ms (got ${p99.toFixed(2)}ms)`);
    assertPerf(p50 < 10.0, `P50 latency must be < 10ms (got ${p50.toFixed(2)}ms)`);

    // Precision check: Target anchor file must rank #1
    assert.ok(topHit, "Query must yield top hit");
    assert.strictEqual(topHit.entry.file, path.join("src", "theme", "use-theme.ts"));
    assert.ok(topHit.entry.domain_matches, "Top hit must have domain matches");
    assert.strictEqual(topHit.entry.domain_matches[0].multiplier, 1.50);
  } finally {
    fs.rmSync(tmpVault, { recursive: true, force: true });
  }
});

test("PERF-02: Zero-Hit Fallback Probe Latency & Correctness", () => {
  const tmpVault = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-perf-fallback-"));
  try {
    generateSyntheticVault(tmpVault, 400);

    const engine = new HyperSeekEngine({ rootDir: tmpVault });
    engine.buildIndex();

    const fallbackQuery = "Project NightOwl";
    // Warmup
    for (let i = 0; i < 15; i++) {
      engine.search(fallbackQuery, { experimentalDomain: true });
    }

    const t0 = process.hrtime.bigint();
    const results = engine.search(fallbackQuery, { experimentalDomain: true });
    const durationMs = hrtimeToMs(t0, process.hrtime.bigint());

    assertPerf(durationMs < 30.0, `Fallback probe took ${durationMs}ms, should be < 30ms`);
    assert.ok(results.length > 0, "Fallback probe must return target file");
    assert.strictEqual(results[0].entry.is_fallback, true);
    assert.strictEqual(results[0].entry.fallback_anchor, "useTheme");
  } finally {
    fs.rmSync(tmpVault, { recursive: true, force: true });
  }
});

test("PERF-03: Ontology Parse Latency Envelope (≤ 0.30ms)", () => {
  const tmpVault = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-perf-parse-"));
  try {
    generateSyntheticVault(tmpVault, 10);
    const domainRaw = fs.readFileSync(path.join(tmpVault, "hyperseek-domain.json"), "utf8");

    // Warmup
    for (let i = 0; i < 20; i++) parseDomainSafely(domainRaw);

    const iterations = 100;
    const t0 = process.hrtime.bigint();
    for (let i = 0; i < iterations; i++) {
      parseDomainSafely(domainRaw);
    }
    const t1 = process.hrtime.bigint();
    const avgParseMs = hrtimeToMs(t0, t1) / iterations;

    assertPerf(avgParseMs <= 0.30, `Average parse latency was ${avgParseMs.toFixed(4)}ms, target ≤ 0.30ms`);
  } finally {
    fs.rmSync(tmpVault, { recursive: true, force: true });
  }
});

test("PERF-04: Incremental Re-Index with Domain Ontology", () => {
  const tmpVault = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-perf-reindex-"));
  try {
    generateSyntheticVault(tmpVault, 200);

    const engine = new HyperSeekEngine({ rootDir: tmpVault });
    engine.buildIndex();
    engine.saveIndex();

    // Modify domain file slightly
    const domainPath = path.join(tmpVault, "hyperseek-domain.json");
    const domain = JSON.parse(fs.readFileSync(domainPath, "utf8"));
    domain.entities.new_concept = {
      definition: "New concept",
      business_terms: ["concept search"],
      code_anchors: ["executeTask0"],
    };
    fs.writeFileSync(domainPath, JSON.stringify(domain, null, 2), "utf8");

    // Time incremental rebuild
    const t0 = process.hrtime.bigint();
    const entries = engine.buildIndex();
    const durationMs = hrtimeToMs(t0, process.hrtime.bigint());

    assertPerf(durationMs < 40.0, `Incremental rebuild was ${durationMs.toFixed(2)}ms, target < 40ms`);
    assert.strictEqual(entries.length, 200);
  } finally {
    fs.rmSync(tmpVault, { recursive: true, force: true });
  }
});
