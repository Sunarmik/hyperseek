/**
 * HyperSeek Monorepo Root Discovery & Hierarchy Tests
 * Verifies transparent ancestor index discovery, multi-package symbols/refs resolution,
 * and categorydepth flag aliases.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

import { HyperSeekEngine } from "../src/engine.mjs";
import { runCli, resolveNearestWorkspaceRoot } from "../src/cli.mjs";
import { createTempWorkspace } from "./test-helpers.mjs";

test("resolveNearestWorkspaceRoot: finds nearest enclosing hyperseek.json in ancestor tree", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-monorepo-unit-"));
  try {
    // Setup monorepo structure:
    // tmpDir/
    //   hyperseek.json (monorepo root index)
    //   packages/
    //     core/
    //       src/
    //         index.ts
    //     auth/
    //       hyperseek.json (leaf package index)
    //       src/
    //         token.ts
    const rootIndexPath = path.join(tmpDir, "hyperseek.json");
    fs.writeFileSync(rootIndexPath, JSON.stringify({ version: 1, entries: [] }), "utf8");

    const coreSrc = path.join(tmpDir, "packages", "core", "src");
    fs.mkdirSync(coreSrc, { recursive: true });
    const coreFile = path.join(coreSrc, "index.ts");
    fs.writeFileSync(coreFile, "export const core = 1;", "utf8");

    const authDir = path.join(tmpDir, "packages", "auth");
    const authSrc = path.join(authDir, "src");
    fs.mkdirSync(authSrc, { recursive: true });
    const authFile = path.join(authSrc, "token.ts");
    fs.writeFileSync(authFile, "export const token = 'abc';", "utf8");
    const authIndexPath = path.join(authDir, "hyperseek.json");
    fs.writeFileSync(authIndexPath, JSON.stringify({ version: 1, entries: [] }), "utf8");

    // 1. Target with its own nearest leaf hyperseek.json (packages/auth)
    const authRoot = resolveNearestWorkspaceRoot(authFile, tmpDir);
    assert.equal(authRoot, authDir, "Should resolve to packages/auth containing leaf index");

    // 2. Target without leaf hyperseek.json should walk up to monorepo root
    const coreRoot = resolveNearestWorkspaceRoot(coreFile, tmpDir);
    assert.equal(coreRoot, tmpDir, "Should walk up to monorepo root containing hyperseek.json");

    // 3. Target pointing directly to a directory
    const authDirRoot = resolveNearestWorkspaceRoot(authDir, tmpDir);
    assert.equal(authDirRoot, authDir, "Directory target with hyperseek.json resolves to itself");

    // 4. Non-existent path or directory with no index anywhere falls back to cwd safely
    const outsideTmp = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-no-index-"));
    try {
      const fallback = resolveNearestWorkspaceRoot(path.join(outsideTmp, "file.txt"), tmpDir);
      assert.equal(fallback, tmpDir, "Should fall back safely to cwd");
    } finally {
      fs.rmSync(outsideTmp, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("CLI Monorepo: symbols and refs transparently discover nearest root index", async () => {
  const { dir, cleanup } = createTempWorkspace("hseek-cli-monorepo-");
  try {
    // Monorepo with two packages
    const pkgADir = path.join(dir, "packages", "service-a");
    const pkgASrc = path.join(pkgADir, "src");
    fs.mkdirSync(pkgASrc, { recursive: true });
    const fileA = path.join(pkgASrc, "auth.ts");
    fs.writeFileSync(
      fileA,
      "export class AuthService { generateToken() { return 'token'; } }\n",
      "utf8"
    );

    // Build index in packages/service-a
    const engineA = new HyperSeekEngine({ rootDir: pkgADir });
    engineA.buildIndex();
    engineA.saveIndex();

    assert.ok(fs.existsSync(path.join(pkgADir, "hyperseek.json")));

    // Now, run CLI from parent directory (dir) pointing to packages/service-a/src/auth.ts
    let stdoutData = "";
    const originalLog = console.log;
    console.log = (...args) => {
      stdoutData += args.join(" ") + "\n";
    };

    try {
      // 1. Test symbols resolution from parent folder without --root using target path
      await runCli(["symbols", path.join(dir, "packages", "service-a", "src", "auth.ts"), "--json"]);
      const parsedSymbols = JSON.parse(stdoutData.trim());
      assert.ok(parsedSymbols.file.includes("auth.ts"));
      assert.ok(parsedSymbols.symbols.includes("AuthService"));
    } finally {
      console.log = originalLog;
    }

    // 2. Test refs resolution from parent folder without --root using target path
    stdoutData = "";
    console.log = (...args) => {
      stdoutData += args.join(" ") + "\n";
    };
    try {
      await runCli(["refs", path.join(dir, "packages", "service-a", "src", "auth.ts"), "--json"]);
      const parsedRefs = JSON.parse(stdoutData.trim());
      assert.ok(parsedRefs.file.includes("auth.ts"));
      assert.ok(Array.isArray(parsedRefs.references));
    } finally {
      console.log = originalLog;
    }
  } finally {
    cleanup();
  }
});

test("CLI Monorepo: explain transparently resolves target scope and handles --categorydepth alias", async () => {
  const { dir, cleanup } = createTempWorkspace("hseek-cli-explain-mono-");
  try {
    const pkgDir = path.join(dir, "packages", "core");
    const pkgSrc = path.join(pkgDir, "src");
    fs.mkdirSync(pkgSrc, { recursive: true });

    fs.writeFileSync(
      path.join(pkgDir, "README.md"),
      "# Core Package\nMission: Central kernel services.\n",
      "utf8"
    );
    fs.writeFileSync(
      path.join(pkgSrc, "index.ts"),
      "export function startCore() { return true; }\n",
      "utf8"
    );
    fs.writeFileSync(
      path.join(pkgSrc, "worker.ts"),
      "export function doWork() { return 'done'; }\n",
      "utf8"
    );

    const engine = new HyperSeekEngine({ rootDir: pkgDir });
    engine.buildIndex();
    engine.saveIndex();

    let stdoutData = "";
    const originalLog = console.log;
    console.log = (...args) => {
      stdoutData += args.join(" ") + "\n";
    };

    try {
      // Run explain pointing to packages/core directory with --categorydepth alias
      await runCli(["explain", path.join(dir, "packages", "core"), "--categorydepth", "2", "--json"]);
      const model = JSON.parse(stdoutData.trim());

      assert.equal(model.version, 1);
      assert.ok(model.nodes.length >= 2, "Should explain nodes in packages/core");
      const readmeNode = model.nodes.find((n) => n.file === "README.md");
      assert.ok(readmeNode, "README should be present");
      assert.equal(readmeNode.layer, "L0", "Root README should be auto-promoted to L0");

      const indexNode = model.nodes.find((n) => n.file === "src/index.ts");
      assert.ok(indexNode, "index.ts should be present");
      assert.equal(indexNode.layer, "L1", "Main entrypoint should be promoted to L1");
    } finally {
      console.log = originalLog;
    }
  } finally {
    cleanup();
  }
});
