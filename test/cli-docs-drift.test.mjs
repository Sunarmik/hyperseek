/**
 * HyperSeek CLI Documentation Drift Tests.
 * Ensures the committed website/docs/07-cli-reference.md matches the single-source generator,
 * and that in-terminal docs topics resolve correctly.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  renderCliReference,
  getFullGuide,
  getAgentInstructions,
  getCheatsheet,
  getSchemaDoc,
} from "../src/docs.mjs";
import { generateDoc } from "../scripts/docs/gen-cli-ref.mjs";
import { docsCommand } from "../src/cli/commands/docs.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const TARGET_FILE = path.join(ROOT, "website", "docs", "07-cli-reference.md");

test("Docs: website CLI reference matches single-source generator (no drift)", () => {
  assert.ok(fs.existsSync(TARGET_FILE), "website/docs/07-cli-reference.md must exist");
  const committed = fs.readFileSync(TARGET_FILE, "utf8");
  const generated = generateDoc(committed);
  assert.equal(
    committed,
    generated,
    "Committed CLI reference must match generated CLI reference. Run 'node scripts/docs/gen-cli-ref.mjs' to sync."
  );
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
