import fs from "node:fs";
const rows = fs.readFileSync(process.argv[2],"utf8").trim().split("\n").map(line=>JSON.parse(line));
for (const split of new Set(rows.map(r=>r.split))) {
  const group = rows.filter(r=>r.split===split);
  for (const version of ["raw","before","after"]) {
    const scores = group.map(r=>r[version]);
    const ranks = scores.map(s=>s.ranks[0] ?? Infinity);
    const mean = key=>Number((scores.reduce((sum,s)=>sum+Number(s[key]),0)/scores.length).toFixed(4));
    console.log(JSON.stringify({split,version,n:scores.length,found:ranks.filter(Number.isFinite).length,
      hit1:ranks.filter(x=>x===1).length,hit5:ranks.filter(x=>x<=5).length,mrr:mean("rr"),
      ndcg10:mean("ndcg10"),recall10:mean("recall10"),pairwise:mean("beatsNegative")}));
  }
}
