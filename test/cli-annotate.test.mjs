/** Unit and router tests for modular CLI annotate command. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { annotateCommand } from "../src/cli/commands/annotate.mjs";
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

test("annotateCommand: validates required arguments and missing index", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-test-ann-val-"));
  const realTmp = fs.realpathSync(tmpDir);
  try {
    const errBuf1 = bufferIo();
    process.exitCode = 0;
    await annotateCommand.run({ positionals: [], flags: { root: realTmp }, io: errBuf1.io });
    assert.equal(process.exitCode, 1);
    assert.match(errBuf1.err(), /Usage: hseek annotate <file> <field> <value>/);

    const errBuf2 = bufferIo();
    process.exitCode = 0;
    await annotateCommand.run({ positionals: ["file.js", "owner"], flags: { root: realTmp }, io: errBuf2.io });
    assert.equal(process.exitCode, 1);

    const errBuf3 = bufferIo();
    process.exitCode = 0;
    await annotateCommand.run({ positionals: ["file.js", "owner", "team-a"], flags: { root: realTmp }, io: errBuf3.io });
    assert.equal(process.exitCode, 1);
    assert.match(errBuf3.err(), /No index found/);
    process.exitCode = 0;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("annotateCommand: updates custom field in index and router dispatch", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-test-ann-run-"));
  const realTmp = fs.realpathSync(tmpDir);
  try {
    const indexFile = path.join(realTmp, "hyperseek.json");
    fs.writeFileSync(indexFile, JSON.stringify({
      entries: [{ file: "services/auth.ts", custom: {} }],
    }, null, 2), "utf8");

    const buf = bufferIo();
    process.exitCode = 0;
    const res = await annotateCommand.run({
      positionals: ["services/auth.ts", "team", "core", "security"],
      flags: { root: realTmp },
      io: buf.io,
    });
    assert.equal(process.exitCode, 0);
    assert.equal(res.field, "team");
    assert.equal(res.value, "core security");
    assert.match(buf.out(), /Annotated services\/auth\.ts: team = core security/);

    const updated = JSON.parse(fs.readFileSync(indexFile, "utf8"));
    assert.equal(updated.entries[0].custom.team, "core security");

    // Router-level dispatch via runCli
    const routerBuf = bufferIo();
    await runCli(["annotate", "services/auth.ts", "tier", "p1", "--root", realTmp], routerBuf.io);
    assert.match(routerBuf.out(), /Annotated services\/auth\.ts: tier = p1/);
    const afterRouter = JSON.parse(fs.readFileSync(indexFile, "utf8"));
    assert.equal(afterRouter.entries[0].custom.tier, "p1");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
