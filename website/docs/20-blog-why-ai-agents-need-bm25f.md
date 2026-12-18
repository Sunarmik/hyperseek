---
id: blog-why-ai-agents-need-bm25f
title: "Blog: Stop Burning Tokens — Why AI Agents Need BM25F"
sidebar_label: "Blog: Stop Burning Tokens"
slug: /blog-why-ai-agents-need-bm25f
---

# Why Your AI Coding Agent Spends 80% of Its Tokens Just Looking for Code (And How We Fixed It)

_By Sunarmik Das · 9 min read_

---

If you’ve watched an autonomous coding agent—whether it’s Claude Code, Cursor, Copilot Workspace, Antigravity, or an internal ReAct loop—tackle an open-ended task in a real-world repository, you’ve probably noticed an uncomfortable pattern.

You ask a straightforward question:
> *"Where is customer subscription renewal handled, and why is the grace-period webhook failing?"*

Your agent doesn’t immediately start reasoning. It doesn’t open the failing webhook handler. Instead, it enters what I call the **Cold-Start Exploration Loop**:

1. It runs `find` or `list_dir` to see what folders exist.
2. It runs `grep -rn "subscription"` and gets back 450 lines of unranked matches: unit test mocks, fixture JSONs, lockfile entries, logger statements, and auto-generated types.
3. Overwhelmed by the noise, it begins blindly opening candidate files using `view_file` (800+ lines each).
4. After 10 sequential tool calls, it has burned **45,000 prompt tokens**, cost you \$0.50 to \$2.00, degraded its own context window with irrelevant boilerplate, and hasn't written a single line of code.

This isn’t a model intelligence problem. Frontier models are remarkably capable of writing algorithms and fixing subtle race conditions. 

**It is an information retrieval problem.** 

We are giving 2026-era reasoning engines 1973-era search tools (`grep`) on one extreme, and over-engineered, slow, cloud-dependent vector databases on the other.

Here is what we built to solve this: **HyperSeek (`hseek`)**, why it takes a fundamentally different architectural stance, and what it means for anyone building or deploying AI agents.

---

## The False Dichotomy: Grep vs. Heavy Vector Databases

When teams try to fix this context-blindness for AI agents, they almost always pick between two extremes, both of which have severe drawbacks:

| Tooling Approach | The Friction It Introduces to AI Agents |
|---|---|
| **Binary Text Matching (`grep`, `ripgrep`)** | Binary boolean matching has **zero concept of relevance or ranking**. A match in a comment inside a mock test file is treated with the exact same priority as the primary class definition in `src/billing/service.ts`. The agent is left to sift through hundreds of unranked lines manually. |
| **Vector DBs & Embeddings (Pinecone, Chroma, Qdrant)** | Embeddings sound great in theory, but in practice they impose a **massive infrastructure tax**. You need Python runtimes, Docker containers, external API keys, and recurring embedding costs. Worse: code changes constantly. Every `git checkout` or file edit invalidates chunks, causing index drift or expensive re-embedding cycles. Furthermore, vector distance metrics are notoriously imprecise at matching exact symbol names, module paths, and API contracts. |

We asked a simple engineering question:

> *Can we give AI agents instant, ranked, multi-word semantic code retrieval with bidirectional dependency awareness—running 100% locally, with zero external dependencies, in under 20 milliseconds?*

That led to **HyperSeek**.

---

## WHAT: What is HyperSeek?

HyperSeek (`hseek`) is an ultra-fast, zero-dependency search engine and knowledge graph designed specifically for codebases, technical documentation wikis, and AI agents.

It is written in pure, modern Node.js ESM. No Python, no native C++ bindings to compile, no SQLite binaries, no cloud embedding endpoints. 

It indexes a workspace into a compact, single-file cache (`hyperseek.json`) using three core systems:

### 1. Structural BM25F Probabilistic Ranking
Instead of treating code as a flat blob of text, HyperSeek parses documents into semantic fields and assigns non-uniform probabilistic weights:

