/**
 * HyperSeek In-Terminal Documentation & Agent Protocol System
 * Provides comprehensive terminal manuals, agent instructions, cheatsheets, and schemas.
 */
import { DOMAIN_GUIDANCE } from "./templates.mjs";

export const CLI_COMMAND_SPECS = [
  {
    name: "search",
    syntax: "hseek search <query>",
    summary:
      "Searches the workspace index using the BM25F query-driven search engine.",
    examples: [
      '# Basic semantic search\nhseek search "BM25F scoring"',
      '# Output structured JSON for AI agent parsing\nhseek search "reference graph" --json',
      '# Hard-filter by category or custom metadata field\nhseek search --category docs --filter "tier=critical" "payment webhook"',
      '# Limit result count (default: 10)\nhseek search --limit 5 "tokenizer"',
    ],
    flags: [
      {
        flag: "--json",
        description:
          "Format results as a JSON array (ideal for agents and tooling).",
      },
      {
        flag: "--table, -t",
        description: "Format results as a clean Markdown table.",
      },
      {
        flag: "--limit, -l <N>",
        description: "Limit top results returned (default: 10).",
      },
      {
        flag: "--category, -c <name>",
        description: "Filter by folder category.",
      },
      {
        flag: '--filter "key=val"',
        description: "Filter by custom metadata key-value pair.",
      },
      {
        flag: "--body-cap <N>",
        description:
          "Max characters of file body indexed for search (default: 12000).",
      },
      {
        flag: "--category-depth <N>",
        description:
          "Number of path segments used to derive category (default: 1).",
      },
      {
        flag: "--explain-ontology",
        description:
          "Print transparent diagnostics on matched domain entities, code anchors, and score multipliers.",
      },
      {
        flag: "--no-domain",
        description:
          "Bypass domain re-ranking and fallback probes (runs pure lexical BM25F ranking).",
      },
      {
        flag: "--root <path>",
        description: "Specify workspace root directory.",
      },
    ],
    note: "Detailed card view with match percentages, snippets, custom metadata, and reference counts is the default output format whenever `--json` or `--table` is not specified.",
  },
  {
    name: "index",
    syntax: "hseek index [dir]",
    summary:
      "Rebuilds or incrementally updates `hyperseek.json` for the given directory (default: current working directory). Unchanged files are skipped via SHA-1 content hashing.",
    examples: [
      "# Index current workspace\nhseek index",
      "# Index specific target path\nhseek index /path/to/project",
    ],
  },
  {
    name: "update",
    syntax: "hseek update [dir]",
    summary:
      "Alias for `hseek index [dir]` — same incremental, annotation-preserving rebuild. Both commands construct the engine against the resolved target directory before reading `hyperseek.config.json`, so `hseek index <dir>` and `hseek update <dir>` are guaranteed to produce identical index contents given the same target directory and config file.",
    examples: [
      "# Equivalent to `hseek index /path/to/project`\nhseek update /path/to/project",
    ],
  },
  {
    name: "init",
    syntax: "hseek init [dir]",
    summary:
      "Bootstraps `hyperseek.json` and configures AI agent orientation instructions in the workspace (`AGENTS.md`, `CLAUDE.md`, `.cursor/rules/hyperseek.mdc`, and `.github/copilot-instructions.md`).",
    examples: ["hseek init"],
  },
  {
    name: "manifest",
    syntax: "hseek manifest [repo]",
    summary:
      "Displays the workspace manifest table showing repositories, file counts, primary languages, and test/doc coverage.",
    examples: [
      "# View workspace manifest\nhseek manifest",
      "# Output manifest as JSON\nhseek manifest --json",
    ],
    flags: [
      { flag: "--json", description: "Output manifest as JSON." },
      {
        flag: "--root <path>",
        description: "Specify workspace root directory.",
      },
    ],
  },
  {
    name: "annotate",
    syntax: "hseek annotate <file> <field> <value>",
    summary:
      "Surgically writes a custom metadata annotation directly into `hyperseek.json` without requiring a full workspace re-index. The annotation is immediately searchable.",
    examples: [
      "hseek annotate src/engine.mjs owner core-team\n# Output: ✅ Annotated src/engine.mjs: owner = core-team",
    ],
  },
  {
    name: "feedback",
    syntax:
      'hseek feedback <file> ["note"] [--positive|--negative] [--query "q"]',
    summary:
      "Records an agent learning signal and persistent note to `hyperseek-feedback.json`. Notes are also appended to `custom.agent_notes` in `hyperseek.json`.",
    examples: [
      '# Add positive feedback signal to boost rank by 1.3x on matching query\nhseek feedback src/engine.mjs "Core search scoring logic" --positive --query "bm25f scoring"',
      '# Add negative feedback signal to penalize rank by 0.5x on query\nhseek feedback docs/old-spec.md "Deprecated documentation" --negative --query "spec architecture"',
    ],
    note: "To activate search ranking multipliers, `--query` must be supplied so query token overlap can be evaluated.",
  },
  {
    name: "refs",
    syntax: "hseek refs <file>",
    summary:
      "Displays inbound links (who references this file) and outbound links (what this file references) from the reference graph.",
    examples: ["hseek refs src/engine.mjs"],
  },
  {
    name: "symbols",
    aliases: ["sym"],
    syntax: "hseek symbols <file>",
    summary:
      "Displays declared symbols (classes, functions, methods) and intra-file invocation call chains for any JavaScript, TypeScript, or Python file.",
    examples: [
      "hseek symbols src/parser.mjs\n# Output:\n# 📦 Symbol & Call Map for: src/parser.mjs\n#    Declared Symbols (9):\n#      • parseYamlFrontmatter\n#      • extractReferences\n#      • parseMarkdown\n#      • extractSymbolsAndCalls\n#      • parseCode\n#      • parseJson\n#    Intra-File Calls (3 callers):\n#      extractReferences ──> [findJsonPointers]\n#      parseMarkdown ──> [parseYamlFrontmatter]\n#      parseCode ──> [extractSymbolsAndCalls]",
      "# Machine-readable JSON output for AI agents:\nhseek symbols src/parser.mjs --json",
    ],
  },
  {
    name: "explain",
    syntax: "hseek explain [scope] [options]",
    summary:
      "Generates a multi-layered architectural explanation and interactive Studio Workbench for the entire repository or a scoped sub-tree. Deconstructs complex codebases into 4 cognitive tiers:\n- **L0: Executive Summary & Plain Analogies**: Plain-language metaphors, non-technical mental models, and architectural intent.\n- **L1: Subsystem Architecture**: Major pillars, module groupings, responsibilities, and directional dependency flows.\n- **L2: Implementation & Data Flows**: Real execution pipelines, concrete AST symbol invocations, input/output data contracts, and caller/callee trees.\n- **L3: Ubiquitous Language & Domain Ontologies**: Business capability mappings, team jargon, and canonical code anchors.",
    examples: [
      "# Launch interactive Studio Workbench in browser:\nhseek explain --ui",
      "# Serve studio workbench on custom port:\nhseek explain --serve 8080",
      "# Export standalone HTML file for offline review or PR artifact:\nhseek explain --out ./docs/studio.html",
      "# Inspect architecture for a specific module in terminal:\nhseek explain src/engine.mjs",
      "# Explain changes introduced in the current branch against main:\nhseek explain --diff main",
      "# Structured cognitive JSON for autonomous AI agents:\nhseek explain --json",
    ],
    flags: [
      {
        flag: "--ui",
        description:
          "Compiles and opens the interactive Studio Workbench in your default web browser.",
      },
      {
        flag: "--serve [port]",
        description:
          "Starts a zero-dependency local HTTP preview server (default: `http://127.0.0.1:3000`).",
      },
      {
        flag: "--out <path>",
        description:
          "Exports a standalone, 100% offline air-gapped HTML file with zero external CDNs or network fetches.",
      },
      {
        flag: "--diff [ref]",
        description:
          "Scopes architectural analysis strictly to files changed in git diff (e.g., `HEAD~1`, `main`).",
      },
      {
        flag: "--depth <1-4>",
        description:
          "Caps explanation depth rendered in terminal (1: Executive, 2: Subsystems, 3: Execution Pipelines, 4: Domain).",
      },
      {
        flag: "--category, -c <cat>",
        description:
          "Filters analysis to a specific directory or architectural subsystem.",
      },
      {
        flag: "--json",
        description:
          "Outputs deterministic machine-readable cognitive JSON schema for AI agents and LLM prompts.",
      },
      {
        flag: "--root <path>",
        description: "Specify workspace root directory.",
      },
    ],
  },
  {
    name: "domain",
    syntax: "hseek domain <subcommand> [options]",
    summary:
      "Manages Domain-Driven Retrieval (DDR) and Ubiquitous Language Mappings (ULM) stored in `hyperseek-domain.json`. Bridges business terms, team jargon, and ticket acronyms with concrete code anchors and architectural concepts.",
    subcommands: [
      {
        title: "hseek domain init [--preset=<type>] [--force]",
        description:
          "Scaffolds starter `hyperseek-domain.json`. Available presets:\n- `ai`: Artificial intelligence prompt engineering, model inference, RAG pipelines, and agentic workflows.\n- `hyperseek` (or `hseek`): HyperSeek search engine terminology (`bm25f_ranking`, `ubiquitous_language_mapping`, `symbol_call_graph`, `incremental_index_cache`).\n- `fintech`: Payment processing, ledger reconciliation, fraud detection, and KYC compliance.\n- `web`: User authentication, session management, dark mode theming, and responsive UI.\n- `ecommerce`: Shopping cart, checkout pipelines, inventory reservation, and order fulfillment.\n- `health`: EHR records, patient triage, clinical claims, and HIPAA audit logging.\n- `devops`: Container deployment, CI/CD pipelines, cluster autoscaling, and secrets management.",
        examples: [
          "# Initialize domain ontology with a standard preset:\nhseek domain init --preset=hyperseek\nhseek domain init --preset=ai",
        ],
      },
      {
        title: "hseek domain add <entity> [options]",
        description:
          "Registers or updates a domain entity mapping:\n- `--definition <text>`: Description of the business capability.\n- `--business <terms>`: Comma-separated user story / business terminology.\n- `--jargon <terms>`: Comma-separated internal project codenames, ticket acronyms, or legacy terms.\n- `--arch <concepts>`: Comma-separated high-level design abstractions or class patterns.\n- `--anchors <symbols>`: Comma-separated concrete function/method/class identifiers. Omitted options preserve existing values. Use --scope and --owner for context, --depends-on and --affects for related entity IDs. Use --rule-id and --rule to add a rule with --source, --heading, --implementation, --tests, --acceptance and --open.",
        examples: [
          'hseek domain add payment_reconciliation \\\n  --definition "Merchant settlement and daily ledger balancing" \\\n  --business "merchant payout,daily reconciliation,disbursement" \\\n  --jargon "PROJECT-LEDGER,payout-batch" \\\n  --arch "ReconciliationEngine,LedgerManager" \\\n  --anchors "reconcileDailyLedger,processDisbursements"',
        ],
      },
      {
        title: "hseek domain list [--json]",
        description:
          "Lists all registered entities, their definitions, business terms, code anchors, and acronyms.",
        examples: [
          "# Formatted terminal overview:\nhseek domain list\n\n# Agent-readable JSON output:\nhseek domain list --json",
        ],
      },
      {
        title: "hseek domain show <id or phrase> [--scope name]",
        description: "Show matching terms, owners, rules, current links and open questions. Specify an ID or scope for ambiguous terms. Use --agent for reviewed read targets with separate file and line fields, --json for the full record or --markdown for a story. A review records file hashes. Test execution remains unknown.",
        examples: ['hseek domain show "hold a payment" --scope settlements --markdown'],
      },
      {
        title: "hseek domain refs <file> [--symbol name] | impact <file or id>",
        description: "Find entities linked to a file. Impact also follows declared effects and reverse dependencies.",
        examples: ["hseek domain refs src/ledger.ts --symbol reserveFunds", "hseek domain impact src/ledger.ts --json"],
      },
      {
        title: "hseek domain review <id> --reviewer name | gaps | discover <phrase>",
        description: "Review saves a local snapshot of resolved rule links. Gaps reports missing, unreviewed or changed evidence. Discover suggests symbols and Markdown headings by shared words without changing the domain.",
        examples: ["hseek domain review hold --reviewer Sam", "hseek domain gaps", 'hseek domain discover "reserve funds"'],
      },
      {
        title: "hseek domain check",
        description:
          "Audits domain ontology integrity against indexed codebase symbols:\n- Identifies **verified anchors** matching codebase symbols.\n- Flags **dead anchors** that no longer exist (detects refactoring drift).\n- Emits **keyword warnings** for single-word polysemy risks.",
        examples: ["hseek domain check"],
      },
      {
        title: "hseek domain remove <entity>",
        description:
          "Deletes a domain entity mapping from `hyperseek-domain.json`.",
        examples: ["hseek domain remove payment_reconciliation"],
      },
    ],
  },
  {
    name: "stats",
    syntax: "hseek stats",
    summary: "Displays total indexed document count and category breakdown.",
    examples: ["hseek stats"],
  },
  {
    name: "schema",
    syntax: "hseek schema",
    summary:
      "Outputs the JSON Schema specification for index and search result payloads.",
    examples: ["hseek schema"],
  },
  {
    name: "agent",
    syntax: "hseek agent",
    summary:
      "Prints optimized prompt instructions for AI coding assistants (Claude Code, Cursor, Copilot, Antigravity) explaining when and how to call `hseek`. (Alias: `hseek protocol`).",
    examples: ["hseek agent"],
  },
  {
    name: "cheat",
    syntax: "hseek cheat",
    summary:
      "Prints a quick CLI cheatsheet and command recipes. (Alias: `hseek cheatsheet`).",
    examples: ["hseek cheat"],
  },
  {
    name: "docs",
    syntax: "hseek docs [topic]",
    summary:
      "Displays in-terminal documentation. Available topics: `guide` (full manual), `cli` / `reference` (command manual), `agent` (protocol), `cheat` (cheatsheet), `schema` (JSON schema).",
    examples: ["hseek docs guide"],
  },
];

