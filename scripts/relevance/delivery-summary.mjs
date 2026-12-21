// Recompute both metrics, including the 1,500-character cutoff on actual reads.
// Optionally pass the original scanner snapshots to verify every read window.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {cases} from "./agent-cases.mjs";
import {audit,evidenceLines} from "./delivery.mjs";

const [,,snapshots,log] = process.argv;
const data = fs.readFileSync(log || new URL("./results/paired.jsonl",import.meta.url),"utf8");
const rows = data.trim().split("\n").map(line=>JSON.parse(line));
assert.equal(rows.length,2*cases.length);
for (const group of ["L","I"]) {
  const run = rows.filter(row=>row.group===group);
  assert.deepEqual(run.map(row=>row.task),cases.map((_,i)=>i));
  const sum = key=>run.reduce((n,r)=>n+Number(r[key]),0);
  for (const row of run) {
    const [repo,term,key,file,line,question]=cases[row.task];
    assert.equal(row.repo,repo);
    assert.equal(row.calls,row.trace.length);
    const lookup=group==="L" ? row.trace[0] : undefined;
    if (lookup) {
      assert.equal(lookup.query,question);
      row.called=lookup.action==="domain";
      row.retrieved=lookup.matches?.length===1 && lookup.matches[0].term===term &&
        lookup.matches[0].key===key && lookup.matches[0].file===file && lookup.matches[0].line===line;
    }
    const tools=row.trace.slice(lookup ? 1 : 0);
    assert.ok(tools.length<=4);
    row.sourceTurns=tools.length;
    row.abstained=row.answer.answer==="unknown";
    row.readEvidence=tools.some(t=>t.evidence);
    if (snapshots) {
      const body=fs.readFileSync(path.join(snapshots,repo,file),"utf8").split("\n");
      const n=evidenceLines[row.task];
      assert.ok(body[n-1]?.trim());
      for (const t of tools) {
        const start=Math.max(1,parseInt(t.action.line,10)||1);
        const visible=body.slice(start-1,start+19).map((v,k)=>(start+k)+" "+v).join("\n").slice(0,1500);
        assert.equal(t.evidence,t.action.read===file && visible.split("\n").includes(n+" "+body[n-1]));
      }
    }
    const {original,supported}=audit(row.task,row.answer,row.trace);
    assert.equal(original,row.correct);
    assert.equal(original,row.original);
    assert.equal(supported,row.supported);
    console.log(row.task,group,lookup ? row.retrieved : "-",original,supported,JSON.stringify(row.answer));
  }
  console.log(JSON.stringify({group,lookups:group==="L"?sum("called"):0,matched:group==="L"?sum("retrieved"):null,
    original:sum("original"),supported:sum("supported"),readEvidence:sum("readEvidence"),
    abstentions:sum("abstained"),malformed:sum("malformed"),calls:sum("calls"),sourceTurns:sum("sourceTurns"),
    input:sum("input"),output:sum("output"),seconds:sum("ms")/1000}));
}
