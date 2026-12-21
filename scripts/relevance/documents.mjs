// Separate cross-format checks against the same full indexes. Only the mapping lives in temp.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
const [, , snapshots, baseline, revision] = process.argv;
const cases = [
  ["keycloak","how do I contribute to the project","contribute project","ContributingToKeycloak","CONTRIBUTING.md",9],
  ["posthog","what are our community standards","community standards","OurStandards","CODE_OF_CONDUCT.md",12],
  ["Rocket.Chat","where should I report a security issue","report security issue","ReportingVulnerabilities","SECURITY.md",12],
  ["metabase","how can I schedule dashboard emails","schedule dashboard email","DashboardSubscriptions","docs/dashboards/subscriptions.md",10],
];
for (const [repo,query,term,anchor,target,line] of cases) {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(),"hseek-document-"));
  const domain = path.join(rootDir,"hyperseek-domain.json");
  fs.writeFileSync(domain,JSON.stringify({entities:{topic:{business_terms:[term],code_anchors:[anchor]}}}));
  const ranks = [];
  for (const dir of [baseline,revision]) {
    const {HyperSeekEngine} = await import(path.resolve(dir,"src/engine.mjs"));
    const e = new HyperSeekEngine({rootDir});
    assert(e.loadIndex(path.resolve(snapshots,repo,"hyperseek.json")));
    e._getSnippetFor = ()=>"";
    const rows = e.search(query,{limit:Infinity});
    ranks.push(rows.findIndex(r=>r.entry.file===target)+1||null);
  }
  console.log(JSON.stringify({repo,query,term,anchor,target,line,ranks}));
  fs.unlinkSync(domain);
  fs.rmdirSync(rootDir);
}
