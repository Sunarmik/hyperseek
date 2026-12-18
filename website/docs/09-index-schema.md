---
id: index-schema
title: Index & Ontology Schemas
sidebar_label: Index & Domain Schemas
slug: /index-schema
---

# Index & Domain Schemas

HyperSeek stores indexed workspace metadata, domain ubiquitous language ontologies, and agent feedback inside Human-readable, Git-friendly JSON files:
- `hyperseek.json`: Primary search index and AST symbol call graph.
- `hyperseek-domain.json`: Ubiquitous language mapping and domain entities.
- `hyperseek-feedback.json`: Autonomous agent feedback memory.

---

## 1. Primary Index Schema (`hyperseek.json`)

The root object contains top-level metadata and corpus-wide average field lengths, followed by an `entries` array containing the indexed files.

```json
{
  "schema_version": "1.2.0",
  "generator": "hyperseek",
  "generated_at": "2026-09-28T14:30:00.000Z",
  "total_files": 96,
  "bodyCap": 12000,
  "categoryDepth": 1,
  "avg_field_lengths": {
    "path": 4.5,
    "name": 3.6,
    "keywords": 6.1,
    "summary": 12.0,
    "headings": 6.1,
    "body": 534.8
  },
  "entries": [
    {
      "file": "src/engine.mjs",
      "folder": "src",
      "name": "HyperSeekEngine",
      "summary": "BM25F search engine, index persistence, and feedback signals",
      "category": "src",
      "keywords": ["engine", "bm25f", "search", "ranking"],
      "headings": ["HyperSeekEngine", "buildIndex", "search"],
      "symbols": [
        {
          "name": "buildIndex",
          "kind": "method",
          "line": 142,
          "calls": ["scanWorkspace", "parseMarkdown", "tokenize"]
        },
        {
          "name": "search",
          "kind": "method",
          "line": 450,
          "calls": ["tokenize", "generateBigrams"]
        }
      ],
      "references": ["src/tokenizer.mjs", "src/parser.mjs", "src/graph.mjs", "src/ontology.mjs"],
      "referenced_by": ["bin/hyperseek.mjs", "src/cli.mjs"],
      "last_updated": "2026-09-28",
      "_bodyTokens": "engine bm25f search ranking index persistence feedback...",
      "_contentHash": "8361dc31012c9a3b9c5288c03ea679bf4f56ae40",
      "_pathTokens": "src engine mjs",
      "_nameTokens": "hyperseekengine",
      "_kwTokens": "engine bm25f search ranking",
      "_sumTokens": "bm25f search engine index persistence feedback signals",
      "_hdgTokens": "hyperseekengine buildindex search",
      "_fl": {
        "path": 3,
        "name": 1,
        "keywords": 4,
        "summary": 7,
        "headings": 3,
        "body": 520
      },
      "custom": {
        "owner": "core-team",
        "tier": "critical"
      }
    }
  ]
}
```

### Document Entry Object Explained
- `file`: Relative file path from the workspace root.
- `folder`: Containing folder path.
- `name`: Document title, extracted symbol name, or filename.
- `summary`: Structural summary (markdown lead paragraph, docstring, or schema description).
- `category`: Top-level folder or frontmatter category.
- `keywords` & `headings`: Extracted semantic tokens and section anchors.
- `symbols`: Array of intra-file declared classes, functions, and methods with source line numbers and intra-file invocation call chains.
- `references` & `referenced_by`: Outbound links and inbound backlinks computed by the reference graph.
- `last_updated`: Modification date (`YYYY-MM-DD`).
- `_contentHash`: SHA-1 hex digest of file content for instant delta cache checks.
- `_pathTokens`, `_nameTokens`, `_kwTokens`, `_sumTokens`, `_hdgTokens`: Space-delimited token strings for fast word-boundary presence checks (`.includes(" " + term + " ")`).
- `_fl`: Document-level token lengths per field used for length normalization in BM25F scoring.
- `custom`: Dictionary of non-standard frontmatter fields or surgical annotations added via `hseek annotate`.

---

## 2. Domain Ontology Schema (`hyperseek-domain.json`)

Stored in the workspace root or `.hyperseek/domain.json`, defining ubiquitous language mappings for Domain-Driven Retrieval (DDR):

```json
{
  "$schema": "https://hyperseek.dev/schemas/domain-v1.json",
  "version": 1,
  "domain": "hyperseek-search-engine",
  "entities": {
    "bm25f_ranking": {
      "definition": "Probabilistic field-weighted document relevance scoring with length normalization and coordination factor",
      "business_terms": [
        "bm25f scoring",
        "field weights",
        "relevance ranking",
        "probabilistic retrieval"
      ],
      "team_jargon": ["BM25-CORE", "field-boost", "coord-multiplier"],
      "architectural_concepts": ["HyperSeekEngine", "BM25FScorer", "FieldWeightMatrix"],
      "code_anchors": ["buildIndex", "search", "toPublicResult", "annotateEntry", "prepareIndex"]
    }
  },
  "acronyms": {
    "BM25F": "best matching 25 field weighted probabilistic ranking",
    "DDR": "domain driven retrieval",
    "ULM": "ubiquitous language mapper"
  }
}
```

### Security & Integrity Caps
- **Max File Size**: 256KB cap enforced at parse time to prevent memory exhaustion.
- **Prototype Pollution Defense**: Rejects `__proto__`, `constructor`, and `prototype` keys during deserialization.
- **Atomic Serialization**: Writes through a process-isolated temporary file before atomic rename.

---

## 3. Persistent Agent Feedback Schema (`hyperseek-feedback.json`)

Maintains cross-session learning signals recorded by AI agents via `hseek feedback`:

```json
{
  "version": 1,
  "feedback": [
    {
      "file": "src/engine.mjs",
      "note": "Primary implementation of BM25F ranking and DDR",
      "signal": "positive",
      "query": "BM25F scoring",
      "created_at": "2026-09-28T14:35:00.000Z"
    }
  ]
}
```

- **Positive signals (`positive`)**: Apply a **1.3x** score boost when query token overlap is detected.
- **Negative signals (`negative`)**: Apply a **0.5x** rank penalty for noisy or deprecated files.

---

## 4. Incremental Delta Caching via Content Hashing

During `hseek index`, HyperSeek reads files and computes their SHA-1 content hash (`_contentHash`):

1. **Unchanged File (`_contentHash` matches previous index):** The entry is reused directly—skipping expensive markdown parsing, docstring extraction, symbol extraction, and tokenization.
2. **Changed File (`_contentHash` differs):** The file is fully parsed, tokenized, and its precomputed token strings regenerated.
3. **Deleted File:** Dropped automatically from the rebuilt index and reference graph.

---

## 5. Backward Compatibility

Existing `hyperseek.json` files continue to load and search identically across versions:
1. `HyperSeekEngine.loadIndex()` gracefully handles legacy 1.1.0 and 1.2.0 indices.
2. If `symbols` are absent on an older index entry, they are dynamically populated on the next incremental or full re-index.
3. Domain-driven retrieval activates only when `hyperseek-domain.json` is present; absent domain files fall back to standard lexical BM25F retrieval with zero overhead.
