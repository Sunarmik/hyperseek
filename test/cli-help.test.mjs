/** HyperSeek CLI help renderer and routing tests. */
import test from "node:test";
import assert from "node:assert/strict";
import { printHelp, HELP_TEXT } from "../src/cli/help.mjs";
import { runCli } from "../src/cli/index.mjs";

const bufferIo = () => {
  let out = "";
  return { io: { log: (...a) => { out += a.join(" ") + "\n"; }, error() {} }, out: () => out };
};

test("CLI help: HELP_TEXT contains standard usage, core commands, and options", () => {
  assert.match(HELP_TEXT, /⚡ HyperSeek/);
  assert.match(HELP_TEXT, /CORE COMMANDS:/);
  assert.match(HELP_TEXT, /AGENT & DOCUMENTATION COMMANDS:/);
  assert.match(HELP_TEXT, /OPTIONS:/);
  assert.match(HELP_TEXT, /EXAMPLES:/);
});

test("CLI help: printHelp streams to custom io logger and runCli routes help", async () => {
  const b1 = bufferIo(), b2 = bufferIo(), b3 = bufferIo();
  printHelp(b1.io);
  await runCli([], b2.io);
  await runCli(["--help"], b3.io);
  assert.match(b1.out(), /⚡ HyperSeek — Ultra-Fast Semantic Search/);
  assert.match(b2.out(), /⚡ HyperSeek — Ultra-Fast Semantic Search/);
  assert.match(b3.out(), /⚡ HyperSeek — Ultra-Fast Semantic Search/);
});
