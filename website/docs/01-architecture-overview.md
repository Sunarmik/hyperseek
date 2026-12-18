---
id: architecture-overview
title: Architecture Overview & How HyperSeek Works
sidebar_label: Architecture Overview
slug: /architecture-overview
---

# Architecture Overview & How HyperSeek Works

HyperSeek (`hseek`) is an ultra-fast, zero-dependency semantic search and knowledge graph engine created by **Sunarmik Das**, specifically engineered for software codebases, documentation hubs, and multi-repository AI agent workflows.

Unlike traditional full-text search tools like `grep` or `ripgrep` (which perform brute-force regex scanning over raw files on every execution), HyperSeek builds a lightweight, structure-aware JSON index (`hyperseek.json`) containing tokenized metadata, structural summaries, bi-gram phrases, declared symbols and intra-file call graphs, custom annotations, and bidirectional file reference graphs.

In HyperSeek v2.0.0, the architecture expands to include **Domain-Driven Retrieval (DDR)** and the **Ubiquitous Language Mapper (ULM)** (`src/ontology.mjs`), bridging the vocabulary gap between business concepts, team jargon, and concrete code implementations.

---

import DiagramViewer from '@site/src/components/DiagramViewer';

export const architectureDiagram = `flowchart TD
    subgraph Phase1 ["Phase 1: Index-Time Pipeline (buildIndex)"]
        A["📁 Workspace Files"] --> B["Scanner (scanner.mjs)<br/>• Traverses files & skips dot-dirs<br/>• Filters 16 allowed extensions<br/>• Excludes domain & feedback files"]
        B --> C["Parser (parser.mjs)<br/>• YAML frontmatter & Markdown AST<br/>• Top docstrings & JSON schemas<br/>• AST symbols & intra-file call chains"]
        C --> D["Tokenizer (tokenizer.mjs)<br/>• camelCase identifier splitting<br/>• Punctuation normalization & bi-grams"]
        D --> E["Reference Graph (graph.mjs)<br/>• Relative imports & wikilinks<br/>• Inbound & outbound link map"]
        E --> F["Engine (engine.mjs)<br/>• Precomputes 5 token strings<br/>• SHA-1 content hash delta cache"]
        F --> G["💾 hyperseek.json (v2.0.0)<br/>• Persists avg_field_lengths in header<br/>• Persists symbols & intra-file calls<br/>• Enables O(1) query-time preparation"]
    end

    G -.-> H

    subgraph Phase2 ["Phase 2: Query-Time Pipeline (search)"]
        H["🤖 User or AI Agent Query"] --> I["Tokenize Query & Generate Bi-grams<br/>• Strip stopwords & single chars<br/>• Generate query bigrams"]
        I --> J["Pass 1: Word-Boundary Gate<br/>• Fast word-boundary substring check<br/>• Computes Document Frequency (DF)"]
        J --> K["Pass 2: Linear BM25F Candidate Scoring<br/>• Multi-field normalized composite TF<br/>• Weights: Path(8x), Name(6x), Kw(4.5x), Sum(3.5x), Hdg(3x), Body(1x)"]
        K --> L["Pass 3: Multipliers & Coordination<br/>• 1.5x contiguous bi-gram phrase boost<br/>• Feedback: 1.3x positive / 0.5x negative<br/>• Coordination discount factor"]
        L --> M["Pass 3.5: Domain Affinity Re-ranking (DDR/ULM)<br/>• Polysemy threshold check<br/>• 1.50x boost for canonical code anchors<br/>• 1.25x boost for architectural concepts"]
        M --> N{"Candidates Found?"}
        N -- "Yes (> 0)" --> P["📊 Formatted Output<br/>• Terminal card or --json array<br/>• Includes match_ratio & matched_terms"]
        N -- "No (0 hits)" --> O["Stage 3: Zero-Hit Fallback Probe<br/>• Probes mapped code anchors directly<br/>• Rescues jargon & ticket queries"]
        O --> P
    end
`;

<DiagramViewer diagram={architectureDiagram} title="Interactive Architecture Pipeline (Zoomable & Draggable)" />

