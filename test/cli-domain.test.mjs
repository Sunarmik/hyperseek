/** Unit and router tests for modular CLI domain command. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { domainCommand } from "../src/cli/commands/domain.mjs";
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

test("domainCommand: help and unknown subcommand", async () => {
  const helpBuf = bufferIo();
  const resHelp = await domainCommand.run({ positionals: ["help"], flags: {}, io: helpBuf.io });
  assert.equal(resHelp.subcommand, "help");
  assert.match(helpBuf.out(), /HyperSeek Domain Ontology Commands/);

  const errBuf = bufferIo();
  process.exitCode = 0;
  await domainCommand.run({ positionals: ["bogus"], flags: {}, io: errBuf.io });
  assert.equal(process.exitCode, 1);
  assert.match(errBuf.err(), /Unknown domain subcommand: 'bogus'/);
  process.exitCode = 0;
});

test("domainCommand: lifecycle (init, list, add, check, remove)", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-test-domain-"));
  const realTmp = fs.realpathSync(tmpDir);
  try {
    const domainFile = path.join(realTmp, "hyperseek-domain.json");
    const indexFile = path.join(realTmp, "hyperseek.json");
    fs.writeFileSync(indexFile, JSON.stringify({ entries: [] }), "utf8");

    // 1. list when missing
    const missingBuf = bufferIo();
    await domainCommand.run({ positionals: ["list"], flags: { root: realTmp, json: true }, io: missingBuf.io });
    const missingJson = JSON.parse(missingBuf.out());
    assert.equal(missingJson.domain, null);

    // 2. init
    const initBuf = bufferIo();
    await domainCommand.run({ positionals: ["init"], flags: { root: realTmp, preset: "fintech" }, io: initBuf.io });
    assert.match(initBuf.out(), /Initialized domain ontology/);
    assert.ok(fs.existsSync(domainFile));

    // 3. init collision without force
    const colBuf = bufferIo();
    process.exitCode = 0;
    await domainCommand.run({ positionals: ["init"], flags: { root: realTmp }, io: colBuf.io });
    assert.equal(process.exitCode, 1);
    assert.match(colBuf.err(), /File already exists/);
    process.exitCode = 0;

    // 4. list loaded
    const listBuf = bufferIo();
    await domainCommand.run({ positionals: ["list"], flags: { root: realTmp, json: true }, io: listBuf.io });
    const listJson = JSON.parse(listBuf.out());
    assert.equal(listJson.domain, "fintech-payments");
    assert.ok(listJson.entities.chargeback);

    // 5. add validation & success
    const addErrBuf = bufferIo();
    process.exitCode = 0;
    await domainCommand.run({ positionals: ["add"], flags: { root: realTmp }, io: addErrBuf.io });
    assert.equal(process.exitCode, 1);
    process.exitCode = 0;

    const addBuf = bufferIo();
    await domainCommand.run({
      positionals: ["add", "refund_flow"],
      flags: { root: realTmp, anchors: "processRefund,voidTransaction", business: "refund" },
      io: addBuf.io,
    });
    assert.match(addBuf.out(), /Added domain entity 'refund_flow'/);
    const updated = JSON.parse(fs.readFileSync(domainFile, "utf8"));
    assert.ok(updated.entities.refund_flow);

    // 6. check
    const checkBuf = bufferIo();
    await domainCommand.run({ positionals: ["check"], flags: { root: realTmp, json: true }, io: checkBuf.io });
    const checkJson = JSON.parse(checkBuf.out());
    assert.equal(checkJson.valid, true);

    // 7. remove validation & success
    const rmErrBuf = bufferIo();
    process.exitCode = 0;
    await domainCommand.run({ positionals: ["remove"], flags: { root: realTmp }, io: rmErrBuf.io });
    assert.equal(process.exitCode, 1);
    process.exitCode = 0;

    const rmBuf = bufferIo();
    await domainCommand.run({ positionals: ["rm", "refund_flow"], flags: { root: realTmp }, io: rmBuf.io });
    assert.match(rmBuf.out(), /Removed domain entity 'refund_flow'/);
    const finalData = JSON.parse(fs.readFileSync(domainFile, "utf8"));
    assert.equal(finalData.entities.refund_flow, undefined);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("domainCommand: router-level dispatch via runCli", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-test-domain-router-"));
  const realTmp = fs.realpathSync(tmpDir);
  try {
    const buf = bufferIo();
    await runCli(["domain", "init", "--preset", "web", "--root", realTmp], buf.io);
    assert.match(buf.out(), /Initialized domain ontology/);

    const listBuf = bufferIo();
    await runCli(["domain", "list", "--root", realTmp, "--json"], listBuf.io);
    const parsed = JSON.parse(listBuf.out());
    assert.equal(parsed.domain, "modern-web-application");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
