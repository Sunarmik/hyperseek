/**
 * Nanosecond-Precision Performance Benchmark for Domain-Driven Retrieval
 * Profiles query latency, P50/P90/P95/P99, incremental indexing, and lazy parse.
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { HyperSeekEngine } from "../src/engine.mjs";
import { parseDomainSafely } from "../src/ontology.mjs";
import { generateSyntheticVault } from "./helpers/vault-generator.mjs";

function hrtimeToMs(startBigInt, endBigInt) {
  return Number(endBigInt - startBigInt) / 1e6;
}

export async function runBenchmark(fileCount = 5000) {
  console.log(`\n======================================================`);
  console.log(`🚀 Running HyperSeek DDR Benchmark (Vault: ${fileCount} files)`);
  console.log(`======================================================`);

  const tmpVault = fs.mkdtempSync(path.join(os.tmpdir(), `hseek-perf-${fileCount}-`));

  try {
    const tGen0 = process.hrtime.bigint();
    generateSyntheticVault(tmpVault, fileCount);
    const tGen1 = process.hrtime.bigint();
    console.log(`📁 Generated synthetic vault in ${hrtimeToMs(tGen0, tGen1).toFixed(2)}ms`);

    // 1. Domain file parse latency
    const domainRaw = fs.readFileSync(path.join(tmpVault, "hyperseek-domain.json"), "utf8");
    const tParse0 = process.hrtime.bigint();
    const parseIters = 100;
    for (let i = 0; i < parseIters; i++) {
      parseDomainSafely(domainRaw);
    }
    const tParse1 = process.hrtime.bigint();
    const avgParseMs = hrtimeToMs(tParse0, tParse1) / parseIters;
    console.log(`⚡ Ontology Parse Latency: ${avgParseMs.toFixed(4)}ms (Target: ≤ 0.30ms)`);

    // 2. Full cold build
    const engine = new HyperSeekEngine({ rootDir: tmpVault });
    const tBuild0 = process.hrtime.bigint();
    const entries = engine.buildIndex();
    const tBuild1 = process.hrtime.bigint();
    engine.saveIndex();
    console.log(`📦 Cold Full Index: ${entries.length} files in ${hrtimeToMs(tBuild0, tBuild1).toFixed(2)}ms`);

    // 3. Incremental re-index
    const tInc0 = process.hrtime.bigint();
    engine.buildIndex();
    const tInc1 = process.hrtime.bigint();
    const incMs = hrtimeToMs(tInc0, tInc1);
    console.log(`🔄 Incremental Re-Index: ${incMs.toFixed(2)}ms (Target: ≤ 20ms)`);

    // 4. Query Latencies
    const query = "where are theme preferences restored";
    const iterations = 500;
    const latencies = [];

    // V8 JIT Warmup
    for (let i = 0; i < 25; i++) {
      engine.search(query, { experimentalDomain: true });
    }

    // Benchmark Measurement Loop
    for (let i = 0; i < iterations; i++) {
      const t0 = process.hrtime.bigint();
      const results = engine.search(query, { experimentalDomain: true });
      const t1 = process.hrtime.bigint();
      latencies.push(hrtimeToMs(t0, t1));
      if (i === 0 && results.length === 0) {
        throw new Error("Benchmark query returned 0 results");
      }
    }

    latencies.sort((a, b) => a - b);
    const p50 = latencies[Math.floor(iterations * 0.50)];
    const p90 = latencies[Math.floor(iterations * 0.90)];
    const p95 = latencies[Math.floor(iterations * 0.95)];
    const p99 = latencies[Math.floor(iterations * 0.99)];

    console.log(`\n📊 [BENCHMARK RESULTS: ${fileCount} Files]`);
    console.log(`   P50 Latency: ${p50.toFixed(3)}ms (Target: ≤ 0.45ms)`);
    console.log(`   P90 Latency: ${p90.toFixed(3)}ms (Target: ≤ 0.65ms)`);
    console.log(`   P95 Latency: ${p95.toFixed(3)}ms (Target: ≤ 0.75ms)`);
    console.log(`   P99 Latency: ${p99.toFixed(3)}ms (Target: ≤ 2.00ms)`);

    // 5. Zero-Hit Fallback Probe Latency
    const fallbackLatencies = [];
    const fallbackQuery = "Project NightOwl";
    for (let i = 0; i < 20; i++) engine.search(fallbackQuery, { experimentalDomain: true });
    for (let i = 0; i < 100; i++) {
      const fb0 = process.hrtime.bigint();
      const fbRes = engine.search(fallbackQuery, { experimentalDomain: true });
      const fb1 = process.hrtime.bigint();
      fallbackLatencies.push(hrtimeToMs(fb0, fb1));
      if (i === 0 && (!fbRes[0] || !fbRes[0].entry.is_fallback)) {
        throw new Error("Fallback probe failed to activate");
      }
    }
    fallbackLatencies.sort((a, b) => a - b);
    const fbP50 = fallbackLatencies[Math.floor(fallbackLatencies.length * 0.50)];
    console.log(`   Fallback Probe P50: ${fbP50.toFixed(3)}ms`);
    console.log(`======================================================\n`);

    return { p50, p95, p99, incMs, avgParseMs };
  } finally {
    try {
      fs.rmSync(tmpVault, { recursive: true, force: true });
    } catch {
      // ok
    }
  }
}

// Allow direct CLI invocation: node test/domain-perf.benchmark.mjs [count]
if (process.argv[1] && process.argv[1].endsWith("domain-perf.benchmark.mjs")) {
  const count = parseInt(process.argv[2] || "5000", 10);
  runBenchmark(count).catch((err) => {
    console.error("Benchmark failed:", err);
    process.exit(1);
  });
}
