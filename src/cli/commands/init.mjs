/** HyperSeek CLI init and setup commands bootstrapping workspace and agent skills. */
import fs from "node:fs";
import path from "node:path";
import { HyperSeekEngine } from "../../engine.mjs";
import {
  SKILL_SEARCH,
  SKILL_FEEDBACK,
  SKILL_ANNOTATE,
  SKILL_GRAPH,
  SKILL_SYMBOLS,
  SKILL_EXPLAIN,
  AGENT_SPEC,
  WORKSPACE_PROFILES,
} from "../../templates.mjs";
import { buildAndSaveIndex, extractEngineOptions } from "../engine.mjs";
import { writeAtomic, writeJsonAtomic } from "../../store.mjs";

const SKILLS = [
  ["hseek-search", SKILL_SEARCH], ["hseek-feedback", SKILL_FEEDBACK],
  ["hseek-annotate", SKILL_ANNOTATE], ["hseek-graph", SKILL_GRAPH],
  ["hseek-symbols", SKILL_SYMBOLS], ["hseek-explain", SKILL_EXPLAIN],
];

const ORIENTATION = `
## Fast Workspace Orientation (via HyperSeek)
This project uses **HyperSeek** (\`hseek\`) for local BM25F search and knowledge graph navigation:
- Search concepts or tasks: \`hseek search "<query>"\`
- Machine-readable JSON for agents: \`hseek search --json "<query>"\`
- Symbol & intra-file call graph: \`hseek symbols <file-path>\` (or \`--json\`)
- Dependency & reference analysis: \`hseek refs <file-path>\`
- Record relevance learning: \`hseek feedback <file> "<note>" --positive --query "<query>"\`
- Surgical metadata annotation: \`hseek annotate <file> <field> <value>\`
- Rebuild index after edits: \`hseek index\`
*Rule for AI Agents:* Run \`hseek search\` **before** grep/find to shortlist candidate files by
relevance — it complements grep, it does not replace it. Use plain grep/find (not hseek) for
exact filename or glob-pattern lookups, and for confirming an exact line/string match; hseek has
no filename/glob matching and only indexes each file's summary, headings, and first ~12,000
characters of body text.
*Subagent Guidance:* Subagents do not automatically inherit AGENTS.md. Any prompt launching or
instructing a subagent for exploration, code navigation, or search must explicitly instruct it to
use hseek or delegate exploration to hyperseek-navigator.
`;

export function handleInit(rootDir, engineOptions = {}, io = console) {
  io.log(`⚡ Initializing HyperSeek Onboarding Wizard in: ${rootDir}...`);

  const isMono = ["apps", "packages", "services", "libs", "pnpm-workspace.yaml", "lerna.json", "turbo.json"]
    .some((f) => fs.existsSync(path.join(rootDir, f)));
  const detectedType = isMono ? "monorepo" : (fs.existsSync(path.join(rootDir, ".obsidian")) ? "wiki" : "standard");

  const configPath = path.join(rootDir, "hyperseek.config.json");
  if (!fs.existsSync(configPath)) {
    const profile = WORKSPACE_PROFILES[detectedType] || WORKSPACE_PROFILES.standard;
    writeJsonAtomic(configPath, profile);
    io.log(`📋 Pre-injected workspace config: hyperseek.config.json (detected topology: ${detectedType})`);
  }

  const engine = new HyperSeekEngine({ rootDir, ...engineOptions });
  buildAndSaveIndex(engine, io, { update: false });

  let skillsInstalled = 0;
  for (const [name, content] of SKILLS) {
    const skillDir = path.join(rootDir, ".agents", "skills", name);
    if (!fs.existsSync(skillDir)) fs.mkdirSync(skillDir, { recursive: true });
    const skillFile = path.join(skillDir, "SKILL.md");
    if (!fs.existsSync(skillFile)) {
      writeAtomic(skillFile, content);
      skillsInstalled++;
    }
  }

  const agentsDir = path.join(rootDir, ".agents", "agents");
  if (!fs.existsSync(agentsDir)) fs.mkdirSync(agentsDir, { recursive: true });
  const agentFile = path.join(agentsDir, "hyperseek-navigator.md");
  if (!fs.existsSync(agentFile)) writeAtomic(agentFile, AGENT_SPEC);

  if (skillsInstalled > 0) {
    io.log(`🧩 Installed ${skillsInstalled} autonomous skills in .agents/skills/ (hseek-search, hseek-feedback, hseek-annotate, hseek-graph, hseek-symbols, hseek-explain)`);
    io.log("🤖 Configured dedicated agent in .agents/agents/hyperseek-navigator.md");
  }

  const hasSeek = (text) => text.includes("hyperseek") || text.includes("hseek");

  let updatedTarget = null;
  const agentsPath = path.join(rootDir, "AGENTS.md");
  if (fs.existsSync(agentsPath)) {
    if (!hasSeek(fs.readFileSync(agentsPath, "utf8"))) {
      fs.appendFileSync(agentsPath, `\n${ORIENTATION}\n`, "utf8");
      updatedTarget = "AGENTS.md";
    }
  } else {
    writeAtomic(agentsPath, `# Agent Orientation\n${ORIENTATION}\n`);
    updatedTarget = "AGENTS.md (created)";
  }
  if (updatedTarget) io.log(`🤖 Configured AI Agent Orientation in: ${updatedTarget}`);

  const extraTargets = [
    [path.join(rootDir, ".cursor", "rules", "hyperseek.mdc"), ".cursor/rules/hyperseek.mdc"],
    [path.join(rootDir, ".github", "copilot-instructions.md"), ".github/copilot-instructions.md"],
  ];
  for (const [file, label] of extraTargets) {
    const dir = path.dirname(file);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const exists = fs.existsSync(file);
    const content = exists ? fs.readFileSync(file, "utf8") : "";
    if (!hasSeek(content)) {
      fs.appendFileSync(file, (exists ? `\n${ORIENTATION}\n` : `${ORIENTATION}\n`), "utf8");
      io.log(`🤖 Configured AI Agent Orientation in: ${label}${exists ? "" : " (created)"}`);
    }
  }

  io.log("\n🎉 HyperSeek is fully initialized! Run `hseek search \"<query>\"` to query this workspace.");
}

export const initCommand = {
  name: "init",
  aliases: ["setup"],
  summary: "Bootstrap index & configure agent instructions",
  flags: {
    root: { type: "string" },
    "body-cap": { type: "string" },
    "category-depth": { type: "string" },
    categorydepth: { type: "string" },
  },
  async run({ positionals = [], flags = {}, io }) {
    const engineOptions = extractEngineOptions(flags, io);
    if (!engineOptions) return;
    const targetDir = positionals[0] ? path.resolve(process.cwd(), positionals[0]) : (flags.root ? path.resolve(flags.root) : process.cwd());
    handleInit(targetDir, engineOptions, io);
    return { command: "init", target: targetDir };
  },
};
