---
id: domain-driven-retrieval
title: "Domain-Driven Retrieval & Ubiquitous Language Mapper (DDR/ULM)"
sidebar_label: "Domain-Driven Retrieval (DDR/ULM)"
slug: /domain-driven-retrieval
---

# Domain-Driven Retrieval & Ubiquitous Language Mapper (DDR/ULM)

In modern software engineering, product managers, domain experts, external stakeholders, and developers frequently speak different dialects of the same system.

When an AI coding assistant (or software engineer) searches a codebase for a business concept (e.g. `"theme preference"`, `"chargeback hold"`, `"reconciliation pipeline"`) or internal project jargon (e.g. `"Project NightOwl"`), conventional lexical search tools fail if the underlying code is implemented using technical identifiers (`useTheme`, `applyChargebackHold`, `reconcileDailyLedger`).

HyperSeek v2.0.0 bridges this gap deterministically with **Domain-Driven Retrieval (DDR)** and the **Ubiquitous Language Mapper (ULM)** (`src/ontology.mjs`).

---

## 1. The Vocabulary Gap Problem

```
┌────────────────────────────────────────────────────────────────────────┐
│                        THE VOCABULARY GAP                              │
├──────────────────────────────────┬─────────────────────────────────────┤
│   What People & Prompts Say      │   What Code Actually Implements     │
├──────────────────────────────────┼─────────────────────────────────────┤
│ "dark mode toggle"               │ `useTheme`, `applyAppearanceMode`   │
│ "chargeback hold"                │ `applyHold`, `settleDispute`        │
│ "payout reconciliation"          │ `reconcileLedger`, `batchPayout`    │
│ "Project NightOwl"               │ `authSessionRenewalDaemon`          │
│ "LLM grounding context"          │ `retrieveContext`, `rankCandidates` │
└──────────────────────────────────┴─────────────────────────────────────┘
```

Without domain awareness:
- Lexical search produces **0 matches** (zero-hit trap) or ranks irrelevant files containing random substrings.
- Vector search / embeddings introduce heavy 100MB+ dependencies, high latency (> 1500ms), and nondeterministic drift.
- Developers and AI agents burn tens of thousands of LLM context tokens reading irrelevant files.

HyperSeek's DDR/ULM solves this with a **zero-dependency, deterministic ontology layer** that runs in **< 10ms** on native Node.js.

---

## 2. Ubiquitous Language Mapping Structure

Domain ontologies are stored in a Git-friendly, lightweight JSON file: `hyperseek-domain.json`.

Each domain entry defines:
- **`definition`**: Plain-English description of the business process.
- **`business_terms`**: Natural-language expressions used in user stories, issues, and PR descriptions (e.g. `"dark mode"`, `"theme preference"`).
- **`team_jargon`**: Internal project codenames, ticket acronyms, or legacy labels (e.g. `"Project NightOwl"`, `"UI-THEME"`).
- **`architectural_concepts`**: High-level design abstractions, design patterns, or service components (e.g. `"ThemeManager"`, `"AppearanceProvider"`).
- **`code_anchors`**: Concrete functions, methods, classes, or exported symbols that canonically implement the concept in code (e.g. `"useTheme"`, `"toggleTheme"`, `"applyAppearanceMode"`).
- **`acronyms`**: Domain-specific abbreviations expanded into full descriptive terms (e.g. `RAG` $\rightarrow$ `"retrieval augmented generation grounding"`, `KYC` $\rightarrow$ `"know your customer verification"`).

### Example `hyperseek-domain.json`

