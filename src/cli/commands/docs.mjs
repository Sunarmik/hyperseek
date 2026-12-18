/**
 * HyperSeek CLI documentation commands family (docs, agent, cheat, schema).
 * Table-driven, open for extension, zero duplication.
 */
import { getFullGuide, getAgentInstructions, getCheatsheet, getSchemaDoc, renderCliReference } from "../../docs.mjs";

const DOC_TOPICS = Object.assign(Object.create(null), {
  guide: getFullGuide,
  manual: getFullGuide,
  agent: getAgentInstructions,
  protocol: getAgentInstructions,
  llm: getAgentInstructions,
  ai: getAgentInstructions,
  cheat: getCheatsheet,
  cheatsheet: getCheatsheet,
  recipes: getCheatsheet,
  schema: getSchemaDoc,
  json: getSchemaDoc,
  cli: renderCliReference,
  reference: renderCliReference,
  ref: renderCliReference,
});

export const docsCommand = {
  name: "docs",
  aliases: ["guide", "man"],
  summary: "Show in-terminal documentation and topic guides",
  async run({ positionals = [], io = console } = {}) {
    const topic = (positionals[0] || "").toLowerCase();
    const renderer = DOC_TOPICS[topic] ?? renderCliReference;
    io.log(renderer());
  },
};

export const agentCommand = {
  name: "agent",
  aliases: ["protocol"],
  summary: "Display agent instructions and tool-calling protocol",
  async run({ io = console } = {}) {
    io.log(getAgentInstructions());
  },
};

export const cheatCommand = {
  name: "cheat",
  aliases: ["cheatsheet"],
  summary: "Display quick-reference command cheat sheet",
  async run({ io = console } = {}) {
    io.log(getCheatsheet());
  },
};

export const schemaCommand = {
  name: "schema",
  summary: "Display hyperseek.json index schema documentation",
  async run({ io = console } = {}) {
    io.log(getSchemaDoc());
  },
};
