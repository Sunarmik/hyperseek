/**
 * HyperSeek CLI golden-output tests.
 * Runs every user-facing command against a temp copy of test/fixtures/generic-workspace and compares
 * exit code + stdout + stderr byte-for-byte with test/golden/<case>.txt. This is the behavior freeze
 * for CLI refactors: a refactor must not change any golden; an intended change updates them deliberately.
 *
 *   UPDATE_GOLDEN=1 node --test test/cli-golden.test.mjs   # regenerate after an intended change
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.join(HERE, "..", "bin", "hyperseek.mjs");
const FIXTURE = path.join(HERE, "fixtures", "generic-workspace");
const GOLDEN_DIR = path.join(HERE, "golden");
const UPDATE = process.env.UPDATE_GOLDEN === "1";
const VERSION = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
// Noon UTC keeps the rendered "Updated:" date identical in every timezone.
const FIXED_MTIME = new Date("2026-01-01T12:00:00Z");

/** Ordered: `index` runs first so later commands read a saved index, as a user would. */
const CASES = [
  ["version", ["--version"]],
  ["help", []],
  ["index", ["index"]],
  ["stats", ["stats"]],
  ["search", ["search", "payment"]],
  ["search-json", ["search", "payment", "--json"]],
  ["search-table", ["search", "payment", "--table"]],
  ["search-category-limit", ["search", "token", "-c", "auth", "--limit", "1"]],
  ["search-empty", ["search"]],
  ["symbols", ["symbols", "auth/login.js"]],
  ["symbols-json", ["symbols", "auth/login.js", "--json"]],
  ["symbols-missing", ["symbols", "nope.js"]],
  ["refs", ["refs", "billing/invoice.js"]],
  ["refs-json", ["refs", "billing/invoice.js", "--json"]],
  ["refs-missing", ["refs", "nope.js"]],
  ["refs-no-arg", ["refs"]],
  ["symbols-no-arg", ["symbols"]],
  ["manifest", ["manifest"]],
  ["manifest-json", ["manifest", "--json"]],
  ["explain", ["explain"]],
  ["explain-json", ["explain", "--json"]],
  ["schema", ["schema"]],
  ["cheat", ["cheat"]],
  ["docs", ["docs"]],
  ["agent", ["agent"]],
];

/** Copies the fixture (no fs.cpSync: experimental on Node 18/20) and pins every mtime. */
function copyFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-golden-"));
  const copy = (from, to) => {
    for (const e of fs.readdirSync(from, { withFileTypes: true })) {
      const src = path.join(from, e.name);
      const dst = path.join(to, e.name);
      if (e.isDirectory()) {
        fs.mkdirSync(dst);
        copy(src, dst);
      } else {
        fs.copyFileSync(src, dst);
      }
      fs.utimesSync(dst, FIXED_MTIME, FIXED_MTIME);
    }
  };
  copy(FIXTURE, dir);
  return dir;
}

/** Replace machine- and run-specific values; everything else must match exactly. */
function normalize(text, root) {
  return text
    .split(fs.realpathSync(root)).join("<ROOT>")
    .split(root).join("<ROOT>")
    .split(`v${VERSION}`).join("v<VERSION>")
    .split(`"${VERSION}"`).join(`"<VERSION>"`)
    .replace(/\d+(?:\.\d+)?ms\b/g, "<N>ms");
}

function render(args, r, root) {
  return [
    `$ hseek ${args.join(" ")}`,
    `[exit ${r.status}]`,
    "--- stdout",
    normalize(r.stdout, root),
    "--- stderr",
    normalize(r.stderr, root),
  ].join("\n");
}

const root = copyFixture();
const env = { ...process.env, TZ: "UTC" };
delete env.HSEEK_TRACE;
delete env.HSEEK_EVENT_LOG;
delete env.FORCE_COLOR;
delete env.NO_COLOR;

test.after(() => fs.rmSync(root, { recursive: true, force: true }));

for (const [name, args] of CASES) {
  test(`CLI golden: ${name} (hseek ${args.join(" ")})`, () => {
    const r = spawnSync(process.execPath, [BIN, ...args], { cwd: root, env, encoding: "utf8" });
    const actual = render(args, r, root);
    const file = path.join(GOLDEN_DIR, `${name}.txt`);
    if (UPDATE) {
      fs.mkdirSync(GOLDEN_DIR, { recursive: true });
      fs.writeFileSync(file, actual, "utf8");
      return;
    }
    assert.ok(fs.existsSync(file), `missing golden ${path.relative(process.cwd(), file)}: run UPDATE_GOLDEN=1 node --test test/cli-golden.test.mjs`);
    assert.equal(actual, fs.readFileSync(file, "utf8"), `output of 'hseek ${args.join(" ")}' changed (golden: test/golden/${name}.txt)`);
  });
}
