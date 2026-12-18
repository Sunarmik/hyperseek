---
id: token-savings-and-learning
title: Token Economics & Self-Improving Search
sidebar_label: Token Economics & Learning
slug: /token-savings-and-learning
---

# Token Economics & Self-Improving Search

In modern AI agent workflows, reading entire source files into context to answer conceptual questions is extremely expensive and inefficient. HyperSeek reduces token overhead by **90%+** while establishing a persistent, self-improving memory feedback loop across sessions.

---

## 1. Token Savings Mechanics

When an AI agent searches a codebase using standard file reading or `grep`, it routinely dumps thousands of raw lines of code into its LLM context window.

```
+--------------------------------------------------------------------------+
| Traditional Agent Approach:                                             |
| Read 15 files x 800 lines = 12,000 lines (~48,000 Tokens)                |
+--------------------------------------------------------------------------+

+--------------------------------------------------------------------------+
| HyperSeek Approach:                                                      |
| hseek search "BM25F scoring" --json (~800 Tokens total)                  |
| Returns structured JSON: file path, summary, matched terms, match_ratio  |
+--------------------------------------------------------------------------+
```

### Why HyperSeek Saves Tokens
1. **Precomputed Summaries:** Returns JSDoc module summaries and markdown descriptions instead of full file contents.
2. **Matched Terms & Coverage:** Returns exact `matched_terms` and `match_ratio` so the agent knows instantly if a result is complete or partial.
3. **Structured Frontmatter Metadata:** Exposes `custom` annotations (e.g. `owner: finance-team`) directly in JSON output.
4. **Domain Anchor Resolution (DDR):** Resolves business terminology (*"payout reconciliation"*) to exact code anchors (`reconcileDailyLedger`) in **0.009ms**, eliminating the catastrophic 10–15 turn blind-grep loop that burns 50,000+ tokens when lexical queries fail.

---

## 2. The Persistent Self-Improving Feedback Loop

As AI agents work in a project, they discover valuable architectural context—such as which file handles specific business edge cases, which module is primary vs secondary, or how human product concepts map to technical code anchors.

HyperSeek provides three CLI mechanisms that allow agents to persist this learning directly into the repository **without editing source code**:

```
                              AI Agent Session
                                     │
           ┌─────────────────────────┼─────────────────────────┐
           │                         │                         │
     hseek annotate           hseek feedback            hseek domain add
 (Surgical metadata)     (Relevance signals & notes) (Business-to-code mapping)
           │                         │                         │
           ▼                         ▼                         ▼
    hyperseek.json        hyperseek-feedback.json    hyperseek-domain.json
           │                         │                         │
           └─────────────────────────┼─────────────────────────┘
                                     │
                                     ▼
                        Next Agent Session / Search
             (1.50x DDR domain affinity & 1.3x feedback boost)
```

---

## 3. Practical Usage Examples for AI Agents

### Scenario A: Annotating Custom Metadata (`hseek annotate`)
An agent discovers that `src/engine.mjs` is the core scoring component for search queries. It records this metadata surgically:

```bash
hseek annotate src/engine.mjs owner core-search-team
# ✅ Annotated src/engine.mjs: owner = core-search-team
```

The new key-value pair is folded into `_kwTokens` in `hyperseek.json` in-place. The next agent query filtering by `owner=core-search-team` finds this file instantly.

---

### Scenario B: Recording Relevance Signals (`hseek feedback`)
An agent queries `"scoring algorithm"` and verifies that `src/engine.mjs` is the exact file needed, while `docs/legacy-spec.md` is outdated.

```bash
# Record positive feedback for the primary file
hseek feedback src/engine.mjs "Primary BM25F implementation" --positive --query "scoring algorithm"

# Record negative feedback for the outdated spec
hseek feedback docs/legacy-spec.md "Outdated spec file" --negative --query "scoring algorithm"
```

### How Signals Improve Future Searches
- `src/engine.mjs` receives a **1.3x score multiplier** on future searches matching query terms in `"scoring algorithm"`.
- `docs/legacy-spec.md` receives a **0.5x score penalty**, ensuring it moves out of top search results.
- Feedback persists in `hyperseek-feedback.json`, making search progressively smarter over time across developer and AI agent sessions.
- *(Note: Supplying `--query "<query>"` is required for multipliers to apply during search, as HyperSeek matches queries against `query_tokens` stored in `hyperseek-feedback.json`).*

---

### Scenario C: Mapping Domain Terminology to Code Anchors (`hseek domain add`)
An agent working on a billing task searches for `"merchant payout reconciliation"`, but the codebase names the underlying worker `reconcileDailyLedger` inside `src/finance/worker.mjs`. Without domain mapping, future agents would repeat a 10–15 turn blind grep loop. The agent registers the ubiquitous language mapping:

```bash
hseek domain add merchant_payout \
  --description "Daily batch settlement and merchant payout reconciliation" \
  --terms "payout, settlement, merchant remittance, dispute hold" \
  --anchors "reconcileDailyLedger, SettleBatchWorker" \
  --files "src/finance/worker.mjs, src/finance/ledger.mjs"
# ✅ Added domain entity: merchant_payout
```

### How Domain-Driven Retrieval (DDR) Saves Tokens
- When any agent subsequently searches for business terms like `"how does merchant remittance work"`, DDR matches the `merchant_payout` entity in **0.009ms**.
- Files associated with the entity (`src/finance/worker.mjs`) receive a **1.50x DDR score boost**.
- If lexical BM25F yields zero hits, DDR automatically executes a fallback probe targeting the registered anchors (`reconcileDailyLedger`), guaranteeing relevant hits without hallucination.
- **Token Impact:** Saves **30,000–50,000 prompt tokens per task** by replacing non-deterministic agent tool loops with an instant, deterministic micro-engine hit.

