# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- **Native Architectural Explainer & Visual Studio (`hseek explain`)**:
  - First-class native CLI command (`hseek explain [scope] [options]`) and programmatic API (`buildExplanationModel`, `renderStudioHtml`, `serveStudio`) projecting in-memory AST symbols, call graphs, execution pipelines, and domain ontologies directly from `hyperseek.json` without secondary files or external LLMs.
  - Multi-tiered cognitive mental model formatting across 4 layers: `[L0]` System Mission & Paradigms, `[L1]` Subsystems & Data Pipelines, `[L2]` Modules & Responsibilities, `[L3]` Low-Level Algorithms & Mechanics.
  - Machine-readable JSON output (`--json`) enabling AI coding agents to rapidly inspect architectural blast radiuses without consuming prompt context tokens.
  - Category scoping (`-c, --category`), depth clamping (`--depth`), and git diff scoping (`--diff`) with automatic fallback to full workspace on clean working trees.
- **Interactive Studio Workbench (`src/assets/studio.html`)**:
  - Unified, zero-dependency, 100% offline visual architecture studio.
  - Multi-layer SVG Architecture Graph:
    - Level 0: Macro Subsystems overview with cluster cards and inter-subsystem directed Bezier arrows.
    - Level 1: Module Canvas with sequential non-overlapping Y positioning (`curY += nodeHeight + 20`), breadcrumb navigation (`🌐 All Subsystems › ...`), and subsystem filter pills.
    - Level 2: Function & Symbol Logic Flow view with color-coded classes (`cls`), functions (`fn`), and methods (`mth`).
  - In-place expandable layered node cards revealing subsystem roles, declared symbols, and interactive caller/callee inspection.
  - Collapsible accordion left rail grouping files by architectural domain (`src/`, `docs/`, `website/`, `test/`, `scripts/`, `root`).
  - Interactive Data Flow Pipelines view illustrating multi-step execution flows (`query_retrieval`, `index_build`, `domain_boost`, `explain_model`).
- **Autonomous Agent Skill: `hseek-explain`**:
  - Added `hseek-explain` to `skillsToInstall` in `hseek init` and `hyperseek-navigator.md`.
  - Replaced legacy multi-script `plain-explain` workflows (`gather.mjs`, `build.mjs`, `setup.mjs`) with streamlined native `hseek-explain`.

---

## [2.1.0] - 2026-10-05

Search, ranking, and index behavior are unchanged. This release adds one opt-in CLI feature and hardens the contributor SDLC tooling that ships with the repository.

### Added
- **Opt-in local CLI event log (`HSEEK_EVENT_LOG`)**:
  - New `src/event-log.mjs` exports `appendEventLog()`. When the `HSEEK_EVENT_LOG` environment variable names a file whose parent directory already exists, `hseek search`, `refs`, and `symbols` append one event (command, query/target, hit count) to it.
  - Inactive by default. Never creates directories, never throws, never touches the network. Keeps the last 200 entries. Appends use a single O_APPEND write per record, so concurrent CLI processes do not lose each other's events on local filesystems; rotation never leaves an invalid line (a rotation race may drop events); a torn line is skipped by the reader. The `.agents/shims` share the same logic via `.agents/shims/log-bypass.mjs`.
  - `runCli()` now returns the event object, and `bin/hyperseek.mjs` writes it. This replaces the previous `bin/` → `scripts/` import that leaked contributor tooling into the distributable bundle.
- **Claude Code integration for the agentic SDLC**:
  - `.claude/agents/` generated from `.agents/agents/` (`npm run sync:agents`), `.claude/skills` symlinked to `.agents/skills/`, and a `.claude/settings.json` PreToolUse guard that blocks `src/` edits without an approved RFC or outside `owned_paths`.
  - `CLAUDE.md` agent entry point matching the enforced gates.
- **SDLC enforcement and CI**:
  - GitLab CI (`.gitlab-ci.yml`) with diff gates against a fixed base, a pre-commit hook (`npm run prepare:hooks`), and commit-pinned PR verdict verification (`npm run check:pr`).
  - Session tooling under `scripts/session/` and the agentic SDLC remediation kit under `docs/remediation/`.

