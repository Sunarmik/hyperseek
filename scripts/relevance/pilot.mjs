import { suites } from "./cases.mjs";
import { domains } from "./domains.mjs";
import { tokenize } from "../../src/tokenizer.mjs";

import path from "node:path";
import fs from "node:fs";
import assert from "node:assert/strict";
const { HyperSeekEngine } = await import(path.resolve(process.argv[3],"src/engine.mjs"));
for (const [repo,s] of Object.entries(suites)) {
  const rootDir = path.resolve(process.argv[2],repo);
  const engine = new HyperSeekEngine({rootDir});
  assert(engine.loadIndex());
  const file = path.join(rootDir, "hyperseek-domain.json");
  fs.writeFileSync(file, JSON.stringify({entities:domains[repo]}), {flag:"wx"});
  for(const [query,primary,,,,legacy] of s.dev) {
    const opts = {limit:engine.entries.length};
    const raw = engine.search(query,{...opts,noDomain:true}).map(r=>r.entry.file);
    const ranked = engine.search(query,opts).map(r=>r.entry.file);
    const matches = engine.domainOntology.matchEntities(tokenize(query),query);
    const target = s.files[primary][0];
    const anchors = matches.flatMap(m=>m.code_anchors);
    const exact = anchors.map(a=>engine.entries.filter(e=>e.symbols?.includes(a)||path.parse(e.name).name===a).map(e=>e.file));
    const unique = exact.filter(a=>a.length===1).flat();
    const all = new Set(exact.flat());
    const union = [...new Set([...ranked,...all])];
    const rank = (list, f=target)=>list.indexOf(f)+1||null;
    const first = set=>rank([...union].sort((a,b)=>Number(set.has(b))-Number(set.has(a))));
    console.log(JSON.stringify({repo,query,legacy:rank(raw,s.files[legacy||primary][0]),raw:rank(raw),configured:rank(ranked),anchors,counts:exact.map(x=>x.length),union:rank(union),allFirst:first(all),uniqueFirst:first(new Set(unique)),actualTop:ranked[0]}));
  }
}
