/**
 * Tests for scripts/ci/static.mjs: the blocking static check (syntax, pure ESM, offline, zero-dep).
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import { checkProductSource, checkSyntax, checkPackageJson, extractImports, runStatic } from "../scripts/ci/static.mjs";

test("STATIC-01 allows node:* builtins and relative imports", () => {
  const src = `import fs from "node:fs";\nimport { a } from "./a.mjs";\nexport { b } from "../b.mjs";\nconst t = await import("./t.mjs");\n`;
  assert.deepEqual(checkProductSource("src/sub/x.mjs", src), []); // ../b.mjs resolves to src/b.mjs
});

test("STATIC-02 rejects bare package imports (zero-dependency)", () => {
  const errs = checkProductSource("src/x.mjs", `import chalk from "chalk";\n`);
  assert.equal(errs.length, 1);
  assert.match(errs[0], /"chalk"/);
});

test("STATIC-03 rejects remote URL and dynamic bare imports", () => {
  assert.equal(checkProductSource("src/x.mjs", `import x from "https://cdn.example.com/x.mjs";\n`).length, 1);
  assert.equal(checkProductSource("src/x.mjs", `const m = await import("lodash");\n`).length, 1);
});

test("STATIC-04 rejects network builtins and network globals (offline)", () => {
  assert.match(checkProductSource("src/x.mjs", `import https from "node:https";\n`)[0], /network builtins/);
  assert.match(checkProductSource("src/x.mjs", `const r = await fetch(url);\n`)[0], /network API/);
  assert.match(checkProductSource("src/x.mjs", `const ws = new WebSocket(u);\n`)[0], /network API/);
});

test("STATIC-05 rejects CommonJS (pure ESM)", () => {
  assert.match(checkProductSource("src/x.mjs", `const fs = require("fs");\n`)[0], /CommonJS/);
  assert.match(checkProductSource("src/x.mjs", `module.exports = {};\n`)[0], /CommonJS/);
});

test("STATIC-06 ignores comments, strings mentioning git fetch, and static-allow lines", () => {
  const src = [
    `// import x from "chalk"; fetch(url)`,
    ` * require("fs") in a JSDoc block`,
    `console.log("run git fetch first");`,
    `const r = fetch(local); // static-allow: test double`,
  ].join("\n");
  assert.deepEqual(checkProductSource("src/x.mjs", src), []);
  assert.deepEqual(extractImports(`// import y from "y"\n`), []);
});

test("STATIC-06b string data containing the word from is not an import; multi-line imports are", () => {
  // Regression: src/tokenizer.mjs stopword list `export const S = new Set(["for", "from", "further"])`
  assert.deepEqual(extractImports(`export const S = new Set([\n  "for", "from", "further",\n]);\n`), []);
  assert.deepEqual(extractImports(`import {\n  a,\n  b,\n} from "./ab.mjs";\n`), ["./ab.mjs"]);
});

test("STATIC-06c product code may not import tooling outside src/ and bin/", () => {
  assert.deepEqual(checkProductSource("bin/hyperseek.mjs", `import { runCli } from "../src/cli.mjs";\n`), []);
  assert.match(checkProductSource("src/x.mjs", `import { a } from "../scripts/ci/static.mjs";\n`)[0], /may only import from src\/ or bin\//);
  assert.match(checkProductSource("src/x.mjs", `import { a } from "../.agents/x.mjs";\n`)[0], /may only import/);
});

test("STATIC-07 checkSyntax accepts valid ESM (with shebang) and reports errors", () => {
  assert.equal(checkSyntax(`#!/usr/bin/env node\nexport const a = 1;\n`), null);
  assert.ok(checkSyntax(`export const a = ;\n`));
});

test("STATIC-08 checkPackageJson rejects runtime dependencies only", () => {
  assert.deepEqual(checkPackageJson(JSON.stringify({ name: "x", devDependencies: { a: "1" } })), []);
  assert.equal(checkPackageJson(JSON.stringify({ dependencies: { a: "1" } })).length, 1);
  assert.deepEqual(checkPackageJson(JSON.stringify({ files: ["bin", "src", "README.md", "LICENSE"] })), []);
  assert.match(checkPackageJson(JSON.stringify({ files: ["bin", "src", "scripts"] }))[0], /ships scripts/);
});

test("STATIC-09 --staged checks staged content, not the working tree", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-static-"));
  const git = (...a) => execFileSync("git", a, { cwd: dir, stdio: "ignore" });
  try {
    git("init", "-q");
    fs.mkdirSync(path.join(dir, "src"));
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "t" }));
    fs.writeFileSync(path.join(dir, "src/a.mjs"), `import x from "chalk";\n`);
    git("add", ".");
    fs.writeFileSync(path.join(dir, "src/a.mjs"), `export const ok = 1;\n`); // unstaged fix must not hide the staged violation
    const { files, errors } = runStatic({ cwd: dir, staged: true });
    assert.equal(files, 1);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /"chalk"/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("STATIC-10 the repository itself passes", () => {
  const { errors } = runStatic();
  assert.deepEqual(errors, []);
});

test("STATIC-11 working-tree mode checks untracked files and skips deleted ones", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-static-wt-"));
  const git = (...a) => execFileSync("git", a, { cwd: dir, stdio: "ignore" });
  try {
    git("init", "-q");
    fs.mkdirSync(path.join(dir, "src"));
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "t" }));
    fs.writeFileSync(path.join(dir, "src/gone.mjs"), "export const g = 1;\n");
    git("add", ".");
    fs.rmSync(path.join(dir, "src/gone.mjs")); // tracked but deleted: must not crash
    fs.writeFileSync(path.join(dir, "src/new.mjs"), `import https from "node:https";\n`); // untracked
    const { files, errors } = runStatic({ cwd: dir });
    assert.equal(files, 1);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /src\/new\.mjs imports "node:https"/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