### Fixed
- **PR verdict freshness**: `PR-verdict.json` is valid only while committed directly on top of its `target_commit` (single parent); merge, root or shallow commits fail closed. The verdict file cannot change after it is recorded. Only `docs/review/`, `.session/` and `hyperseek.json` may follow the pinned commit.
- **Runtime session state**: `.session/feature/` is no longer tracked (gitignored). Gate 5 is skipped, and labelled SKIPPED, in CI range mode when the directory is absent; it still fails if the directory exists but is incomplete.
- **Event log concurrency**: concurrent appends and rotation no longer corrupt the JSONL file.
- **Gate 1 (RFC)**: requires an exact `Ship` / `Ship with constraints` verdict, an allowed reviewer, and exact `Target Modules`.
- **Gate 2 (Standards)**: blocks on real analyzer findings; code smells are warnings.
- **Gate 3 (Security)**: bundle confinement resolves import specifiers instead of matching with a regex.
- **Gate 4 (Tests)**: runs test files serially so timing benchmarks are stable.
- **Gate 5 (Session)**: enforces session freshness; `session init` archives stale session state.
- **Git path handling**: keeps leading porcelain whitespace and normalizes analyzer inputs to repo-relative paths.
- **Security audit scope**: the auditor now checks only the root `package.json`, so the docs site `website/package.json` is no longer flagged.
- **Governance layout**: moved `recordDiscoveryEvent` out of `src/` into `scripts/session/discovery.mjs`; GitLab merge requests supported in `create-pr.mjs`.

### Changed
- **Test runner**: `npm test` now runs `scripts/run-tests.mjs`, a single runner that also covers skill tests. Environment-dependent tests were fixed.
- **Test suite**: expanded to **272 tests**, all passing, including negative regression tests for gates 1-3, verdict immutability and event-log concurrency.

---

## [2.0.0] - 2026-09-28

### Added
- **Domain-Driven Retrieval & Ubiquitous Language Mapper (DDR/ULM)**:
  - Bridge business concepts, team jargon, and technical code identifiers via deterministic ontology mapping (`src/ontology.mjs`).
  - Added 7 starter domain presets: `ai` (AI/ML prompt engineering, model inference, RAG, agentic workflows), `fintech`, `web`, `health`, `ecommerce`, `devops`, and `hyperseek` (HyperSeek search engine terminology).
  - Repository ships ready-to-use with `hyperseek-domain.json` pre-configured for HyperSeek's own ubiquitous language (`bm25f_ranking`, `ubiquitous_language_mapping`, `symbol_call_graph`, `incremental_index_cache`).
  - Implemented Stage 2 Pass 3.5 re-ranking: **1.50x affinity boost** for canonical code anchors and **1.25x affinity boost** for architectural concepts.
  - Implemented Stage 3 Zero-Hit Fallback Probe: rescues queries using unfamiliar team jargon or business terms with zero lexical BM25F matches by probing mapped canonical code anchors.
  - Polysemy guard: prevents ambiguous single-word terms from false-triggering multi-word business entities.
  - Built-in security bounds: 256KB file size cap protection, prototype pollution defense, and atomic crash-safe JSON writes.
- **Domain CLI Management Commands & Diagnostics (`hseek domain`)**:
  - `hseek domain init [--preset=<type>]`: Scaffolds starter `hyperseek-domain.json`.
  - `hseek domain add <entity> [options]`: Registers entities with business terms, team jargon, code anchors, and architectural concepts.
  - `hseek domain list`: Displays registered entities, business terms, and anchors with optional `--json` formatting.
  - `hseek domain check`: Audits domain integrity against indexed codebase symbols to detect dead anchors and flag high-frequency keyword hijack warnings.
  - `hseek domain remove <entity>`: Removes domain entity mappings.
  - Added `--explain-ontology` search flag providing transparent diagnostics on domain entity match and code anchor boost execution.
  - Added `--no-domain` search flag to bypass domain re-ranking and run pure lexical BM25F retrieval.
