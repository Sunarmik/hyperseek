/** HyperSeek CLI refs command inspecting inbound and outbound file references. */
import { getEngine } from "../engine.mjs";
import { resolveTargetOrReport } from "../resolve-file.mjs";

export function formatReferences(match) {
  const references = match.references || [];
  const referenced_by = match.referenced_by || [];
  let out = `\n📎 Reference Map for: ${match.file}\n`;
  out += `   Outbound Links (${references.length}):\n`;
  for (const r of references) out += `     -> ${r}\n`;
  out += `   Inbound References (${referenced_by.length}):\n`;
  for (const r of referenced_by) out += `     <- ${r}\n`;
  return out;
}

export const refsCommand = {
  name: "refs",
  flags: { json: { type: "boolean" }, root: { type: "string" } },
  async run({ positionals = [], flags = {}, io }) {
    const target = positionals[0];
    if (!target) {
      io.error("❌ Please specify a file path. Example: hyperseek refs src/index.ts");
      process.exitCode = 1;
      return;
    }
    const { engine, rootDir } = getEngine(flags, {}, target);
    const match = resolveTargetOrReport(engine.entries, target, rootDir, io);
    if (!match) return;
    if (flags.json) {
      io.log(JSON.stringify({ file: match.file, references: match.references || [], referenced_by: match.referenced_by || [] }, null, 2));
    } else {
      io.log(formatReferences(match));
    }
    return { command: "refs", target: match.file, hitCount: (match.references || []).length + (match.referenced_by || []).length };
  },
};