export function getAgentInstructions() {
  return `
# Using hseek from an agent

You have access to **HyperSeek** (\`hyperseek\` or shorthand \`hseek\`), an ultra-fast local
semantic search and knowledge graph engine installed globally on this machine.

## When & How to Use in Every Session

${DOMAIN_GUIDANCE}

1. **Orientation / Cold-Start Discovery:**
   - BEFORE reading entire directories or large files, and before a broad \`grep\`/\`find\` scan:
   - Run: \`hseek search "<task, concept, or feature>"\`
   - Example: \`hseek search "authentication session refresh"\`
   - Search itself is sub-millisecond once the index is loaded; a full CLI call (which reloads
     the index from \`hyperseek.json\` each time) typically costs ~70-100ms on a small repo and
     ~400ms-1.2s on a large (~30,000-file) multi-repo workspace — still faster than a cold
     \`grep\`/\`rg\` scan at that scale, but not sub-millisecond end-to-end.
   - hseek has no filename/glob matching and only indexes summaries/headings/first ~12,000 body
     chars per file. For an exact filename, glob pattern, or guaranteed-complete line match,
     use \`grep\`/\`find\` instead — hseek complements them, it does not replace them.

2. **JSON Output for Structured Parsing:**
   - Run: \`hseek search --json "<query>"\`
   - Returns a structured array of [{ file, name, score, summary, keywords, references, referenced_by }]
   - Ideal for programmatic subagent workflows.

3. **Intra-File Symbol & Call-Graph Navigation:**
   - Inspect declared classes, functions, and internal call chains without loading whole files:
   - Run: \`hseek symbols <file-path>\` (or \`--json\` for agents)
   - Example: \`hseek symbols src/parser.mjs --json\`
   - Pinpoints specific functions and callers/callees before reading raw code lines.

4. **Dependency & Impact Analysis:**
   - To inspect what a file depends on and what depends on it:
   - Run: \`hseek refs <file-path>\`
   - Example: \`hseek refs src/auth/service.ts\`
   - Check inbound references before modifying or refactoring critical files.

5. **Category & Directory Scoping:**
   - Filter search to a specific directory or category:
   - Run: \`hseek search --category <category> "<query>"\`
   - Example: \`hseek search --category tests "auth integration"\`

6. **Rebuilding Index After Creating / Modifying Files:**
   - Run: \`hseek index\`
   - Safe and cheap to run often: unchanged files are detected by content hash and skipped, so
     only new/edited files actually get re-parsed. How much faster a repeat run is depends on
     the workspace — a bigger win for text-heavy documentation than for a large tree of many
     small code files (see README's "Incremental re-indexing" section for measured numbers).

7. **Domain-Driven Retrieval & Ubiquitous Language Mapping:**
   - Bridge business vocabulary, team jargon, and technical code identifiers:
   - Run: \`hseek search "<concept>" --explain-ontology\`
   - Example: \`hseek search "theme preference" --explain-ontology\`
   - Audit registered domain entities and detect dead anchors: \`hseek domain check\`

## Golden Rule for Agents
Prefer \`hseek search\` over reading raw files to find *which* files are relevant by concept.
Still use \`grep\`/\`find\` for exact filenames, glob patterns, or confirming a specific
line/string — hseek's index is truncated and summary-based, so it can under-recall on very
long files and cannot do filename/glob matching at all.

**Getting results back is not proof a concept exists.** hseek uses partial-match ranking
(BM25F), not AND-only matching — a multi-word query where only some words are common can
return nonzero-scored results driven entirely by those common words, even when the truly
distinctive word in your query appears nowhere in the workspace. Before concluding "this
exists," check that the top result's summary/snippet actually contains what you searched for,
not just that the results array is non-empty.
`;
}