- **Autonomous SDLC Governance & Review Suite**:
  - Added dedicated Code Reviewer (`.agents/agents/code-reviewer.md`) and Feature Reviewer (`.agents/agents/hyperseek-feature-reviewer.md`) agent definitions.
  - Implemented 5 modular review skills under `.agents/skills/` (`code-review`, `review-diff-inspector`, `review-spec-verifier`, `review-standards-analyzer`, `review-security-auditor`).
  - Implemented automated gate verification scripts under `scripts/review/` (`inspect-diff.mjs`, `resolve-spec.mjs`, `analyze-standards.mjs`, `audit-security.mjs`, `generate-report.mjs`).
  - Formalized Definition of Done (`DoD.md`), Engineering & Coding Standards (`CODING_STANDARDS.md`), and Security Invariants (`SECURITY.md`).
- **Comprehensive Documentation Website Suite (`website/docs/`)**:
  - Authored dedicated Domain-Driven Retrieval guide (`website/docs/23-domain-driven-retrieval.md`) detailing the vocabulary gap, ULM entity structure, Pass 3.5 re-ranking, and zero-hit fallback probes.
  - Added Docusaurus v2.0.0 release report (`website/docs/24-release-report-v2-0-0.md`) and updated `website/sidebars.js`.
  - Synchronized Architecture Overview, BM25F Multi-Stage Engine, CLI Reference, Programmatic Library API, Index & Domain Schemas, and AI Agent Integration Guide.
  - Upgraded Release Manager specification and `DoD.md` Quality Gate 5 to strictly enforce `website/docs/` synchronization and `npm --prefix website run build` compilation verification on every release.

### Fixed
- **Prevented Duplicate Token Stuffing on Surgical Metadata Annotation**:
  - `annotateEntry()` deduplicates new tokens against existing tokens before appending to `_kwTokens`, preventing unbounded keyword duplication when annotating existing or overlapping fields.
- **Isolated Surgical Annotation Tests from Workspace Index**:
  - `test/proof-benchmark.test.mjs` test cases (`TEST-GRAPH-02` and `TEST-GRAPH-03`) now execute in isolated temporary scratch directories, eliminating working-tree mutations and duplicate token pollution in `hyperseek.json`.
- **Synchronized CLI Help and Documentation Systems**:
  - Added `symbols <file>` and `update [dir]` to `printHelp()` in `src/cli.mjs` and the CLI reference in `README.md`.
  - Documented `symbols`, `annotate`, `feedback`, `manifest`, and `domain` commands in `getFullGuide()` (`hseek docs`) and added Domain-Driven Retrieval instructions to `getAgentInstructions()` (`hseek agent`).
  - Fixed duplicate list numbering and duplicate horizontal dividers in `README.md`.

### Changed
- **Scanner Workspace Exclusion**:
  - Added `hyperseek-domain.json` and `hyperseek-feedback.json` to default scanner exclusions in `src/scanner.mjs` to keep domain mappings and feedback memory isolated from index tokenization.
- **Test Suite Expansion**:
  - Expanded test suite from 85 to **133 tests** across 10 test suites covering domain lifecycle, comparative 2-stage re-ranking vs `--no-domain`, fallback probes, polysemy guards, diff forensics, spec verification, and security invariants — all executing with 100% pass rate in < 800ms.

---

## [1.4.1] - 2026-09-22

### Added
- **Cross-platform AI Reviewer & Evaluation Guide (Windows, macOS, Linux)**:
  - Documented explicit, zero-dependency installation and testing steps for reviewers evaluating the repository directly from Git source prior to public npm publication.
  - Added ephemeral execution modes (`node bin/hyperseek.mjs`, `npx .`), global installation (`npm install -g .`), platform verification commands (`which` on macOS/Linux, `Get-Command` on Windows PowerShell), and clean uninstallation (`npm uninstall -g hyperseek`).
  - Added across `README.md` and `website/docs/07-cli-reference.md`.

