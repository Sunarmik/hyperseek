import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createTempWorkspace, writeFixtureFile } from "./test-helpers.mjs";

const bin = fileURLToPath(new URL("../bin/hyperseek.mjs", import.meta.url));
function setup(t) {
  const { dir, cleanup } = createTempWorkspace();
  t.after(cleanup);
  function cli(...args) {
    return spawnSync(process.execPath, [bin, "domain", "--root", dir, ...args], { encoding: "utf8" });
  }
  function ok(...args) {
    const r = cli(...args);
    assert.equal(r.status, 0, r.stderr + r.stdout);
    return r.stdout;
  }
  const write = (file, body) => writeFixtureFile(dir, file, body);
  const json = (...args) => JSON.parse(ok(...args, "--json"));
  write("src/ledger.ts", "export function reserveFunds() {}");
  write("tests/ledger.ts", "export function verifyReserve() {}");
  write("docs/policy.md", "# Payment policy\nA rule for settlements.");
  return { dir, cli, ok, write, json };
}

test("domain mutations preserve omitted fields, enrichments and pipelines at both locations", (t) => {
  for (const file of ["hyperseek-domain.json", ".hyperseek/domain.json"]) {
    const { write, ok } = setup(t);
    const data = {
      version: 1,
      domain: "payments",
      languages: ["typescript"],
      acronyms: { CH: "charge hold" },
      entities: {
        hold: {
          definition: "original",
          business_terms: ["charge hold"],
          code_anchors: ["reserveFunds"],
          vendor: "tag",
        },
      },
      pipelines: [{ id: "payout" }],
      enrichments: { worker: { layer: "L2" } },
      vendor: { keep: true },
    };
    const dest = write(file, JSON.stringify(data));
    ok("add", "hold", "--owner", "Payments", "--scope", "merchant");
    ok("add", "other", "--business", "refund");
    ok("remove", "other");
    const result = JSON.parse(fs.readFileSync(dest));
    for (const key of Object.keys(data).filter((k) => k !== "entities"))
      assert.deepEqual(result[key], data[key], key);
    assert.deepEqual(result.entities.hold, { ...data.entities.hold, owner: "Payments", scope: "merchant" });
    ok("add", "hold", "--business=");
    assert.deepEqual(JSON.parse(fs.readFileSync(dest)).entities.hold.business_terms, []);
  }
});

test("unsafe writes leave unreadable and unsupported domains intact", (t) => {
  const { write, cli } = setup(t);
  for (const body of [
    "{",
    '{"version":2}',
    '{"entities":[]}',
    '{"entities":{"hold":false}}',
    " ".repeat(262145),
  ]) {
    const file = write("hyperseek-domain.json", body);
    assert.notEqual(cli("add", "other", "--business", "refund").status, 0);
    assert.equal(fs.readFileSync(file, "utf8"), body);
  }
});

