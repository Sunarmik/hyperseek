---
id: interactive-studio-explainer
title: "Interactive Studio Workbench & Codebase Explainer (`hseek explain`)"
sidebar_label: "Studio Workbench (hseek explain)"
slug: /interactive-studio-explainer
---

# Interactive Studio Workbench & Codebase Explainer (`hseek explain`)

As codebases grow to hundreds of modules and thousands of functions, onboarding engineers and autonomous AI agents face cognitive overload:
1. **Disconnected Code Exploration**: Reading files top-to-bottom doesn't explain the runtime execution path.
2. **Tab Ping-Pong**: Jumping between caller definitions, imported modules, and domain concepts forces developers to hold complex mental models in active working memory.
3. **Abstract vs. Concrete Mismatch**: High-level architecture diagrams rarely connect down to concrete AST symbol invocations and input/output data contracts.

HyperSeek provides **`hseek explain`** and the **Interactive Studio Workbench** — a native, zero-dependency, 100% offline cognitive explainer that transforms AST symbols, caller/callee trees, reference graphs, and domain ontologies into an intuitive, multi-layered visual workbench.

---

## 🏛️ The 4 Cognitive Layers

`hseek explain` synthesizes codebase knowledge into 4 progressive depths:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        4 COGNITIVE EXPLAINER LAYERS                    │
├──────────────────────────────────┬─────────────────────────────────────┤
│ Layer                            │ Cognitive Purpose                   │
├──────────────────────────────────┼─────────────────────────────────────┤
│ L0: Executive & Plain Analogies  │ Plain-English metaphors & intent    │
│ L1: Subsystems & Architecture    │ High-level architectural pillars    │
│ L2: Implementation & Data Flows  │ Real execution order & symbol calls │
│ L3: Domain & Ubiquitous Language │ Business terms & code anchors       │
└──────────────────────────────────┴─────────────────────────────────────┘
```

1. **L0 Executive Summary & Analogies**: Translates dense code into everyday mental models (e.g. *HyperSeek is like a library with an ultra-fast card catalog and domain translators*).
2. **L1 Subsystems**: Automatically clusters files into architectural pillars (e.g., *Search Core*, *Ingestion & Parsing*, *Graph & Domain*, *CLI Dispatch*).
3. **L2 Implementation & Real Data Flows**: Traces step-by-step runtime execution pipelines with exact function signatures, callers (`calledBy`), callees (`calls`), and input/output data contracts.
4. **L3 Ubiquitous Language**: Binds domain business concepts directly to code anchors with zero prompt token waste.

---

## 🚀 How to Start the Studio Workbench

HyperSeek provides four native execution modes:

### 1. Interactive Browser UI (`--ui`)
Compiles the cognitive model and launches the interactive Studio Workbench in your operating system's default browser:
```bash
hseek explain --ui
```

### 2. Built-in Local HTTP Preview Server (`--serve`)
Runs HyperSeek's zero-dependency local HTTP preview server (default: `http://127.0.0.1:3000`):
```bash
# Default port 3000:
hseek explain --serve

# Custom port:
hseek explain --serve 8080
```

### 3. Standalone Air-Gapped HTML Export (`--out`)
Generates a 100% offline, self-contained single-file HTML artifact that can be shared, attached to pull requests, or opened in any browser without a web server:
```bash
hseek explain --out ./docs/studio.html
```

### 4. In-Terminal High-Resolution ANSI Tree
Renders multi-layered cognitive trees directly in your terminal for rapid CLI and headless SSH workflows:
```bash
# Full repository:
hseek explain

# Scoped to a specific module or folder:
hseek explain src/engine.mjs

# Scoped strictly to files changed in git diff:
hseek explain --diff main

# Agent-readable structured JSON:
hseek explain --json
```

---

## 🔄 How to Update and Manage Data in the Studio

Data in the Studio Workbench is completely live, incremental, and manageable:

### 1. Code & Symbol Updates (`hseek index`)
Whenever source code is created, edited, or deleted, run:
```bash
hseek index
# or shorthand alias:
hseek update
```
- **Incremental SHA-1 Caching**: Scans and parses only modified or newly created files, skipping unchanged files in **5ms–30ms**.
- **AST Call Graphs**: Recomputes all intra-file declared symbols, `calls`, `calledBy`, and inbound/outbound references automatically.

