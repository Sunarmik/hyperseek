---
id: library-api
title: Programmatic Library API
sidebar_label: Programmatic Library API
slug: /library-api
---

# Programmatic Library API

**Is the CLI the only way to use HyperSeek? No.** 

HyperSeek is built as a dual-purpose JavaScript package. While the CLI (`hseek` / `hyperseek`) provides immediate terminal utility for AI agents and developers, the core engine, tokenizer, scanner, reference graph, and parsers are fully exported as ESM JavaScript modules via `src/index.mjs` (`main` and `exports` in `package.json`).

---

## Installing & Importing as a Dependency

You can install HyperSeek into any Node.js project (Node 18+):

```bash
npm install hyperseek
```

Import programmatic utilities directly into your ES Module script:

```javascript
import { 
  HyperSeekEngine, 
  DomainOntology,
  tokenize, 
  generateBigrams, 
  splitIdentifier, 
  scanWorkspace, 
  ReferenceGraph, 
  parseMarkdown 
} from 'hyperseek';
```

---

## Code Examples

### 1. In-Memory Search Engine Initialization

```javascript
import { HyperSeekEngine } from 'hyperseek';

const engine = new HyperSeekEngine({
  rootDir: '/path/to/project',
  bodyCap: 15000,
  categoryDepth: 2
});

// Build index over the workspace directory (synchronous)
engine.buildIndex();

// Save index to hyperseek.json
engine.saveIndex();

// Perform semantic search
const results = engine.search('BM25F field scoring', { limit: 5 });

results.forEach(res => {
  console.log(`[${res.score.toFixed(2)}] ${res.entry.file} (Match: ${Math.round(res.entry.match_ratio * 100)}%)`);
});
```

---

### 2. Loading an Existing Index File

```javascript
import { HyperSeekEngine } from 'hyperseek';

const engine = new HyperSeekEngine();

// Fast load (takes ~8ms even for 32,000 files)
engine.loadIndex('/path/to/project/hyperseek.json');

const results = engine.search('payment webhook handler');
if (results.length > 0) {
  console.log(results[0].entry.name);
  console.log(results[0].entry.summary);
}
```

---

### 3. Programmatic Annotations & Custom Metadata

```javascript
import { HyperSeekEngine } from 'hyperseek';

const engine = new HyperSeekEngine({ rootDir: '.' });
engine.loadIndex('./hyperseek.json');

// Programmatically annotate custom metadata without full re-indexing (persists immediately to disk)
engine.annotateEntry('src/billing.mjs', 'owner', 'finance-team');

// Query with structured custom metadata filter { key, value }
const filtered = engine.search('stripe', {
  filter: { key: 'owner', value: 'finance-team' }
});
```

---

### 4. Custom Tokenization & Identifier Splitting

```javascript
import { splitIdentifier, tokenize, generateBigrams } from 'hyperseek';

const rawCode = "function executeStripeWebhookHandler()";
const identifiers = splitIdentifier("executeStripeWebhookHandler");
// ["execute", "Stripe", "Webhook", "Handler"]

const tokens = tokenize(rawCode);
// ["function", "execute", "stripe", "webhook", "handler"]

const bigrams = generateBigrams(tokens);
// ["function_execute", "execute_stripe", "stripe_webhook", "webhook_handler"]
```

---

### 5. Domain Ontology & Ubiquitous Language Mapper

```javascript
import { DomainOntology, HyperSeekEngine } from 'hyperseek';

// 1. Initialize or load domain ontology
const ontology = new DomainOntology({ workspaceRoot: '.' });
ontology.loadDomainOntology();

// 2. Add or update a domain entity mapping
ontology.addEntity('merchant_settlement', {
  definition: 'Daily payout calculation and ledger reconciliation',
  business_terms: ['merchant payout', 'daily settlement', 'disbursement'],
  team_jargon: ['PROJECT-GOLDFISH'],
  architectural_concepts: ['SettlementEngine', 'PayoutManager'],
  code_anchors: ['calculateMerchantPayout', 'settleBatch']
});

// Persist atomically to hyperseek-domain.json
ontology.saveDomainOntology();

// 3. Search with domain affinity re-ranking
const engine = new HyperSeekEngine({ rootDir: '.' });
engine.loadIndex();

const results = engine.search('merchant settlement', {
  explainOntology: true // Outputs ontology match diagnostics
});

results.forEach(res => {
  console.log(`[${res.score.toFixed(2)}] ${res.entry.file} (is_fallback: ${Boolean(res.entry.is_fallback)})`);
});

// 4. Audit domain health against indexed codebase symbols
const audit = ontology.checkDomainIntegrity(engine.entries);
console.log(`Verified anchors: ${audit.verifiedAnchors.length}, Dead: ${audit.deadAnchors.length}`);
```

