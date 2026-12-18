/**
 * HyperSeek CLI Documentation Drift Tests.
 * Ensures the CLI reference generator is stable and in-terminal docs topics resolve correctly.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { generateDoc } from "../scripts/docs/gen-cli-ref.mjs";
import { docsCommand } from "../src/cli/commands/docs.mjs";
import {
  getAgentInstructions,
  getCheatsheet,
  getFullGuide,
  getSchemaDoc,
  renderCliReference,
} from "../src/docs.mjs";

test("Docs: CLI reference generator preserves its preamble and is stable", () => {
  const preamble = "# CLI Reference\n\n";
  const generated = generateDoc(
    `${preamble}## Commands & Usage Syntax\nOutdated commands\n`,
  );
  assert.ok(generated.startsWith(preamble));
  assert.match(generated, /### `hseek search <query>`/);
  assert.equal(generateDoc(generated), generated);
});

test("Docs: in-terminal docsCommand renders cli reference by default", async () => {
  const logged = [];
  const io = { log: (msg) => logged.push(msg), error: () => {} };
  await docsCommand.run({ positionals: [], io });
  assert.equal(logged.length, 1);
  assert.equal(logged[0], renderCliReference());
});

test("Docs: in-terminal docsCommand renders specific topics", async () => {
  const logged = [];
  const io = { log: (msg) => logged.push(msg), error: () => {} };

  await docsCommand.run({ positionals: ["guide"], io });
  assert.equal(logged[0], getFullGuide());
  assert.doesNotMatch(logged[0], /website\/docs\//);

  logged.length = 0;
  await docsCommand.run({ positionals: ["agent"], io });
  assert.equal(logged[0], getAgentInstructions());

  logged.length = 0;
  await docsCommand.run({ positionals: ["cheat"], io });
  assert.equal(logged[0], getCheatsheet());

  logged.length = 0;
  await docsCommand.run({ positionals: ["schema"], io });
  assert.equal(logged[0], getSchemaDoc());
});
