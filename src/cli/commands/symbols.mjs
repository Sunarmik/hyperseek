/** HyperSeek CLI symbols command inspecting AST symbols and intra-file call chains. */
import { getEngine } from "../engine.mjs";
import { resolveTargetOrReport } from "../resolve-file.mjs";

export function formatSymbols(match) {
  const symbols = match.symbols || [];
  const calls = match.calls || {};
  let out = `\n📦 Symbol & Call Map for: ${match.file}\n`;
  out += `   Declared Symbols (${symbols.length}):\n`;
  for (const s of symbols) out += `     • ${s}\n`;
  out += `   Intra-File Calls (${Object.keys(calls).length} callers):\n`;
  for (const [caller, callees] of Object.entries(calls)) {
    out += `     ${caller} ──> [${callees.join(", ")}]\n`;
  }
  return out;
}

export const symbolsCommand = {
  name: "symbols",
  aliases: ["sym"],
  flags: { json: { type: "boolean" }, root: { type: "string" } },
  async run({ positionals = [], flags = {}, io }) {
    const target = positionals[0];
    if (!target) {
      io.error("❌ Please specify a file path. Example: hseek symbols src/engine.mjs");
      process.exitCode = 1;
      return;
    }
    const { engine, rootDir } = getEngine(flags, {}, target);
    const match = resolveTargetOrReport(engine.entries, target, rootDir, io);
    if (!match) return;
    if (flags.json) {
      io.log(JSON.stringify({ file: match.file, symbols: match.symbols || [], calls: match.calls || {} }, null, 2));
    } else {
      io.log(formatSymbols(match));
    }
    return { command: "symbols", target: match.file, hitCount: (match.symbols || []).length };
  },
};
