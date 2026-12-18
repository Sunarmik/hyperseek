---
id: benchmarks
title: "Benchmarks: HyperSeek vs. Grep, Ripgrep, Glob & Find"
sidebar_label: Strict & Semantic Benchmarks
slug: /benchmarks
---

# HyperSeek (`hseek`) vs. Grep, Glob, and Find: Comprehensive Strict & Semantic Benchmark Report

**Benchmark Date**: September 16, 2026  
**Environment**: Darwin arm64 (macOS) | Node.js v24 | HyperSeek v1.2.0 | Ripgrep 14.1.1 | BSD Grep | BSD Find  
**Workspace Architecture**: Enterprise Microservices Workspace  
**Single-Repo Scope**: `service-payment` (389 files, 959.5 KB index)  
**Multi-Repo Scope**: Entire Root Workspace (40+ microservices / repositories, 32,091 total indexed files, 83.5 MB index)  

---

## 1. Executive Summary

This study presents a rigorous empirical benchmark comparing **HyperSeek (`hseek`)** against standard Unix/CLI search and pattern-matching tools—**grep** (BSD), **ripgrep (`rg`)**, **find** (POSIX), and **glob** (path expansion)—evaluating two distinct retrieval paradigms:
1. **Strict Matching**: Searching for exact symbol identifiers, types, classes, config keys, and specific filenames.
2. **Semantic & Conceptual Retrieval**: Searching for multi-word technical concepts, intent-based queries, architectural workflows, and business logic where exact code names and line contiguities are unknown.

The benchmark was performed across two environments:
- **Within a Single Project Repository** (`service-payment`): Simulating day-to-day feature development in an isolated service (~400 files).
- **Across the Entire Multi-Repository Workspace** (40+ repositories): Simulating distributed system exploration, cross-service dependency tracing, and multi-repo codebases (~32,000 files).

### Key Takeaways