test("domain exposes traceable rules in both directions and detects stale reviews", (t) => {
  const { dir, write, ok, json, cli } = setup(t);
  ok(
    "add",
    "hold",
    "--business",
    "hold payment",
    "--scope",
    "settlement",
    "--owner",
    "Finance",
    "--anchors",
    "reserveFunds",
    "--rule-id",
    "R1",
    "--rule",
    "Withhold disputed amount",
    "--source",
    "docs/policy.md",
    "--heading",
    "Payment policy",
    "--implementation",
    "reserveFunds",
    "--tests",
    "verifyReserve",
    "--acceptance",
    "Withhold 100 on a full dispute",
  );
  ok("add", "payout", "--depends-on", "hold");
  ok("add", "card", "--business", "hold payment", "--scope", "cards");
  assert.equal(json("show", "hold payment").status, "ambiguous");
  const view = () => json("show", "hold a payment", "--scope", "settlement").entities[0];
  assert.equal(view().id, "hold");
  assert.equal(view().owner, "Finance");
  assert.equal(view().rules[0].description, "Withhold disputed amount");
  assert.equal(view().rules[0].execution, "unknown");
  assert.equal(json("refs", "src/ledger.ts", "--symbol", "reserveFunds").entities[0].id, "hold");
  assert.deepEqual(json("impact", "src/ledger.ts").affected, ["hold", "payout"]);
  assert.equal(json("refs", "tests/ledger.ts").entities[0].id, "hold");
  assert.equal(json("refs", "docs/policy.md").entities[0].id, "hold");
  assert.equal(view().rules[0].state, "unreviewed");
  ok("review", "hold", "--reviewer", "Sam");
  assert.equal(view().rules[0].state, "unchanged");
  const evidence = path.join(dir, ".hyperseek/evidence/hold.json");
  const saved = fs.readFileSync(evidence);
  write("src/ledger.ts", "export function reserveFunds() { return false; }");
  assert.equal(view().rules[0].state, "changed");
  assert.match(ok("gaps"), /changed/);
  assert.deepEqual(fs.readFileSync(evidence), saved);
  write("src/ledger.ts", "export function renamed() {}");
  assert.equal(view().rules[0].state, "missing");
  assert.notEqual(cli("review", "hold", "--reviewer", "Sam").status, 0);
  assert.deepEqual(fs.readFileSync(evidence), saved);
});

test("domain discovery is read-only and ambiguous or unsafe references never get reviewed", (t) => {
  const { dir, write, ok, json, cli } = setup(t);
  write("src/copy.ts", "export function reserveFunds() {}");
  assert.ok(json("discover", "reserve funds").suggestions.some((x) => x.symbol === "reserveFunds"));
  assert.equal(fs.existsSync(path.join(dir, "hyperseek-domain.json")), false);
  ok("add", "hold", "--rule-id", "R", "--rule", "Hold", "--implementation", "reserveFunds");
  assert.equal(json("show", "hold").entities[0].rules[0].state, "ambiguous");
  assert.notEqual(cli("review", "hold", "--reviewer", "Sam").status, 0);
  assert.notEqual(cli("add", "hold", "--rule-id", "R", "--source", "../private.md").status, 0);
  assert.notEqual(cli("add", "hold", "--rule-id", "R", "--source", "/tmp/private.md").status, 0);
  fs.symlinkSync(dir, path.join(dir, ".hyperseek"));
  assert.notEqual(cli("review", "hold", "--reviewer", "Sam").status, 0);
});

test("qualified evidence, repeated declarations and late headings stay distinct", (t) => {
  const { write, cli, ok, json } = setup(t);
  write("src/other.ts", "export function reserveFunds() {}");
  const policy = "# Title\n## One\n## Two\n## Three\n~~~\n## Last\n~~~\n## Last\n";
  write("docs/policy.md", policy);
  ok(
    "add",
    "release",
    "--rule-id",
    "release",
    "--rule",
    "Return held funds",
    "--source",
    "docs/policy.md",
    "--heading",
    "Last",
    "--implementation",
    "src/ledger.ts#reserveFunds",
    "--open",
    "When?;Partial amounts?",
  );
  const show = () => json("show", "release").entities[0].rules[0];
  assert.equal(show().evidence[0].hits[0].line, 8);
  assert.equal(show().evidence[1].hits[0].line, 1);
  assert.equal(show().state, "unreviewed");
  assert.match(ok("show", "release", "--markdown"), /Open · Partial amounts/);
  ok("review", "release", "--reviewer", "Taylor");
  ok("add", "release", "--rule-id", "release", "--rule", "Return all held funds");
  assert.equal(show().state, "changed");
  assert.equal(show().heading, "Last");
  write("docs/policy.md", policy + "## Last\n");
  assert.equal(show().state, "ambiguous");
  write("docs/policy.md", policy);
  write("src/ledger.ts", "function reserveFunds(x: string) {}\nfunction reserveFunds(x: number) {}");
  assert.equal(show().state, "ambiguous");
  assert.notEqual(cli("review", "release", "--reviewer", "Taylor").status, 0);
  for (const ref of ["../a.ts#f", "src/ledger.ts#", "src/ledger.ts#f#x", "/tmp/x.ts#f"]) {
    assert.notEqual(cli("add", "release", "--rule-id", "release", "--implementation", ref).status, 0);
  }
});

