/** HyperSeek CLI explain command generating mental models and architecture maps. */
import path from "node:path";
import { spawn } from "node:child_process";
import { buildExplanationModel, formatTerminalTree, renderStudioHtml } from "../../explain.mjs";
import { extractEngineOptions, getEngine } from "../engine.mjs";
import { shouldUseColor } from "../io.mjs";
import { writeAtomic } from "../../store.mjs";

export const explainCommand = {
  name: "explain",
  flags: {
    json: { type: "boolean" },
    root: { type: "string" },
    category: { type: "string", short: "c" },
    "category-depth": { type: "number" },
    categorydepth: { type: "number" },
    depth: { type: "number", short: "d" },
    diff: { type: "string" },
    ui: { type: "boolean" },
    out: { type: "string" },
  },
  async run({ positionals = [], flags = {}, io }) {
    const engineOptions = extractEngineOptions(flags, io);
    if (engineOptions === null) return;

    const candidateTarget = positionals[0] || null;
    const { engine, rootDir } = getEngine(flags, engineOptions, candidateTarget);

    let scope = positionals[0] || "";
    if (scope) {
      const absTarget = path.isAbsolute(scope) ? scope : path.resolve(process.cwd(), scope);
      if (absTarget === path.resolve(rootDir)) {
        scope = "";
      } else if (absTarget.startsWith(path.resolve(rootDir) + path.sep)) {
        scope = path.relative(rootDir, absTarget);
      }
    }

    const depthVal = flags.depth !== undefined && flags.depth !== null ? (parseInt(flags.depth, 10) || 4) : null;
    const diffVal = flags.diff === true || flags.diff === "" ? "HEAD" : (flags.diff || null);

    const model = buildExplanationModel(
      {
        scope,
        category: flags.category || null,
        categoryDepth: engineOptions.categoryDepth ?? null,
        depth: depthVal,
        diff: diffVal,
        rootDir,
      },
      engine
    );

    if (flags.json) {
      io.log(JSON.stringify(model, null, 2));
      return { command: "explain", scope, model };
    }

    if (flags.ui || flags.out) {
      const html = renderStudioHtml(model);
      const outPath = flags.out ? path.resolve(flags.out) : path.join(rootDir, ".scratch", "explain", "index.html");
      writeAtomic(outPath, html);

      io.log(`\n✨ Studio Workbench generated at: ${outPath}`);
      if (flags.ui) {
        try {
          let child;
          if (process.platform === "win32") {
            child = spawn("cmd.exe", ["/d", "/s", "/c", "start", '""', outPath], { stdio: "ignore", detached: true });
          } else {
            const cmd = process.platform === "darwin" ? "open" : "xdg-open";
            child = spawn(cmd, [outPath], { stdio: "ignore", detached: true });
          }
          if (child) {
            child.on("error", () => {});
            child.unref();
          }
        } catch {
          // Headless or permission fail-soft
        }
      }
      return { command: "explain", scope, outPath, model };
    }

    io.log(formatTerminalTree(model, { color: shouldUseColor() }));
    return { command: "explain", scope, model };
  },
};
