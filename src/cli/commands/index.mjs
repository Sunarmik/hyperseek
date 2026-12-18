/** HyperSeek CLI index and update commands building and persisting index. */
import path from "node:path";
import { HyperSeekEngine } from "../../engine.mjs";
import { buildAndSaveIndex, extractEngineOptions } from "../engine.mjs";

/**
 * Resolves target workspace directory for index/update commands.
 * Preserves legacy CLI semantics: positional target directory (if provided) resolves
 * relative to the current working directory (process.cwd()), whereas omitted target
 * falls back to --root (or process.cwd()).
 */
function resolveTargetDir(positionals = [], flags = {}) {
  if (positionals[0]) {
    return path.resolve(process.cwd(), positionals[0]);
  }
  return flags.root ? path.resolve(flags.root) : process.cwd();
}

export const indexCommand = {
  name: "index",
  flags: {
    root: { type: "string" },
    "body-cap": { type: "string" },
    "category-depth": { type: "string" },
    categorydepth: { type: "string" },
  },
  async run({ positionals = [], flags = {}, io }) {
    const engineOptions = extractEngineOptions(flags, io);
    if (!engineOptions) return;
    const targetDir = resolveTargetDir(positionals, flags);
    const engine = new HyperSeekEngine({ rootDir: targetDir, ...engineOptions });
    io.log(`🔍 Scanning workspace: ${targetDir}...`);
    const { entries } = buildAndSaveIndex(engine, io, { update: false });
    return { command: "index", target: targetDir, hitCount: entries.length };
  },
};

export const updateCommand = {
  name: "update",
  flags: {
    root: { type: "string" },
    "body-cap": { type: "string" },
    "category-depth": { type: "string" },
    categorydepth: { type: "string" },
  },
  async run({ positionals = [], flags = {}, io }) {
    const engineOptions = extractEngineOptions(flags, io);
    if (!engineOptions) return;
    const targetDir = resolveTargetDir(positionals, flags);
    const engine = new HyperSeekEngine({ rootDir: targetDir, ...engineOptions });
    io.log(`🔄 Rebuilding HyperSeek index in: ${targetDir}...`);
    const { entries } = buildAndSaveIndex(engine, io, { update: true });
    return { command: "update", target: targetDir, hitCount: entries.length };
  },
};
