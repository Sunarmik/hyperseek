/** Tests for modular CLI query commands: resolve-file, symbols, and refs. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  normalizeIndexedPath,
  normalizeTargetPath,
  findExactMatch,
  findSuffixMatch,
  resolveIndexedFile,
  resolveTargetOrReport,
} from "../src/cli/resolve-file.mjs";
import { symbolsCommand } from "../src/cli/commands/symbols.mjs";
import { refsCommand } from "../src/cli/commands/refs.mjs";
import { HyperSeekEngine } from "../src/engine.mjs";

const bufferIo = () => {
  let stdout = "", stderr = "";
  return {
    io: { log: (...a) => { stdout += a.join(" ") + "\n"; }, error: (...a) => { stderr += a.join(" ") + "\n"; } },
    out: () => stdout,
    err: () => stderr,
  };
};

test("normalizeIndexedPath: normalizes backslashes, leading ./, and redundant slashes", () => {
  assert.equal(normalizeIndexedPath("src\\utils\\tool.js"), "src/utils/tool.js");
  assert.equal(normalizeIndexedPath("./src/engine.mjs"), "src/engine.mjs");
  assert.equal(normalizeIndexedPath("/src/engine.mjs"), "src/engine.mjs");
  assert.equal(normalizeIndexedPath("src//deep///file.js"), "src/deep/file.js");
  assert.equal(normalizeIndexedPath("src/dir/"), "src/dir");
  assert.equal(normalizeIndexedPath(""), "");
  assert.equal(normalizeIndexedPath(null), "");
});

test("normalizeTargetPath: validates confinement and handles relative and absolute paths", () => {
  const root = "/workspace/project";
  assert.equal(normalizeTargetPath("src/main.js", root).relativePath, "src/main.js");
  assert.equal(normalizeTargetPath("src\\main.js", root).relativePath, "src/main.js");
  assert.equal(normalizeTargetPath("./src/main.js", root).relativePath, "src/main.js");
  assert.equal(normalizeTargetPath("..cache.js", root).isOutside, false);
  assert.equal(normalizeTargetPath("..cache.js", root).relativePath, "..cache.js");
  assert.equal(normalizeTargetPath("../../etc/passwd", root).isOutside, true);
  assert.equal(normalizeTargetPath("/outside/repo/file.js", root).isOutside, true);
  assert.equal(normalizeTargetPath("", root), null);
  assert.equal(normalizeTargetPath(null, root), null);
});

test("resolveIndexedFile: exact match takes global precedence over suffix matches", () => {
  const entries = [{ file: "pkg/bar.js" }, { file: "bar.js" }];
  const res = resolveIndexedFile(entries, "bar.js", "/workspace");
  assert.equal(res.match?.file, "bar.js");
  assert.equal(res.error, null);
});

test("resolveIndexedFile: path-boundary enforcement prevents sub-string collisions", () => {
  const entries = [{ file: "scripts/run-foobar.js" }, { file: "src/bar.js" }];
  assert.equal(resolveIndexedFile(entries, "bar.js", "/workspace").match?.file, "src/bar.js");
  assert.equal(resolveIndexedFile(entries, "foobar.js", "/workspace").error, "not_found");
  assert.equal(resolveIndexedFile(entries, "run-foobar.js", "/workspace").match?.file, "scripts/run-foobar.js");
  assert.equal(resolveIndexedFile([{ file: "scripts/foobar.js" }], "bar.js", "/workspace").error, "not_found");
});

test("resolveIndexedFile: reports ambiguous matches when multiple suffix candidates exist", () => {
  const entries = [{ file: "packages/a/src/index.js" }, { file: "packages/b/src/index.js" }];
  const res = resolveIndexedFile(entries, "index.js", "/workspace");
  assert.equal(res.error, "ambiguous");
  assert.equal(res.candidates.length, 2);
});

test("resolveIndexedFile: handles case sensitivity correctly", () => {
  const entries = [{ file: "src/Service.ts" }, { file: "src/service.ts" }];
  assert.equal(resolveIndexedFile(entries, "src/Service.ts", "/workspace").match?.file, "src/Service.ts");
  assert.equal(resolveIndexedFile(entries, "src/service.ts", "/workspace").match?.file, "src/service.ts");
  assert.equal(resolveIndexedFile([{ file: "src/Service.ts" }], "src/service.ts", "/workspace").match?.file, "src/Service.ts");
});

test("resolveIndexedFile: rejects paths outside rootDir and handles malformed entries", () => {
  const entries = [{ file: "src/engine.mjs" }, { file: "..cache.js" }, null, {}, { file: 123 }];
  assert.equal(resolveIndexedFile(entries, "../../etc/passwd", "/workspace").error, "outside_workspace");
  assert.equal(resolveIndexedFile(entries, "..cache.js", "/workspace").match?.file, "..cache.js");
  assert.equal(resolveIndexedFile(entries, "src/engine.mjs", "/workspace").match?.file, "src/engine.mjs");
  assert.equal(resolveIndexedFile(null, "src/engine.mjs").error, "invalid_entries");
  assert.equal(resolveIndexedFile(entries, "").error, "invalid_target");
});

test("symbolsCommand and refsCommand: handle outside paths, ambiguous targets, and missing files", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-query-solid-"));
  try {
    fs.mkdirSync(path.join(tmpDir, "pkg-a"), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, "pkg-b"), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, "pkg-a/login.js"), "import './b.js'; export function authA() {}\n");
    fs.writeFileSync(path.join(tmpDir, "pkg-b/login.js"), "export function authB() {}\n");
    const engine = new HyperSeekEngine({ rootDir: tmpDir });
    engine.buildIndex();
    engine.saveIndex();

    const ambSym = bufferIo();
    process.exitCode = 0;
    await symbolsCommand.run({ positionals: ["login.js"], flags: { root: tmpDir }, io: ambSym.io });
    assert.equal(process.exitCode, 1);
    assert.match(ambSym.err(), /Ambiguous target/);

    const outSym = bufferIo();
    process.exitCode = 0;
    await symbolsCommand.run({ positionals: ["../../secret.txt"], flags: { root: tmpDir }, io: outSym.io });
    assert.equal(process.exitCode, 1);
    assert.match(outSym.err(), /outside workspace root/);

    const okSym = bufferIo();
    process.exitCode = 0;
    const resSym = await symbolsCommand.run({ positionals: ["pkg-a/login.js"], flags: { root: tmpDir }, io: okSym.io });
    assert.equal(process.exitCode, 0);
    assert.ok(okSym.out().includes("Symbol & Call Map for: pkg-a/login.js"));

    const ambRef = bufferIo();
    process.exitCode = 0;
    await refsCommand.run({ positionals: ["login.js"], flags: { root: tmpDir }, io: ambRef.io });
    assert.equal(process.exitCode, 1);
    assert.match(ambRef.err(), /Ambiguous target/);

    const okRef = bufferIo();
    process.exitCode = 0;
    const resRef = await refsCommand.run({ positionals: ["pkg-a/login.js"], flags: { root: tmpDir }, io: okRef.io });
    assert.equal(process.exitCode, 0);
    assert.ok(okRef.out().includes("Reference Map for: pkg-a/login.js"));

    // Stale index: file physically exists on disk after index was saved
    fs.writeFileSync(path.join(tmpDir, "pkg-a/newfile.js"), "export function newFunc() {}\n");
    const staleSym = bufferIo();
    process.exitCode = 0;
    await symbolsCommand.run({ positionals: ["pkg-a/newfile.js"], flags: { root: tmpDir }, io: staleSym.io });
    assert.equal(process.exitCode, 1);
    assert.match(
      staleSym.err(),
      /pkg-a\/newfile\.js is not in the index\. The file exists on disk — run `hseek index` to rebuild the index\./
    );

    // Missing file that does not exist on disk
    const missingSym = bufferIo();
    process.exitCode = 0;
    await symbolsCommand.run({ positionals: ["pkg-a/nope.js"], flags: { root: tmpDir }, io: missingSym.io });
    assert.equal(process.exitCode, 1);
    assert.match(missingSym.err(), /File not found in index: pkg-a\/nope\.js/);

    process.exitCode = 0;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("resolveTargetOrReport: separates CLI reporting and exit codes from domain matching", () => {
  const entries = [
    { file: "src/engine.mjs" },
    { file: "pkg-a/index.js" },
    { file: "pkg-b/index.js" },
  ];
  const root = "/workspace";

  // Success case
  process.exitCode = 0;
  const okIo = bufferIo();
  const matched = resolveTargetOrReport(entries, "src/engine.mjs", root, okIo.io);
  assert.equal(matched?.file, "src/engine.mjs");
  assert.equal(process.exitCode, 0);
  assert.equal(okIo.err(), "");

  // Outside workspace
  process.exitCode = 0;
  const outIo = bufferIo();
  const outRes = resolveTargetOrReport(entries, "../../etc/passwd", root, outIo.io);
  assert.equal(outRes, null);
  assert.equal(process.exitCode, 1);
  assert.match(outIo.err(), /Target is outside workspace root/);

  // Ambiguous match
  process.exitCode = 0;
  const ambIo = bufferIo();
  const ambRes = resolveTargetOrReport(entries, "index.js", root, ambIo.io);
  assert.equal(ambRes, null);
  assert.equal(process.exitCode, 1);
  assert.match(ambIo.err(), /Ambiguous target "index.js" matches multiple files/);

  // Not found (does not exist on disk)
  process.exitCode = 0;
  const notFoundIo = bufferIo();
  const notFoundRes = resolveTargetOrReport(entries, "missing.js", root, notFoundIo.io);
  assert.equal(notFoundRes, null);
  assert.equal(process.exitCode, 1);
  assert.match(notFoundIo.err(), /File not found in index: missing.js/);

  // File exists on disk but not in index (stale index guidance)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-resolve-stale-"));
  try {
    const unindexed = path.join(tmpDir, "new-file.mjs");
    fs.writeFileSync(unindexed, "export const x = 1;\n");
    process.exitCode = 0;
    const staleIo = bufferIo();
    const staleRes = resolveTargetOrReport([], "new-file.mjs", tmpDir, staleIo.io);
    assert.equal(staleRes, null);
    assert.equal(process.exitCode, 1);
    assert.match(
      staleIo.err(),
      /new-file\.mjs is not in the index\. The file exists on disk — run `hseek index` to rebuild the index\./
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  process.exitCode = 0;
});
