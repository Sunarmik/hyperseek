---
id: symbol-and-call-graphs
title: "Symbol & Intra-File Call Graphs: How to Use"
sidebar_label: "Symbol & Call Graphs"
slug: /symbol-and-call-graphs
---

# Intra-File Symbol & Call-Graph Navigation

## Why Symbols & Call Graphs Matter

In complex codebases, AI coding assistants (Claude Code, Cursor, Copilot, Antigravity) frequently encounter a **file-boundary blind spot**:
- Standard lexical search tells an agent that `src/engine.mjs` matches `"search"`.
- However, `src/engine.mjs` is **925 lines long**.
- To understand which internal functions execute the scoring or who calls `tokenize()`, an agent without symbol intelligence must load the entire file into its context window, consuming **3,000–5,000 tokens** per file inspection.

HyperSeek solves this with **Lightweight, Zero-Dependency Symbol & Intra-File Call Extraction**:
- Automatically extracts declared classes, exported functions, arrow functions, and class methods.
- Maps intra-file invocation chains (`caller ──> [callees]`).
- Serves instant queries in **< 1 millisecond** with **zero runtime dependencies**.

---

## 1. Using `hseek symbols` from the CLI

### Human-Readable Map
To inspect any code file's declared symbols and internal call hierarchy:

```bash
hseek symbols src/parser.mjs
```

**Terminal Output**:
```text
📦 Symbol & Call Map for: src/parser.mjs
   Declared Symbols (9):
     • parseYamlFrontmatter
     • extractReferences
     • findJsonPointers
     • parseMarkdown
     • extractSymbolsAndCalls
     • declarations
     • methods
     • parseCode
     • parseJson
   Intra-File Calls (3 callers):
     extractReferences ──> [findJsonPointers]
     parseMarkdown ──> [parseYamlFrontmatter]
     parseCode ──> [extractSymbolsAndCalls]
```

### Machine-Readable JSON for AI Agents (`--json`)
AI agents consume structured JSON to obtain an instant architectural X-ray without loading source code:

```bash
hseek symbols src/parser.mjs --json
```

```json
{
  "file": "src/parser.mjs",
  "symbols": [
    "parseYamlFrontmatter",
    "extractReferences",
    "findJsonPointers",
    "parseMarkdown",
    "extractSymbolsAndCalls",
    "parseCode",
    "parseJson"
  ],
  "calls": {
    "extractReferences": [
      "findJsonPointers"
    ],
    "parseMarkdown": [
      "parseYamlFrontmatter"
    ],
    "parseCode": [
      "extractSymbolsAndCalls"
    ]
  }
}
```

---

## 2. Using Symbols in Programmatic Node.js Code

If you integrate HyperSeek programmatically via `import { HyperSeekEngine } from "hyperseek"`:

```javascript
import { HyperSeekEngine } from "hyperseek";

const engine = new HyperSeekEngine();
engine.loadIndex();

// Find any indexed entry
const entry = engine.entries.find((e) => e.file === "src/parser.mjs");

console.log("Exported Symbols:", entry.symbols);
// => ["parseYamlFrontmatter", "extractReferences", "parseMarkdown", ...]

console.log("Intra-File Invocations:", entry.calls);
// => { parseCode: ["extractSymbolsAndCalls"], ... }
```

---

## 3. Best Practices for AI Coding Agents

When configuring autonomous coding agents (Claude Code, Cursor rules, `.agents/skills/`):

1. **Check Symbols Before Reading Files**:
   - Run `hseek symbols <file>` before calling `view_file` or `cat`.
   - Saves **85% to 95% prompt tokens** on exploratory turns.
2. **Refactoring Blast Radius**:
   - When renaming or modifying an internal method, run `hseek symbols <file>` to verify all internal callers in the same file.
   - Run `hseek refs <file>` to verify external importing files across the repository.
3. **Surgical Annotation**:
   - If an agent discovers architectural roles or critical constraints, persist them in `< 2ms`:
     ```bash
     hseek annotate src/engine.mjs role "BM25F Scoring Core"
     ```
