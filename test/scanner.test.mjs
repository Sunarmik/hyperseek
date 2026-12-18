import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { scanWorkspace, DEFAULT_EXCLUDE_DIRS, DEFAULT_EXTENSIONS } from "../src/scanner.mjs";
import { createTempWorkspace, writeFixtureFile } from "./test-helpers.mjs";

test("Scanner: scans standard extensions and respects default ignore dirs", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-scan-");
  try {
    writeFixtureFile(dir, "src/index.ts", "console.log(1);");
    writeFixtureFile(dir, "docs/readme.md", "# Readme");
    writeFixtureFile(dir, "config/settings.json", "{}");
    
    // Ignored directories
    writeFixtureFile(dir, "node_modules/pkg/index.js", "ignored");
    writeFixtureFile(dir, ".git/HEAD", "ref: refs/heads/main");
    writeFixtureFile(dir, "dist/bundle.js", "ignored");
    writeFixtureFile(dir, "coverage/lcov.info", "ignored");

    // Ignored files (lockfiles)
    writeFixtureFile(dir, "package-lock.json", "{}");
    writeFixtureFile(dir, "hyperseek.json", "{}");

    const files = scanWorkspace(dir);
    const relPaths = files.map(f => f.relativePath);
    assert.ok(relPaths.includes("src/index.ts"));
    assert.ok(relPaths.includes("docs/readme.md"));
    assert.ok(relPaths.includes("config/settings.json"));

    // Ensure ignored items are strictly omitted
    assert.ok(!relPaths.some(f => f.startsWith("node_modules")));
    assert.ok(!relPaths.some(f => f.startsWith(".git")));
    assert.ok(!relPaths.some(f => f.startsWith("dist")));
    assert.ok(!relPaths.some(f => f.startsWith("coverage")));
    assert.ok(!relPaths.includes("package-lock.json"));
    assert.ok(!relPaths.includes("hyperseek.json"));
  } finally {
    cleanup();
  }
});

test("Scanner: custom excludeDirs and custom extensions", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-scan-custom-");
  try {
    writeFixtureFile(dir, "src/main.rs", "fn main() {}");
    writeFixtureFile(dir, "custom_vendor/lib.rs", "fn vendor() {}");
    writeFixtureFile(dir, "docs/notes.txt", "notes text");

    const files = scanWorkspace(dir, {
      excludeDirs: ["custom_vendor"],
      extensions: [".rs"],
    });
    const relPaths = files.map(f => f.relativePath);

    assert.ok(relPaths.includes("src/main.rs"));
    assert.ok(!relPaths.some(f => f.includes("custom_vendor")));
    assert.ok(!relPaths.includes("docs/notes.txt"), "txt extension should not be included when extensions is restricted to [.rs]");
  } finally {
    cleanup();
  }
});

test("Scanner: deeply nested directory hierarchy", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-scan-nested-");
  try {
    const deepPath = "a/b/c/d/e/f/g/h/deep.ts";
    writeFixtureFile(dir, deepPath, "export const deep = true;");

    const files = scanWorkspace(dir);
    const relPaths = files.map(f => f.relativePath);
    assert.ok(relPaths.includes(deepPath));
  } finally {
    cleanup();
  }
});

test("Scanner: non-existent root path fail-soft", () => {
  const files = scanWorkspace("/non/existent/path/for/sure");
  assert.deepEqual(files, []);
});

test("Scanner Spec (P-10): empty extension filter produces empty allowed set and indexes 0 files", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-scan-empty-exts-");
  try {
    writeFixtureFile(dir, "src/index.ts", "console.log(1);");
    writeFixtureFile(dir, "a.js", "console.log('a');");

    const files = scanWorkspace(dir, { extensions: [] });
    assert.deepEqual(files, [], "Explicit empty extensions array must scan 0 files");

    const filesSet = scanWorkspace(dir, { extensions: new Set() });
    assert.deepEqual(filesSet, [], "Explicit empty extensions Set must scan 0 files");
  } finally {
    cleanup();
  }
});

test("Scanner: returns files in deterministic code-point order regardless of creation order", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-scan-order-");
  try {
    // Created out of order, with mixed case: code-point order puts "B" before "a".
    for (const rel of ["z/last.md", "a/b.md", "B/upper.md", "a/a.md", "m.md"]) writeFixtureFile(dir, rel, "# x");
    const relPaths = scanWorkspace(dir).map((f) => f.relativePath);
    assert.deepEqual(relPaths, ["B/upper.md", "a/a.md", "a/b.md", "m.md", "z/last.md"]);
  } finally {
    cleanup();
  }
});
