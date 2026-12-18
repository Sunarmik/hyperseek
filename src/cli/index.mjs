/**
 * HyperSeek CLI Command Registry and Dispatcher
 * Modular router that dispatches commands to registered handlers with lazy versioning and fallback.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createIo, shouldUseColor } from "./io.mjs";
import { parseArgs } from "./args.mjs";
import { getEngine } from "./engine.mjs";
import { docsCommand, agentCommand, cheatCommand, schemaCommand } from "./commands/docs.mjs";
import { statsCommand } from "./commands/stats.mjs";
import { symbolsCommand } from "./commands/symbols.mjs";
import { refsCommand } from "./commands/refs.mjs";
import { indexCommand, updateCommand } from "./commands/index.mjs";
import { manifestCommand } from "./commands/manifest.mjs";
import { domainCommand } from "./commands/domain.mjs";
import { annotateCommand } from "./commands/annotate.mjs";
import { feedbackCommand } from "./commands/feedback.mjs";
import { explainCommand } from "./commands/explain.mjs";
import { initCommand } from "./commands/init.mjs";
import { searchCommand } from "./commands/search.mjs";
import { printHelp } from "./help.mjs";

export { createIo, shouldUseColor, parseArgs, getEngine, printHelp };
export {
  docsCommand,
  agentCommand,
  cheatCommand,
  schemaCommand,
  statsCommand,
  symbolsCommand,
  refsCommand,
  indexCommand,
  updateCommand,
  manifestCommand,
  domainCommand,
  annotateCommand,
  feedbackCommand,
  explainCommand,
  initCommand,
  searchCommand,
};

let cachedVersion = null;

export function getPackageVersion() {
  if (cachedVersion === null) {
    try {
      const here = fileURLToPath(import.meta.url);
      const pkgPath = path.join(path.dirname(path.dirname(path.dirname(here))), "package.json");
      cachedVersion = JSON.parse(fs.readFileSync(pkgPath, "utf8")).version || "0.0.0";
    } catch {
      cachedVersion = "0.0.0";
    }
  }
  return cachedVersion;
}

const registry = new Map();

export function registerCommand(command) {
  if (!command || typeof command.name !== "string" || typeof command.run !== "function") {
    throw new TypeError("Command must provide string name and run function");
  }
  registry.set(command.name, command);
  if (Array.isArray(command.aliases)) {
    for (const a of command.aliases) if (typeof a === "string") registry.set(a, command);
  }
}

export function getCommand(name) {
  return (name && typeof name === "string") ? (registry.get(name) ?? null) : null;
}

export function listCommands() {
  const seen = new Set();
  const list = [];
  for (const cmd of registry.values()) {
    if (!seen.has(cmd.name)) { seen.add(cmd.name); list.push(cmd); }
  }
  return list;
}

export function clearRegistry() { registry.clear(); }
export function initDefaultCommands() {
  registerCommand(docsCommand);
  registerCommand(agentCommand);
  registerCommand(cheatCommand);
  registerCommand(schemaCommand);
  registerCommand(statsCommand);
  registerCommand(symbolsCommand);
  registerCommand(refsCommand);
  registerCommand(indexCommand);
  registerCommand(updateCommand);
  registerCommand(manifestCommand);
  registerCommand(domainCommand);
  registerCommand(annotateCommand);
  registerCommand(feedbackCommand);
  registerCommand(explainCommand);
  registerCommand(initCommand);
  registerCommand(searchCommand);
}
initDefaultCommands();

export async function runCli(argv = process.argv.slice(2), io = createIo()) {
  const safeArgv = Array.isArray(argv) ? argv : [];
  if (safeArgv.length === 0 || safeArgv.includes("--help") || safeArgv.includes("-h")) {
    printHelp(io);
    return;
  }
  if (safeArgv.includes("--version") || safeArgv.includes("-v")) {
    io.log(`hyperseek v${getPackageVersion()}`);
    return;
  }
  const commandName = safeArgv[0].startsWith("-") ? "search" : safeArgv[0];
  const command = getCommand(commandName);
  if (command) {
    const rawArgs = safeArgv[0].startsWith("-") ? safeArgv : safeArgv.slice(1);
    const parsed = parseArgs(rawArgs, command.flags ? { flags: command.flags } : {});
    return await command.run({ argv: safeArgv, args: rawArgs, flags: parsed.flags, positionals: parsed.positionals, io });
  }
  io.error(`❌ Unknown command: ${commandName}. Run 'hyperseek --help' for available commands.`);
  process.exitCode = 1;
}