### Fixed
- **Tokenizer: acronym+digit identifiers were case-asymmetric (`BM25` vs `bm25`)**:
  - `splitIdentifier()`'s PascalCase-boundary regex (`([A-Z]+)([A-Z][a-z\d]+)`) incorrectly
    treated a single uppercase letter followed by digits as a new word boundary, splitting
    `BM25` into `B` + `M25`. The 1-character token `B` was then dropped by the tokenizer's
    length filter, leaving only the fragment `m25` — for both indexed content and any
    uppercase query. A lowercase query (`bm25`) never triggered the regex and tokenized
    cleanly to `bm25`, so it never matched the corrupted `m25` entries already in the index.
  - Fixed by removing `\d` from the trailing character class (`[A-Z][a-z]+`), so a single
    uppercase letter followed by digits is no longer treated as a PascalCase word start.
    `hseek search "bm25"` and `hseek search "BM25"` now return identical, correct results.
  - As a side effect, several other all-caps acronym+digit identifiers that were previously
    fragmented are now tokenized correctly: `SHA256`, `AES256`, `GPT4`, `MP3`, `OAUTH2`,
    `COVID19`, `IPV6`, `UTF8Encoder`, `MD5Sum`, `SHA1Hash`.
  - Acronym+PascalWord splitting (`XMLParser` → `XML`/`Parser`, `HTTPResponse` →
    `HTTP`/`Response`, `JSONParser` → `JSON`/`Parser`) is unaffected and continues to work.
  - **Action required**: existing `hyperseek.json` indexes cache tokenized fields
    (`_bodyTokens`, `keywords`) verbatim on a SHA-1 content-hash cache hit, so unchanged
    files will keep serving stale, pre-fix tokens until a full rebuild. Delete
    `hyperseek.json` and run `hseek index` once after upgrading to pick up the corrected
    tokenization for any file containing acronym+digit identifiers.
- **Stale symbol cache: `hseek symbols` could permanently return empty for a file**:
  - `buildIndex()`'s cache-hit path (unchanged SHA-1 hash) only copied `prev.symbols` forward
    when it was truthy, so a file indexed before symbol extraction existed (or with a prior
    extraction failure) had no `symbols` field, and — since the hash never changes on an
    otherwise-untouched file — was permanently trapped with `hseek symbols <file> --json`
    returning `{"symbols": [], "calls": {}}` on every future run.
  - Fixed by persisting `symbols` as an explicit sentinel (even as `[]`) on first extraction,
    so the cache-hit path can distinguish "genuinely zero symbols" from "never extracted" and
    only re-extracts once, healing the entry on the next `hseek index` run.
- **`hseek index <dir>` silently ignored the target directory's `hyperseek.config.json`**:
  - The `index` command constructed its `HyperSeekEngine` using the original `rootDir`
    (`process.cwd()` unless `--root` was passed) and only reassigned `engine.rootDir` to the
    resolved target directory *after* construction — by which point the constructor's
    synchronous `hyperseek.config.json` read had already happened against the wrong directory.
  - This meant `hseek index <dir>` and `hseek update <dir>` (which already resolved the
    target directory before constructing its engine) could produce different index contents
    — different `bodyCap`, `categoryDepth`, `excludeDirs` — for the identical target directory
    and config file, purely depending on which command or `--root` vs. positional-argument
    form was used.
  - Fixed by resolving the target directory before constructing the engine in the `index`
    command handler, mirroring the pattern already used by `update` and `init`. `hseek index
    <dir>` and `hseek update <dir>` now produce byte-identical index contents given the same
    target directory and config.

### Changed
- **Agent-facing documentation corrected to match verified runtime behavior** (in
  `src/templates.mjs`, synced to `.agents/agents/hyperseek-navigator.md` and
  `.agents/skills/hseek-search/SKILL.md`):
  - Removed a false claim that `hseek index` will do a non-incremental rebuild if
    `hyperseek.json` already exists — `buildIndex()` always checks the SHA-1 cache first,
    unconditionally, in both `index` and `update`.
  - Softened the "always inspect `hseek symbols`" guidance to describe the (now-fixed) stale
    cache symptom and its one-time healing action, and added a new "Symbols Empty for a Code
    File" resilience entry distinguishing a stale cache from a file with genuinely zero
    top-level declarations.
  - Replaced an invented `match_ratio < 0.5` threshold with the actual formula-grounded rule
    (`matched_terms.length / qTokens.length`), and added guidance to inspect `matched_terms`
    for tokenizer sub-word fragments before treating `match_ratio === 1.0` as high confidence.
  - Removed a `tools:` frontmatter block listing fictional tool names (`run_command`,
    `view_file`, `list_dir`) that no agent host resolves at runtime; the abstract tool-usage
    policy is already documented in prose.
  - Replaced invented "dirty hash" terminology with the actual SHA-1 content-hash cache
    mechanism name.
