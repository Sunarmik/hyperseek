/** CLI workspace engine resolver with ancestor workspace root resolution. */
import fs from "node:fs";
import path from "node:path";
import { HyperSeekEngine } from "../engine.mjs";

export function resolveNearestWorkspaceRoot(filePath, cwd = process.cwd()) {
  if (!filePath || typeof filePath !== "string") return cwd;
  const target = path.isAbsolute(filePath) ? filePath : path.resolve(cwd, filePath);
  try {
    let curr = fs.existsSync(target) && fs.statSync(target).isDirectory() ? target : path.dirname(target);
    while (curr && curr !== path.dirname(curr)) {
      if (fs.existsSync(path.join(curr, "hyperseek.json"))) return curr;
      curr = path.dirname(curr);
    }
  } catch {}
  return cwd;
}

export function extractEngineOptions(flags = {}, io = null) {
  const options = {};
  if (!flags || typeof flags !== "object") return options;

  const logErr = (msg) => {
    if (io && typeof io.error === "function") io.error(msg);
  };

  const rawDepth = flags["category-depth"] ?? flags["categorydepth"];
  if (rawDepth !== undefined && rawDepth !== null) {
    const rawStr = String(rawDepth).trim();
    const num = Number(rawStr);
    if (rawStr === "" || !Number.isInteger(num) || num < 1) {
      const flagName = flags["categorydepth"] !== undefined ? "--categorydepth" : "--category-depth";
      logErr(`❌ ${flagName} must be an integer >= 1 (got: ${rawDepth})`);
      process.exitCode = 1;
      return null;
    }
    options.categoryDepth = num;
  }

  const rawCap = flags["body-cap"];
  if (rawCap !== undefined && rawCap !== null) {
    const rawStr = String(rawCap).trim();
    const num = Number(rawStr);
    if (rawStr === "" || !Number.isInteger(num) || num < 0) {
      logErr(`❌ --body-cap must be a non-negative integer (got: ${rawCap})`);
      process.exitCode = 1;
      return null;
    }
    options.bodyCap = num;
  }

  return options;
}

export function buildAndSaveIndex(engine, io = console, { update = false } = {}) {
  const t0 = performance.now();
  const entries = engine.buildIndex();
  const savePath = engine.saveIndex();
  const t1 = performance.now();
  const verb = update ? "Updated" : "Indexed";
  const action = update ? "Index updated at" : "Index saved to";
  io.log(`✨ ${verb} ${entries.length} files in ${(t1 - t0).toFixed(2)}ms`);
  io.log(`💾 ${action}: ${savePath}`);
  return { entries, savePath, durationMs: t1 - t0 };
}

export function getEngine(flags = {}, options = {}, targetPath = null) {
  let rootDir = flags?.root ? path.resolve(flags.root) : process.cwd();
  if (!flags?.root) {
    if (targetPath) rootDir = resolveNearestWorkspaceRoot(targetPath, rootDir);
    else if (!fs.existsSync(path.join(rootDir, "hyperseek.json"))) rootDir = resolveNearestWorkspaceRoot(".", rootDir);
  }
  const engine = new HyperSeekEngine({ rootDir, ...options });
  if (!engine.loadIndex()) engine.buildIndex();
  return { engine, rootDir };
}
