/** Unit and integration tests for modular CLI manifest command. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { computeManifestOnTheFly, manifestCommand } from "../src/cli/commands/manifest.mjs";
import { runCli } from "../src/cli/index.mjs";

const bufferIo = () => {
  let stdout = "", stderr = "";
  return {
    io: {
      log: (...a) => { stdout += a.join(" ") + "\n"; },
      error: (...a) => { stderr += a.join(" ") + "\n"; },
    },
    out: () => stdout,
    err: () => stderr,
  };
};

test("computeManifestOnTheFly: aggregates categories and detects test/docs flags", () => {
  const fakeEngine = {
    entries: [
      {
        file: "packages/core/src/index.js",
        category: "core",
        summary: "Core library",
      },
      {
        file: "packages/core/test/index.test.js",
        category: "core",
      },
      {
        file: "packages/docs/guide.md",
        category: "docs",
        summary: "Guide docs",
      },
      {
        file: "packages/core/package.json",
        name: "@scope/core",
        category: "core",
        summary: "Core package",
      },
    ],
  };

  const manifest = computeManifestOnTheFly(fakeEngine);
  assert.equal(manifest.repos.length, 2);

  const core = manifest.repos.find((r) => r.name === "core");
  assert.ok(core);
  assert.equal(core.file_count, 3);
  assert.equal(core.has_tests, true);
  assert.deepEqual(core.workspace_packages, ["@scope/core"]);

  const docs = manifest.repos.find((r) => r.name === "docs");
  assert.ok(docs);
  assert.equal(docs.has_docs, true);
});

test("manifestCommand: outputs json or formatted table", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-test-manifest-"));
  const realTmp = fs.realpathSync(tmpDir);
  try {
    fs.mkdirSync(path.join(realTmp, "auth"), { recursive: true });
    fs.writeFileSync(path.join(realTmp, "auth", "login.js"), "export const login = 1;\n");

    const jsonBuf = bufferIo();
    const resJson = await manifestCommand.run({
      positionals: [],
      flags: { root: realTmp, json: true },
      io: jsonBuf.io,
    });
    assert.equal(resJson.command, "manifest");
    const parsed = JSON.parse(jsonBuf.out());
    assert.ok(Array.isArray(parsed.repos));

    const tableBuf = bufferIo();
    await manifestCommand.run({
      positionals: [],
      flags: { root: realTmp },
      io: tableBuf.io,
    });
    assert.match(tableBuf.out(), /📦 Workspace Manifest/);
    assert.match(tableBuf.out(), /Repo/);

    const singleBuf = bufferIo();
    await manifestCommand.run({
      positionals: ["auth"],
      flags: { root: realTmp },
      io: singleBuf.io,
    });
    assert.match(singleBuf.out(), /📦 Repo: auth/);

    const missingBuf = bufferIo();
    await manifestCommand.run({
      positionals: ["nonexistent"],
      flags: { root: realTmp },
      io: missingBuf.io,
    });
    assert.match(missingBuf.out(), /❌ Repo not found in manifest: nonexistent/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("manifestCommand: router-level dispatch via runCli", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-test-manifest-router-"));
  const realTmp = fs.realpathSync(tmpDir);
  try {
    const buf = bufferIo();
    await runCli(["manifest", "--root", realTmp, "--json"], buf.io);
    const parsed = JSON.parse(buf.out());
    assert.ok(Array.isArray(parsed.repos));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
