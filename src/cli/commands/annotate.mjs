/** HyperSeek CLI annotate command writing custom metadata without full re-index. */
import fs from "node:fs";
import path from "node:path";
import { HyperSeekEngine } from "../../engine.mjs";
import { resolveNearestWorkspaceRoot } from "../engine.mjs";

export const annotateCommand = {
  name: "annotate",
  flags: { root: { type: "string" } },
  async run({ positionals = [], flags = {}, io }) {
    const filePath = positionals[0];
    const field = positionals[1];
    const valueParts = positionals.slice(2);

    if (!filePath || !field || valueParts.length === 0) {
      io.error("❌ Usage: hseek annotate <file> <field> <value>");
      process.exitCode = 1;
      return;
    }

    let rootDir = flags?.root ? path.resolve(flags.root) : process.cwd();
    if (!flags?.root && !fs.existsSync(path.join(rootDir, "hyperseek.json"))) {
      rootDir = resolveNearestWorkspaceRoot(".", rootDir);
    }

    const value = valueParts.join(" ");
    const engine = new HyperSeekEngine({ rootDir });
    try {
      engine.annotateEntry(filePath, field, value);
      io.log(`✅ Annotated ${filePath}: ${field} = ${value}`);
      return { command: "annotate", file: filePath, field, value };
    } catch (err) {
      io.error(`❌ ${err.message}`);
      process.exitCode = 1;
    }
  },
};
