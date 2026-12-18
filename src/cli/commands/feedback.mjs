/** HyperSeek CLI feedback command recording positive/negative relevance signals. */
import fs from "node:fs";
import path from "node:path";
import { HyperSeekEngine } from "../../engine.mjs";
import { tokenize } from "../../tokenizer.mjs";
import { resolveNearestWorkspaceRoot } from "../engine.mjs";
import { readJson, writeJsonAtomic } from "../../store.mjs";

export const feedbackCommand = {
  name: "feedback",
  flags: {
    positive: { type: "boolean" },
    negative: { type: "boolean" },
    query: { type: "string" },
    root: { type: "string" },
  },
  async run({ positionals = [], flags = {}, io }) {
    const filePath = positionals[0];
    if (!filePath) {
      io.error(
        "❌ Usage: hseek feedback <file> [\"<note>\"] [--positive|--negative] [--query \"...\"]\n" +
        "         hseek feedback <file> \"note text\"  → records note + positive signal"
      );
      process.exitCode = 1;
      return;
    }

    let rootDir = flags?.root ? path.resolve(flags.root) : process.cwd();
    if (!flags?.root && !fs.existsSync(path.join(rootDir, "hyperseek.json"))) {
      rootDir = resolveNearestWorkspaceRoot(".", rootDir);
    }

    const noteText = positionals.slice(1).join(" ") || null;
    const feedbackPath = path.join(rootDir, "hyperseek-feedback.json");
    const engine = new HyperSeekEngine({ rootDir });

    if (noteText) {
      try {
        let existing = "";
        const indexData = readJson(path.join(rootDir, "hyperseek.json"), { failSoft: true, default: {} }) || {};
        const entry = (indexData.entries || []).find((e) => e.file === filePath || e.file.endsWith(filePath));
        if (entry?.custom?.agent_notes) existing = entry.custom.agent_notes;
        const combined = existing ? `${existing}\n${noteText}` : noteText;
        engine.annotateEntry(filePath, "agent_notes", combined);
        io.log(`📝 Note recorded for ${filePath}`);
      } catch (err) {
        io.error(`❌ ${err.message}`);
        process.exitCode = 1;
        return;
      }
    }

    const hasExplicitSignal = Boolean(flags.positive || flags.negative);
    const signal = flags.negative ? "negative" : "positive";
    if (hasExplicitSignal || noteText) {
      const queryTokens = flags.query ? tokenize(flags.query) : [];
      const records = readJson(feedbackPath, { failSoft: true, default: [] }) || [];
      records.push({ file: filePath, query_tokens: queryTokens, signal, ts: new Date().toISOString() });
      writeJsonAtomic(feedbackPath, records);
      io.log(
        `${signal === "positive" ? "👍" : "👎"} ${signal.charAt(0).toUpperCase() + signal.slice(1)} signal recorded for ${filePath}${
          flags.query ? ` on query "${flags.query}"` : ""
        }`
      );
    }
    return { command: "feedback", file: filePath, signal: (hasExplicitSignal || noteText) ? signal : null, note: noteText };
  },
};
