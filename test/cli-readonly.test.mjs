/**
 * Unit tests for migrated read-only CLI commands: docs, agent, cheat, schema, stats.
 */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { docsCommand, agentCommand, cheatCommand, schemaCommand } from "../src/cli/commands/docs.mjs";
import { statsCommand } from "../src/cli/commands/stats.mjs";
import { createTempWorkspace, setupFullTestWorkspace } from "./test-helpers.mjs";

function createBufferIo() {
  let stdout = "";
  let stderr = "";
  return {
    io: {
      log: (...args) => { stdout += args.join(" ") + "\n"; },
      error: (...args) => { stderr += args.join(" ") + "\n"; },
    },
    getStdout: () => stdout,
    getStderr: () => stderr,
  };
}

test("CLI command: docs, agent, cheat, and schema output documentation", async () => {
  const { io: ioDocs, getStdout: getDocsOut } = createBufferIo();
  await docsCommand.run({ positionals: [], io: ioDocs });
  assert.ok(getDocsOut().includes("HyperSeek") || getDocsOut().includes("hseek"));

  const { io: ioAgent, getStdout: getAgentOut } = createBufferIo();
  await agentCommand.run({ io: ioAgent });
  assert.ok(getAgentOut().includes("HyperSeek Agent Integration") || getAgentOut().includes("hseek"));

  const { io: ioCheat, getStdout: getCheatOut } = createBufferIo();
  await cheatCommand.run({ io: ioCheat });
  assert.ok(getCheatOut().includes("Quick Reference") || getCheatOut().includes("Cheatsheet"));

  const { io: ioSchema, getStdout: getSchemaOut } = createBufferIo();
  await schemaCommand.run({ io: ioSchema });
  assert.ok(getSchemaOut().includes("schema") || getSchemaOut().includes("HyperSeekSearchResults"));

  // Topic dispatch in docs
  const { io: ioTopic, getStdout: getTopicOut } = createBufferIo();
  await docsCommand.run({ positionals: ["agent"], io: ioTopic });
  assert.equal(getTopicOut(), getAgentOut());
});

test("CLI command: stats outputs formatted summary and json", async () => {
  const { dir, cleanup } = createTempWorkspace("hseek-stats-test-");
  try {
    setupFullTestWorkspace(dir);

    const { io: ioHuman, getStdout: getHumanOut } = createBufferIo();
    await statsCommand.run({ flags: { root: dir, json: false }, io: ioHuman });
    const humanOut = getHumanOut();
    assert.ok(humanOut.includes("HyperSeek Workspace Statistics"));
    assert.ok(humanOut.includes("Total Files Indexed"));
    assert.ok(humanOut.includes("Distribution by Category:"));

    const { io: ioJson, getStdout: getJsonOut } = createBufferIo();
    await statsCommand.run({ flags: { root: dir, json: true }, io: ioJson });
    const parsed = JSON.parse(getJsonOut().trim());
    assert.ok(typeof parsed.total_files === "number");
    assert.ok(parsed.categories && typeof parsed.categories === "object");
  } finally {
    cleanup();
  }
});