### 2. Custom Descriptions & Plain-English Analogies (`hseek annotate`)
You can enrich any file with custom architectural notes, ownership tags, plain-language summaries, or analogies in `< 2ms` without full workspace rebuilds:
```bash
# Surgical in-place metadata writes (< 2ms):
hseek annotate src/engine.mjs plain "Heart of HyperSeek; scores candidate documents using BM25F."
hseek annotate src/engine.mjs analogy "A lightning-fast library index card catalog."
hseek annotate src/engine.mjs owner "search-core"
```
These annotations are persisted immediately into `hyperseek.json` and automatically populated in the Studio's Executive and Module inspection panels.

### 3. Business Capabilities & Domain Jargon (`hseek domain`)
Manage Ubiquitous Language Mappings and code anchors using the native domain ontology commands:
```bash
# Add or update domain capabilities:
hseek domain add bm25f_ranking \
  --definition "Probabilistic field-weighted ranking with length normalization" \
  --business "relevance scoring,search ranking,keyword matching" \
  --anchors "HyperSeekEngine.search,scoreBM25F"

# Audit domain mappings against code symbols:
hseek domain check
```

---

## 🤖 How AI Agents Leverage `hseek explain` via the `hseek-explain` Skill

A frequent architectural question is: **"Does `hseek explain` use the skill, or does the skill use `hseek explain`?"**

The CLI does not depend on the skill — **the AI Coding Agent uses the skill to run `hseek explain`**.

```mermaid
flowchart TD
    User["<b>User or Developer</b><br/><i>'Explain how the billing subsystem works'</i>"] --> Agent["<b>AI Coding Agent</b><br/>(Claude Code, Antigravity, Cursor)"]
    
    subgraph AgentLayer ["Agentic Knowledge Layer (.agents/skills/)"]
        Skill["<b>hseek-explain Skill</b><br/>(Instruction manual / playbook for AI)"]
    end
    
    subgraph EngineLayer ["HyperSeek Native Engine (src/)"]
        CLI["<b>hseek explain CLI</b><br/><code>src/cli.mjs</code> & <code>src/explain.mjs</code>"]
        Index["<b>Search Index</b><br/><code>hyperseek.json</code>"]
        Studio["<b>Studio Workbench</b><br/><code>studio.html</code>"]
    end

    Agent -->|"1. Reads to learn WHEN and HOW to explain"| Skill
    Skill -->|"2. Directs agent to run command"| CLI
    CLI -->|"3. Computes in-memory graph (&lt; 100ms)"| Index
    CLI -->|"4. Returns compact JSON or HTML"| Agent
    CLI -.->|"5. (Optional) Renders visual studio"| Studio
```

### The Inversion Explained:
1. **The Native Engine (`hseek explain`)**: Implemented in pure ESM JavaScript in `src/explain.mjs`. It runs independently for human developers in the terminal or browser without any AI agents or skill files.
2. **The Agent Playbook (`hseek-explain`)**: Located in `.agents/skills/hseek-explain/SKILL.md`. It teaches LLMs to call `hseek explain <scope> --json` rather than reading raw files or hallucinating architecture.
3. **Auto-Installed on `hseek init`**: When running `hseek init` in any project, HyperSeek auto-installs `hseek-explain` alongside `hseek-search`, `hseek-symbols`, `hseek-graph`, `hseek-feedback`, and `hseek-annotate`.

---

## 📦 How This Is Generated & Shipped to Other Projects

A common question is: **"Is this the exact template other projects get when they install and run `hseek`?"**

### **YES.**
1. **Packaged in npm Distribution**:
   `src/assets/studio.html` is tracked directly in `package.json` under `"files": ["bin", "src", "README.md", "LICENSE"]`. When users install `hyperseek` via npm (`npm install -g hyperseek` or `npx hyperseek`), `src/assets/studio.html` is packaged inside their local installation.

2. **Zero-Dependency Native Template Compilation**:
   When a user in any project (Python, Go, TypeScript, Rust, or JavaScript) runs:
   ```bash
   hseek explain --ui
   ```
   The engine:
   - Reads the project's local `hyperseek.json` and AST symbol map.
   - Extracts all caller trees, reference graphs, and domain mappings.
   - Builds a 4-layer cognitive model (`src/explain.mjs`).
   - Reads the packaged `src/assets/studio.html` template.
   - Deterministically injects `__TITLE__` and `__MODEL__` into the template.
   - Launches or serves the resulting standalone HTML workbench.

3. **100% Offline Air-Gapped Invariant**:
   The Studio Workbench contains **zero external CDN links, zero Google Fonts, and zero remote scripts**. It runs completely offline in strict enterprise and air-gapped environments.