- **File Path** (`weight: 8.0`, $b=0.3$): A file located at `services/auth/jwt.ts` scores extraordinarily high when searching for "auth" or "jwt".
- **Module Name / Title** (`weight: 6.0`, $b=0.3$): Extracted interface, class, or frontmatter document title.
- **Semantic Keywords** (`weight: 4.5`, $b=0.3$): Extracted frontmatter tags, exported symbols, and annotations.
- **Module Summary / Docstring** (`weight: 3.5`, $b=0.5$): JSDoc headers, module descriptions, and Markdown blockquotes.
- **Structural Headings** (`weight: 3.0`, $b=0.4$): Markdown `#`, `##`, `###` headings.
- **Body Content** (`weight: 1.0`, $b=0.75$): Raw source code or prose (capped to prevent memory bloat).

When an agent queries `hseek search "token rotation"`, the primary service definition outranks 50 unit test occurrences by **3x to 8x**. The right file is hit #1.

### 2. Positional Bi-Gram Acceleration
Single-word queries are rare in software engineering. Developers and agents search for phrases: *"token rotation"*, *"database connection pool"*, *"architecture review gate"*. 

HyperSeek indexes adjacent token bigrams (`token_rotation`, `connection_pool`). When adjacent words match consecutive tokens in document titles or headings, HyperSeek instantly applies a **1.5x phrase multiplier**.

### 3. Bidirectional Reference Graph
HyperSeek resolves wikilinks (`[[target]]`), markdown relative links, and ECMAScript/CommonJS imports into an in-memory graph. Every search result tells the agent not just *what* the file does, but *what depends on it* (`referenced_by`) and *what it imports* (`references`).

---

## VALUE: The Concrete Economics for the AI Ecosystem

Let’s talk numbers. We don't believe in synthetic benchmark vanity; we measure prompt tokens, latency, and agent task completion.

```
Standard Agent Search vs. HyperSeek
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ STANDARD AGENT: Grep + View 10 Files (45,000 prompt tokens)                            │
│ ██████████████████████████████████████████████████████████████████████████████████     │
├────────────────────────────────────────────────────────────────────────────────────────┤
│ HYPERSEEK: hseek search --json (800 prompt tokens)                                     │
│ █▍ (92% Token Reduction)                                                               │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

### 1. 92% Prompt Token Reduction on Discovery
In standard agent workflows, locating a feature requires reading 8 to 15 full files into prompt context. That easily costs **35,000 to 65,000 tokens**.

With `hseek search "<concept>" --json --limit 5`, the agent receives structured JSON containing:
- File paths and titles
- BM25F relevance score
- Precomputed 2-line summaries (from JSDoc or markdown blockquotes)
- Matched keywords and exact `match_ratio` (e.g. `1.0` vs `0.5`)
- Inbound and outbound links

The total token payload is **under 800 tokens**. The agent knows exactly which file to inspect and open on step one.

### 2. Eliminating the Partial-Match Hallucination Trap
Standard BM25 engines use OR-semantics: if you search for *"session revocation"*, a file that mentions `"session"` 40 times might score higher than a file that mentions `"revocation"` once, even if the distinctive concept (`revocation`) is absent.

HyperSeek solves this by emitting `match_ratio` and `matched_terms` in every JSON result:
- If a noisy logger matches only `"session"`, its `match_ratio` is explicitly `0.5`, and `matched_terms: ["session"]`.
- If the agent sees `match_ratio < 1.0`, it knows the rare keyword wasn't found in that file and doesn't hallucinate that the feature exists there.

### 3. Cross-Session Agent Memory (Autonomous Self-Improvement)
AI coding agents are notoriously amnesic. If an agent spends 15 minutes discovering that `services/billing/v2/stripe.ts` is the true canonical billing engine, that hard-won knowledge vanishes the moment the session closes. The next agent session has to repeat the entire discovery process from scratch.

HyperSeek gives agents an autonomous feedback mechanism:
```bash
# Agent boosts the canonical file for future turns:
hseek feedback src/billing/v2/stripe.ts "Canonical Stripe engine" --positive --query "billing checkout"

