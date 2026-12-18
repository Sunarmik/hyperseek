/** HyperSeek CLI search router tests. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runCli } from "../src/cli/index.mjs";

const bufferIo = () => {
  let stdout = "", stderr = "";
  return {
    io: { log: (...a) => { stdout += a.join(" ") + "\n"; }, error: (...a) => { stderr += a.join(" ") + "\n"; } },
    out: () => stdout,
    err: () => stderr,
  };
};

function setupWorkspace() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-cli-search-"));
  const sub = path.join(dir, "billing");
  fs.mkdirSync(sub, { recursive: true });
  fs.writeFileSync(path.join(sub, "invoice.ts"), "export function processInvoice() { return 100; }", "utf8");
  return dir;
}

test("CLI: search formats output as json and table with category and filter support", async () => {
  const dir = setupWorkspace();
  try {
    await runCli(["index", "--root", dir], bufferIo().io);
    await runCli(["annotate", "billing/invoice.ts", "team", "finance", "--root", dir], bufferIo().io);

    const jsonBuf = bufferIo();
    const res = await runCli(["search", "invoice", "--root", dir, "--json"], jsonBuf.io);
    assert.equal(res.command, "search");
    assert.equal(res.hitCount, 1);
    assert.match(JSON.parse(jsonBuf.out())[0].file, /invoice\.ts$/);

    const tableBuf = bufferIo();
    await runCli(["search", "invoice", "--root", dir, "--table"], tableBuf.io);
    assert.match(tableBuf.out(), /\| File\s+\| Category/);

    const catBuf = bufferIo();
    await runCli(["search", "invoice", "--category", "billing", "--root", dir, "--json"], catBuf.io);
    assert.equal(JSON.parse(catBuf.out()).length, 1);

    const filterBuf = bufferIo();
    await runCli(["search", "invoice", "--filter", "team=finance", "--root", dir, "--json"], filterBuf.io);
    assert.equal(JSON.parse(filterBuf.out()).length, 1);

    const missBuf = bufferIo();
    await runCli(["search", "invoice", "--filter", "team=eng", "--root", dir, "--json"], missBuf.io);
    assert.equal(JSON.parse(missBuf.out()).length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI: search empty query outputs help and rejects invalid options", async () => {
  const dir = setupWorkspace();
  try {
    const helpBuf = bufferIo();
    await runCli(["search", "--root", dir], helpBuf.io);
    assert.match(helpBuf.out(), /⚡ HyperSeek/);

    const prev = process.exitCode;
    process.exitCode = 0;
    try {
      // 1. Invalid category-depth with query
      const errBuf1 = bufferIo();
      const res1 = await runCli(["search", "invoice", "--root", dir, "--category-depth", "0"], errBuf1.io);
      assert.strictEqual(res1, undefined);
      assert.strictEqual(process.exitCode, 1);
      assert.match(errBuf1.err(), /--category-depth must be an integer >= 1/);

      // 2. Invalid category-depth with EMPTY query
      process.exitCode = 0;
      const errBuf2 = bufferIo();
      const res2 = await runCli(["search", "--root", dir, "--category-depth", "0"], errBuf2.io);
      assert.strictEqual(res2, undefined);
      assert.strictEqual(process.exitCode, 1);
      assert.match(errBuf2.err(), /--category-depth must be an integer >= 1/);
      assert.doesNotMatch(errBuf2.out(), /⚡ HyperSeek/);

      // 3. Invalid body-cap with EMPTY query (negative integer)
      process.exitCode = 0;
      const errBuf3 = bufferIo();
      const res3 = await runCli(["search", "--root", dir, "--body-cap", "-1"], errBuf3.io);
      assert.strictEqual(res3, undefined);
      assert.strictEqual(process.exitCode, 1);
      assert.match(errBuf3.err(), /--body-cap must be a non-negative integer/);
      assert.doesNotMatch(errBuf3.out(), /⚡ HyperSeek/);

      // 4. Invalid body-cap with EMPTY query (non-numeric)
      process.exitCode = 0;
      const errBuf4 = bufferIo();
      const res4 = await runCli(["search", "--root", dir, "--body-cap", "nope"], errBuf4.io);
      assert.strictEqual(res4, undefined);
      assert.strictEqual(process.exitCode, 1);
      assert.match(errBuf4.err(), /--body-cap must be a non-negative integer/);
      assert.doesNotMatch(errBuf4.out(), /⚡ HyperSeek/);
    } finally {
      process.exitCode = prev;
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