export function getCheatsheet() {
  return `
⚡ HyperSeek CLI Cheatsheet

SEARCHING:
  hseek search "auth token refresh"         BM25F probabilistic multi-word search
  hseek search --table "database migration" Clean Markdown table output
  hseek search --json "failing test"        Machine-readable JSON output
  hseek search --explain-ontology "billing" Explain domain entity & anchor mapping
  hseek search --no-domain "theme"          Run pure BM25F without domain boost
  hseek search --limit 5 "config"           Limit to top 5 results
  hseek search -c api "webhook handler"     Filter by category or folder
  hseek search --category-depth 2 "auth"    Use 2 path segments for category (nested repos)
  hseek search --body-cap 20000 "config"    Index more of each file's body (default: 12000 chars)

SYMBOLS & GRAPH:
  hseek symbols src/parser.mjs              View declared symbols & intra-file call chains
  hseek symbols src/parser.mjs --json       Machine-readable symbol & call graph
  hseek refs src/auth.ts                    View outbound links & inbound references
  hseek refs README.md --json               Reference map in JSON format

DOMAIN & UBIQUITOUS LANGUAGE:
  hseek domain init --preset=fintech        Initialize starter hyperseek-domain.json
  hseek domain add <entity> --anchors "fn"  Map business entity to code anchors
  hseek domain list                         View registered entities and anchors
  hseek domain show <phrase> --markdown     Read rules and evidence for a story
  hseek domain refs <file>                  Find affected business rules
  hseek domain gaps                         Find missing or stale evidence
  hseek domain check                        Audit domain integrity and dead anchors
  hseek domain remove <entity>              Remove domain entity mapping

INDEX MANAGEMENT:
  hseek index                               Scan and build index for current workspace
  hseek index /path/to/project              Index a specific directory
  hseek update                              Alias for index — same incremental, annotation-preserving rebuild
  hseek stats                               Show total files and category distribution
  hseek init                                Bootstrap index and agent instructions in current folder

ARCHITECTURE & STUDIO EXPLAINER:
  hseek explain                             Render high-resolution ANSI architectural cognitive tree
  hseek explain src/                        Scope explanation to a specific directory or file
  hseek explain --ui                        Compile & launch the interactive Studio Workbench in browser
  hseek explain --out ./studio.html         Export standalone 100% offline HTML workbench
  hseek explain --diff HEAD~1               Explain only files modified in git diff
  hseek explain --json                      Structured multi-layer cognitive JSON for AI agents

AGENT & DOCS:
  hseek agent                               Display AI Agent Protocol & prompt snippet
  hseek docs                                Complete in-terminal documentation
  hseek schema                              JSON schema specification for search results
`;
}

