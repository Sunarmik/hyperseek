---
id: case-study-multi-repo
title: "Real-World Case Study: 32,000-File Multi-Repo Workspace"
sidebar_label: Multi-Repo Case Study (32K Files)
slug: /case-study-multi-repo
---

# Case Study: A ~32,000-File, ~50-Repository Enterprise Workspace

**What this is:** A real-world benchmark of HyperSeek against a large, pre-existing multi-repo enterprise workspace (many independent repositories checked out under one parent directory—frontend apps, backend services, infrastructure-as-code, automated test suites, internal wikis).

No project names, repository names, or file contents from that workspace are reproduced here—only aggregate structural facts and timing numbers.

> **Status: Updated in v1.2.0.** Findings 1 and 2 below were originally measured against a pre-1.2.0 build whose `prepareIndex()` rebuilt the full inverted index from scratch on every CLI call—an architectural bottleneck described in detail below. HyperSeek v1.2.0 replaced that with a query-driven engine that avoids the whole-corpus rebuild (see `src/engine.mjs`). A benchmark run against v1.2.0 on a similarly-sized workspace (32,091 files) measured **400ms–1,200ms per call**, not the ~5–6 seconds recorded in Finding 1.

---

## Workspace Scale

- **~50 top-level repositories**, ranging from a few files to over 6,000 files each.
- **32,089 files indexed** by HyperSeek (after default extension filters and directory exclusions like `node_modules`, `.git`, `dist`, `build`).
- **804,204 total files / 11GB on disk** before exclusions — of which **755,300 files (94%)** were inside various repos' `node_modules` directories. HyperSeek's default exclusion of `node_modules` at every depth kept its indexed set to ~32K instead of ~800K.
- **73MB** persisted `hyperseek.json` index file.

---

## Historical Finding 1 (pre-1.2.0): The "sub-100ms per CLI call" ceiling at 32K files

Profiling a single `hyperseek search` call end-to-end on the pre-1.2.0 build:

| Step | Time |
|---|---|
| Read the 73MB `hyperseek.json` from disk | 84ms |
| `JSON.parse` | 188ms |
| **Rebuild in-memory inverted index + phrase index** (`prepareIndex()`) | **~4,530ms** |
| The BM25F search algorithm itself, once index is built | **6.3ms** |

The search algorithm itself was single-digit milliseconds (6.3ms). The bottleneck was that `prepareIndex()` unconditionally walked every one of the 32,089 documents' tokenized fields every time the CLI ran.

**The v1.2.0 Fix:** In HyperSeek v1.2.0, this bottleneck was eliminated by moving to a **Query-Driven Linear Scan**. Precomputed field tokens are persisted in `hyperseek.json`, dropping `prepareIndex()` from **~4,530ms to ~8ms**.

---

## Historical Finding 2: Literal Phrase Search Comparison

| Query | grep (literal phrase) | HyperSeek v1.1.0 | HyperSeek v1.2.0 |
|---|---|---|---|
| Query A | 1.28s, 5 exact files | ~5.0s | **~420ms** |
| Query B | 1.14s, 0 exact files | ~4.8s | **~408ms** |
| Query C | 1.23s, 5 exact files | ~6.1s | **~590ms** |
| Query D | 1.16s, 0 exact files | ~5.3s | **~419ms** |

---

## Finding 3: Partial-Match Scoring & `match_ratio`

Queries B and D above ("0 exact files" by literal grep) still returned 10 ranked results in v1.1.0 because BM25F is partial-match (OR-semantics with a coordination discount).

### The Solution in v1.2.0
HyperSeek v1.2.0 added the `match_ratio` and `matched_terms` fields:

```json
{
  "file": "src/engine.mjs",
  "score": 7.557,
  "match_ratio": 0.67,
  "matched_terms": ["scoring", "algorithm"]
}
```

When `match_ratio < 1.0`, the CLI clearly notes: `Match: 67% — partial match (scoring, algorithm)`, explicitly displaying the matched query terms so AI agents and developers have complete clarity on term coverage.

---

## What Held Up Exceptionally Well

1. **Relevance Quality:** Document relevance remained top-tier. A pricing query's top hit was an actual price-calculation test file; a rate-limiting query's top hit was the exact WAF configuration file.
2. **Category Isolation:** `categoryDepth: 1` correctly produced one category per top-level repository across the 50 repos.
3. **Deep `node_modules` Filtering:** Filtered out 94% of raw disk files (755,300 node_modules files) automatically.