test("impact follows dependency direction through cycles and check sees live drift despite a stale index", (t) => {
  const { write, ok, json, cli } = setup(t);
  write(
    "hyperseek.json",
    JSON.stringify({ entries: [{ file: "src/ledger.ts", symbols: ["reserveFunds"] }] }),
  );
  ok(
    "add",
    "hold",
    "--rule-id",
    "R",
    "--rule",
    "Reserve",
    "--implementation",
    "reserveFunds",
    "--affects",
    "report",
  );
  ok("add", "report", "--affects", "hold");
  ok("add", "payment", "--depends-on", "hold");
  ok("review", "hold", "--reviewer", "Casey");
  assert.deepEqual(json("impact", "hold").affected, ["hold", "payment", "report"]);
  assert.deepEqual(json("impact", "payment").affected, ["payment"]);
  assert.equal(json("check").evidenceValid, true);
  write("src/ledger.ts", "function moved() {}");
  const result = cli("check", "--json");
  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stdout).evidenceValid, false);
  ok("remove", "hold");
  const issues = json("gaps").gaps;
  assert.ok(issues.some((g) => g.entity === "hold" && g.state === "orphan"));
  assert.ok(issues.some((g) => g.entity === "payment" && g.state === "missing"));
});

test("excluded files and linked directories cannot be evidence or review destinations", (t) => {
  const { dir, write, cli, ok, json } = setup(t);
  write("hyperseek.config.json", JSON.stringify({ excludeDirs: ["src"] }));
  ok("add", "hold", "--rule-id", "R", "--rule", "Reserve", "--implementation", "src/ledger.ts#reserveFunds");
  assert.equal(json("show", "hold").entities[0].rules[0].state, "unsupported");
  fs.symlinkSync(path.join(dir, "docs"), path.join(dir, "linked"), "dir");
  ok("add", "hold", "--rule-id", "R", "--source", "linked/policy.md");
  assert.notEqual(cli("review", "hold", "--reviewer", "Casey").status, 0);
  ok("add", "hold", "--rule-id", "R", "--source", "docs/policy.md", "--implementation=");
  fs.symlinkSync(dir, path.join(dir, ".hyperseek"), "dir");
  assert.notEqual(cli("review", "hold", "--reviewer", "Casey").status, 0);
  assert.equal(fs.existsSync(path.join(dir, "evidence")), false);
});

test("an explicit occurrence checks the whole identifier on the chosen line and never claims a declaration", (t) => {
  const { ok, write, json, cli } = setup(t);
  const link = "src/ledger.ts#reserveFunds@2";
  write("src/ledger.ts", "// wrapper\nreserveFunds(x);\n");
  ok("add", "hold", "--rule-id", "R", "--rule", "Call reserve", "--implementation", link);
  const state = () => json("show", "hold").entities[0].rules[0];
  assert.equal(state().evidence[0].selector, "occurrence");
  ok("review", "hold", "--reviewer", "Casey");
  assert.equal(state().state, "unchanged");
  write("src/ledger.ts", "reserveFunds(x);\nreserveFundsElsewhere(x);\n");
  assert.equal(state().state, "missing");
  for (const invalid of ["reserveFunds@2", "src/ledger.ts#reserveFunds@0", "src/ledger.ts#reserveFunds@-1"]) {
    assert.notEqual(cli("add", "hold", "--rule-id", "R", "--implementation", invalid).status, 0);
  }
});

