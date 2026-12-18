---
id: agent-integration-guide
title: AI Agent Integration & AGENTS.md Setup Guide
sidebar_label: AI Agent Setup & Rules
slug: /agent-integration-guide
---

# AI Agent Integration & AGENTS.md Setup Guide

This guide explains how to configure AI coding assistants—including **Claude Code**, **AGENTS.md** compliant agents, **Cursor**, **GitHub Copilot**, and custom agent subagents—to use `hseek` for semantic architecture queries while reserving `grep`/`glob` for direct string matches.

---

## The Golden Rule for AI Agents

```
┌─────────────────────────────────────────────────────────────────────────┐
│                      TOOL SELECTION DISPATCH RULE                       │
├─────────────────────────────────────────────────────────────────────────┤
│ 1. Use `hseek search` FIRST for conceptual / semantic exploration      │
│    (e.g., "how does authentication work", "BM25F scoring algorithm")   │
│ 2. Use `hseek symbols <file>` to inspect functions, classes & calls    │
│    before reading large code files into LLM context                      │
│ 3. Use `hseek refs <file>` for file reference graphs & inbound links    │
│ 4. Use `hseek domain list / check` to resolve business terms to code   │
│ 5. Use `hseek manifest` for multi-repo structure & repo dependencies    │
│ 6. Fall back to `grep` / `find` ONLY for exact line/symbol matching,   │
│    regex patterns, or guaranteed exact line numbers                     │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Configuration Snippets for AI Assistants

### 1. AGENTS.md / CLAUDE.md Rule Snippet
Copy and paste this section directly into your repository's root `AGENTS.md` or `CLAUDE.md` file:

```markdown
## Search & Discovery Rules — Use `hseek` First

Before grepping or reading files blind, orient with HyperSeek (`hseek`):

```bash
# Semantic & conceptual search across codebase & documentation
hseek search "<concept or feature>"       # e.g., hseek search "BM25F field weights"
hseek search --json "<concept>"           # Structured JSON output for subagent parsing

# Intra-file symbol & call chain inspection (without burning context tokens)
hseek symbols src/engine.mjs              # Declared classes, methods, and callers
hseek symbols src/engine.mjs --json       # Agent-readable symbol tree

# Domain-Driven Retrieval & Ubiquitous Language Mapping
hseek domain list                         # Registered business terms, jargon & anchors
hseek domain check                        # Audit domain health against codebase symbols

# Link & reference exploration
hseek refs src/engine.mjs                 # Inbound/outbound file link graph

# Persistent agent learning & annotation
hseek feedback src/engine.mjs "Primary implementation" --positive --query "BM25F scoring"
hseek annotate src/engine.mjs owner core-team

# Refresh index after editing code
hseek index                               # Incremental update (fast & cheap)
```

**Tool Selection Directive:**
- Use `hseek search` for feature lookups, workflow understanding, architecture discovery, or multi-word queries.
- Use `hseek symbols` before reading files > 100 lines to pinpoint functions and call hierarchy.
- Use `grep` / `find` / `glob` ONLY for exact string literal matches, line number locations, or regex file pattern matching.
```

---

### 2. Cursor Rules (`.cursorrules` or `.cursor/rules/hyperseek.mdc`)

```markdown
---
description: HyperSeek Semantic Search Integration Rules
globs: *
---

# Rules for Codebase Search & Discovery

1. ALWAYS run `hseek search "<query>"` before grepping when exploring codebase architecture, feature logic, or documentation.
2. Use `hseek manifest` to inspect multi-repo boundaries and package relationships.
3. Use `hseek refs <filepath>` to see what imports or links to a target file.
4. Only use `grep` or `ripgrep` when searching for exact literal variable names, error message strings, or precise line numbers.
```

---

### 3. Custom Agent System Prompt Instruction

If you are defining autonomous subagents (e.g. via Gemini Antigravity, AutoGen, or custom LLM frameworks), include this instruction in their system prompt:

```markdown
You have access to `hseek` via shell execution:
- To find where a concept or feature is implemented: `hseek search "<concept>" --json`
- To discover multi-repo dependencies: `hseek manifest --json`
- To trace file links: `hseek refs <file>`
- When a search result is particularly relevant, record feedback so future steps benefit: `hseek feedback <file> "<note>" --positive --query "<query>"`
```

---

## Workflow Comparison: Without vs. With `hseek`

| Action | Standard Agent Flow (Without `hseek`) | HyperSeek Agent Flow (With `hseek`) |
|---|---|---|
| **Exploring Feature Architecture** | Runs 10+ `grep` calls, reads 15 full files blindly (~40,000 prompt tokens) | Runs `hseek search "feature" --json`, reads top 2 target files (~3,000 prompt tokens) |
| **Tracing Dependencies** | Manually opens `package.json` across 6 subfolders | Runs `hseek manifest` (~200 tokens) |
| **Locating Usage** | Scans hundreds of raw code lines | Runs `hseek refs src/target.mjs` (~150 tokens) |
| **Token Reduction** | ❌ High cost, slow response | ✅ **90%+ token savings**, instant answer |
