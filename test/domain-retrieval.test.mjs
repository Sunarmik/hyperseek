import { test } from "node:test";
import assert from "node:assert/strict";
import { HyperSeekEngine } from "../src/engine.mjs";
import { runCli } from "../src/cli.mjs";
import { checkDomainIntegrity } from "../src/ontology.mjs";
import { createTempWorkspace, writeFixtureFile } from "./test-helpers.mjs";

function fixture(t, files, anchors) {
  const {dir,cleanup} = createTempWorkspace();
  t.after(cleanup);
  for (const [file,text] of Object.entries(files)) writeFixtureFile(dir,file,text);
  writeFixtureFile(dir,"hyperseek-domain.json",JSON.stringify({entities:{
    returns: { business_terms:["send parcel"], code_anchors:anchors },
  }}));
  const engine = new HyperSeekEngine({rootDir:dir});
  engine.buildIndex();
  engine.saveIndex();
  const loaded = new HyperSeekEngine({rootDir:dir});
  assert(loaded.loadIndex());
  return loaded;
}

test("an exact unique declaration outranks shared declarations and lexical noise before limiting", t=>{
  const e = fixture(t,{
    "src/a.ts":"export function route() {} // send parcel",
    "src/b.ts":"export function route() {}",
    "src/c.ts":"export function dispatchBox() {}",
    "docs/dispatchBoxExamples.md":"# Send parcel\nSend parcel tests",
  },["route","dispatchBox"]);
  const rows = e.search("send the parcel");
  assert.deepEqual(rows.map(r=>r.entry.file),["src/c.ts","src/a.ts","src/b.ts","docs/dispatchBoxExamples.md"]);
  assert.equal(rows[0].entry.fallback_anchor,"dispatchBox");
  assert.equal(rows[0].entry.domain_matches[0].matched_anchor,"dispatchBox");
  assert.equal(e.search("send parcel",{limit:1})[0].entry.file,"src/c.ts");
  assert.equal(e.search("send parcel tests")[0].entry.file,"docs/dispatchBoxExamples.md");
  for (const opts of [{noDomain:true},{experimentalDomain:false},{category:"docs"}]) {
    assert(!e.search("send parcel",opts).some(r=>r.entry.file==="src/c.ts"));
  }
  assert.deepEqual(e.search("send parcel",{filter:{key:"team",value:"none"}}),[]);
  assert.deepEqual(e.search("examples"),e.search("examples",{noDomain:true}));
});

test("a knowledge base can resolve titles and section anchors even with competing lexical hits", t=>{
  const e = fixture(t,{
    "notes/one.md":"# Routing Manual\n## Dispatch Desk\nOffice hours",
    "notes/two.md":"---\ntitle: Return Counter\n---\nOffice hours",
    "notes/three.md":"# Send parcel\nDispatchDesk is mentioned here",
  },["DispatchDesk","ReturnCounter"]);
  const rows = e.search("send parcel");
  assert.deepEqual(rows.slice(0,2).map(r=>r.entry.file).sort(),["notes/one.md","notes/two.md"]);
  assert.equal(rows[2].entry.domain_matches,undefined);
  const report = checkDomainIntegrity(e.rootDir+"/hyperseek-domain.json",e.rootDir+"/hyperseek.json");
  assert.equal(report.verifiedAnchorCount,2);
});

test("TypeScript arrow declarations with return types are retrievable by domain anchor", t=>{
  const e = fixture(t,{
    "lib/box.ts":"export const prepareBox = (\n  count: number,\n): string => String(count);",
    "lib/send.ts":"// send parcel",
  },["prepareBox"]);
  assert.equal(e.search("send parcel")[0].entry.file,"lib/box.ts");
});

test("partial words cannot promote an unrelated anchor", t=>{
  const e = fixture(t,{
    "guide.md":"# Resend parcelId",
    "routing.ts":"export function route() {}",
  },["route"]);
  assert.deepEqual(e.search("resend parcelId"),e.search("resend parcelId",{noDomain:true}));
});

test("an explicit request for tests bypasses implementation boosts as well as direct hits", t=>{
  const e = fixture(t,{
    "src/route.ts":"export function route() {} // send parcel",
    "checks/route.spec.ts":"// send parcel tests",
  },["route"]);
  for (const query of ["send parcel tests","send parcel spec","send parcel fixtures"]) {
    assert.deepEqual(e.search(query),e.search(query,{noDomain:true}));
  }
});

test("CLI explanation and top result agree for overlapping test terms", async t => {
  const { dir, cleanup } = createTempWorkspace();
  t.after(cleanup);
  writeFixtureFile(dir, "validation.ts", "export function verifyCharge() {}");
  writeFixtureFile(dir, "notes.md", "# Charge hold tests");
  for (const business_terms of [["charge hold", "charge hold tests"], ["charge hold tests", "charge hold"]]) {
    writeFixtureFile(dir, "hyperseek-domain.json", JSON.stringify({
      entities: { payment: { business_terms, code_anchors: ["verifyCharge"] } },
    }));
    const lines = [];
    await runCli(["search", "tests for charge hold", "--root", dir, "--limit", "1", "--explain-ontology"], {
      log: line => lines.push(line), error: assert.fail,
    });
    const output = lines.join("\n");
    assert.match(output, /Matched Query Terms: \["charge hold tests"\]/);
    assert.match(output, /validation\.ts/);
    assert.doesNotMatch(output, /notes\.md/);
  }
});
