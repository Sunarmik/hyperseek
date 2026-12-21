// Recompute metrics and optionally verify the actual read windows against source.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cases } from "./agent-cases.mjs";
import { tasks } from "./handoff-cases.mjs";

const [,, snapshots, log] = process.argv;
const raw = fs.readFileSync(log || new URL("./results/handoff.jsonl", import.meta.url), "utf8");
const rows = raw.trim().split("\n").map(line => JSON.parse(line));
assert.equal(rows.length, tasks.length * 2);
for (const [task, [,,, n, accepted]] of tasks.entries()) {
  const pair = rows.filter(r => r.task === task);
  assert.equal(pair.map(r => r.group).join(""), task % 2 ? "IL" : "LI");
  assert.equal(pair[0].packetHash, pair[1].packetHash);
  const [repo,,,file] = cases[task];
  const lines = snapshots && fs.readFileSync(path.join(snapshots, repo, file), "utf8").split("\n");
  for (const r of pair) {
    assert.equal(r.repo, repo);
    if (r.group === "L") assert.equal(r.trace[0]?.action.action, "domain");
    const reads = r.trace.slice(r.group === "L" ? 1 : 0);
    assert.ok(reads.length <= 4);
    r.badPath = reads.filter(t => /:\d+$/.test(t.action.file)).length;
    r.badRead = reads.filter(t => t.invalid).length;
    r.calls = r.trace.length;
    r.firstHit = !!reads[0]?.evidence;
    r.seen = reads.some(t=>t.evidence);
    for (const {action,evidence} of reads) {
      assert.equal(action.action,"read");
      if (!lines) continue;
      const start = action.line;
      const visible = lines.slice(start-1,start+19).map((s,k)=>(start+k)+" "+s).join("\n").slice(0,1500);
      assert.equal(evidence, action.file===file && visible.split("\n").includes(n+" "+lines[n-1]));
    }
    const correct = r.answer.file===file && accepted.includes(r.answer.value);
    assert.equal(r.correct,correct);
    assert.equal(r.supported,correct && r.seen);
    assert.equal(r.cited,r.supported && r.answer.line===n);
    console.log(task,r.group,r.answer.value,r.answer.line,r.supported,r.cited);
  }
}
for (const group of ["L","I"]) {
  const run=rows.filter(r=>r.group===group);
  const sum=k=>run.reduce((s,r)=>s+Number(r[k]),0);
  const keys=["matched","firstHit","seen","correct","supported","cited","calls","badPath","badRead","malformed","input","output","ms"];
  console.log(JSON.stringify({group,...Object.fromEntries(keys.map(k=>[k,sum(k)]))}));
}
