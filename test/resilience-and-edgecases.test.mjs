import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { HyperSeekEngine } from "../src/engine.mjs";
import { createTempWorkspace, writeFixtureFile, setupFullTestWorkspace } from "./test-helpers.mjs";

test("Resilience: corrupted hyperseek.json falls back cleanly to fresh build", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-corrupt-");
  try {
    writeFixtureFile(dir, "doc.md", "# Test Document\nBody content.");
    const indexPath = path.join(dir, "hyperseek.json");
    
    // Corrupt the json file
    fs.writeFileSync(indexPath, "{ invalid json corrupt content... ", "utf8");

    const engine = new HyperSeekEngine({ rootDir: dir });
    // loadIndex() should throw or handle; buildIndex() should safely overwrite
    const entries = engine.buildIndex();
    assert.equal(entries.length, 1);
    
    engine.saveIndex();
    const cleanJson = JSON.parse(fs.readFileSync(indexPath, "utf8"));
    assert.equal(cleanJson.entries.length, 1);
  } finally {
    cleanup();
  }
});

test("Resilience: empty or whitespace queries return empty results safely", () => {
  const engine = new HyperSeekEngine();
  engine.entries = [
    {
      file: "test.md",
      name: "test.md",
      summary: "Sample test",
      category: "test",
      keywords: ["sample"],
      headings: [],
      references: [],
      referenced_by: [],
      _bodyTokens: "sample test",
    },
  ];
  engine.prepareIndex();

  assert.deepEqual(engine.search(""), []);
  assert.deepEqual(engine.search("    "), []);
  assert.deepEqual(engine.search("\t\n"), []);
});

test("Resilience: stopword-only queries return empty array safely without divide-by-zero", () => {
  const engine = new HyperSeekEngine();
  engine.entries = [
    {
      file: "doc.md",
      name: "doc.md",
      summary: "This is a document for the system",
      category: "docs",
      keywords: ["document"],
      headings: [],
      references: [],
      referenced_by: [],
      _bodyTokens: "document system",
    },
  ];
  engine.prepareIndex();

  const results = engine.search("the and or in of for with");
  assert.deepEqual(results, []);
});

test("False-Positive Defense: Substring collision (log vs dialog vs catalog vs logical)", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-trap-");
  try {
    setupFullTestWorkspace(dir);
    const engine = new HyperSeekEngine({ rootDir: dir });
    engine.buildIndex();
    engine.saveIndex();

    // Searching for "log"
    const results = engine.search("log");
    
    // utils/logger.ts explicitly has "log" in summary and name.
    // ui/components/dialog.tsx has "dialog", "catalog", "logical", but NOT standalone "log".
    const loggerResult = results.find(r => r.entry.file.includes("logger.ts"));
    const dialogResult = results.find(r => r.entry.file.includes("dialog.tsx"));

    assert.ok(loggerResult, "logger.ts must match standalone 'log'");
    assert.ok(!dialogResult, "dialog.tsx should NOT falsely match substring 'log'");
  } finally {
    cleanup();
  }
});

test("False-Positive Defense: Partial Match Trap (common vs distinctive keyword)", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-partial-");
  try {
    setupFullTestWorkspace(dir);
    const engine = new HyperSeekEngine({ rootDir: dir });
    engine.buildIndex();
    engine.saveIndex();

    // Query: "session revocation"
    // noisy-session.ts has "session" repeated 30 times, but 0 "revocation".
    // token-revocation.ts has "revocation" once.
    const results = engine.search("session revocation");
    
    assert.ok(results.length > 0);
    const noisyMatch = results.find(r => r.entry.file.includes("noisy-session.ts"));
    const revocationMatch = results.find(r => r.entry.file.includes("token-revocation.ts"));

    if (noisyMatch) {
      assert.ok(noisyMatch.entry.match_ratio < 1.0, "Noisy file must have match_ratio < 1.0 since it lacks revocation");
      assert.deepEqual(noisyMatch.entry.matched_terms, ["session"]);
    }

    if (revocationMatch) {
      assert.ok(revocationMatch.entry.matched_terms.includes("revocation"));
    }
  } finally {
    cleanup();
  }
});