test("malformed optional rules do not disable existing search mappings or allow partial writes", async (t) => {
  const { DomainOntology } = await import("../src/ontology.mjs");
  const { dir, write, cli } = setup(t);
  const body = JSON.stringify({
    entities: {
      hold: {
        business_terms: ["hold payment"],
        code_anchors: ["reserveFunds"],
        business_rules: [
          { id: "R", description: "Reserve" },
          { id: "R", description: "Duplicate" },
        ],
      },
    },
  });
  const file = write("hyperseek-domain.json", body);
  const domain = new DomainOntology(dir);
  assert.equal(domain.matchEntities(["hold", "payment"], "hold payment")[0]?.name, "hold");
  for (const args of [
    ["show", "hold"],
    ["add", "hold", "--owner", "Team"],
    ["remove", "hold"],
    ["check", "--json"],
  ]) {
    assert.notEqual(cli(...args).status, 0);
    assert.equal(fs.readFileSync(file, "utf8"), body);
  }
});

test("a corrupt review is never silently replaced or used by ordinary search", async (t) => {
  const { DomainOntology } = await import("../src/ontology.mjs");
  const { dir, write, ok, cli } = setup(t);
  ok(
    "add",
    "hold",
    "--business",
    "hold payment",
    "--rule-id",
    "R",
    "--rule",
    "Reserve",
    "--implementation",
    "reserveFunds",
  );
  const file = write(".hyperseek/evidence/hold.json", "{");
  assert.equal(new DomainOntology(dir).matchEntities(["hold", "payment"], "hold payment")[0].name, "hold");
  assert.notEqual(cli("review", "hold", "--reviewer", "Taylor").status, 0);
  assert.equal(fs.readFileSync(file, "utf8"), "{");
});

test("agent handoff keeps file and line separate and withholds unsafe or stale reads", t=>{
  const {ok,write,cli}=setup(t);
  const run=(...args)=>JSON.parse(ok("show","--agent",...args));
  assert.deepEqual(run("unmapped").reads,[]);
  ok("add","hold","--business","hold payment","--scope","settlement","--rule-id","R",
    "--rule","Reserve disputed amount","--implementation","src/ledger.ts#reserveFunds","--open","Release date?");
  const show=()=>run("hold a payment");
  assert.equal(show().rules[0].state,"unreviewed");
  assert.deepEqual(show().reads,[]);
  ok("review","hold","--reviewer","Sam");
  assert.deepEqual(show().reads,[{file:"src/ledger.ts",line:1}]);
  assert.equal(show().rules[0].execution,"unknown");
  assert.deepEqual(show().rules[0].open,["Release date?"]);
  ok("add","card","--scope","cards","--business","hold payment");
  assert.equal(show().status,"ambiguous");
  assert.deepEqual(show().reads,[]);
  assert.equal(run("hold payment","--scope","settlement").reads.length,1);
  write("src/ledger.ts","export function reserveFunds() { return false; }");
  assert.equal(run("hold").rules[0].state,"changed");
  assert.deepEqual(run("hold").reads,[]);
  assert.notEqual(cli("remove","hold","--agent").status,0);
  assert.equal(run("hold").status,"found");
});

test("agent records keep repeated links and spaces safe across multiline stories",t=>{
  const {write,ok,cli}=setup(t);
  write("docs/Settlement terms.md","# Payout\n## Payment holds\n");
  for(const id of ["A","B"]) {
    ok("add","reserve","--business","hold payment","--rule-id",id,"--rule","Hold funds",
      "--source","docs/Settlement terms.md","--heading","Payment holds");
  }
  ok("review","reserve","--reviewer","Taylor");
  const story="As a merchant,\nI want to hold a payment\n--remove reserve";
  const result=JSON.parse(ok("show","--agent","--",story));
  assert.deepEqual(result.reads,[{file:"docs/Settlement terms.md",line:2}]);
  assert.deepEqual(result.rules.map(r=>r.links[0].readIndex),[0,0]);
  assert.equal(cli("show","reserve","--agent","--markdown").status,1);
});

