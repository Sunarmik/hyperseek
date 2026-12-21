// Paired replay. Use the same eight questions, two navigation records per
// repository, source tools and four source actions in each arm.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";
import {cases} from "./agent-cases.mjs";

export const evidenceLines = [57,17,20,68,92,187,56,20];

export function createLookup(root, facts) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(),"hseek-lookup-"));
  const bin = fileURLToPath(new URL("../../bin/hyperseek.mjs",import.meta.url));
  const entities = {};
  for (const [i,f] of facts.entries()) {
    const copy = path.join(work,f.file);
    fs.mkdirSync(path.dirname(copy),{recursive:true});
    fs.copyFileSync(path.join(root,f.file),copy);
    entities["concept_"+i] = {business_terms:[f.term],definition:f.key,
      business_rules:[{id:"location",description:String(f.line),source:f.file}]};
  }
  fs.writeFileSync(path.join(work,"hyperseek-domain.json"),JSON.stringify({version:1,entities}));
  return {
    lookup(question) {
      const result = JSON.parse(execFileSync(process.execPath,[bin,"domain","show",question,"--root",work,"--json"],{encoding:"utf8"}));
      return result.entities.flatMap(e=>e.rules.filter(r=>r.evidence[0].state==="found")
        .map(r=>({term:e.terms[0],key:e.definition,file:r.source,line:Number(r.description)})));
    },
    close(){fs.rmSync(work,{recursive:true,force:true});}
  };
}

export function audit(task,answer,trace) {
  const target = cases[task][3];
  const original = String(answer.file || "").replace(/^\.\//,"")===target &&
    new RegExp(cases[task][6],"i").test(String(answer.answer||""));
  const equivalent = task===7 && answer.file===target && /next hour/i.test(answer.answer);
  return {original,supported:(original||equivalent) && trace.some(t=>t.evidence===true)};
}
