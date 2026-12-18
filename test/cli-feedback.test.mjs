/** Unit and router tests for modular CLI feedback command. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { feedbackCommand } from "../src/cli/commands/feedback.mjs";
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

test("feedbackCommand: validates file argument", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-test-fb-val-"));
  const realTmp = fs.realpathSync(tmpDir);
  try {
    const errBuf = bufferIo();
    process.exitCode = 0;
    await feedbackCommand.run({ positionals: [], flags: { root: realTmp }, io: errBuf.io });
    assert.equal(process.exitCode, 1);
    assert.match(errBuf.err(), /Usage: hseek feedback <file>/);
    process.exitCode = 0;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("feedbackCommand: records signals and notes, with router dispatch", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-test-fb-run-"));
  const realTmp = fs.realpathSync(tmpDir);
  try {
    const indexFile = path.join(realTmp, "hyperseek.json");
    fs.writeFileSync(indexFile, JSON.stringify({
      entries: [{ file: "payment/checkout.ts", custom: {} }],
    }, null, 2), "utf8");

    const fbFile = path.join(realTmp, "hyperseek-feedback.json");

    // 1. Note + implied positive signal
    const buf1 = bufferIo();
    process.exitCode = 0;
    await feedbackCommand.run({
      positionals: ["payment/checkout.ts", "Primary checkout entrypoint"],
      flags: { root: realTmp, query: "checkout flow" },
      io: buf1.io,
    });
    assert.equal(process.exitCode, 0);
    assert.match(buf1.out(), /Note recorded for payment\/checkout\.ts/);
    assert.match(buf1.out(), /👍 Positive signal recorded/);

    const fbData = JSON.parse(fs.readFileSync(fbFile, "utf8"));
    assert.equal(fbData.length, 1);
    assert.equal(fbData[0].signal, "positive");
    assert.ok(fbData[0].query_tokens.includes("checkout"));

    const indexData = JSON.parse(fs.readFileSync(indexFile, "utf8"));
    assert.equal(indexData.entries[0].custom.agent_notes, "Primary checkout entrypoint");

    // 2. Negative signal via flag
    const buf2 = bufferIo();
    await feedbackCommand.run({
      positionals: ["payment/checkout.ts"],
      flags: { root: realTmp, negative: true, query: "login auth" },
      io: buf2.io,
    });
    assert.match(buf2.out(), /👎 Negative signal recorded/);
    const fbData2 = JSON.parse(fs.readFileSync(fbFile, "utf8"));
    assert.equal(fbData2.length, 2);
    assert.equal(fbData2[1].signal, "negative");

    // 3. Router-level dispatch via runCli
    const routerBuf = bufferIo();
    await runCli([
      "feedback",
      "payment/checkout.ts",
      "Second note",
      "--positive",
      "--root",
      realTmp,
    ], routerBuf.io);
    assert.match(routerBuf.out(), /Note recorded for payment\/checkout\.ts/);
    assert.match(routerBuf.out(), /👍 Positive signal recorded/);

    const indexDataAfter = JSON.parse(fs.readFileSync(indexFile, "utf8"));
    assert.equal(indexDataAfter.entries[0].custom.agent_notes, "Primary checkout entrypoint\nSecond note");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