test("knowledge lookup preserves business meaning and prioritizes evidence by intent", (t) => {
  const { ok, json } = setup(t);
  ok(
    "add",
    "reserve",
    "--business",
    "hold payment",
    "--jargon",
    "Birch Hold",
    "--rule-id",
    "rule",
    "--rule",
    "Reserve funds",
    "--source",
    "docs/policy.md",
    "--implementation",
    "reserveFunds",
    "--tests",
    "verifyReserve",
  );
  ok("review", "reserve", "--reviewer", "Sam");
  for (const [story, file] of [
    ["What tests cover hold payment?", "tests/ledger.ts"],
    ["Birch Hold specs", "tests/ledger.ts"],
    ["How do we hold a payment?", "src/ledger.ts"],
    ["Why do we hold a payment?", "docs/policy.md"],
  ]) {
    const view = json("show", story);
    assert.equal(view.status, "found", story);
    assert.equal(view.entities[0].rules[0].state, "unchanged");
    assert.equal(view.entities[0].rules[0].evidence[0].hits[0].file, file);
    const packet = json("show", "--agent", story);
    assert.equal(packet.reads[0].file, file);
    assert.equal(packet.reads.length, 3);
  }
});

test("review binds the business vocabulary and ignores alias ordering", (t) => {
  const { ok, json, dir } = setup(t);
  ok(
    "add",
    "reserve",
    "--business",
    "hold payment,reserve funds",
    "--jargon",
    "Birch Hold",
    "--rule-id",
    "rule",
    "--rule",
    "Reserve funds",
    "--implementation",
    "reserveFunds",
  );
  ok("review", "reserve", "--reviewer", "Sam");
  const review = path.join(dir, ".hyperseek/evidence/reserve.json");
  const original = fs.readFileSync(review);
  ok("add", "reserve", "--business", "reserve funds,hold payment");
  assert.equal(json("show", "reserve").entities[0].rules[0].state, "unchanged");
  ok("add", "reserve", "--business", "release funds");
  assert.deepEqual(json("show", "--agent", "release funds").reads, []);
  assert.deepEqual(json("show", "reserve").entities[0].rules[0].changes, ["meaning"]);
  assert.deepEqual(fs.readFileSync(review), original);
  ok("review", "reserve", "--reviewer", "Sam");
  ok("add", "reserve", "--jargon", "Birch Release");
  assert.deepEqual(json("show", "--agent", "Birch Release").reads, []);
  assert.equal(JSON.parse(fs.readFileSync(review)).version, 2);
});

test("legacy snapshots stay readable but require explicit renewal", (t) => {
  const { ok, json, dir } = setup(t);
  ok(
    "add",
    "reserve",
    "--business",
    "hold payment",
    "--rule-id",
    "R",
    "--rule",
    "Reserve",
    "--implementation",
    "reserveFunds",
  );
  ok("review", "reserve", "--reviewer", "Sam");
  const file = path.join(dir, ".hyperseek/evidence/reserve.json");
  const data = JSON.parse(fs.readFileSync(file));
  data.version = 1;
  fs.writeFileSync(file, JSON.stringify(data));
  assert.deepEqual(json("show", "--agent", "reserve").reads, []);
  assert.equal(json("show", "reserve").entities[0].rules[0].state, "changed");
  assert.equal(JSON.parse(fs.readFileSync(file)).version, 1);
  ok("review", "reserve", "--reviewer", "Sam");
  assert.equal(json("show", "--agent", "reserve").reads.length, 1);
});

test("acronym aliases are reviewed only for the entities they can activate", (t) => {
  const { dir, ok, json } = setup(t);
  ok(
    "add",
    "reserve",
    "--business",
    "hold payment",
    "--rule-id",
    "R",
    "--rule",
    "Reserve",
    "--implementation",
    "reserveFunds",
  );
  ok("review", "reserve", "--reviewer", "Sam");
  const file = path.join(dir, "hyperseek-domain.json");
  const data = JSON.parse(fs.readFileSync(file));
  data.acronyms = { FEE: "service fee" };
  fs.writeFileSync(file, JSON.stringify(data));
  assert.equal(json("show", "reserve").entities[0].rules[0].state, "unchanged");
  data.acronyms.HP = "hold payment";
  fs.writeFileSync(file, JSON.stringify(data));
  assert.equal(json("show", "HP").entities[0].rules[0].state, "changed");
});

