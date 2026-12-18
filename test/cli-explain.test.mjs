/** Unit and router tests for modular CLI explain command. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { explainCommand } from "../src/cli/commands/explain.mjs";
import { runCli } from "../src/cli/index.mjs";

const bufferIo = () => {
  let stdout = "", stderr = "";
  return {
    io: {
      log: (...a) => { stdout += a.join(" ") + "\n"; },
      error: (...a) => { stderr += a.join(" ") + "\n"; },
    },
    out: () => stdout,
    err: () => stderr,
  };
};

test("explainCommand: validates numeric category-depth range", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-test-exp-val-"));
  const realTmp = fs.realpathSync(tmpDir);
  try {
    const errBuf = bufferIo();
    process.exitCode = 0;
    await explainCommand.run({
      positionals: [],
      flags: { root: realTmp, "category-depth": "0" },
      io: errBuf.io,
    });
    assert.equal(process.exitCode, 1);
    assert.match(errBuf.err(), /--category-depth must be an integer >= 1/);
    process.exitCode = 0;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("explainCommand: outputs json, terminal tree, studio html, and router dispatch", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-test-exp-run-"));
  const realTmp = fs.realpathSync(tmpDir);
  try {
    fs.mkdirSync(path.join(realTmp, "src"), { recursive: true });
    fs.writeFileSync(path.join(realTmp, "src", "index.ts"), "export function main() {}\n", "utf8");

    // 1. JSON output
    const jsonBuf = bufferIo();
    process.exitCode = 0;
    const resJson = await explainCommand.run({
      positionals: ["src"],
      flags: { root: realTmp, json: true },
      io: jsonBuf.io,
    });
    assert.equal(process.exitCode, 0);
    assert.equal(resJson.command, "explain");
    const parsed = JSON.parse(jsonBuf.out());
    assert.ok(Array.isArray(parsed.nodes));
    assert.ok(Array.isArray(parsed.layers));

    // 2. Terminal tree output
    const treeBuf = bufferIo();
    await explainCommand.run({
      positionals: [],
      flags: { root: realTmp },
      io: treeBuf.io,
    });
    assert.match(treeBuf.out(), /HyperSeek Architecture & Ontology/);

    // 3. Studio HTML out
    const outHtml = path.join(realTmp, "workbench.html");
    const outBuf = bufferIo();
    await explainCommand.run({
      positionals: [],
      flags: { root: realTmp, out: outHtml },
      io: outBuf.io,
    });
    assert.ok(fs.existsSync(outHtml));
    assert.match(outBuf.out(), /Studio Workbench generated at/);

    // 4. Router-level dispatch via runCli
    const routerBuf = bufferIo();
    await runCli(["explain", "--json", "--root", realTmp], routerBuf.io);
    const routerParsed = JSON.parse(routerBuf.out());
    assert.ok(Array.isArray(routerParsed.nodes));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
