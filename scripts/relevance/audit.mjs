// Independent replay for frozen, unfiltered indexes without feedback. No fallback cases.
import assert from "node:assert/strict";
import path from "node:path";
import { tokenize, generateBigrams } from "../../src/tokenizer.mjs";
import { suites } from "./cases.mjs";

const { HyperSeekEngine } = await import(path.resolve(process.argv[3],"src/engine.mjs"));
const fields = {path:"_pathTokens",name:"_nameTokens",keywords:"_kwTokens",summary:"_sumTokens",headings:"_hdgTokens",body:"_bodyTokens"};
for (const [repo,suite] of Object.entries(suites)) {
  const engine = new HyperSeekEngine({rootDir:path.resolve(process.argv[2],repo)});
  assert(engine.loadIndex());
  assert.equal(engine._loadFeedback().size,0);
  for (const [query,id] of suite.dev) {
    const tokens = tokenize(query);
    const result = engine.search(query,{limit:Infinity});
    const primary = suite.files[id][0];
    const inspect = new Set([primary,result[0].entry.file]);
    const matches = engine.domainOntology.matchEntities(tokens,query);
    const df = {};
    const hits = [];
    for (const entry of engine.entries) {
      const words = new Set(Object.values(fields).flatMap(key=>(entry[key]||"").split(" ")));
      const terms = tokens.filter(t=>words.has(t));
      for (const t of terms) df[t]=(df[t]||0)+1;
      if (terms.length) hits.push({entry,terms,words});
    }
    const rows = hits.map(({entry,terms,words})=>{
      let score = 0;
      const detail = {};
      for (const t of terms) {
        let tf = 0;
        const contributions = {};
        for (const [field,key] of Object.entries(fields)) {
          const count = (entry[key]||"").split(" ").filter(w=>w===t).length;
          if (!count) continue;
          const length = entry._fl[field], mean = engine.avgFieldLengths[field]||1;
          const b = engine.bValues[field];
          const weighted = engine.fieldWeights[field]*count/(1-b+b*(length/mean));
          contributions[field]={count,length,mean,weighted};
          tf+=weighted;
        }
        const idf = Math.log(1+(engine.N-df[t]+0.5)/(df[t]+0.5));
        const points = idf*((tf*(engine.k1+1))/(engine.k1+tf));
        score+=points;
        detail[t]={idf,points,contributions};
      }
      const phrases = generateBigrams(tokens).filter(t=>words.has(t));
      for (const _ of phrases) score*=1.5;
      const affinity = engine.domainOntology.computeAffinityMultiplier(entry,matches);
      score*=affinity.multiplier;
      const coverage=terms.length/tokens.length;
      score*=coverage;
      return {file:entry.file,score,terms,coverage,phrases,affinity,detail};
    }).sort((a,b)=>b.score-a.score);
    assert.equal(rows.length,result.length);
    for (const [i,row] of rows.entries()) {
      assert.equal(row.file,result[i].entry.file);
      assert.deepEqual(row.terms,result[i].entry.matched_terms);
      assert.equal(row.score,result[i].score);
    }
    console.log(JSON.stringify({repo,query,tokens,df,verified:rows.length,primary,rank:rows.findIndex(r=>r.file===primary)+1||null,
      evidence:rows.filter(r=>inspect.has(r.file))}));
  }
}