- **CLI help text and `hseek update` framing**: `hseek index` and `hseek update` are
  documented as producing an identical, incremental, annotation-preserving rebuild (now true
  end-to-end after the config-loading fix above), rather than implying `update` is safer or
  more incremental than `index`.
- **In-terminal docs (`hseek docs`, `hseek cheat`) and `website/docs/07-cli-reference.md`**:
  added the previously-undocumented `hseek update [dir]` command alongside `hseek index`.

---

## [1.4.0] - 2026-09-17

### Added
- **Zero-Dependency AST Symbol & Intra-File Call Extraction (`hseek symbols`)**:
  - Implemented `extractSymbolsAndCalls()` in `src/parser.mjs`: single-pass, catastrophic-backtracking-free regex scanner for JavaScript, TypeScript, and Python.
  - Automatically indexes declared classes, exported functions, arrow functions, and class methods.
  - Maps intra-file invocation call chains (`caller ──> [callees]`) without requiring Python, Tree-Sitter, or external C-compilers.
  - New CLI subcommand: `hseek symbols <file>` (alias: `hseek sym <file>`) supporting human-readable terminal tree formatting and machine-readable `--json` for AI agents.
- **Empirical Reality Check & Head-to-Head Verification Suite**:
  - Comprehensive 10-point ground-truth empirical benchmark suite in `test/proof-benchmark.test.mjs` running against live codebase files.
  - Benchmarked against Graphify (`graphifyy`): verified 28.5ms cold indexing (~1,500x faster), 6.5ms incremental rebuild (~1,200x faster), sub-2ms query latency, and 85–94% prompt token reduction.
  - Added dedicated documentation page `website/docs/21-hyperseek-vs-graphify.md` and user guide `website/docs/22-symbol-and-call-graphs.md`.

### Changed
- **Entry Schema & Serialization (`hyperseek.json`)**:
  - Added optional `symbols` array and `calls` map to entry objects.
  - Incremental cache (`_contentHash`) preserves extracted symbols and call chains across re-indexes.
  - 100% backward-compatible with legacy indices (non-code files and older indices safely default to empty arrays/objects).
- **Test Suite Expansion**:
  - Expanded test suite from 60 to 72 tests across all subsystems with 100% pass rate.

---

## [1.3.0] - 2026-09-17

### Added
- **Autonomous Onboarding Wizard (`hseek init`)**:
  - Interactive/automated workspace topology inspection detecting `monorepo` (Turborepo, Nx, Lerna, pnpm-workspaces), `polyrepo`, or `standard` library layouts.
  - Automatic pre-injection of `hyperseek.config.json` with workspace-tuned configuration options (`excludeDirs`, `customExtensions`, `categoryDepth`, `bodyCap`).
  - Automated installation of 4 modular AI agent skills in `.agents/skills/` (`hseek-search`, `hseek-feedback`, `hseek-annotate`, `hseek-graph`).
  - Pre-configured autonomous Navigator agent in `.agents/agents/hyperseek-navigator.md` implementing the CREATE + ReAct cognitive loop.
  - Cross-platform agent instruction generation across `AGENTS.md`, `.cursor/rules/hyperseek.mdc`, and `.github/copilot-instructions.md`.
- **Pre-injected Workspace Profiles**:
  - Configurable repository topologies dynamically configuring directory traversal depth and file exclusions at indexing time.
  - Non-destructive profile bootstrap ensuring existing agent rules and index caches are safely preserved.
- **Modular AI Agent Skills**:
  - `hseek-search`: Ultra-fast BM25F semantic code & architecture search with token coverage (`match_ratio`) inspection.
  - `hseek-feedback`: Autonomous cross-session relevance scoring (1.3x positive boost, 0.5x negative penalty).
  - `hseek-annotate`: Sub-2ms surgical metadata annotation (`custom` fields) without full-workspace re-indexing.
  - `hseek-graph`: Bidirectional reference graph resolution (`references` and `referenced_by`) for refactoring safety.
- **Interactive Architecture & Documentation**:
  - Interactive Mermaid Elk flowcharts and Sequence diagrams illustrating query tokenization, scoring pipelines, and cache invalidation.
  - Collapsible documentation sidebars in Docusaurus with deep dive architectural breakdowns and enterprise ROI / token economy analysis.
