import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { runCli } from "../src/cli.mjs";
import { createTempWorkspace, setupFullTestWorkspace, writeFixtureFile } from "./test-helpers.mjs";

test("CLI: index, search --json, stats, manifest, and refs", async () => {
  const { dir, cleanup } = createTempWorkspace("hseek-cli-");
  try {
    setupFullTestWorkspace(dir);

    // 1. Build Index via CLI
    await runCli(["index", dir]);
    const indexPath = path.join(dir, "hyperseek.json");
    assert.ok(fs.existsSync(indexPath), "hyperseek.json must be created");

    // 2. Search via CLI with --json
    // Capture stdout
    let stdoutData = "";
    const originalLog = console.log;
    console.log = (...args) => {
      stdoutData += args.join(" ") + "\n";
    };

    try {
      await runCli(["search", "jwt token authentication", "--root", dir, "--json"]);
      const parsed = JSON.parse(stdoutData.trim());
      assert.ok(Array.isArray(parsed), "Search --json must output valid JSON array");
      assert.ok(parsed.length > 0, "Should return results for jwt token authentication");
      assert.ok(parsed[0].file.includes("jwt.ts") || parsed[0].file.includes("auth-flow.md"));
    } finally {
      console.log = originalLog;
    }

    // 3. Stats via CLI
    stdoutData = "";
    console.log = (...args) => { stdoutData += args.join(" ") + "\n"; };
    try {
      await runCli(["stats", "--root", dir]);
      assert.ok(stdoutData.includes("HyperSeek Workspace Statistics"));
      assert.ok(stdoutData.includes("Total Files Indexed"));
    } finally {
      console.log = originalLog;
    }

    // 4. Refs via CLI
    stdoutData = "";
    console.log = (...args) => { stdoutData += args.join(" ") + "\n"; };
    try {
      await runCli(["refs", "docs/architecture/auth-flow.md", "--root", dir]);
      assert.ok(stdoutData.includes("References"));
      assert.ok(stdoutData.includes("jwt.ts"));
    } finally {
      console.log = originalLog;
    }

    // 5. Manifest via CLI
    stdoutData = "";
    console.log = (...args) => { stdoutData += args.join(" ") + "\n"; };
    try {
      await runCli(["manifest", "--root", dir]);
      assert.ok(stdoutData.includes("Workspace Manifest"));
    } finally {
      console.log = originalLog;
    }
  } finally {
    cleanup();
  }
});

test("CLI: surgical annotate and feedback signals", async () => {
  const { dir, cleanup } = createTempWorkspace("hseek-cli-annotate-");
  try {
    setupFullTestWorkspace(dir);
    await runCli(["index", dir]);

    // 1. Surgical Annotate
    await runCli(["annotate", "services/auth/jwt.ts", "team", "security-core", "--root", dir]);

    const indexPath = path.join(dir, "hyperseek.json");
    const saved = JSON.parse(fs.readFileSync(indexPath, "utf8"));
    const entry = saved.entries.find(e => e.file.includes("jwt.ts"));
    assert.ok(entry, "Entry must be in index");
    assert.equal(entry.custom?.team, "security-core");

    // 2. Feedback Signal
    await runCli([
      "feedback",
      "services/auth/jwt.ts",
      "Canonical JWT service",
      "--positive",
      "--query",
      "jwt authentication",
      "--root",
      dir,
    ]);

    const fbPath = path.join(dir, "hyperseek-feedback.json");
    assert.ok(fs.existsSync(fbPath), "hyperseek-feedback.json must be created");
    const fb = JSON.parse(fs.readFileSync(fbPath, "utf8"));
    assert.equal(fb.length, 1);
    assert.equal(fb[0].signal, "positive");
    assert.ok(fb[0].query_tokens.includes("jwt"));
  } finally {
    cleanup();
  }
});

test("CLI: documentation helpers (docs, cheat, schema, agent, --version)", async () => {
  let stdoutData = "";
  const originalLog = console.log;
  console.log = (...args) => { stdoutData += args.join(" ") + "\n"; };

  try {
    await runCli(["cheat"]);
    assert.ok(stdoutData.includes("CLI Cheatsheet"));

    stdoutData = "";
    await runCli(["schema"]);
    assert.ok(stdoutData.includes("HyperSeekSearchResults"));

    stdoutData = "";
    await runCli(["agent"]);
    assert.ok(stdoutData.includes("Using hseek from an agent"));

    const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    stdoutData = "";
    await runCli(["--version"]);
    assert.ok(stdoutData.includes(`hyperseek v${pkg.version}`));
  } finally {
    console.log = originalLog;
  }
});

test("CLI: search returns no matches gracefully on empty workspace", async () => {
  const { dir, cleanup } = createTempWorkspace("hseek-cli-empty-");
  try {
    let stdoutData = "";
    const originalLog = console.log;
    console.log = (...args) => { stdoutData += args.join(" ") + "\n"; };

    try {
      await runCli(["search", "something_non_existent", "--root", dir]);
      assert.ok(stdoutData.includes("No matches found"));
    } finally {
      console.log = originalLog;
    }
  } finally {
    cleanup();
  }
});