export function getSchemaDoc() {
  return JSON.stringify(
    {
      $schema: "http://json-schema.org/draft-07/schema#",
      title: "HyperSeekSearchResults",
      type: "array",
      items: {
        type: "object",
        required: [
          "file",
          "name",
          "score",
          "category",
          "summary",
          "keywords",
          "references",
          "referenced_by",
        ],
        properties: {
          file: {
            type: "string",
            description: "Relative file path from workspace root",
          },
          name: {
            type: "string",
            description: "Extracted document title, class, or filename",
          },
          score: {
            type: "number",
            description: "BM25F probabilistic relevance score",
          },
          category: {
            type: "string",
            description: "Folder or frontmatter category",
          },
          summary: {
            type: "string",
            description: "First paragraph summary, docstring, or purpose",
          },
          snippet: {
            type: "string",
            description:
              "Fallback matched-context excerpt, present only when summary is empty (e.g. code/log files with no docstring)",
          },
          keywords: {
            type: "array",
            items: { type: "string" },
            description: "Extracted semantic tokens",
          },
          references: {
            type: "array",
            items: { type: "string" },
            description: "Outbound wikilinks, markdown links, or imports",
          },
          referenced_by: {
            type: "array",
            items: { type: "string" },
            description: "Inbound files linking to this file",
          },
          domain_matches: {
            type: "array",
            items: {
              type: "object",
              properties: {
                entity: { type: "string" },
                matched_anchor: { type: "string" },
                multiplier: { type: "number" },
              },
            },
            description:
              "Domain-Driven Retrieval affinity boosts applied from hyperseek-domain.json",
          },
          is_fallback: {
            type: "boolean",
            description:
              "True if result was located via Zero-Hit Fallback Probe",
          },
          fallback_anchor: {
            type: "string",
            description: "Target code anchor used in Zero-Hit Fallback Probe",
          },
        },
      },
    },
    null,
    2,
  );
}