| Dimension | HyperSeek (`hseek`) | Ripgrep (`rg`) | BSD Grep (`grep -rn`) | Find (`find -name`) | Glob (`glob.glob`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Semantic & Multi-word Concepts** | **100% Success** (BM25F ranked) | **0% Success** (0 hits for concepts) | **0% Success** (0 hits for concepts) | **0% Success** (No content search) | **0% Success** (No content search) |
| **Multi-Repo Search Latency** | **400ms – 1,200ms** | 800ms – 1,150ms | **>120,000ms (TIMEOUT)** | 8,000ms – 18,800ms | 13,800ms |
| **Single-Repo Search Latency** | **50ms – 75ms** | 18ms – 32ms | 40ms – 55ms | 16ms – 18ms | 6ms – 7ms |
| **Output Quality** | **Top-10 Ranked** + Scores + Snippets + Metadata | Flat list of unranked lines | Flat list of unranked lines | Flat list of paths | Flat list of paths |
| **Noise on Broad Tokens** (e.g. `UNAUTHORIZED`) | **10 concise files** (Definitions at #1-#4) | **137 files** (>2,000 raw lines) | **>2,000 raw lines** | 0 files (unless in name) | 0 files (unless in name) |
| **LLM Context Consumption** | **~2.4 KB** (~600 tokens) | **~165 KB** (~41,000 tokens) | **~210 KB** (~52,000 tokens) | Low (paths only) | Low (paths only) |
| **Index Creation Overhead** | **92.9ms** (single) / **5.29s** (32k files) | None (Cold scan) | None (Cold scan) | None (Cold scan) | None (Cold scan) |

---

## 2. Architectural Comparison

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│  Precomputed BM25F Fields ──►  Fields: [file, name, summary, headings, keywords, body] │
│  Tokenization & Splitting ──►  Scores & ranks documents by relevance                   │
│  Knowledge Graph Engine   ──►  Tracks inbound/outbound references across services      │
└────────────────────────────────────────────────────────────────────────────────────────┘
       ▲                                 ▲                                 ▲
       │                                 │                                 │
┌──────┴────────────────┐       ┌────────┴──────────────┐       ┌──────────┴────────────┐
│      RIPGREP / GREP   │       │         FIND          │       │         GLOB          │
│ Byte-level linear     │       │ Directory inode walk. │       │ Wildcard pathname     │
│ regex scanner. Single │       │ Inspects path names & │       │ expansion. Pure       │
│ line boundary-bound.  │       │ timestamps. No index. │       │ directory matching.   │
└───────────────────────┘       └───────────────────────┘       └───────────────────────┘
```

1. **HyperSeek (`hseek`)**:
   - Maintains precomputed tokenized metadata (`hyperseek.json`) across document fields.
   - Uses the **BM25F probabilistic ranking algorithm** to compute relevance scores. Documents matching multiple query terms receive multiplicative boosts.
   - Preserves knowledge graph metadata (`references` and `referencedBy`), enabling architectural dependency queries.
2. **Ripgrep (`rg`)**:
   - State-of-the-art Rust byte scanner using finite automata regex engines. Fast for exact literal strings, but strictly operates line-by-line.
3. **BSD / POSIX Grep**:
   - Single-threaded recursive file scanner. On large codebases (32,000+ files), incurs severe I/O latency.
4. **Find & Glob**:
   - Path/inode matching without file content visibility.

---

## 3. Indexing & Storage Efficiency Benchmark

| Environment | Indexed Files | Index Generation Time | Index File Size | Index Size per File |
| :--- | :--- | :--- | :--- | :--- |
| **Single Repo (`service-payment`)** | 389 files | **92.9 ms** | 959.5 KB | ~2.46 KB / file |
| **Multi-Repo Workspace** | 32,091 files | **5,293.1 ms (~5.29 s)** | 83.5 MB | ~2.60 KB / file |

---

## 4. Single-Repository Benchmark (`service-payment`)

### Semantic & Conceptual Retrieval (Single-Repo)

| Test ID | Conceptual Search Query | hseek Latency | rg Latency | grep Latency | hseek Hits | rg Hits | hseek Top-1 Match |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **SR-SEM1** | *"stripe webhook signature validation"* | 54.60 ms | 18.43 ms | 40.00 ms | **10** | 0 | `validateStripeWebhookEvent.ts` |
| **SR-SEM2** | *"payment transaction search and retrieval dao"* | 58.27 ms | 18.08 ms | 40.00 ms | **10** | 0 | `searchPaymentTransactions.ts` |
| **SR-SEM3** | *"multi region active check failover status"* | 57.48 ms | 32.33 ms | 40.00 ms | **10** | 0 | `checkActiveRegion.ts` |
| **SR-SEM4** | *"serverless lambda error handling response builder"* | 59.81 ms | 30.26 ms | 40.00 ms | **10** | 0 | `responseBuilder.ts` |
| **SR-SEM5** | *"stripe customer payment intent error handling"* | 59.32 ms | 19.79 ms | 40.00 ms | **10** | 0 | `stripeErrorUtil.ts` |

---

## 5. Multi-Repository Benchmark (32,091 Files across 40+ Repos)

### Semantic & Conceptual Retrieval (Multi-Repo)

| Test ID | Conceptual Search Intent | hseek Latency | rg Latency | BSD grep | hseek Hits | rg Hits | hseek Top Result Resolved |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **MR-SEM1** | *"jwt token authorization middleware policy verification"* | **969.45 ms** | 1,100.74 ms | TIMEOUT | **10 (Ranked)** | 1 (Noise) | `service-authorizer` & `service-api-authorizer` |
| **MR-SEM2** | *"make failover region active step function"* | **1,045.09 ms** | 834.83 ms | TIMEOUT | **10 (Ranked)** | 1 | `service-commerce` & `service-failover` |
| **MR-SEM3** | *"stripe webhook signature verification handling"* | **765.15 ms** | 1,062.08 ms | TIMEOUT | **10 (Ranked)** | 0 | `service-payment/src/core/validators/validateStripeWebhookEvent.ts` |
| **MR-SEM4** | *"tenant context configuration cache middleware"* | **853.49 ms** | 1,172.02 ms | TIMEOUT | **10 (Ranked)** | 0 | `service-tenant/src/middlewares/invalidateCache` |
| **MR-SEM5** | *"credit application submission applicant validation"* | **693.56 ms** | 988.73 ms | TIMEOUT | **10 (Ranked)** | 0 | `service-creditapp/src/creditApps/functions/lookupCreditApp.ts` |

---

## 6. Token Economics & LLM Efficiency

| Metric | HyperSeek (`hseek --json`) | Ripgrep (`rg -l` or raw) | BSD Grep (`grep -rn`) |
| :--- | :--- | :--- | :--- |
| **Output Format** | Structured JSON with Rank, Score, Category, Snippet | Raw unranked text lines | Raw unranked text lines |
| **Payload Size (Query: `UNAUTHORIZED`)** | **2.6 KB** | **158.4 KB** | **212.0 KB** |
| **Estimated LLM Token Cost** | **~650 tokens** | **~39,600 tokens** | **~53,000 tokens** |
| **Context Consumption (% of 128k Window)** | **< 0.5%** | **~31%** | **~41%** |
