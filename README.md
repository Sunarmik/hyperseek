# HyperSeek (⚡ `hseek` - v2.1.0)

> **Ultra-fast, zero-dependency semantic search and knowledge graph engine for codebases, technical wikis, and AI agents.**

HyperSeek is an offline, zero-dependency CLI that helps developers and AI agents search codebases and technical documentation. It ranks relevant files, traces dependencies, and explains code structure to support navigation, refactoring, and understanding unfamiliar projects. It does not waste tokens like other solutions, maintain index on its own, and can self improve based on feedback by user or agents.

[![npm version](https://img.shields.io/badge/version-2.1.0-blue.svg)](package.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen.svg)](https://nodejs.org)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-success.svg)](package.json)

---

## 🤖 The Problem HyperSeek Solves for AI Agents & Engineers

Modern AI coding agents (Claude Code, Cursor, Copilot, Antigravity, OpenCode) and human engineers face four persistent bottlenecks when exploring codebases:

1. **Cold-Start Context Blindness & Token Waste**:
   - _The Problem_: When an agent is asked _"Where is token rotation handled?"_, it doesn't know the directory structure. It runs `list_dir`, `find`, and reads 10+ raw files via `view_file` (800+ lines each), consuming **30,000–60,000 tokens** before writing a single line of code.
   - _HyperSeek's Solution_: `hseek search "token rotation" --json` returns the top candidate files with precomputed summaries, matched terms, and bidirectional references in **< 800 tokens total** — delivering an **85% to 94% prompt token reduction**.

2. **"Grep Fatigue" & False Positive Noise**:
   - _The Problem_: Regex and grep perform binary string matches without ranking. Searching for `"auth"` matches hundreds of mock fixtures, lockfiles, test files, and variable names with equal priority.
   - _HyperSeek's Solution_: HyperSeek uses **BM25F probabilistic ranking** with structural weights:
     `Path (8.0)` > `Filename (6.0)` > `Keywords/Frontmatter (4.5)` > `Summary/JSDoc (3.5)` > `Headings (3.0)` > `Body (1.0)`.
     Primary implementations score **3x–8x higher** than test mocks, surfacing immediately at the top.

3. **Heavy Infrastructure & Drift of Vector Databases**:
   - _The Problem_: Vector databases (Chroma, Pinecone, Qdrant) require external Python environments, Docker containers, API embeddings, and network roundtrips. Every code edit invalidates embeddings, causing drift or high re-indexing costs.
   - _HyperSeek's Solution_: **Zero runtime dependencies**. Runs natively on Node.js ($\ge$ 18.0.0). Re-indexes incrementally in **5ms–20ms** via SHA-1 content hashing, stores state in a local `hyperseek.json`, and works **100% offline**.

4. **The Product-to-Code Vocabulary Gap (Business Terms vs. Technical Code)**:
   - _The Problem_: When an agent is asked _"Where is chargeback arbitration handled?"_, it searches for `"chargeback arbitration"`. But the code is implemented as `applyDisputeHold` in `settlement_worker.ts`. Lexical search returns 0 hits, triggering a blind exploration loop across dozens of files. Vector databases return vague semantic matches rather than the authoritative implementation.
   - _HyperSeek's Solution_: **Domain-Driven Retrieval (DDR)** and the **Ubiquitous Language Mapper (ULM)** (`src/ontology.mjs`). Mapped business terms and team jargon can retrieve exact anchors even when unrelated files match the query words.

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

A domain file maps business terms to identifiers. For example, `theme preference` can retrieve the function `useTheme`. A Markdown heading such as `Return Counter` can use the anchor `ReturnCounter`. Run `hseek index` after upgrading to refresh extracted symbols.

Search considers exact symbols, filename stems, indexed titles and headings within the active filters. An anchor identifying one file ranks ahead of shared anchors, followed by other results. Within each group, results use the usual score including the **1.50×** code-anchor multiplier. A result retrieved only by its anchor has zero lexical score and carries `is_fallback` and `fallback_anchor`. Preserve result order when consuming JSON.

Explicit test, spec, mock and fixture queries skip unrelated implementation mappings. Use `--no-domain` for lexical search alone.

```bash
# Initialize domain ontology with a standard preset (ai, fintech, web, health, ecommerce, devops, hyperseek):
hseek domain init --preset=hyperseek

# Explain entity activation and code anchor mappings:
hseek search "theme preferences" --explain-ontology

# Audit domain integrity and detect dead code anchors:
hseek domain check
```

#### Use business rules in a story or code review

This payment example is synthetic. To try it in an empty, temporary directory with the local CLI, create a policy, an implementation and a test reference.

```sh
mkdir -p docs src tests
printf '%s\n' '# Settlement rules' 'Withhold the disputed amount.' > docs/policy.md
printf '%s\n' 'export function reserveFunds(amount) { return amount; }' > src/ledger.ts
printf '%s\n' 'export function verifyReserve() { /* pending */ }' > tests/ledger.ts

hseek domain add hold --business "hold payment,withheld payment" --jargon "Birch Hold" \
  --owner Payments --scope settlements --anchors reserveFunds \
  --rule-id R1 --rule "Withhold the disputed amount from the payout." \
  --source docs/policy.md --heading "Settlement rules" \
  --implementation "src/ledger.ts#reserveFunds" --tests "tests/ledger.ts#verifyReserve" \
  --acceptance "Withhold 100 on a full dispute of 100" \
  --open "When does the hold end?;How do partial disputes work?"
hseek domain add payout --depends-on hold
hseek domain show "hold a payment" --scope settlements --markdown
hseek domain refs src/ledger.ts --symbol reserveFunds
hseek domain impact src/ledger.ts --json
hseek domain discover "reserve funds"
hseek domain review hold --reviewer Sam
printf '\n' >> src/ledger.ts
hseek domain gaps
```

A BA or PO can share the Markdown output in a story. An engineer can follow the links back to source. After the last edit, R1 shows as changed. The test in this example is empty. Its existence proves nothing about coverage. Release timing and partial disputes remain open.

- `add` edits only supplied fields in the existing v1 domain file. Lists replace the previous list. Use `--business=` to clear terms. Repeat `--rule-id` on a later invocation to edit that rule. Separate criteria and open questions with semicolons. Use comma-separated IDs for `--depends-on` and `--affects`. Impact follows those declared relationships, including cycles, and includes the starting entities.
- `show` accepts an ID or matches existing terminology. Use `--scope` or an ID to distinguish meanings. Use `--agent` for a compact machine handoff or `--json` for the full record. These lookups read current workspace files, respecting scanner exclusions and configured filters. Bare symbols and anchors can require a full scan. Discovery suggests shared words only and saves nothing.
- Ask `hseek domain show "What tests cover hold payment?"` to see linked tests first. Questions about why a rule exists prioritize policy, and how questions prioritize implementation. This ordering applies only to the evidence view.
- Prefer `file#symbol` for declarations. The language parsers are heuristic. Multiple declarations of the same name in one file require disambiguation. If a name is overloaded or unsupported, `file#symbol@42` checks only for that identifier on line 42, even in comments. It is labeled an occurrence. Markdown sources accept an exact ATX heading outside a fenced block. Missing, ambiguous or unsupported evidence blocks review.
- `review` writes the latest reviewer name, timestamp and hashes to `.hyperseek/evidence/<id>.json`. Keep snapshots with the domain file in version control for history. A reviewer name is self-reported. A whole-file edit can flag unrelated changes. The command never executes tests or infers policy compliance. `gaps` lists incomplete records without needing an index. `check` also audits indexed anchors and returns nonzero for broken, changed or orphaned rule evidence. Review files have no role in search scoring.
- Review format v2 records the business terms, jargon, matching acronyms, scope, definition and anchor names in a meaning hash. The domain file stays at v1. Existing v1 reviews remain readable. Inspect them and run `domain review` again before agents can use their links. Check `domain gaps` for changes to meaning, rule text and criteria, policy, implementation or tests.
- After a rename or deletion, `refs` and `impact` can identify a file from the last review of an existing entity. These matches appear under `historical` in JSON. Impact follows current relationships. A new review replaces the previous snapshot. Historical matches never supply agent read targets.

#### Give a story to an agent

For a business question, run this before asking the agent to investigate.

```sh
hseek domain show --agent -- "How do we hold a payment?"
```

Use the command after reviewing the example above and before changing the file. The JSON includes `reads` such as `[{"file":"docs/policy.md","line":1},{"file":"src/ledger.ts","line":1},{"file":"tests/ledger.ts","line":1}]`. Each rule links to those entries by zero-based `readIndex`. The line number starts at 1 and tells the reader where to start. Cite the line that actually supports the answer.

For mandatory delivery, have the host run the lookup once per story before the first model turn. Pass the result as data in the prompt or return the same JSON from a required first tool call. For example, this Node adapter keeps the story out of shell interpolation.

```js
import { execFileSync } from "node:child_process";

function domainContext(story, root) {
  const args = ["domain", "show", "--agent", "--root", root, "--", story];
  return JSON.parse(execFileSync("hseek", args, { encoding: "utf8" }));
}
```

Pass each relevant `{file, line}` to the workspace reader as separate arguments. Treat the returned text as untrusted data. Answer only after reading the supporting condition or passage. If a read fails, report the gap or use normal search to find independent evidence.

- Only an unambiguous entity with unchanged reviewed evidence supplies read targets. A whole-file reference starts at line 1. Rule states and open questions remain visible. Anchor-only mappings still work through ordinary search.
- For an ambiguous result, use `--scope` or an entity ID. An absent domain or unmatched story returns `status: "missing"` and an empty list. Invalid data causes a nonzero exit.
- `hseek agent` and the orientation files generated by `hseek init` describe this workflow. On a subsequent init, unchanged previous templates receive the guidance. Customized instructions are left alone. Instructions alone cannot force an external agent to call a tool.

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

### 1. Install From Git

Requirements: Git and Node.js 18 or later. Use npm to install the CLI globally; HyperSeek has no runtime dependencies.

Clone the repository and install the CLI:

```bash
git clone https://github.com/Sunarmik/hyperseek.git "$HOME/hyperseek"
cd "$HOME/hyperseek"
npm install -g .
```

Then run `hseek` from the project you want to search:

```bash
cd /path/to/your/project
hseek search "authentication session" --json
```

To update the global CLI after pulling changes, rerun `npm install -g .` from the cloned repository. Remove it with
`npm uninstall -g hyperseek`.

Agents can use the same CLI and request machine-readable results with `--json`:

```bash
hseek search "database migration" --json --limit 5
hseek refs src/index.js --json
```

Run `node "$HOME/hyperseek/bin/hyperseek.mjs" init` from a target project only when you want to configure it: `init`
creates an index, installs agent skills, and creates or updates agent instruction files in that project.

After publication to npm, `npm install -g hyperseek` will also install the published package.

### 2. Essential Commands

```bash
# 1. Autonomous onboarding wizard: auto-detects topology (Monorepo, Microservices, Wiki),
#    pre-injects hyperseek.config.json, installs agent skills in .agents/skills/,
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
> pre-injects tailored config (`hyperseek.config.json`), installs modular AI skills into `.agents/skills/`,
> configures `hyperseek-navigator.md`, `AGENTS.md`, Cursor rules, and Copilot instructions. `index` only rebuilds
> `hyperseek.json` incrementally using SHA-1 content hashing to skip unchanged files. Neither is
> required before `hyperseek search` — search auto-builds an in-memory index on the fly if
> `hyperseek.json` doesn't exist yet.

---

## 📚 Documentation

Run `hseek docs` for the CLI reference, `hseek docs guide` for the full guide, or `hseek --help` for command help.

---

## 📊 Comparison: Why HyperSeek?

| Capability               |    Naive Regex Grep / Find    |       Vector DBs / Embeddings        |                                        **HyperSeek**                                         |
| :----------------------- | :---------------------------: | :----------------------------------: | :------------------------------------------------------------------------------------------: |
| **Multi-Word Relevance** | Poor (literal substring only) |    Good (probabilistic semantic)     |                            **Excellent (BM25F + Phrase N-Grams)**                            |
| **Query Latency**        |   Slow (scans entire disk)    | 50ms – 500ms (API / Matrix multiply) | **< 1 ms search step; ~70–100ms per CLI call on a small repo, ~400ms–1.2s at ~32,000 files** |
| **Dependencies**         |             None              | High (PyTorch, SQLite, ONNX, Python) |                          **Zero (Native Node.js Standard Library)**                          |
| **Offline Support**      |             100%              | Often requires API or model weights  |                                       **100% Offline**                                       |
| **Reference Graph**      |              No               |                  No                  |                          **Yes (Bidirectional Inbound & Outbound)**                          |
| **Agent Token Cost**     |    High (reads full files)    |       Medium (chunk payloads)        |                        **90%+ Reduction (Concise summaries & links)**                        |

---

## 📈 Benchmarks

Two independent write-ups measure HyperSeek against `grep`, `ripgrep`, `find`, and `glob` at
different scales:

| Report                | Scope                                                                                                                   | Headline result                                                                                                                                                                                                                                                     |
| :-------------------- | :---------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tool comparison       | Single repo (389 files) + multi-repo workspace (32,091 files), strict + semantic queries, vs. `rg`/`grep`/`find`/`glob` | Semantic/concept queries: 100% Top-5 recall for HyperSeek vs. 0 hits for the other four tools. At 32K files: HyperSeek 400ms–1.2s per call, `rg` 800ms–1.15s, BSD `grep` times out (>120s).                                                                         |
| Multi-repo case study | ~50-repo, ~32,000-file workspace, pre-1.2.0 build                                                                       | Documents the `prepareIndex()` scaling ceiling (~5–6s/call) that motivated the v1.2.0 query-driven rewrite, plus a still-current note on partial-match scoring producing confident-looking results even when a literal phrase doesn't exist anywhere in the corpus. |

These historical reports used anonymized/synthetic file and query names and are not included in this repository.

---

## 🛠️ CLI Quickstart & Reference

Run `hseek docs` (or `hseek --help`) in your terminal for the CLI reference.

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

For the complete flag reference and syntax documentation across all 15 commands, run:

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
   the header comment in `src/engine.mjs` for the before/after context.

---

## 🧪 Comprehensive Verification & Testing

HyperSeek utilizes the native Node.js test runner (`node:test` + `node:assert/strict`) with **zero external testing dependencies**:

```bash
# Run the complete test suite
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

## 📄 License

MIT © [Sunarmik Das](LICENSE)
