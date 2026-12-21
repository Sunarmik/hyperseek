// Run each repository and engine in a fresh process. Writes only to a new scratch index.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { suites } from "./cases.mjs";
const [, , snapshots, revision, repo] = process.argv;
const { HyperSeekEngine } = await import(path.resolve(revision,"src/engine.mjs"));
const rootDir = path.resolve(snapshots,repo);
const temporary = fs.mkdtempSync(path.join(os.tmpdir(),"hseek-bench-"));
const indexPath = path.join(temporary,"hyperseek.json");
const start = performance.now();
const builder = new HyperSeekEngine({rootDir});
builder.buildIndex({}, {indexPath});
builder.saveIndex(indexPath);
const built = performance.now();
const incremental = new HyperSeekEngine({rootDir});
incremental.buildIndex({}, {indexPath});
const updated = performance.now();
assert.equal(incremental.entries.length,builder.entries.length);
const queries = (suites[repo].dev.length ? suites[repo].dev : suites[repo].holdout).map(r=>r[0]);
const cold = [], warm = [];
const engine = new HyperSeekEngine({rootDir});
assert(engine.loadIndex(indexPath));
for (const q of queries) {
  const t = performance.now();
  const fresh = new HyperSeekEngine({rootDir});
  assert(fresh.loadIndex(indexPath));
  const expected = fresh.search(q);
  cold.push(performance.now()-t);
  const order = rows=>rows.map(r=>[r.entry.file,r.score]);
  assert.deepEqual(order(incremental.search(q)),order(expected));
  assert.deepEqual(order(engine.search(q)),order(expected));
  for (let i=0;i<5;i++) {
    const then = performance.now();
    const results = engine.search(q);
    warm.push(performance.now()-then);
    assert.deepEqual(order(results),order(expected));
  }
}
const stats = samples=>{
  const xs = [...samples].sort((a,b)=>a-b);
  return {p50:xs[Math.ceil(xs.length/2)-1],p95:xs[Math.ceil(xs.length*0.95)-1],samples};
};
console.log(JSON.stringify({repo,files:builder.entries.length,bytes:fs.statSync(indexPath).size,
  buildSaveMs:built-start,incrementalMs:updated-built,maxRSSKiB:process.resourceUsage().maxRSS,
  coldMs:stats(cold),warmMs:stats(warm)}));
fs.unlinkSync(indexPath);
fs.rmdirSync(temporary);
