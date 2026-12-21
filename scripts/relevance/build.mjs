
import { suites } from "./cases.mjs";
import path from "node:path";
import fs from "node:fs";
const { HyperSeekEngine } = await import(path.resolve(process.argv[4],"src/engine.mjs"));
for (const repo of Object.keys(suites)) {
  const rootDir = path.resolve(process.argv[2],repo);
  const indexPath = path.join(rootDir,process.argv[3] || "hyperseek.json");
  if (fs.existsSync(indexPath)) throw new Error("Use a fresh snapshot or output path");
  const e = new HyperSeekEngine({rootDir});
  e.buildIndex({}, {indexPath});
  e.saveIndex(indexPath);
  console.log(repo,e.entries.length,fs.statSync(indexPath).size);
}
