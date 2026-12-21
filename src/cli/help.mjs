/** HyperSeek CLI help text formatter and renderer. */

export const HELP_TEXT = `
⚡ HyperSeek — Ultra-Fast Semantic Search & Knowledge Graph Engine

USAGE:
  hyperseek <command> [options]
  (or shorthand: hseek <command> [options])

CORE COMMANDS:
  search <query>                  BM25F probabilistic search with multi-word phrase acceleration
  symbols <file>                  Inspect declared symbols & intra-file call chains (alias: sym)
  explain [scope]                 Explain codebase architecture, symbols, and domain ontology
  index [dir]                     Rebuild index, reusing SHA-1 cache for unchanged files (default: cwd)
  update [dir]                    Alias for index — same incremental, annotation-preserving rebuild
  refs <file>                     Inspect inbound and outbound references for a file
  stats                           Show index overview and category distribution
  manifest [repo]                 Show workspace repos, languages, and cross-repo dependencies
  annotate <file> <field> <val>   Write a custom metadata field without re-indexing
  feedback <file> ["<note>"]      Record agent notes and relevance signals
  domain <subcommand>             Map business terms and inspect rule evidence

AGENT & DOCUMENTATION COMMANDS:
  init [dir]             Bootstrap index & configure agent instructions
  agent                  Display AI Agent Protocol & prompt snippet for LLMs
  docs [topic]           In-terminal documentation (topics: guide, agent, cheat, schema)
  cheat                  Quick CLI cheatsheet and command recipes
  schema                 Display JSON Schema specification for search & index results

OPTIONS:
  --json                 Output machine-readable JSON (ideal for AI agents & LLMs)
  --table, -t            Output clean markdown table
  --limit, -l <n>        Limit number of search results (default: 10)
  --category, -c <cat>   Filter results by category or folder
  --filter "key=value"   Hard-filter search by custom metadata field
  --category-depth <n>   Path segments used to derive category (default: 1)
  --body-cap <n>         Max characters of file body indexed for search (default: 12000)
  --ui                   Compile and open the interactive Tri-Pane Studio Workbench
  --out <path>           Specify destination path for compiled studio HTML
  --depth <1-4>          Limit explanation layer depth (L0 to L3)
  --diff [ref]           Scope explanation strictly to files changed in git diff
  --explain-ontology     Display transparent domain entity match & anchor diagnostics
  --no-domain            Disable domain-driven re-ranking and run pure lexical BM25F
  --root <path>          Specify workspace root directory
  --help, -h             Display this help message
  --version, -v          Display version

domain SUBCOMMANDS:
  init [--preset=<type>] Initialize hyperseek-domain.json (ai, fintech, web, health, ecommerce, devops, hyperseek)
  add <entity> [options] Add domain entity mapping (--anchors, --business, --jargon, --arch)
  list                   List registered domain entities, business terms, and anchors
  show <id or phrase>    Show rules and current evidence [--scope name] [--agent | --json | --markdown]
  refs <file>            Find linked entities [--symbol name]
  impact <file or id>    Follow declared dependencies
  gaps                   Show missing links, changes and open questions
  review <id>            Save current evidence hashes with --reviewer name
  discover <phrase>      Suggest local symbols and headings without writing
  check                  Audit indexed anchors and live rule evidence
  remove <entity>        Remove a domain entity

feedback OPTIONS:
  --positive             Record a positive relevance signal for the file+query
  --negative             Record a negative relevance signal for the file+query
  --query "<query>"      Query string to associate the signal with

EXAMPLES:
  hseek search "architecture review gate"
  hseek search --table --category auth "token refresh"
  hseek search --json --filter "owner=payments-team" "pricing"
  hseek search "theme preference" --explain-ontology
  hseek search --json "failing test bugfix"
  hseek symbols src/parser.mjs
  hseek symbols src/parser.mjs --json
  hseek domain init --preset web
  hseek domain check
  hseek manifest
  hseek manifest billing
  hseek manifest --json
  hseek annotate src/billing/pricing.ts owner payments-team
  hseek feedback src/billing/pricing.ts "Primary pricing formula entry point"
  hseek feedback src/billing/pricing.ts --positive --query "pricing calculation"
  hseek refs src/engine.ts
  hseek init
  hseek agent
  hseek docs cheat
`;

export function printHelp(io = console) {
  (io?.log ?? console.log)(HELP_TEXT);
}
