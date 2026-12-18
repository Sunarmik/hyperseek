---
id: edge-cases-and-gotchas
title: Edge Cases, Gotchas & Historical Traps
sidebar_label: Edge Cases & Gotchas
slug: /edge-cases-and-gotchas
---

# Edge Cases, Gotchas & Historical Traps

This document highlights subtle edge cases, historical bottlenecks, and practical trade-offs when operating HyperSeek in large software codebases.

---

## 1. Substring & Word-Boundary False Positives

### The Trap
Naive string matching (`haystack.includes(token)`) suffers from substring collision. Searching for the keyword `"log"` would inadvertently match `"dialog"`, `"catalog"`, `"logistic"`, and `"blog"`.

### The Solution in HyperSeek v1.2.0
Precomputed token strings (`_pathTokens`, `_kwTokens`, etc.) store space-padded tokens (`" log dialog catalog "`). The Pass 1 candidate presence gate uses padded boundaries:

```javascript
// Padded match guarantees exact word boundary matching:
const isMatched = ` ${haystack} `.includes(` ${queryToken} `);
```

This prevents `"log"` from matching inside `"dialog"` while maintaining blazing-fast `.includes()` speed.

---

## 2. Scale Ceiling History: Corpus-Driven vs. Query-Driven

### The Problem (v1.1.0)
In HyperSeek v1.1.0, `prepareIndex()` built a global inverted index (50,000+ vocabulary words) and phrase index (66,000+ bi-grams) across all documents on **every CLI execution**. At 32,000 files:
- `prepareIndex()` spent **~4,530ms** constructing global posting lists.
- Total search latency was **~5,000ms**, rendering CLI execution frustratingly slow compared to `ripgrep`.

### The Fix (v1.2.0)
HyperSeek v1.2.0 shifted to a **Query-Driven 3-Pass Linear Scan**. Instead of indexing 50,000 unneeded vocabulary words, search evaluates only candidate entries matching the query's specific tokens.
- `prepareIndex()` dropped from **~4,530ms to under 8ms**, reducing total end-to-end CLI search latency from ~5,000ms to **400ms–1,200ms**.

---

## 3. Filename Search vs. Structural Content Search

### The Trap
Using HyperSeek to search for exact file globs or path filenames (e.g. `find . -name "*.test.mjs"`) is suboptimal. 

### Best Practice
- **Use `grep`, `find`, or `glob`** for exact string literal matches, line-number locations, or file path pattern matching.
- **Use `hseek search`** for conceptual questions, architecture queries, feature lookup across documentation and code, or multi-word semantic searches (`"how does stripe billing authentication work"`).

---

## 4. Body Content Truncation (`bodyCap`)

### The Constraint
To prevent massive source files (such as generated protobufs or bundled JS assets) from exhausting RAM, HyperSeek caps body text indexing at `bodyCap = 12000` characters by default.

### Impact & Solution
- Code comments, top-level docstrings, headings, summaries, path tokens, and frontmatter are **never truncated**.
- If a deep line in a 50,000-line file falls beyond 12,000 characters, it won't be indexed in the body field.
- You can increase the cap via the CLI flag `--body-cap <n>` or programmatically:
  ```bash
  hseek index --body-cap 25000
  hseek search --body-cap 25000 "deep term"
  ```
  Or programmatically:
  ```javascript
  const engine = new HyperSeekEngine({ bodyCap: 25000 });
  ```

---

## 5. Feedback Multiplier Asymmetry

### The Rationale
In `hseek feedback`, positive signals apply a **1.3x multiplier** while negative signals apply a **0.5x multiplier**.

- **Why asymmetric?** In AI agent workflows, returning an irrelevant or incorrect document wastes substantial prompt tokens. Halving the score (0.5x) aggressively pushes inaccurate hits out of top results, whereas positive confirmation (1.3x) provides a decisive but balanced rank elevation.
