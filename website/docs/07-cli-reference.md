---
id: cli-reference
title: CLI Command Reference
sidebar_label: CLI Reference
slug: /cli-reference
---

# CLI Command Reference

HyperSeek provides two CLI binary aliases: `hyperseek` and `hseek`. Both point to [`bin/hyperseek.mjs`](file:///Users/Sunarmik/hyperseek/bin/hyperseek.mjs).

---

## Installation, Testing with npx & Package Lifecycle

HyperSeek requires **Node.js $\ge$ 18.0.0** and has **zero runtime dependencies**. You can test it directly from the Git repository (ideal for AI Committee reviewers prior to npm publishing), run it ephemerally with `npx`, or install it globally across macOS, Linux, and Windows.

---

### 📥 AI Committee & Reviewer Setup (From Git Source)

> **Note for Reviewers:** Prior to public npm registry publication, committee members and reviewers can clone and run HyperSeek directly from Git. **Zero dependencies to install** — HyperSeek runs on 100% native Node.js ESM builtins.

#### 1. Clone the Repository
```bash
git clone https://github.com/Sunarmik/hyperseek.git
cd hyperseek
```

#### 2. Run Instantly (No Global Installation Required)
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

#### 3. Install Globally (Run `hseek` from any folder on your machine)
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

#### 4. Test on Any Existing Codebase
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

#### 5. Uninstall After Review
To cleanly remove the global CLI when finished:
```bash
npm uninstall -g hyperseek
```

---

### 🌐 Registry Installation (Post-Release)

Once published to the npm registry:

#### 1. Zero-Install Testing with `npx`
Run any HyperSeek command without permanently installing the package:

```bash
# Test directly from the npm registry:
npx hyperseek search "BM25F scoring" --limit 3
npx hyperseek --version
```

#### 2. Global CLI Installation
To make `hseek` and `hyperseek` available globally across your shell:

```bash
# Install globally from npm registry:
npm install -g hyperseek

# Upgrade to the latest published release:
npm install -g hyperseek@latest
```

---

## Commands & Usage Syntax

### `hseek search <query>`
Searches the workspace index using the BM25F query-driven search engine.

```bash
# Basic semantic search
hseek search "BM25F scoring"

# Output structured JSON for AI agent parsing
hseek search "reference graph" --json

# Hard-filter by category or custom metadata field
hseek search --category docs --filter "tier=critical" "payment webhook"

# Limit result count (default: 10)
hseek search --limit 5 "tokenizer"
```

#### Command Flags
- `--json`: Format results as a JSON array (ideal for agents and tooling).
- `--table, -t`: Format results as a clean Markdown table.
- `--limit, -l <N>`: Limit top results returned (default: 10).
- `--category, -c <name>`: Filter by folder category.
- `--filter "key=val"`: Filter by custom metadata key-value pair.
- `--body-cap <N>`: Max characters of file body indexed for search (default: 12000).
- `--category-depth <N>`: Number of path segments used to derive category (default: 1).
- `--explain-ontology`: Print transparent diagnostics on matched domain entities, code anchors, and score multipliers.
- `--no-domain`: Bypass domain re-ranking and fallback probes (runs pure lexical BM25F ranking).
- `--root <path>`: Specify workspace root directory.

*(Detailed card view with match percentages, snippets, custom metadata, and reference counts is the default output format whenever `--json` or `--table` is not specified.)*

---

### `hseek index [dir]`
Rebuilds or incrementally updates `hyperseek.json` for the given directory (default: current working directory). Unchanged files are skipped via SHA-1 content hashing.

```bash
# Index current workspace
hseek index

# Index specific target path
hseek index /path/to/project
```

---

### `hseek update [dir]`
Alias for `hseek index [dir]` — same incremental, annotation-preserving rebuild. Both commands construct the engine against the resolved target directory before reading `hyperseek.config.json`, so `hseek index <dir>` and `hseek update <dir>` are guaranteed to produce identical index contents given the same target directory and config file.

```bash
# Equivalent to `hseek index /path/to/project`
hseek update /path/to/project
```

---

### `hseek init [dir]`
Bootstraps `hyperseek.json` and configures AI agent orientation instructions in the workspace (`AGENTS.md`, `CLAUDE.md`, `.cursor/rules/hyperseek.mdc`, and `.github/copilot-instructions.md`).

```bash
hseek init
```

---

### `hseek manifest [repo]`
Displays the workspace manifest table showing repositories, file counts, primary languages, and test/doc coverage.

```bash
# View workspace manifest
hseek manifest

# Output manifest as JSON
hseek manifest --json
```

#### Command Flags
- `--json`: Output manifest as JSON.
- `--root <path>`: Specify workspace root directory.

---

### `hseek annotate <file> <field> <value>`
Surgically writes a custom metadata annotation directly into `hyperseek.json` without requiring a full workspace re-index. The annotation is immediately searchable.

```bash
hseek annotate src/engine.mjs owner core-team
# Output: ✅ Annotated src/engine.mjs: owner = core-team
```

---

### `hseek feedback <file> ["note"] [--positive|--negative] [--query "q"]`
Records an agent learning signal and persistent note to `hyperseek-feedback.json`. Notes are also appended to `custom.agent_notes` in `hyperseek.json`.

```bash
# Add positive feedback signal to boost rank by 1.3x on matching query
hseek feedback src/engine.mjs "Core search scoring logic" --positive --query "bm25f scoring"

# Add negative feedback signal to penalize rank by 0.5x on query
hseek feedback docs/old-spec.md "Deprecated documentation" --negative --query "spec architecture"
```

*(To activate search ranking multipliers, `--query` must be supplied so query token overlap can be evaluated.)*

---

### `hseek refs <file>`
Displays inbound links (who references this file) and outbound links (what this file references) from the reference graph.

```bash
hseek refs src/engine.mjs
```

---

### `hseek symbols <file>` (alias: `hseek sym`)
Displays declared symbols (classes, functions, methods) and intra-file invocation call chains for any JavaScript, TypeScript, or Python file.

```bash
hseek symbols src/parser.mjs
# Output:
# 📦 Symbol & Call Map for: src/parser.mjs
#    Declared Symbols (9):
#      • parseYamlFrontmatter
#      • extractReferences
#      • parseMarkdown
#      • extractSymbolsAndCalls
#      • parseCode
#      • parseJson
#    Intra-File Calls (3 callers):
#      extractReferences ──> [findJsonPointers]
#      parseMarkdown ──> [parseYamlFrontmatter]
#      parseCode ──> [extractSymbolsAndCalls]

# Machine-readable JSON output for AI agents:
hseek symbols src/parser.mjs --json
```

---

### `hseek explain [scope] [options]`
Generates a multi-layered architectural explanation and interactive Studio Workbench for the entire repository or a scoped sub-tree. Deconstructs complex codebases into 4 cognitive tiers:
- **L0: Executive Summary & Plain Analogies**: Plain-language metaphors, non-technical mental models, and architectural intent.
- **L1: Subsystem Architecture**: Major pillars, module groupings, responsibilities, and directional dependency flows.
- **L2: Implementation & Data Flows**: Real execution pipelines, concrete AST symbol invocations, input/output data contracts, and caller/callee trees.
- **L3: Ubiquitous Language & Domain Ontologies**: Business capability mappings, team jargon, and canonical code anchors.

```bash
# Launch interactive Studio Workbench in browser:
hseek explain --ui

# Serve studio workbench on custom port:
hseek explain --serve 8080

# Export standalone HTML file for offline review or PR artifact:
hseek explain --out ./docs/studio.html

# Inspect architecture for a specific module in terminal:
hseek explain src/engine.mjs

# Explain changes introduced in the current branch against main:
hseek explain --diff main

# Structured cognitive JSON for autonomous AI agents:
hseek explain --json
```

#### Command Flags
- `--ui`: Compiles and opens the interactive Studio Workbench in your default web browser.
- `--serve [port]`: Starts a zero-dependency local HTTP preview server (default: `http://127.0.0.1:3000`).
- `--out <path>`: Exports a standalone, 100% offline air-gapped HTML file with zero external CDNs or network fetches.
- `--diff [ref]`: Scopes architectural analysis strictly to files changed in git diff (e.g., `HEAD~1`, `main`).
- `--depth <1-4>`: Caps explanation depth rendered in terminal (1: Executive, 2: Subsystems, 3: Execution Pipelines, 4: Domain).
- `--category, -c <cat>`: Filters analysis to a specific directory or architectural subsystem.
- `--json`: Outputs deterministic machine-readable cognitive JSON schema for AI agents and LLM prompts.
- `--root <path>`: Specify workspace root directory.

---

### `hseek domain <subcommand> [options]`
Manages Domain-Driven Retrieval (DDR) and Ubiquitous Language Mappings (ULM) stored in `hyperseek-domain.json`. Bridges business terms, team jargon, and ticket acronyms with concrete code anchors and architectural concepts.

#### `hseek domain init [--preset=<type>] [--force]`
Scaffolds starter `hyperseek-domain.json`. Available presets:
- `ai`: Artificial intelligence prompt engineering, model inference, RAG pipelines, and agentic workflows.
- `hyperseek` (or `hseek`): HyperSeek search engine terminology (`bm25f_ranking`, `ubiquitous_language_mapping`, `symbol_call_graph`, `incremental_index_cache`).
- `fintech`: Payment processing, ledger reconciliation, fraud detection, and KYC compliance.
- `web`: User authentication, session management, dark mode theming, and responsive UI.
- `ecommerce`: Shopping cart, checkout pipelines, inventory reservation, and order fulfillment.
- `health`: EHR records, patient triage, clinical claims, and HIPAA audit logging.
- `devops`: Container deployment, CI/CD pipelines, cluster autoscaling, and secrets management.

```bash
# Initialize domain ontology with a standard preset:
hseek domain init --preset=hyperseek
hseek domain init --preset=ai
```

#### `hseek domain add <entity> [options]`
Registers or updates a domain entity mapping:
- `--definition <text>`: Description of the business capability.
- `--business <terms>`: Comma-separated user story / business terminology.
- `--jargon <terms>`: Comma-separated internal project codenames, ticket acronyms, or legacy terms.
- `--arch <concepts>`: Comma-separated high-level design abstractions or class patterns.
- `--anchors <symbols>`: Comma-separated concrete function/method/class identifiers.

```bash
hseek domain add payment_reconciliation \
  --definition "Merchant settlement and daily ledger balancing" \
  --business "merchant payout,daily reconciliation,disbursement" \
  --jargon "PROJECT-LEDGER,payout-batch" \
  --arch "ReconciliationEngine,LedgerManager" \
  --anchors "reconcileDailyLedger,processDisbursements"
```

#### `hseek domain list [--json]`
Lists all registered entities, their definitions, business terms, code anchors, and acronyms.

```bash
# Formatted terminal overview:
hseek domain list

# Agent-readable JSON output:
hseek domain list --json
```

#### `hseek domain check`
Audits domain ontology integrity against indexed codebase symbols:
- Identifies **verified anchors** matching codebase symbols.
- Flags **dead anchors** that no longer exist (detects refactoring drift).
- Emits **keyword warnings** for single-word polysemy risks.

```bash
hseek domain check
```

#### `hseek domain remove <entity>`
Deletes a domain entity mapping from `hyperseek-domain.json`.

```bash
hseek domain remove payment_reconciliation
```

---

### `hseek stats`
Displays total indexed document count and category breakdown.

```bash
hseek stats
```

---

### `hseek schema`
Outputs the JSON Schema specification for index and search result payloads.

```bash
hseek schema
```

---

### `hseek agent`
Prints optimized prompt instructions for AI coding assistants (Claude Code, Cursor, Copilot, Antigravity) explaining when and how to call `hseek`. (Alias: `hseek protocol`).

```bash
hseek agent
```

---

### `hseek cheat`
Prints a quick CLI cheatsheet and command recipes. (Alias: `hseek cheatsheet`).

```bash
hseek cheat
```

---

### `hseek docs [topic]`
Displays in-terminal documentation. Available topics: `guide` (full manual), `cli` / `reference` (command manual), `agent` (protocol), `cheat` (cheatsheet), `schema` (JSON schema).

```bash
hseek docs guide
```

