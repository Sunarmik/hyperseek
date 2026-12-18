---
id: release-report-v2-0-0
title: HyperSeek v2.0.0 Release Report
sidebar_label: Release Report (v2.0.0)
slug: /release-report-v2-0-0
---

# HyperSeek v2.0.0 Release Report

**Release Date:** 2026-09-28  
**Release Tag:** `v2.0.0`  
**Compatibility:** Node.js `>= 18.0.0` · Zero Runtime Dependencies  
**Test Suite:** 133 tests · 0 failures · ~700ms  

---

## Highlights

- **Domain-Driven Retrieval & Ubiquitous Language Mapper (DDR/ULM)**:
  Bridges the persistent vocabulary gap between product managers, domain experts, and engineers. Queries utilizing business terminology (e.g. `"theme preference"`, `"chargeback hold"`) automatically resolve canonical code anchors (`useTheme`, `applyChargebackHold`) with a **1.50x deterministic affinity boost** or architectural concepts with a **1.25x boost** without heavy vector models or external APIs.
- **Stage 3 Zero-Hit Fallback Probing**:
  Queries using unfamiliar internal team jargon or ticket acronyms that produce zero lexical BM25F matches are automatically rescued by probing mapped canonical code anchors, providing instant orientation with zero false negatives.
- **Full Domain CLI Management Suite (`hseek domain`) & 7 Starter Presets**:
  Manage local domain ontologies with `hseek domain init [--preset=<preset>]` (supporting 7 presets: `ai`, `fintech`, `web`, `health`, `ecommerce`, `devops`, and `hyperseek`), `hseek domain add`, `hseek domain list`, `hseek domain check` (detecting dead code anchors and keyword hijack warnings), and `hseek domain remove`.
- **Ready-to-Use Repository Domain Ontology**:
  HyperSeek ships out-of-the-box with a pre-configured `hyperseek-domain.json` mapping its own ubiquitous language (`bm25f_ranking`, `ubiquitous_language_mapping`, `symbol_call_graph`, `incremental_index_cache`) directly to verified codebase symbols.
- **Eliminated Duplicate Token Stuffing**:
  `annotateEntry()` now deduplicates tokens when folding custom metadata values into `_kwTokens`, preventing unbounded keyword duplication when annotating existing or overlapping fields.
- **Benchmark Suite Test Isolation**:
  Isolated `test/proof-benchmark.test.mjs` annotation tests into temporary scratch workspaces, ensuring test runs never mutate or dirty the repository's `hyperseek.json`.
- **Autonomous SDLC Governance & Review Committee Suite**:
  Integrated adversarial code review and feature review agent specs, 5 modular review skills, automated Definition of Done verification scripts, and codified engineering standards (`CODING_STANDARDS.md`, `DoD.md`, `SECURITY.md`).
- **Complete Docusaurus Documentation Website Synchronization (`website/docs/`)**:
  Authored dedicated Domain-Driven Retrieval guide (`23-domain-driven-retrieval.md`), added v2.0.0 release report (`24-release-report-v2-0-0.md`), synchronized all 7 core architecture guides, and reinforced the Release Manager and DoD pre-release checklists with mandatory website compilation verification (`npm --prefix website run build`).
- **Test suite expanded from 85 to 132 tests**, all passing with zero runtime dependencies.

---

## What's New

### Domain-Driven Retrieval & Ubiquitous Language Mapper (`src/ontology.mjs`, `hseek domain`)

HyperSeek v2.0.0 introduces native Domain-Driven Retrieval. In modern software engineering, business stakeholders, product managers, and developers often speak different dialects of the same system. When an AI agent or engineer searches for a business concept (`"chargeback hold"`) or team jargon (`"Project NightOwl"`), conventional lexical search fails if the codebase implements it using technical terms (`applyChargebackHold`, `applyAppearanceMode`).

With DDR/ULM, HyperSeek bridges this gap deterministically using a local `hyperseek-domain.json`:

```bash
# Initialize domain ontology from standard presets (ai, fintech, web, health, ecommerce, devops, hyperseek):
hseek domain init --preset=hyperseek

# Add custom domain mapping:
hseek domain add payout_reconciliation \
  --business "payout reconciliation,daily ledger" \
  --jargon "Project GoldVault" \
  --anchors "reconcilePayouts,settleBatch" \
  --definition "Daily merchant settlement and ledger reconciliation"

# Audit domain health against codebase symbols:
hseek domain check
```

