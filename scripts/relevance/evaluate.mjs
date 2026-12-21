// Compare frozen grades, preserving full path/score equality checks on bypasses and controls.
import assert from "node:assert/strict";
import path from "node:path";
import { createHash } from "node:crypto";
import { suites } from "./cases.mjs";
import { tokenize } from "../../src/tokenizer.mjs";
const [, , snapshots, baseline, revision] = process.argv;
const load = async dir=>(await import(path.resolve(dir,"src/engine.mjs"))).HyperSeekEngine;
const Before = await load(baseline), After = await load(revision);
const digest = rows=>createHash("sha256").update(JSON.stringify(rows.map(r=>[r.entry.file,r.score]))).digest("hex");
const gain = (grade,index)=>(2**grade-1)/Math.log2(index+2);
function measure(rows,files) {
  const paths = rows.map(r=>r.entry.file);
  const ranks = files.map(f=>f ? paths.indexOf(f)+1||null : null);
  const relevant = files.slice(0,2).filter(Boolean);
  const ideal = files.slice(0,3).filter(Boolean).reduce((n,f,i)=>n+gain(3-files.indexOf(f),i),0);
  const dcg = paths.slice(0,10).reduce((n,f,i)=>{
    const idx = files.indexOf(f);
    return n+(idx<0?0:gain(3-idx,i));
  },0);
  return {ranks,rr:ranks[0]?1/ranks[0]:0,recall10:relevant.filter(f=>paths.slice(0,10).includes(f)).length/relevant.length,
    ndcg10:dcg/ideal,beatsNegative:Boolean(ranks[0]&&(!ranks[3]||ranks[0]<ranks[3])),
    count:rows.length,top:paths.slice(0,5),digest:digest(rows)};
}
for (const [repo,suite] of Object.entries(suites)) {
  const rootDir = path.resolve(snapshots,repo);
  const a = new Before({rootDir}), b = new After({rootDir});
  assert(a.loadIndex(path.join(rootDir, process.argv[6] || "hyperseek.json")) && b.loadIndex(path.join(rootDir, process.argv[5] || "hyperseek.json")));
  // Rendering thousands of snippets reparses files after ranking. Skip only rendering here.
  a._getSnippetFor = b._getSnippetFor = () => "";
  for (const [key,[file]] of Object.entries(suite.files)) assert(a.entries.some(e=>e.file===file),key);
  for (const split of ["dev","holdout"]) {
    for (const [query,...ids] of suite[split]) {
      const files=ids.slice(0,4).map(id=>id?suite.files[id][0]:null);
      const opts={limit:Infinity};
      const raw=measure(a.search(query,{...opts,noDomain:true}),files);
      assert.equal(digest(b.search(query,{...opts,noDomain:true})),raw.digest);
      const before=measure(a.search(query,opts),files);
      const after=measure(b.search(query,opts),files);
      const matches=a.domainOntology.matchEntities(tokenize(query),query).map(m=>m.name);
      if (!matches.length || process.argv[6]) assert.equal(before.digest,after.digest);
      console.log(JSON.stringify({repo,split,query,matches,raw,before,after}));
    }
  }
}
