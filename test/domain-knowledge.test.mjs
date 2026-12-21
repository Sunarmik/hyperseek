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
    return spawnSync(process.execPath, [bin, "domain", ...args, "--root", dir], { encoding: "utf8" });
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
