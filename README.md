# HyperSeek (⚡ `hseek` - v2.1.0)

> **Ultra-fast, zero-dependency semantic search and knowledge graph engine for codebases, technical wikis, and AI agents.**

[![npm version](https://img.shields.io/badge/version-2.1.0-blue.svg)](package.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen.svg)](https://nodejs.org)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-success.svg)](package.json)

---

## 🤖 The Problem HyperSeek Solves for AI Agents & Engineers

Modern AI coding agents (Claude Code, Cursor, Copilot, Antigravity, OpenCode) and human engineers face four persistent bottlenecks when exploring codebases:

1. **Cold-Start Context Blindness & Token Waste**:
   - *The Problem*: When an agent is asked *"Where is token rotation handled?"*, it doesn't know the directory structure. It runs `list_dir`, `find`, and reads 10+ raw files via `view_file` (800+ lines each), consuming **30,000–60,000 tokens** before writing a single line of code.
   - *HyperSeek's Solution*: `hseek search "token rotation" --json` returns the top candidate files with precomputed summaries, matched terms, and bidirectional references in **< 800 tokens total** — delivering an **85% to 94% prompt token reduction**.

2. **"Grep Fatigue" & False Positive Noise**:
   - *The Problem*: Regex and grep perform binary string matches without ranking. Searching for `"auth"` matches hundreds of mock fixtures, lockfiles, test files, and variable names with equal priority.
   - *HyperSeek's Solution*: HyperSeek uses **BM25F probabilistic ranking** with structural weights:
     `Path (8.0)` > `Filename (6.0)` > `Keywords/Frontmatter (4.5)` > `Summary/JSDoc (3.5)` > `Headings (3.0)` > `Body (1.0)`.
     Primary implementations score **3x–8x higher** than test mocks, surfacing immediately at the top.

3. **Heavy Infrastructure & Drift of Vector Databases**:
   - *The Problem*: Vector databases (Chroma, Pinecone, Qdrant) require external Python environments, Docker containers, API embeddings, and network roundtrips. Every code edit invalidates embeddings, causing drift or high re-indexing costs.
   - *HyperSeek's Solution*: **Zero runtime dependencies**. Runs natively on Node.js ($\ge$ 18.0.0). Re-indexes incrementally in **5ms–20ms** via SHA-1 content hashing, stores state in a local `hyperseek.json`, and works **100% offline**.

4. **The Product-to-Code Vocabulary Gap (Business Terms vs. Technical Code)**:
   - *The Problem*: When an agent is asked *"Where is chargeback arbitration handled?"*, it searches for `"chargeback arbitration"`. But the code is implemented as `applyDisputeHold` in `settlement_worker.ts`. Lexical search returns 0 hits, triggering a blind exploration loop across dozens of files. Vector databases return vague semantic matches rather than the authoritative implementation.
   - *HyperSeek's Solution*: **Domain-Driven Retrieval (DDR)** and the **Ubiquitous Language Mapper (ULM)** (`src/ontology.mjs`). Mapped business terms and team jargon resolve directly to canonical code anchors with a **1.50x deterministic affinity boost** or Stage 3 Fallback Probe in **0.009ms** — bridging product terminology to code with **zero prompt tokens burned**.

---

## 💡 Primary Use Cases

### 1. Autonomous AI Agent Workspace Orientation
Instead of grepping blind or reading large directory trees into the prompt context, AI agents query `hseek` first to locate exact files, classes, and architectural specifications:
```bash
# JSON output gives agents relevance scores, summaries, and token match ratios:
hseek search --json "user subscription billing checkout" --limit 5
```

### 2. Refactoring & Dependency Impact Analysis
Before modifying or deprecating a shared utility or API endpoint, agents inspect what depends on it:
```bash
# Inspect both inbound and outbound dependencies:
hseek refs src/services/billing.ts
```

### 3. Cross-Session Agent Memory & Relevance Learning
When an agent confirms a canonical implementation or identifies noisy test fixtures, it persists this learning to disk so future agent turns benefit:
```bash
# 1.3x positive boost on future matching queries:
hseek feedback src/auth/jwt.ts "Canonical JWT validation handler" --positive --query "jwt token validation"

# 0.5x penalty to suppress noisy test fixtures:
hseek feedback test/mocks/jwt-mock.ts "Mock test fixture" --negative --query "jwt token validation"
```

### 4. Surgical In-Place Metadata Annotation
AI agents tag files with domain ownership, deprecation status, or architectural tiers in `< 2ms` without rebuilding the index:
```bash
hseek annotate src/legacy/payment.ts status deprecated
hseek search --filter "status=deprecated" "payment" --json
```

### 5. Multi-Repo & Monorepo Topology Discovery
Understand boundaries, languages, and cross-package dependencies across large monorepos or multi-repo trees:
```bash
hseek manifest
```

### 6. Domain-Driven Retrieval & Ubiquitous Language Mapping
Bridge the vocabulary gap between business concepts, team jargon, and technical code identifiers. When an agent or developer searches for business concepts (e.g. `"theme preference"`, `"chargeback hold"`), HyperSeek resolves canonical code anchors (`useTheme`, `applyChargebackHold`) with a **1.50x deterministic affinity boost** or zero-hit Fallback Probe without relying on heavy vector models or external APIs:
```bash
# Initialize domain ontology with a standard preset (ai, fintech, web, health, ecommerce, devops, hyperseek):
hseek domain init --preset=hyperseek

# Explain entity activation and code anchor mappings:
hseek search "theme preferences" --explain-ontology

# Audit domain integrity and detect dead code anchors:
hseek domain check
```

### 7. Plain-Language Architecture Explainer & Studio Workbench
Deconstruct complex codebases into 4 cognitive layers (L0 Executive summary & plain analogies, L1 Subsystem architecture, L2 Symbol call logic & data flows, L3 Domain ubiquitous language). Compile a zero-dependency, 100% offline interactive Tri-Pane Studio Workbench with real SVG execution data flows, or render ANSI cognitive trees directly in the terminal:
```bash
# Launch interactive Studio Workbench in your default browser:
hseek explain --ui

# Inspect architectural call graph & analogies for a specific module in terminal:
hseek explain src/engine.mjs

# Export standalone, air-gapped HTML workbench:
hseek explain --out ./studio.html
```

---

## 🚀 Quick Start

### 1. Installation, Testing with npx & Lifecycle

HyperSeek provides two identical CLI binary aliases: `hyperseek` and `hseek`. You can test it directly from the Git source (for AI Committee reviewers), run it ephemerally with `npx`, or install it globally across macOS, Linux, and Windows.

---

#### 📥 AI Committee & Reviewer Setup (From Git Source)

> **Note for Reviewers:** Prior to public npm registry publication, committee members and reviewers can clone and run HyperSeek directly from Git. **Zero dependencies to install** — HyperSeek runs on 100% native Node.js ESM builtins.

**Prerequisites:** Node.js $\ge$ 18.0.0 (check with `node -v`).

##### 1. Clone the Repository
```bash
git clone https://github.com/Sunarmik/hyperseek.git
cd hyperseek
```

##### 2. Run Instantly (No Global Installation Required)
You can run HyperSeek immediately without modifying your system environment:
* **macOS / Linux / Windows:**
  ```bash
  # Direct Node invocation:
  node bin/hyperseek.mjs search "BM25F scoring"
  node bin/hyperseek.mjs search "tokenizer" --json

  # Or using npx within the cloned repo:
  npx . search "BM25F scoring"
  npx . stats
  ```

##### 3. Install Globally (Run `hseek` from any folder on your machine)
To make `hseek` and `hyperseek` accessible from any terminal window and in any repository:

* **macOS & Linux (Terminal / bash / zsh):**
  ```bash
  npm install -g .
  # (Use `sudo npm install -g .` only if your global npm directory requires elevated permissions)
  ```

* **Windows (PowerShell / Command Prompt):**
  ```powershell
  npm install -g .
  ```

Verify that the CLI is active:
* **macOS / Linux:**
  ```bash
  which hseek hyperseek
  hseek --version
  ```
* **Windows (PowerShell):**
  ```powershell
  Get-Command hseek, hyperseek
  hseek --version
  ```

##### 4. Test on Any Existing Codebase
Navigate to any repository or folder on your computer to test HyperSeek's search and agent orientation:
```bash
# Navigate to any target project:
cd /path/to/any-project        # (Windows: cd C:\path\to\any-project)

# Fast conceptual search (< 20ms):
hseek search "authentication session cache"

# Structured agent JSON with token coverage (match_ratio):
hseek search "database migration" --json

# Trace inbound/outbound references:
hseek refs src/index.js

# Bootstrap agent rules & skills into the repo:
hseek init
```

##### 5. Uninstall After Review
To cleanly remove the global CLI when finished:
```bash
npm uninstall -g hyperseek
```

---

#### 🌐 Registry Installation (Post-Release)

Once published to the npm registry:
```bash
# Zero-install ephemeral execution via npx:
npx hyperseek search "authentication session refresh"

# Global CLI installation from npm:
npm install -g hyperseek

# Upgrade to latest:
npm install -g hyperseek@latest
```

### 2. Essential Commands
```bash
# 1. Autonomous onboarding wizard: auto-detects topology (Monorepo, Microservices, Wiki),
#    pre-injects hyperseek.config.json, installs 5 agent skills in .agents/skills/,
#    configures dedicated navigator agent, and injects orientation instructions:
hyperseek init

# 2. Search for concepts, multi-word phrases, or keywords (sub-millisecond in-process)
hyperseek search "architecture review gate"

# 3. Output machine-readable JSON with token coverage (match_ratio & matched_terms) for AI agents:
hyperseek search --json "database migration"

# 4. Hard-filter by custom metadata or category:
hyperseek search --filter "owner=payments-team" --category "services/billing" "stripe"

# 5. Trace bidirectional inbound & outbound references before refactoring:
hyperseek refs src/auth/service.ts

# 6. Intra-file symbol & call graph inspection (functions, classes, methods, caller-callee chains):
hyperseek symbols src/parser.mjs

# 7. Surgical metadata annotation (< 2ms in-place write, immediate searchability, no re-indexing):
hyperseek annotate src/auth/service.ts owner identity-team

# 8. Record cross-session relevance learning signals (1.3x positive boost, 0.5x negative penalty):
hyperseek feedback src/auth/jwt.ts "Canonical token rotation handler" --positive --query "jwt rotation"

# 9. View workspace topology, multi-repo boundaries, languages, and cross-repo dependencies:
hyperseek manifest

# 10. View index overview, categories, and distribution:
hyperseek stats

# 11. Re-index after modifying files (cheap & incremental; skips unchanged files via SHA-1 hash):
hyperseek index

# 12. Domain ontology & ubiquitous language mapping (bridge business terms to code anchors):
hyperseek domain init --preset web
hyperseek domain check

# 13. Plain-language architecture explainer & interactive studio workbench:
hyperseek explain --ui
hyperseek explain src/engine.mjs
```

> **`init` vs `index`:** `init` executes the full autonomous onboarding wizard — detects workspace topology,
> pre-injects tailored config (`hyperseek.config.json`), installs the 5 modular AI skills into `.agents/skills/`,
> configures `hyperseek-navigator.md`, and configures `AGENTS.md` / `CLAUDE.md` / `.cursorrules`. `index` only rebuilds
> `hyperseek.json` incrementally using SHA-1 content hashing to skip unchanged files. Neither is
> required before `hyperseek search` — search auto-builds an in-memory index on the fly if
> `hyperseek.json` doesn't exist yet.

---

## 📚 Interactive Documentation Site

HyperSeek features a production-ready interactive **Docusaurus** documentation website complete with live interactive React playgrounds (Tokenizer & BM25F Calculator), AI assistant integration guides (`AGENTS.md`, `CLAUDE.md`, `.cursorrules`), token economics, benchmarks, and library API references:

```bash
# Start the live documentation site locally (http://localhost:3000):
npm run docs

# Build production static documentation website:
npm run docs:build

# Preview built documentation site:
npm run docs:serve
```

---

## 📊 Comparison: Why HyperSeek?

| Capability | Naive Regex Grep / Find | Vector DBs / Embeddings | **HyperSeek** |
| :--- | :---: | :---: | :---: |
| **Multi-Word Relevance** | Poor (literal substring only) | Good (probabilistic semantic) | **Excellent (BM25F + Phrase N-Grams)** |
| **Query Latency** | Slow (scans entire disk) | 50ms – 500ms (API / Matrix multiply) | **< 1 ms search step; ~70–100ms per CLI call on a small repo, ~400ms–1.2s at ~32,000 files** |
| **Dependencies** | None | High (PyTorch, SQLite, ONNX, Python) | **Zero (Native Node.js Standard Library)** |
| **Offline Support** | 100% | Often requires API or model weights | **100% Offline** |
| **Reference Graph** | No | No | **Yes (Bidirectional Inbound & Outbound)** |
| **Agent Token Cost** | High (reads full files) | Medium (chunk payloads) | **90%+ Reduction (Concise summaries & links)** |

---

## 📈 Benchmarks

Two independent write-ups measure HyperSeek against `grep`, `ripgrep`, `find`, and `glob` at
different scales:

| Report | Scope | Headline result |
| :--- | :--- | :--- |
| [`website/docs/13-benchmarks.md`](website/docs/13-benchmarks.md) | Single repo (389 files) + multi-repo workspace (32,091 files), strict + semantic queries, vs. `rg`/`grep`/`find`/`glob` | Semantic/concept queries: 100% Top-5 recall for HyperSeek vs. 0 hits for the other four tools. At 32K files: HyperSeek 400ms–1.2s per call, `rg` 800ms–1.15s, BSD `grep` times out (>120s). |
| [`website/docs/14-case-study-multi-repo.md`](website/docs/14-case-study-multi-repo.md) | ~50-repo, ~32,000-file workspace, pre-1.2.0 build | Documents the `prepareIndex()` scaling ceiling (~5–6s/call) that motivated the v1.2.0 query-driven rewrite, plus a still-current note on partial-match scoring producing confident-looking results even when a literal phrase doesn't exist anywhere in the corpus. |

Read the case study first for the *why* behind the v1.2.0 engine change; read the tool-comparison
report for head-to-head numbers against `rg`/`grep`/`find`/`glob` on the current engine. Both
reports use anonymized/synthetic file and query names — no real project or company names are
reproduced in either document.

---

## 🛠️ CLI Quickstart & Reference

Run `hseek docs` (or `hseek --help`) in your terminal, or browse the complete [CLI Reference](website/docs/07-cli-reference.md).

### 5-Command Quickstart

```bash
# 1. Search code & architecture with BM25F ranking (< 20ms)
hseek search "authentication session cache"

# 2. Output structured JSON for AI agent consumption
hseek search "database migration" --json --limit 5

# 3. Trace inbound and outbound dependencies before refactoring
hseek refs src/services/auth.ts

# 4. Inspect declared symbols & intra-file call chains
hseek symbols src/services/auth.ts

# 5. Explain architecture layers or launch interactive studio
hseek explain --ui
```

For the complete flag reference and syntax documentation across all 15 commands, see the [CLI Reference Guide](website/docs/07-cli-reference.md) or run:
```bash
hseek docs
```

---

## 💻 Programmatic Library Usage

HyperSeek can be used directly as a JavaScript / TypeScript module inside your own CLI tools, agents, or automated pipelines:

```javascript
import { HyperSeekEngine } from "hyperseek";

// Initialize engine
const engine = new HyperSeekEngine({ rootDir: "./my-project" });

// Build index
engine.buildIndex();

// Save index to hyperseek.json
engine.saveIndex();

// Query
const results = engine.search("error handling retry loop", { limit: 5 });

for (const { score, entry } of results) {
  console.log(`[Score: ${score.toFixed(2)}] ${entry.file}: ${entry.name}`);
  console.log(`  Summary: ${entry.summary}`);
  console.log(`  References: ${entry.references.join(", ")}`);
}
```

---

## 🔍 Architecture & Algorithmic Design

1. **Deterministic Lexer DFA:** Single-pass streaming state machine extracts YAML frontmatter properties, headings, and paragraph summaries without regex backtracking bugs.
2. **Field-Weighted BM25F:** Dynamically normalizes document length per field:
   - `path`: weight 8.0
   - `name / title`: weight 6.0
   - `keywords`: weight 4.5
   - `summary`: weight 3.5
   - `headings`: weight 3.0
   - `body`: weight 1.0
3. **Contiguous Bi-Gram Boosting:** When adjacent search terms match consecutive tokens in document titles or headings, a **1.5× phrase multiplier** is applied.
4. **Coordination Bonus:** Prioritizes documents matching all terms in multi-word queries over documents matching only one term repeatedly.
5. **Query-Driven Search (v1.2.0):** Earlier versions rebuilt a full corpus-wide inverted index on
   every CLI invocation — an O(N × vocabulary) cost that dominated latency on large (30,000+
   file) workspaces. v1.2.0 instead pre-tokenizes per-field token strings and persists
   corpus-wide BM25F statistics (average field lengths) at index-build time, so a search call
   scans only for the actual query terms instead of rebuilding global state from scratch. See
   the header comment in `src/engine.mjs` and
   [`website/docs/14-case-study-multi-repo.md`](website/docs/14-case-study-multi-repo.md)
   for the before/after context.

---

## 🧪 Comprehensive Verification & Testing

HyperSeek utilizes the native Node.js test runner (`node:test` + `node:assert/strict`) with **zero external testing dependencies**:

```bash
# Run the complete test suite (367 test cases across 25 test suites)
npm test
```

### Verification Dimensions
- **Lexical & Linguistic Analysis:** Identifier splitting (`camelCase`, `PascalCase`, acronyms), NFKD Unicode diacritics (`café`, `résumé`, `über`), stopword elimination, and word-boundary safety.
- **Deterministic Parsing:** Safe extraction of YAML frontmatter, Byte Order Mark (`\uFEFF`), JSDoc docstrings with shebangs (`#!/...`), corrupted JSON fail-soft, and import/wikilink references.
- **AST Symbol & Intra-File Call Chains:** Declarations (classes, functions, methods) and caller-callee invocation trees mapped in a single pass without external compilers or heavy AST runtimes.
- **Domain-Driven Retrieval (DDR):** Ubiquitous language mapping, code anchor boost (1.50x), zero-hit fallback probes, polysemy guards, and 256KB memory caps.
- **Reference Graph:** Bidirectional dependency tracing, circular dependency resolution (`A -> B -> A`), self-referential links, and broken-reference filtering.
- **False-Positive Defenses:** Word-boundary token matching (preventing `log` matching inside `dialog` or `catalog`) and partial-match ratio tracking (`match_ratio < 1.0`) so agents avoid common-word traps.
- **Autonomous Feedback & Annotation:** 1.3x positive boost, 0.5x negative penalty precision, and `< 2ms` in-place metadata writes (`annotateEntry`).

For full methodology, edge-case breakdown, and execution logs, see the [v2.0.0 Release Report](website/docs/24-release-report-v2-0-0.md).

---

## 📄 License

MIT © [Sunarmik Das](LICENSE)
