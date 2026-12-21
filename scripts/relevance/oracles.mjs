// Diagnostic interventions only. Each uses privileged information, never production query input.
import path from "node:path";
import fs from "node:fs";
import assert from "node:assert/strict";
import { suites } from "./cases.mjs";
import { tokenize } from "../../src/tokenizer.mjs";
const { HyperSeekEngine } = await import(path.resolve(process.argv[3],"src/engine.mjs"));
for (const [repo,suite] of Object.entries(suites)) {
  if (!suite.dev.length) continue;
  const rootDir = path.resolve(process.argv[2],repo);
  const engine = new HyperSeekEngine({rootDir, bodyCap:Infinity});
  assert(engine.loadIndex());
  engine._getSnippetFor = () => "";
  const rank = (list,file)=>list.findIndex(row=>row.entry.file===file)+1||null;
  const search = q=>engine.search(q,{noDomain:true,limit:Infinity});
  const experiments = suite.dev.map(([query,id])=>{
    const target = suite.files[id][0];
    const result = search(query);
    const name = path.parse(target).name;
    return {repo,query,target,raw:rank(result,target),idealIdentifier:name,
      identifierRank:rank(search(name),target),
      excludeTestPaths:rank(result.filter(r=>!/(^|[/.\-_])(tests?|testsuite|spec|mock|fixtures?)([/.\-_]|$)/i.test(r.entry.file)),target)};
  });
  // Replace only body tokens and body lengths. Recompute means before rescoring.
  for (const e of engine.entries) {
    const raw = fs.readFileSync(path.join(rootDir,e.file),"utf8");
    const body = tokenize(engine._deriveBodyText(raw,e.file));
    e._bodyTokens = body.join(" ");
    e._fl.body = body.length;
  }
  engine.avgFieldLengths = {};
  engine.prepareIndex();
  for (const row of experiments) {
    console.log(JSON.stringify({...row,fullBody:rank(search(row.query),row.target)}));
  }
}
