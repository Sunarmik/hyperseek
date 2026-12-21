// Run on scanner snapshots. All writes, including drift simulations, go to fresh copies.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { cases } from "./agent-cases.mjs";

const cli = fileURLToPath(new URL("../../bin/hyperseek.mjs", import.meta.url));
for (const [i, [repo, term, symbol, file]] of cases.entries()) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-domain-replay-"));
  try {
    // Copy just the file under test. Check other-file ambiguity separately on full snapshots.
    const target = path.join(root, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(process.argv[2], repo, file), target);
    const args = (...cmd) => [cli, "domain", ...cmd, "--json", "--root", root];
    const run = (...cmd) => JSON.parse(execFileSync(process.execPath, args(...cmd), { encoding: "utf8" }));
    const id = "concept_" + i;
    const ref = file.endsWith(".md")
      ? ["--source", file, "--heading", i === 3 ? "Set up email on self-hosted Metabases" : symbol]
      : ["--implementation", file + "#" + symbol];
    run(
      "add",
      id,
      "--business",
      term,
      "--rule-id",
      "location",
      "--rule",
      "Inspect source for " + term,
      ...ref,
    );
    const show = () => run("show", term).entities[0].rules[0];
    const initial = show();
    // Follow-up, authored after inspecting the first run. Keep the original result.
    // Rocket.Chat also declares a delegating method with the same name.
    if (i === 6) {
      assert.equal(initial.state, "ambiguous");
      assert.deepEqual(initial.evidence[0].hits.map(h => h.line), [47, 201]);
      assert.notEqual(spawnSync(process.execPath, args("review", id, "--reviewer", "Replay fixture")).status, 0);
    }
    const line = { 0: 41, 2: 8, 4: 41, 6: 47 }[i];
    if (line) run("add", id, "--rule-id", "location", "--implementation", file + "#" + symbol + "@" + line);
    const rule = show();
    assert.equal(rule.state, "unreviewed");
    assert.equal(run("refs", file).entities[0].id, id);
    const review = spawnSync(process.execPath, args("review", id, "--reviewer", "Replay fixture"));
    assert.equal(review.status, 0);
    assert.equal(show().state, "unchanged");
    fs.appendFileSync(target, "\n");
    assert.equal(show().state, "changed");
    fs.renameSync(target, target + ".removed");
    assert.equal(show().state, "missing");
    const impact = run("impact", file);
    assert.deepEqual(impact.affected, [id]);
    assert.equal(impact.historical[0].entity, id);
    const packet = JSON.parse(execFileSync(process.execPath, [cli, "domain", "show", "--agent", term, "--root", root]));
    assert.deepEqual(packet.reads, []);
    console.log(
      JSON.stringify({
        repo,
        term,
        file,
        initial: initial.state,
        state: rule.state,
        lines: rule.evidence[0].hits.map((h) => h.line),
        review: review.status === 0,
      }),
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}