test("CLI: symbols command returns declared symbols and calls for a code file", async () => {
  const { dir, cleanup } = createTempWorkspace("hseek-cli-symbols-");
  try {
    writeFixtureFile(dir, "service.ts", `export class OrderService {
  create() { this.validate(); }
  validate() {}
}
`);

    await runCli(["index", dir]);

    let stdoutData = "";
    const originalLog = console.log;
    console.log = (...args) => { stdoutData += args.join(" ") + "\n"; };

    let result;
    try {
      await runCli(["symbols", "service.ts", "--root", dir, "--json"]);
      result = JSON.parse(stdoutData.trim());
    } finally {
      console.log = originalLog;
    }

    assert.ok(result.symbols.includes("OrderService"));
    assert.ok(result.symbols.includes("create"));
    assert.ok(result.symbols.includes("validate"));
    assert.equal(typeof result.calls, "object");
    assert.equal(result.file, "service.ts");
  } finally {
    cleanup();
  }
});

test("CLI: index <dir> with a positional argument honors that directory's hyperseek.config.json (bodyCap, categoryDepth, excludeDirs)", async () => {
  const { dir, cleanup } = createTempWorkspace("hseek-cli-index-config-");
  try {
    writeFixtureFile(dir, "hyperseek.config.json", JSON.stringify({
      bodyCap: 500,
      categoryDepth: 3,
      excludeDirs: ["skip_me"],
    }, null, 2));
    writeFixtureFile(dir, "keep.js", "// keep\n");
    writeFixtureFile(dir, "skip_me/skip.js", "// skip\n");

    await runCli(["index", dir]);

    const indexPath = path.join(dir, "hyperseek.json");
    const data = JSON.parse(fs.readFileSync(indexPath, "utf8"));

    assert.equal(data.bodyCap, 500);
    assert.equal(data.categoryDepth, 3);
    const files = data.entries.map((e) => e.file);
    assert.ok(files.includes("keep.js"));
    assert.ok(!files.some((f) => f.startsWith("skip_me") || f.includes("skip.js")));
  } finally {
    cleanup();
  }
});

test("CLI: update command produces identical result to index command", async () => {
  const { dir, cleanup } = createTempWorkspace("hseek-cli-update-");
  try {
    writeFixtureFile(dir, "a.ts", "export const a = 1;\n");
    writeFixtureFile(dir, "b.ts", "export const b = 2;\n");

    await runCli(["index", dir]);
    await runCli(["annotate", "a.ts", "owner", "team-x", "--root", dir]);

    const indexPath = path.join(dir, "hyperseek.json");
    const before = JSON.parse(fs.readFileSync(indexPath, "utf8"));
    const beforeA = before.entries.find((e) => e.file === "a.ts");
    const beforeB = before.entries.find((e) => e.file === "b.ts");
    assert.equal(beforeA.custom?.owner, "team-x");

    await runCli(["update", dir]);

    const after = JSON.parse(fs.readFileSync(indexPath, "utf8"));
    const afterA = after.entries.find((e) => e.file === "a.ts");
    const afterB = after.entries.find((e) => e.file === "b.ts");

    assert.equal(afterA.custom?.owner, "team-x");
    assert.equal(afterA._contentHash, beforeA._contentHash);
    assert.equal(afterB._contentHash, beforeB._contentHash);
    assert.equal(after.entries.length, before.entries.length);
  } finally {
    cleanup();
  }
});

test("CLI: index <dir> and update <dir> produce identical bodyCap/categoryDepth/entry-set given the same target directory and hyperseek.config.json", async () => {
  const { dir, cleanup } = createTempWorkspace("hseek-cli-index-update-equiv-");
  try {
    writeFixtureFile(dir, "hyperseek.config.json", JSON.stringify({
      bodyCap: 800,
      categoryDepth: 2,
    }, null, 2));
    writeFixtureFile(dir, "x.js", "// x\n");
    writeFixtureFile(dir, "y.js", "// y\n");

    const indexPath = path.join(dir, "hyperseek.json");

    await runCli(["index", dir]);
    const resultA = JSON.parse(fs.readFileSync(indexPath, "utf8"));

    fs.rmSync(indexPath, { force: true });

    await runCli(["update", dir]);
    const resultB = JSON.parse(fs.readFileSync(indexPath, "utf8"));

    assert.equal(resultA.bodyCap, resultB.bodyCap);
    assert.equal(resultA.bodyCap, 800);
    assert.equal(resultA.categoryDepth, resultB.categoryDepth);
    assert.equal(resultA.categoryDepth, 2);
    assert.deepEqual(
      resultA.entries.map((e) => e.file).sort(),
      resultB.entries.map((e) => e.file).sort()
    );
  } finally {
    cleanup();
  }
});

test("CLI: shouldUseColor follows NO_COLOR / FORCE_COLOR / TTY conventions", async () => {
  const { shouldUseColor } = await import("../src/cli.mjs");
  assert.equal(shouldUseColor({}, true), true, "TTY without env -> color");
  assert.equal(shouldUseColor({}, false), false, "pipe/CI without env -> no color");
  assert.equal(shouldUseColor({ NO_COLOR: "1" }, true), false, "NO_COLOR wins on a TTY");
  assert.equal(shouldUseColor({ NO_COLOR: "1", FORCE_COLOR: "1" }, false), false, "NO_COLOR wins over FORCE_COLOR");
  assert.equal(shouldUseColor({ FORCE_COLOR: "1" }, false), true, "FORCE_COLOR enables on a pipe");
  assert.equal(shouldUseColor({ FORCE_COLOR: "0" }, false), false, "FORCE_COLOR=0 does not enable");
});