---

## Core System Components

HyperSeek is built with pure ES Modules (`.mjs`), utilizing Node.js standard libraries (`node:fs`, `node:path`, `node:crypto`) with **zero third-party runtime dependencies**.

| Subsystem | File | Core Responsibilities |
|---|---|---|
| **Scanner** | [`src/scanner.mjs`](https://github.com/Sunarmik/hyperseek/blob/main/src/scanner.mjs) | Walks workspace files recursively, skips hidden dot-directories, filters by allowed extensions, and excludes default build/vcs directories, lockfiles, `hyperseek-domain.json`, and `hyperseek-feedback.json`. |
| **Parser** | [`src/parser.mjs`](https://github.com/Sunarmik/hyperseek/blob/main/src/parser.mjs) | Extracts Markdown frontmatter and headings, code docstrings, JSON schema summaries, relative import/link references, and extracts AST declared symbols (classes, functions, methods) and intra-file caller-callee invocation trees. |
| **Tokenizer** | [`src/tokenizer.mjs`](https://github.com/Sunarmik/hyperseek/blob/main/src/tokenizer.mjs) | Splits camelCase/PascalCase code identifiers, normalizes Unicode punctuation, strips stop-words and single-char tokens, and generates bi-gram phrases for phrase matching. |
| **Reference Graph** | [`src/graph.mjs`](https://github.com/Sunarmik/hyperseek/blob/main/src/graph.mjs) | Computes a bidirectional link graph (inbound and outbound links) across workspace markdown documents and relative code imports. |
| **Domain Ontology & ULM** | [`src/ontology.mjs`](https://github.com/Sunarmik/hyperseek/blob/main/src/ontology.mjs) | Maps business terminology, team jargon, and acronyms to concrete code anchors and architectural concepts. Executes Pass 3.5 re-ranking, Stage 3 zero-hit fallback probing, polysemy validation, domain integrity audits (`hseek domain check`), and crash-safe atomic serialization. |
| **Engine** | [`src/engine.mjs`](https://github.com/Sunarmik/hyperseek/blob/main/src/engine.mjs) | Manages index creation, incremental delta caching via SHA-1 content hashing, category depth derivation, multi-stage BM25F scoring, DDR integration, custom metadata annotations, and agent feedback signals. |
| **CLI Boundary** | [`src/cli.mjs`](https://github.com/Sunarmik/hyperseek/blob/main/src/cli.mjs) | Command-line argument parsing, table/detail formatting, `--json` output, domain subcommands (`init`, `add`, `list`, `check`, `remove`), symbol inspection (`symbols`), and error containment. |

---

## Key Design Principles

1. **Zero Runtime Dependencies:** No npm package bloat, no native C++ bindings to build, and no daemon services to manage. Works across any Node.js 18+ environment out of the box.
2. **Domain-Driven Retrieval & Ubiquitous Language Mapping:** Bridges the terminology gap between product managers, domain experts, and engineers. Queries utilizing business terminology or ticket jargon deterministically resolve canonical code anchors with a **1.50x affinity boost** or zero-hit fallback probe without requiring heavy vector models or external APIs.
3. **Query-Driven Performance:** Eliminates global inverted index construction at query time. At 32,000 files, `prepareIndex()` drops from ~4,500ms to under **8ms**, bringing total end-to-end CLI search latency down from ~5–6 seconds to **400ms–1.2s** (including disk read and JSON parsing of the 73MB index).
4. **Symbol & Call-Graph Navigation:** Dissects internal code architecture without reading thousands of lines of raw source into LLM contexts. Pinpoint declared classes, methods, and call chains in `< 1ms`.
5. **Structured Semantic Context:** Captures file paths, names, headings, summaries, custom annotations, declared symbols, and explicit graph links—ensuring semantic queries hit high-value context before raw body text.
6. **Agent Self-Improvement:** Stores persistent feedback signals (`hseek feedback`) and custom metadata annotations (`hseek annotate`) without triggering expensive full re-indexes.