```json
{
  "$schema": "https://hyperseek.dev/schemas/domain-v1.json",
  "version": 1,
  "domain": "ecommerce-platform",
  "entities": {
    "merchant_settlement": {
      "definition": "Daily merchant payout calculation, fee deduction, and bank transfer settlement",
      "business_terms": [
        "merchant settlement",
        "daily payout",
        "ledger reconciliation",
        "disbursement"
      ],
      "team_jargon": ["PROJECT-GOLDFISH", "payout-batch", "settle-pipe"],
      "architectural_concepts": [
        "SettlementEngine",
        "PayoutCalculator",
        "LedgerReconciler"
      ],
      "code_anchors": [
        "calculateMerchantPayout",
        "settleDailyBatch",
        "reconcileLedgerBalance"
      ]
    }
  },
  "acronyms": {
    "ACH": "automated clearing house wire settlement",
    "KYC": "know your customer compliance verification"
  }
}
```

---

## 3. Multi-Stage Search & Re-Ranking Architecture

When `hyperseek-domain.json` is present in a workspace, HyperSeek activates a **multi-stage re-ranking pipeline**:

```
search(query)
  │
  ├── Stage 1: Candidate Selection & Lexical Filter
  │   └── Pass 1: Word-Boundary Gate & Document Frequency (DF)
  │
  ├── Stage 2: Hybrid BM25F Scoring & Domain Affinity Re-ranking
  │   ├── Pass 2: Field-Weighted BM25F Composite TF Scoring
  │   ├── Pass 3: Phrase Match (1.5x) & Persistent Feedback Multipliers (1.3x / 0.5x)
  │   └── Pass 3.5: Domain-Driven Affinity Boost
  │       ├── Entity Match Check: Query tokens match entity business terms, jargon, or acronyms
  │       ├── Canonical Code Anchor Boost: 1.50x deterministic score boost if file declares code anchor
  │       └── Architectural Concept Boost: 1.25x deterministic score boost if file contains concept
  │
  └── Stage 3: Zero-Hit Fallback Probe (DDR Rescue)
      └── If Stage 2 produces 0 results AND query matches domain entities:
          ├── Probe mapped code anchors directly against codebase symbol index
          ├── Retrieve files implementing canonical code anchors
          └── Tag result with `is_fallback: true` (100% recall, zero false negatives)
```

### Pass 3.5 Deterministic Affinity Multipliers
- **`1.50x` Affinity Multiplier**: Awarded to candidate files containing canonical **code anchors** (`_bodyTokens`, `_kwTokens`, or `symbols`).
- **`1.25x` Architectural Multiplier**: Awarded to candidate files matching high-level **architectural concepts**.
- **Lexical Purity**: The underlying `match_ratio` (token coverage ratio) is preserved without distortion, so agents know exact lexical coverage while benefiting from conceptual re-ranking.

### Polysemy Guard
To prevent single common words from triggering unrelated domain entities, HyperSeek enforces a **strict multi-word polysemy threshold**:
- Multi-word business terms (e.g. `"theme preference"`) require at least **2 matching query words** before activating entity mappings.
- A generic query like `"preference"` will never accidentally boost `"theme preference"` or `"payment preference"` anchors.

---

## 4. Starter Presets Out of the Box

HyperSeek ships with **7 production-ready starter domain presets**:

| Preset | Domain | Pre-configured Entities & Anchors |
|---|---|---|
| **`ai`** | Artificial Intelligence & Agents | Prompt engineering, model inference, RAG (retrieval augmented generation), agentic workflows (`executeReActLoop`, `sampleTemperature`, `retrieveGroundingContext`). |
| **`hyperseek`** (or `hseek`) | HyperSeek Search Engine | BM25F ranking, ubiquitous language mapping, AST symbol call graphs, SHA-1 incremental index cache (`buildIndex`, `matchEntities`, `extractSymbolsAndCalls`). |
| **`fintech`** | Banking & Payments | Payment processing, ledger reconciliation, fraud detection, KYC compliance (`processPayment`, `reconcileLedger`, `evaluateFraudScore`). |
| **`web`** | Frontend & Web Applications | User authentication, session management, dark mode / theming, responsive layout (`useAuth`, `useTheme`, `renewSessionToken`). |
| **`ecommerce`** | Online Commerce | Shopping cart, checkout pipeline, inventory management, shipping logistics (`addToCart`, `executeCheckout`, `reserveInventory`). |
| **`health`** | Healthcare & HIPAA | Electronic Health Records (EHR), patient triage, medical claims, HIPAA audit logs (`retrieveEhrRecord`, `triagePatient`, `logHipaaAudit`). |
| **`devops`** | Infrastructure & CI/CD | Container orchestration, CI/CD pipeline, cluster autoscaling, secrets management (`deployContainer`, `triggerBuildPipeline`, `scaleCluster`). |

