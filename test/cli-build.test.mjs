/** Tests for modular CLI build commands: index, update. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { HyperSeekEngine } from "../src/engine.mjs";
import { buildAndSaveIndex, extractEngineOptions, getEngine } from "../src/cli/engine.mjs";
import { indexCommand, updateCommand } from "../src/cli/commands/index.mjs";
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

test("CLI engine: extractEngineOptions parses flags safely and validates ranges", () => {
  process.exitCode = 0;
  assert.deepEqual(extractEngineOptions({}), {});
  assert.deepEqual(extractEngineOptions({ "category-depth": 2, "body-cap": 5000 }), {
    categoryDepth: 2,
    bodyCap: 5000,
  });
  assert.deepEqual(extractEngineOptions({ "category-depth": "3", "body-cap": "0" }), {
    categoryDepth: 3,
    bodyCap: 0,
  });

  const buf1 = bufferIo();
  process.exitCode = 0;
  assert.equal(extractEngineOptions({ "body-cap": "nope" }, buf1.io), null);
  assert.equal(process.exitCode, 1);
  assert.match(buf1.err(), /❌ --body-cap must be a non-negative integer \(got: nope\)/);

  const buf2 = bufferIo();
  process.exitCode = 0;
  assert.equal(extractEngineOptions({ "category-depth": -1 }, buf2.io), null);
  assert.equal(process.exitCode, 1);
  assert.match(buf2.err(), /❌ --category-depth must be an integer >= 1 \(got: -1\)/);

  const buf3 = bufferIo();
  process.exitCode = 0;
  assert.equal(extractEngineOptions({ categorydepth: 0 }, buf3.io), null);
  assert.equal(process.exitCode, 1);
  assert.match(buf3.err(), /❌ --categorydepth must be an integer >= 1 \(got: 0\)/);

  process.exitCode = 0;
});

test("CLI engine: buildAndSaveIndex indexes, saves, and logs timing", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-build-save-"));
  try {
    fs.writeFileSync(path.join(tmpDir, "sample.js"), "export const x = 1;\n");
    const engine = new HyperSeekEngine({ rootDir: tmpDir });
    const buf = bufferIo();
    const res = buildAndSaveIndex(engine, buf.io, { update: false });
    assert.equal(res.entries.length, 1);
    assert.ok(fs.existsSync(res.savePath));
    assert.match(buf.out(), /Indexed 1 files in/);
    assert.match(buf.out(), /Index saved to:/);

    const updateBuf = bufferIo();
    const updateRes = buildAndSaveIndex(engine, updateBuf.io, { update: true });
    assert.equal(updateRes.entries.length, 1);
    assert.match(updateBuf.out(), /Updated 1 files in/);
    assert.match(updateBuf.out(), /Index updated at:/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("indexCommand and updateCommand: build and update index via CLI", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-cmd-index-"));
  try {
    fs.writeFileSync(path.join(tmpDir, "file1.js"), "console.log(1);\n");
    const indexIo = bufferIo();
    const resIdx = await indexCommand.run({
      positionals: [tmpDir],
      flags: {},
      io: indexIo.io,
    });
    assert.equal(resIdx.command, "index");
    assert.equal(resIdx.hitCount, 1);
    assert.match(indexIo.out(), /Scanning workspace:/);
    assert.match(indexIo.out(), /Indexed 1 files in/);

    const updateIo = bufferIo();
    const resUp = await updateCommand.run({
      positionals: [tmpDir],
      flags: {},
      io: updateIo.io,
    });
    assert.equal(resUp.command, "update");
    assert.equal(resUp.hitCount, 1);
    assert.match(updateIo.out(), /Rebuilding HyperSeek index in:/);
    assert.match(updateIo.out(), /Updated 1 files in/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("indexCommand: router-level regression for invalid numeric options", async () => {
  const buf1 = bufferIo();
  process.exitCode = 0;
  await runCli(["index", "--body-cap", "nope"], buf1.io);
  assert.equal(process.exitCode, 1);
  assert.match(buf1.err(), /❌ --body-cap must be a non-negative integer \(got: nope\)/);

  const buf2 = bufferIo();
  process.exitCode = 0;
  await runCli(["index", "--category-depth", "-1"], buf2.io);
  assert.equal(process.exitCode, 1);
  assert.match(buf2.err(), /❌ --category-depth must be an integer >= 1 \(got: -1\)/);

  const buf3 = bufferIo();
  process.exitCode = 0;
  await runCli(["update", "--body-cap", "-5"], buf3.io);
  assert.equal(process.exitCode, 1);
  assert.match(buf3.err(), /❌ --body-cap must be a non-negative integer \(got: -5\)/);

  process.exitCode = 0;
});

test("indexCommand: positional target directory resolves relative to cwd matching legacy semantics", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-target-res-"));
  const realTmp = fs.realpathSync(tmpDir);
  const subDir = path.join(realTmp, "sub");
  fs.mkdirSync(subDir, { recursive: true });
  fs.writeFileSync(path.join(subDir, "foo.js"), "const f = 1;");

  const origCwd = process.cwd();
  try {
    process.chdir(realTmp);
    const buf = bufferIo();
    const res = await indexCommand.run({
      positionals: ["sub"],
      flags: { root: "/some/other/path" },
      io: buf.io,
    });
    assert.equal(res.target, path.resolve(realTmp, "sub"));
  } finally {
    process.chdir(origCwd);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("getEngine: does not validate or leak exitCode for unrelated flags", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-test-getengine-"));
  const realTmp = fs.realpathSync(tmpDir);
  try {
    process.exitCode = 0;
    const { engine } = getEngine({ "body-cap": "nope", root: realTmp });
    assert.ok(engine);
    assert.equal(process.exitCode, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("statsCommand: unaffected by unaccepted index flags, exits 0", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-test-stats-"));
  const realTmp = fs.realpathSync(tmpDir);
  try {
    process.exitCode = 0;
    const buf = bufferIo();
    await runCli(["stats", "--body-cap", "nope", "--root", realTmp], buf.io);
    assert.equal(process.exitCode, 0);
    assert.match(buf.out(), /HyperSeek Workspace Statistics/);
    assert.equal(buf.err(), "");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