test("whole-file declarations preserve exact multiline positions and duplicates", (t) => {
  const { write, ok, cli, json } = setup(t);
  write("src/ledger.ts", "\n".repeat(60) + "export const reserveFunds = (\n amount: number\n) => amount;");
  ok(
    "add",
    "reserve",
    "--rule-id",
    "R",
    "--rule",
    "Reserve",
    "--implementation",
    "src/ledger.ts#reserveFunds",
  );
  ok("review", "reserve", "--reviewer", "Sam");
  assert.deepEqual(json("show", "--agent", "reserve").reads, [{ file: "src/ledger.ts", line: 61 }]);
  const method = "  reserveFunds(\n  amount: number\n  ) { return amount; }\n";
  write("src/ledger.ts", "class A {\n" + method + "}\nclass B {\n" + method + "}\n");
  const rule = json("show", "reserve").entities[0].rules[0];
  assert.equal(rule.state, "ambiguous");
  assert.deepEqual(
    rule.evidence[0].hits.map((h) => h.line),
    [2, 7],
  );
  assert.notEqual(cli("review", "reserve", "--reviewer", "Sam").status, 0);
  assert.deepEqual(json("show", "--agent", "reserve").reads, []);
});

test("declaration offsets reflect the identifier capture in every built-in code strategy", async () => {
  const { defaultLanguageRegistry: registry } = await import("../src/languages.mjs");
  for (const [ext, body] of Object.entries({
    js: "export function\n  target() {}",
    ts: "export const\n  target = (\n a: string\n) => a;",
    java: "public void\n  target() {}",
    cpp: "int\n  target() {}",
    kt: "fun\n  target() {}",
    rs: "pub fn\n  target() {}",
    go: "func\n  target() {}",
    py: "\nclass target:",
  })) {
    const declarations = [];
    const result = registry.extractSymbolsAndCalls(body, "fixture." + ext, (name, offset) =>
      declarations.push([name, offset]),
    );
    assert.ok(result.symbols.includes("target"), ext);
    assert.deepEqual(declarations, [["target", body.indexOf("target")]], ext);
  }
});

test("a declaration without a known line never defaults to line one", async () => {
  const { agentHandoff } = await import("../src/cli/domain-knowledge.mjs");
  const record = { role: "implementation", selector: "declaration", hits: [{ file: "service.ts" }] };
  const rule = { id: "R", state: "unchanged", evidence: [record] };
  const result = agentHandoff({ status: "found", entities: [{ id: "order", rules: [rule] }] });
  assert.deepEqual(result.reads, []);
});

test("drift reports every changed role even when another link disappears", (t) => {
  const { ok, json, write } = setup(t);
  ok(
    "add",
    "reserve",
    "--rule-id",
    "R",
    "--rule",
    "Reserve",
    "--source",
    "docs/policy.md",
    "--implementation",
    "reserveFunds",
    "--tests",
    "verifyReserve",
  );
  ok("review", "reserve", "--reviewer", "Sam");
  write("docs/policy.md", "# New terms");
  write("src/ledger.ts", "function reserveFunds() { return false; }");
  write("tests/ledger.ts", "function moved() {}");
  const rule = json("show", "reserve").entities[0].rules[0];
  assert.equal(rule.state, "missing");
  assert.deepEqual(rule.changes, ["policy", "implementation", "test"]);
  assert.match(ok("gaps"), /implementation changed/);
  assert.match(ok("show", "reserve"), /test missing/);
  assert.deepEqual(json("show", "--agent", "reserve").reads, []);
});