# Agent demotes an irrelevant test mock:
hseek feedback test/mocks/stripe-mock.ts "Mock fixture only" --negative --query "billing checkout"
```
HyperSeek records these transparently into `hyperseek-feedback.json`. The next time *any* agent or developer runs `hseek search "billing checkout"`, the canonical file receives an **automatic 1.3x multiplier**, while the mock receives a **0.5x penalty**. The system learns continuously.

### 4. Surgical Metadata Annotation in < 2ms
When an agent or engineer wants to tag ownership, lifecycle status, or domain boundaries, they don't need to re-index the workspace:
```bash
hseek annotate src/legacy/auth.ts status deprecated
```
This updates `hyperseek.json` in-place in **under 2 milliseconds** and immediately folds the new token into the search index without re-parsing source files.

---

## HOW: How It Works Under the Hood

### Zero-Friction Onboarding Wizard (`hseek init`)
You don't need to configure complex YAML files. When you run:
```bash
npx hyperseek init
```
HyperSeek executes an autonomous 6-step onboarding sequence:
1. **Topology Detection**: Inspects workspace markers (`apps/`, `packages/`, `pnpm-workspace.yaml`, `.obsidian/`).
2. **Config Pre-Injection**: Injects a tailored `hyperseek.config.json` (adjusting category depth, character caps, and exclusions for Monorepos vs. Wikis vs. Microservices).
3. **Index Build**: Walks the filesystem and parses hundreds of files in **~15ms**.
4. **Skills Installation**: Installs **4 single-responsibility AI agent skills** into `.agents/skills/`:
   - `hseek-search`: BM25F semantic retrieval.
   - `hseek-feedback`: Autonomous cross-session learning.
   - `hseek-annotate`: Surgical in-place metadata tagging.
   - `hseek-graph`: Dependency and reference tracing.
5. **Dedicated Navigator Agent**: Generates `.agents/agents/hyperseek-navigator.md` using the **CREATE** prompt pattern and **ReAct** exploration loop.
6. **Multi-Host Orientation**: Configures `AGENTS.md`, `CLAUDE.md`, `.cursor/rules/hyperseek.mdc`, and `.github/copilot-instructions.md`.

### Incremental Hashing: Re-indexing in 10ms
On subsequent runs, `hseek index` uses SHA-1 content hashing to inspect files. If a file’s hash hasn’t changed, HyperSeek skips re-tokenization, skips re-parsing, and reuses precomputed field tokens directly. In benchmarks, re-indexing a repository of thousands of files completes in **10ms to 25ms**.

---

## Why This Matters for the Future of Autonomous Software Engineering

We are entering an era of multi-agent software engineering where agents collaborate to plan, refactor, test, and ship code.

If we force agents to rely solely on raw filesystem dumps or heavy vector databases, we are building castles on quicksand:
- Context windows will fill with noisy test mocks.
- Agent operating costs will remain unnecessarily high.
- Agents will hallucinate that functions exist simply because common words matched.

Search for AI agents needs to be:
1. **Deterministically Ranked** (BM25F field weighting).
2. **Token-Aware** (reporting exact coverage ratios).
3. **Persistent & Self-Improving** (retaining cross-session learning).
4. **Instant & Offline** (zero dependencies, sub-millisecond local execution).

HyperSeek is open source, built under the MIT license, and runs on any system with Node.js $\ge$ 18.

---

### Getting Started

You can test HyperSeek right now without installing anything globally:

```bash
# Run a test query in your current project:
npx hyperseek search "authentication"

# Or initialize the agent skills and index in your repository:
npx hyperseek init
```

- **GitHub Repository**: [github.com/Sunarmik/hyperseek](https://github.com/Sunarmik/hyperseek)
- **Interactive Documentation**: Run `npm run docs` locally or view the docs in this portal
- **Verification Suite**: 60/60 native tests, 100% offline, zero runtime dependencies.

*Let’s build faster, leaner, and smarter AI coding agents.*