Key architectural capabilities:
- **Stage 2 Pass 3.5 Re-ranking**: Boosts candidate files containing mapped code anchors by **1.50x** and architectural concepts by **1.25x**, leaving lexical `match_ratio` untainted.
- **Stage 3 Zero-Hit Fallback Probe**: When a search query yields zero lexical matches, the engine probes registered code anchors for matching entities and returns the canonical implementation tagged with `is_fallback: true`.
- **Polysemy Guard**: Prevents generic single words (e.g. `"mode"`) from falsely triggering multi-word domain entities (e.g. `"dark mode"`).
- **Safety Invariants**: Enforces strict 256KB file size limits, prototype pollution defenses, and atomic crash-safe serialization.

### Transparent Query Diagnostics (`--explain-ontology`, `--no-domain`)

To ensure complete transparency during agent workflows and development, `hseek search` adds diagnostic flags:

```bash
# Inspect which entities and anchors matched:
hseek search "theme preference" --explain-ontology

# Run pure lexical BM25F ranking without domain adjustments:
hseek search "theme preference" --no-domain
```

### Autonomous SDLC Governance & Adversarial Code Review Committee

To scale high-assurance agentic engineering, HyperSeek v2.0.0 ships with an autonomous SDLC governance suite:
- **Agents**: Dedicated Code Reviewer (`.agents/agents/code-reviewer.md`) and Feature Reviewer (`.agents/agents/hyperseek-feature-reviewer.md`).
- **Modular Skills**: 5 specialized review skills under `.agents/skills/` (`code-review`, `review-diff-inspector`, `review-spec-verifier`, `review-standards-analyzer`, `review-security-auditor`).
- **Automated Gate Verification**: Standalone zero-dependency verification scripts under `scripts/review/` enforcing the 6 DoD quality gates, 12 Fowler code smells baseline, and security invariants.

---

## Changes

### Changed

- **Scanner Workspace Exclusion**:
  `src/scanner.mjs` explicitly excludes `hyperseek-domain.json` and `hyperseek-feedback.json` from workspace file traversal, ensuring domain definitions and feedback signals do not contaminate content search.
- **In-Terminal Documentation (`hseek docs`, `hseek cheat`, `hseek agent`)**:
  - `getFullGuide()` (`hseek docs`) now fully documents `symbols`, `annotate`, `feedback`, `manifest`, and `domain` commands, as well as `--explain-ontology`, `--no-domain`, `--filter`, `--category-depth`, and `--body-cap` options.
  - `getAgentInstructions()` (`hseek agent`) includes protocol guidance for Domain-Driven Retrieval and ontology diagnostics.
- **CLI Reference & Help Text**:
  - `printHelp()` in `src/cli.mjs` and the CLI reference in `README.md` now include `symbols <file>` (alias: `sym`) and `update [dir]` alongside core commands.
  - Cleaned up duplicate list numbering and duplicate dividers in `README.md`.

### Fixed

- **Prevented Duplicate Token Stuffing in `annotateEntry()`**:
  Calling `annotateEntry()` previously appended tokenized values to `_kwTokens` unconditionally, causing duplicate tokens to accumulate when annotating existing or overlapping fields. Tokens are now set-deduplicated before appending.
- **Isolated Surgical Annotation Tests from Workspace Index**:
  `TEST-GRAPH-02` and `TEST-GRAPH-03` in `test/proof-benchmark.test.mjs` previously ran directly against `WORKSPACE_ROOT`, writing test annotations (`perf_tier`, `architecture_role`) to the root `hyperseek.json`. Both tests now execute in isolated temporary scratch directories.

---

## Compatibility & Migration

- **Index Format Compatibility**:
  100% backward compatible. Existing `hyperseek.json` files continue to load and search identically. Domain-driven retrieval activates only when `hyperseek-domain.json` exists in the workspace.
- **Breaking Changes**:
  None. All public JavaScript APIs (`HyperSeekEngine`, `ReferenceGraph`, `tokenize`) and CLI commands retain full backward compatibility.
- **Node.js Floor**:
  `>= 18.0.0` — unchanged. Runs on 100% native Node.js ESM builtins.
- **Runtime Dependencies**:
  Zero runtime dependencies — unchanged.

---

## Test Verification

```
> hyperseek@2.0.0 test
> node --test test/*.test.mjs

ℹ tests 133
ℹ suites 0
ℹ pass 133
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 700.127166
```

All 133 tests pass. Zero failures. Zero skipped. Expanded from 85 tests in v1.4.1 (48 new tests added covering domain lifecycle, comparative 2-stage re-ranking vs --no-domain, fallback probes, polysemy guards, diff forensics, spec verification, and security invariants).

---

## Upgrade

```bash
# Clone or pull latest main branch
git pull origin main

# Install from source
npm install
```

Verify version:
```bash
hseek --version   # → hyperseek v2.0.0
```

Refresh local search index:
```bash
hseek index
```