---

## 5. CLI Command Reference (`hseek domain`)

### `hseek domain init [--preset=<type>] [--force]`
Scaffolds a `hyperseek-domain.json` file in the workspace root.

```bash
# Initialize with the AI/Agent preset:
hseek domain init --preset=ai

# Initialize with HyperSeek's own engine domain:
hseek domain init --preset=hyperseek

# Initialize with Fintech preset:
hseek domain init --preset=fintech
```

### `hseek domain add <entity> [options]`
Adds or updates a domain entity with business terms, team jargon, code anchors, and architectural concepts.

```bash
hseek domain add chargeback_arbitration \
  --definition "Dispute arbitration and chargeback evidence submission" \
  --business "chargeback hold,dispute arbitration,evidence submission" \
  --jargon "PROJECT-AEGIS,chargeback-v2" \
  --arch "DisputeManager,ArbitrationGateway" \
  --anchors "submitDisputeEvidence,applyChargebackHold,settleArbitration"
```

### `hseek domain list [--json]`
Displays all registered entities, their definitions, business terms, code anchors, and acronyms.

```bash
# Human-readable summary:
hseek domain list

# Machine-readable JSON output:
hseek domain list --json
```

### `hseek domain check`
Audits the health of the domain ontology against indexed codebase symbols:
- **Verified Anchors**: Code anchors confirmed to exist in codebase files or AST symbol declarations.
- **Dead Anchors**: Mapped code anchors that do not exist anywhere in the codebase (flags refactoring drift).
- **Keyword Warnings**: Identifies potential polysemy risks where single words might collide.

```bash
hseek domain check
```

**Terminal Output**:
```text
🔍 Domain Integrity Audit: hyperseek-search-engine
   Entities:          4
   Verified Anchors:  19
   Dead Anchors:      0

✅ Domain ontology is 100% healthy. All anchors match codebase symbols.
```

### `hseek domain remove <entity>`
Removes an entity mapping from `hyperseek-domain.json`.

```bash
hseek domain remove chargeback_arbitration
```

---

## 6. Query Diagnostics: `--explain-ontology` & `--no-domain`

HyperSeek provides full transparency into domain entity activation:

### Inspecting Ontology Decisions (`--explain-ontology`)
```bash
hseek search "theme preferences" --explain-ontology
```

```text
🔍 Query: "theme preferences"
   Activated Domain Entities:
     • user_theming (from business term "theme preference")
       - Mapped Code Anchors: useTheme, applyAppearanceMode
       - Boost Applied: 1.50x to src/ui/theme.mjs (contains "useTheme")
```

### Bypassing Domain Re-ranking (`--no-domain`)
Run pure lexical BM25F search without any domain adjustments:
```bash
hseek search "theme preferences" --no-domain
```

---

## 7. Security Invariants & Defensive Design

1. **Strict File Size Cap (256KB)**: `hyperseek-domain.json` files larger than 256KB are rejected with a fail-soft warning to prevent memory exhaustion (DoS).
2. **Prototype Pollution Guard**: Built-in validation filters `__proto__`, `constructor`, and `prototype` keys during JSON parsing and entity mutations.
3. **Atomic Writes**: `DomainOntology.prototype.saveDomainOntology()` writes to a temporary file (`hyperseek-domain.json.tmp.<pid>`) before atomic rename, preventing file corruption on process termination.
4. **Scanner Exclusions**: `hyperseek-domain.json` and `hyperseek-feedback.json` are excluded from workspace scanning to prevent self-indexing feedback loops.