- **59-Test Deep Verification Suite**:
  - Comprehensive native Node.js (`node:test`) test suite covering all 8 subsystems (tokenizer, parser, scanner, graph, BM25F engine, incremental cache, CLI, resilience).
  - Edge cases, extreme line lengths (50,000+ characters), zero-byte files, and UTF-8 Byte Order Mark (BOM) handling.
  - Adversarial inputs: unclosed YAML frontmatter, truncated JSON schemas, malformed config files, and broken reference paths.
  - False-positive defenses: word-boundary token checks preventing substring collisions (`log` vs `dialog`/`catalog`) and `match_ratio` validation for partial-match traps.

### Changed
- **Linguistic Normalization & Diacritics**:
  - Tokenizer upgraded with Unicode NFKD decomposition and combining diacritical mark stripping (`/[\u0300-\u036f]/g`), enabling queries like `resume`, `cafe`, and `uber` to seamlessly match accented source text (`résumé`, `café`, `über`).
- **Docstring Parser Robustness**:
  - Script parser now detects and skips shebang headers (`#!/usr/bin/env ...`) prior to top-level docstring extraction, correctly capturing module descriptions across Python, Bash, and Node executables.
- **Documentation Website Layout**:
  - Restructured Docusaurus navigation with collapsible categories, Elk diagram integration, and streamlined agent integration tutorials.

### Fixed
- **Docstring Extraction with Executable Shebangs**:
  - Fixed parser behavior where leading shebang directives caused module description extraction to fail or capture invalid comment syntax.
- **Substring Collision Vulnerability**:
  - Hardened token frequency counting against substring matches inside unrelated tokens, eliminating false-positive hits for short keywords.
- **Divide-by-Zero Resilience on Stopword Queries**:
  - Added safe fallbacks for empty, whitespace, or stopword-only search queries to return empty results safely without NaN calculations or runtime exceptions.

### Verified
- **100% Pass Rate Across 59 Test Cases**:
  - Full test suite execution in ~160ms on Node.js built-in test runner without third-party test dependencies.
- **Full Backward Compatibility**:
  - Verified non-breaking migration for existing `v1.1.0` and `v1.2.0` on-disk `hyperseek.json` indices. Legacy schemas are automatically detected and dynamically adapted at query time.

---

## [1.2.0] - 2026-09-17

### Added
- **Query-Driven Dynamic Ranking**:
  - Token-level BM25F field weighting across `path` (8.0), `name` (6.0), `summary` (3.0), `headings` (2.0), `custom` (2.0), and `body` (1.0).
  - Bi-gram exact phrase boost (1.5x) for multi-term query coherence.
  - `match_ratio` score indicating ratio of unique query tokens satisfied by each result.
- **Surgical Metadata Annotation**:
  - `hseek annotate <file> <key> <value>` CLI command and `annotateEntry()` programmatic method for in-place index metadata updates in < 2ms without re-parsing files.
- **Autonomous Feedback Memory**:
  - `hseek feedback <file> "<note>" [--positive|--negative] [--query "<q>"]` command recording persistent relevance signals across agent sessions.
- **Repository Manifest**:
  - `hseek manifest` CLI command generating high-level codebase inventory and component categorization.

### Changed
- Refactored `hyperseek.json` format to store precomputed token frequency maps and per-field average document lengths (`avg_field_lengths`).
- Introduced backward-compatible fallback (`_prepareIndexLegacy`) for existing index files.

---

## [1.1.0] - 2026-09-16

### Added
- **Incremental Cache**:
  - SHA-1 content hashing to bypass unchanged files during workspace indexing.
- **Bidirectional Reference Graph**:
  - Extraction and indexing of markdown links, wikilinks, and source code import statements (`references` and `referenced_by`).
- **CLI Commands**:
  - `hseek refs <file>` for dependency graph inspection.
  - `hseek stats` for workspace metrics and indexing summary.
  - Built-in documentation helpers: `hseek docs`, `hseek cheat`, `hseek schema`, and `hseek agent`.

---

## [1.0.0] - 2026-09-15

### Added
- Initial release of HyperSeek zero-dependency code and documentation search engine.
- Pure ESM architecture compatible with Node.js >= 18.0.0.
- Fast workspace file scanner with default exclusion rules.
- Deterministic parsers for Markdown, frontmatter YAML, JSON, and source code comments.