export function getFullGuide() {
  return `
================================================================================
⚡ HYPERSEEK USER MANUAL & IN-TERMINAL DOCUMENTATION
================================================================================

1. INTRODUCTION
--------------------------------------------------------------------------------
HyperSeek is an ultra-fast, zero-dependency semantic search and knowledge graph
engine inspired by ripgrep (rg) and ast-grep. It indexes codebases, technical wikis,
and documentation into a high-performance in-memory inverted index using BM25F
ranking and contiguous bi-gram phrase acceleration.

2. HOW HYPERSEEK WORKS
--------------------------------------------------------------------------------
* Single-Pass Lexer: Parses YAML frontmatter, markdown headings, docstrings, and
  JSON schemas without backtracking.
* Probabilistic BM25F: Scores documents across Path (8x), Title (6x), Keywords (4.5x),
  Summary (3.5x), Headings (3x), and Body (1x).
* Bi-Gram Acceleration: Adjacent search words get an automatic 1.5x phrase boost.
* Coordination Bonus: Prioritizes documents containing all query words.
* Bidirectional Reference Graph: Resolves [[wikilinks]], markdown links, and code
  imports in constant time.

3. COMMANDS REFERENCE
--------------------------------------------------------------------------------
* hyperseek index [dir]
  Scans files, extracts metadata, resolves the reference graph, and writes hyperseek.json.
  Typical runtime: 10ms for small repos, up to a few seconds for multi-thousand-file workspaces
  (scales with total file count and size). A repeat run skips unchanged files (content-hash
  based), so it's cheap to re-run after every edit — the speedup from this varies by workspace:
  larger for text-heavy documentation, smaller for a large tree of many small code files.

* hyperseek update [dir]
  Alias for 'hyperseek index [dir]' — same incremental, annotation-preserving rebuild. Both
  commands share identical behavior, including config-loading and the SHA-1 content-hash cache.

* hyperseek search <query> [options]
  Performs sub-millisecond retrieval once the index is loaded into memory; a full CLI call
  (index load + search) typically costs ~70-100ms on a small repo and ~400ms-1.2s on a large
  (~30,000-file) multi-repo workspace. Performance varies with the workspace
  and environment.
  Options:
    --table, -t          Format as a clean markdown table
    --json               Format as JSON for programmatic consumption
    --limit, -l <n>      Cap number of results (default: 10)
    --category, -c <cat> Scope search to a specific category or folder
    --filter "key=val"   Filter search by custom metadata field
    --category-depth <n> Path segments used to derive category (default: 1)
    --body-cap <n>       Max characters of file body indexed for search (default: 12000)
    --explain-ontology   Display transparent domain entity match & anchor diagnostics
    --no-domain          Disable domain-driven re-ranking and run pure lexical BM25F

* hyperseek symbols <file>
  Inspects declared classes, functions, and intra-file call chains (caller -> [callees]).
  Supports human-readable terminal tree format and machine-readable '--json' for AI agents.

* hyperseek refs <file>
  Inspects all outbound links from the file and all inbound references pointing to it.

* hyperseek explain [scope] [options]
  Explains codebase architecture, AST symbols, caller trees, and domain ontologies.
  Outputs high-resolution ANSI cognitive trees in terminal or launches an interactive
  100% offline Studio Workbench UI with live execution flow pipelines and call graphs.
  Options:
    --ui                 Compile and open the interactive Studio Workbench in browser
    --out <path>         Specify destination path for standalone HTML workbench
    --depth <1-4>        Limit cognitive explanation depth (L0 to L3)
    --diff [ref]         Scope explanation strictly to files modified in git diff
    --category, -c <cat> Filter explanation to a specific category or subsystem
    --json               Output deterministic machine-readable cognitive JSON schema

* hyperseek annotate <file> <field> <value>
  Surgical in-place metadata write to custom.<field> in < 2ms without re-parsing files or
  rebuilding index. Immediately folds tokens into the index for retrieval.

* hyperseek feedback <file> ["<note>"] [options]
  Records persistent relevance signals in hyperseek-feedback.json (1.3x boost with --positive,
  0.5x penalty with --negative) associated with specific query tokens.

* hyperseek manifest [repo]
  Displays high-level workspace inventory, package boundaries, languages, and cross-repo dependencies.

* hyperseek domain <subcommand>
  ${DOMAIN_GUIDANCE}
  Use domain refs <file> and domain impact <file> for declared links, domain gaps for unknowns.
  A matching symbol or unchanged review does not establish that a test passed.
  Maps business terminology and team jargon to canonical code anchors with deterministic affinity boost.

* hyperseek stats
  Displays total indexed files and breakdown by folder/category.

* hyperseek agent
  Outputs agent-oriented orientation instructions.

* hyperseek init
  Initializes index in current directory and configures agent orientation files.

* hyperseek schema
  Outputs the JSON Schema specification for index & search payloads.

4. USING HYPERSEEK FROM AN AGENT
--------------------------------------------------------------------------------
To make AI agents aware of HyperSeek when they land in a project:
Run 'hyperseek init' in the project root. It will create hyperseek.json and
generate orientation instructions in AGENTS.md.
================================================================================
`;
}

