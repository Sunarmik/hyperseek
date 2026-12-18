/**
 * Unit and integration tests for CLI command registry, argument parser, and I/O abstraction.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { parseArgs } from "../src/cli/args.mjs";
import { createIo } from "../src/cli/io.mjs";
import {
  registerCommand,
  getCommand,
  listCommands,
  clearRegistry,
  initDefaultCommands,
  getPackageVersion,
  runCli,
} from "../src/cli/index.mjs";
import { runCli as runCliFromRoot, version as getRootVersion } from "../src/cli.mjs";

test("CLI args: parseArgs handles flags, types, short names, and positionals", () => {
  const schema = {
    flags: {
      json: { type: "boolean", short: "j" },
      limit: { type: "number", short: "l", default: 10 },
      category: { type: "string", short: "c" },
      table: { type: "boolean", short: "t" },
    },
  };
  const res = parseArgs(["search", "token", "-c", "auth", "--limit=5", "--json"], schema);
  assert.equal(res.flags.category, "auth");
  assert.equal(res.flags.limit, 5);
  assert.equal(res.flags.json, true);
  assert.equal(res.flags.table, false);
  assert.deepEqual(res.positionals, ["search", "token"]);
});

test("CLI args: parseArgs handles double-dash terminator and non-array fail-soft", () => {
  const schema = { flags: { force: { type: "boolean", short: "f" } } };
  const res = parseArgs(["--force", "--", "--not-a-flag", "pos"], schema);
  assert.equal(res.flags.force, true);
  assert.deepEqual(res.positionals, ["--not-a-flag", "pos"]);

  const empty = parseArgs(null, schema);
  assert.deepEqual(empty.positionals, []);
  assert.equal(empty.flags.force, false);
});

test("CLI args: prototype pollution defense ignores forbidden keys", () => {
  const res = parseArgs(["--__proto__=polluted", "--constructor=evil", "--prototype=bad", "clean"]);
  assert.equal(Object.prototype.polluted, undefined);
  assert.equal(res.flags.__proto__, undefined);
  assert.deepEqual(res.positionals, ["clean"]);
});

test("CLI io: createIo handles custom streams and logging", () => {
  let outData = "";
  let errData = "";
  const io = createIo({
    stdout: { isTTY: false, write(s) { outData += s; } },
    stderr: { isTTY: false, write(s) { errData += s; } },
    env: { NO_COLOR: "1" },
  });
  assert.equal(io.color, false);
  io.log("hello", "world");
  io.error("fail message");
  io.write("raw");
  io.writeError("raw-err");
  assert.equal(outData, "hello world\nraw");
  assert.equal(errData, "fail message\nraw-err");
});

test("CLI registry: register, retrieve, list, aliases, and error checking", () => {
  clearRegistry();
  assert.throws(() => registerCommand(null), TypeError);
  assert.throws(() => registerCommand({ name: "invalid" }), TypeError);

  const testCmd = { name: "ping", aliases: ["p"], summary: "Ping", async run() { return { pong: true }; } };
  registerCommand(testCmd);
  assert.equal(getCommand("ping"), testCmd);
  assert.equal(getCommand("p"), testCmd);
  assert.equal(getCommand("unknown"), null);
  assert.equal(listCommands().length, 1);
  clearRegistry();
});

test("CLI index: getPackageVersion lazily reads valid semver", () => {
  const ver = getPackageVersion();
  assert.match(ver, /^\d+\.\d+\.\d+/);
  assert.equal(getRootVersion(), ver);
});

test("CLI index: runCli dispatches registered command with context", async () => {
  clearRegistry();
  try {
    let capturedCtx = null;
    registerCommand({
      name: "echo",
      flags: { upper: { type: "boolean", short: "u" } },
      async run(ctx) { capturedCtx = ctx; return { ok: true }; },
    });
    const io = createIo({ stdout: { write() {} } });
    const res = await runCli(["echo", "hello", "--upper"], io);
    assert.deepEqual(res, { ok: true });
    assert.equal(capturedCtx.flags.upper, true);
    assert.deepEqual(capturedCtx.positionals, ["hello"]);
  } finally {
    initDefaultCommands();
  }
});

test("CLI index: runCli rejects unknown commands with error message and exitCode 1", async () => {
  let errorMsg = "";
  const prevExitCode = process.exitCode;
  process.exitCode = 0;
  const io = createIo({
    stderr: {
      write(chunk) {
        errorMsg += String(chunk);
      },
    },
  });
  try {
    await runCli(["nonexistent-command"], io);
    assert.match(errorMsg, /Unknown command: nonexistent-command/);
    assert.equal(process.exitCode, 1);
  } finally {
    process.exitCode = prevExitCode;
  }
});

test("CLI index: --help takes precedence over --version when both flags are present", async () => {
  let helpPrinted = false;
  let versionPrinted = false;
  const io = createIo({
    stdout: {
      write(chunk) {
        if (/usage:/i.test(chunk)) helpPrinted = true;
        if (chunk.includes("hyperseek v") && !/usage:/i.test(chunk)) versionPrinted = true;
      },
    },
  });
  await runCli(["--version", "--help"], io);
  assert.equal(helpPrinted, true);
  assert.equal(versionPrinted, false);
});

test("CLI root integration: runCli from src/cli.mjs dispatches via registry", async () => {
  let stdoutData = "";
  const orig = console.log;
  console.log = (...args) => { stdoutData += args.join(" ") + "\n"; };
  try {
    await runCliFromRoot(["--version"]);
    assert.match(stdoutData, /hyperseek v\d+\.\d+\.\d+/);
  } finally {
    console.log = orig;
  }
});