test("review differences remain visible when the policy selector or acceptance changes", (t) => {
  const { ok, json } = setup(t);
  ok(
    "add",
    "hold",
    "--rule-id",
    "R",
    "--rule",
    "Reserve",
    "--source",
    "docs/policy.md",
    "--heading",
    "Payment policy",
  );
  ok("review", "hold", "--reviewer", "Sam");
  ok("add", "hold", "--rule-id", "R", "--acceptance", "Reserve in full", "--heading", "Absent");
  const packet = json("show", "--agent", "hold");
  assert.deepEqual(packet.rules[0].changes, ["rule", "policy"]);
  assert.match(ok("gaps"), /policy missing/);
  assert.deepEqual(packet.reads, []);
});

test("historical impact survives a renamed bare symbol without serving stale reads", (t) => {
  const { ok, write, json } = setup(t);
  ok("add", "reserve", "--rule-id", "R", "--rule", "Reserve", "--implementation", "reserveFunds");
  ok("add", "payout", "--depends-on", "reserve");
  ok("review", "reserve", "--reviewer", "Sam");
  write("src/ledger.ts", "export function renamed() {}");
  const impact = () => json("impact", "src/ledger.ts", "--symbol", "reserveFunds");
  assert.deepEqual(impact().affected, ["payout", "reserve"]);
  assert.equal(impact().historical[0].entity, "reserve");
  assert.match(ok("refs", "src/ledger.ts"), /Previously reviewed/);
  assert.deepEqual(json("impact", "src/ledger.ts", "--symbol", "other").affected, []);
  assert.deepEqual(json("show", "--agent", "reserve").reads, []);
  write("src/new.ts", "export function reserveFunds() {}");
  assert.deepEqual(impact().affected, ["payout", "reserve"]);
  assert.deepEqual(json("impact", "src/new.ts").affected, ["payout", "reserve"]);
  ok("review", "reserve", "--reviewer", "Sam");
  assert.deepEqual(impact().affected, []);
});

test("altered review hits cannot manufacture historical impact", (t) => {
  const { ok, dir, cli } = setup(t);
  ok("add", "reserve", "--rule-id", "R", "--rule", "Reserve", "--implementation", "reserveFunds");
  ok("review", "reserve", "--reviewer", "Sam");
  const file = path.join(dir, ".hyperseek/evidence/reserve.json");
  const record = JSON.parse(fs.readFileSync(file));
  record.rules[0].evidence[0].hits[0].file = "other.ts";
  fs.writeFileSync(file, JSON.stringify(record));
  assert.notEqual(cli("impact", "other.ts").status, 0);
  assert.notEqual(cli("review", "reserve", "--reviewer", "Sam").status, 0);
});

test("a test question surfaces coverage even when a policy rule comes first", (t) => {
  const { ok, json } = setup(t);
  ok(
    "add",
    "hold",
    "--business",
    "hold payment",
    "--rule-id",
    "P",
    "--rule",
    "Policy",
    "--source",
    "docs/policy.md",
  );
  ok("add", "hold", "--rule-id", "T", "--rule", "Coverage", "--tests", "verifyReserve");
  ok("review", "hold", "--reviewer", "Sam");
  const packet = json("show", "--agent", "What tests cover hold payment?");
  assert.equal(packet.reads[0].file, "tests/ledger.ts");
  assert.equal(packet.rules[0].id, "T");
  assert.equal(json("show", "hold").entities[0].rules[0].id, "P");
});

test("TypeScript evidence stops at interface signatures and finds tab-indented methods", (t) => {
  const { write, ok, json } = setup(t);
  write("src/ledger.ts", [
    "interface Actions {",
    "\t\treserveFunds(n: number): boolean;",
    "}",
    "export async function reserveFunds(n: number) { return true; }",
    "const handlers = {",
    "\tasync reserveFunds(n: number) { return reserveFunds(n); }",
    "};",
  ].join("\n"));
  ok("add", "hold", "--rule-id", "R", "--rule", "Reserve", "--implementation", "reserveFunds");
  const ref = json("show", "hold").entities[0].rules[0].evidence[0];
  assert.equal(ref.state, "ambiguous");
  assert.deepEqual(ref.hits.map(hit => hit.line), [4, 6]);
});