export function renderCliReference({ commandsOnly = false } = {}) {
  let out = commandsOnly
    ? ""
    : "# CLI Command Reference\n\nHyperSeek provides two CLI binary aliases: `hyperseek` and `hseek`. Both point to `bin/hyperseek.mjs`.\n\n## Commands & Usage Syntax\n";

  for (let i = 0; i < CLI_COMMAND_SPECS.length; i++) {
    const cmd = CLI_COMMAND_SPECS[i];
    const aliasSuffix = cmd.aliases
      ? ` (alias: \`${cmd.aliases.map((a) => `hseek ${a}`).join("`, `")}\`)`
      : "";
    out += `\n### \`${cmd.syntax}\`${aliasSuffix}\n${cmd.summary}\n\n`;

    if (cmd.examples && cmd.examples.length > 0) {
      out += `\`\`\`bash\n${cmd.examples.join("\n\n")}\n\`\`\`\n\n`;
    }

    if (cmd.flags && cmd.flags.length > 0) {
      out += `#### Command Flags\n`;
      for (const f of cmd.flags) {
        out += `- \`${f.flag}\`: ${f.description}\n`;
      }
      out += `\n`;
    }

    if (cmd.note) {
      out += `*(${cmd.note})*\n\n`;
    }

    if (cmd.subcommands && cmd.subcommands.length > 0) {
      for (const sc of cmd.subcommands) {
        out += `#### \`${sc.title}\`\n${sc.description}\n\n`;
        if (sc.examples && sc.examples.length > 0) {
          out += `\`\`\`bash\n${sc.examples.join("\n\n")}\n\`\`\`\n\n`;
        }
      }
    }

    if (i < CLI_COMMAND_SPECS.length - 1) {
      out += `---\n`;
    }
  }

  return out;
}

export const getCliReference = renderCliReference;
