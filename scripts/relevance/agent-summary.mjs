// Report the frozen metric and a separate, post-run evidence audit.
import fs from "node:fs";
import assert from "node:assert/strict";
import { cases } from "./agent-cases.mjs";

// Lines containing the actual answer. Earlier SMTP examples describe Cloud.
const lines = [57, 17, 20, 68, 92, 187, 56, 20];
for (const file of ["agent", "structured"]) {
  const rows = fs
    .readFileSync(new URL("./results/" + file + ".jsonl", import.meta.url), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(rows.length, 4 * cases.length);
  for (const group of "ABCD") {
    const run = rows.filter((row) => row.group === group);
    assert.deepEqual(
      run.map((r) => r.task),
      cases.map((_, i) => i),
    );
    const sum = (key) => run.reduce((n, r) => n + r[key], 0);
    const supported = run.filter((r) => {
      const target = cases[r.task][3];
      const equivalent = r.task === 7 && /next hour/i.test(r.answer.answer) && r.answer.file === target;
      return (
        (r.correct || equivalent) &&
        r.trace.some(({ action }) => {
          const line = Math.max(1, parseInt(action.line, 10) || 1);
          return action.read === target && line <= lines[r.task] && line + 20 > lines[r.task];
        })
      );
    });
    console.log({
      file,
      group,
      correct: sum("correct"),
      supported: supported.map((r) => r.task),
      unknown: run.filter((r) => r.answer.answer === "unknown").length,
      calls: sum("calls"),
      input: sum("input"),
      output: sum("output"),
      seconds: sum("ms") / 1000,
    });
  }
}
