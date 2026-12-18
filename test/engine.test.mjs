import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { tokenize, generateBigrams, splitIdentifier } from "../src/tokenizer.mjs";
import { parseMarkdown } from "../src/parser.mjs";
import { ReferenceGraph } from "../src/graph.mjs";
import {
  HyperSeekEngine,
  SCHEMA_VERSION,
  buildNonBodyTokens,
  mergeTokensIntoString,
} from "../src/engine.mjs";

test("Tokenizer: identifier splitting and normalization", () => {
  const tokens = tokenize("getAuthToken & refresh_session_id");
  assert.ok(tokens.includes("auth"));
  assert.ok(tokens.includes("token"));
  assert.ok(tokens.includes("refresh"));
  assert.ok(tokens.includes("session"));
  assert.ok(tokens.includes("id"));
});

test("Tokenizer: bi-gram phrase generation", () => {
  const tokens = ["architecture", "review", "gate"];
  const bigrams = generateBigrams(tokens);
  assert.deepEqual(bigrams, ["architecture_review", "review_gate"]);
});

test("Parser: YAML Frontmatter extraction with multiline arrays and comments", () => {
  const content = `---
title: "Architecture Review Gate"
tags: [security, governance]
category: architecture
related:
  - design-doc
  - spec
version: 1.2 # inline comment
---
# Main Heading

> Executive summary of the architecture gate.

This is the body content explaining how gates prevent defective specs.
`;

  const parsed = parseMarkdown(content, "docs/architecture-gate.md");
  assert.equal(parsed.title, "Architecture Review Gate");
  assert.deepEqual(parsed.frontmatter.tags, ["security", "governance"]);
  assert.deepEqual(parsed.frontmatter.related, ["design-doc", "spec"]);
  assert.equal(parsed.frontmatter.version, "1.2");
  assert.equal(parsed.summary, "Executive summary of the architecture gate.");
});

test("ReferenceGraph: Bidirectional link resolution", () => {
  const entries = [
    {
      file: "docs/spec.md",
      name: "Specification",
      _rawRefs: ["docs/architecture-gate.md"],
      references: [],
      referenced_by: [],
    },
    {
      file: "docs/architecture-gate.md",
      name: "Architecture Review Gate",
      _rawRefs: ["spec.md"], // Relative within same folder
      references: [],
      referenced_by: [],
    },
  ];

  const graph = new ReferenceGraph();
  graph.resolve(entries);

  assert.deepEqual(entries[0].references, ["docs/architecture-gate.md"]);
  assert.deepEqual(entries[0].referenced_by, ["docs/architecture-gate.md"]);
  assert.deepEqual(entries[1].references, ["docs/spec.md"]);
  assert.deepEqual(entries[1].referenced_by, ["docs/spec.md"]);
});

test("HyperSeekEngine: BM25F Multi-word search and ranking", () => {
  const engine = new HyperSeekEngine();
  engine.entries = [
    {
      file: "docs/architecture-gate.md",
      name: "Architecture Review Gate",
      summary: "Prevents unverified specs from entering implementation by issuing verdicts.",
      category: "architecture",
      keywords: ["architecture", "review", "gate", "spec"],
      headings: ["Architecture Gate Overview"],
      references: [],
      referenced_by: [],
      last_updated: "2026-09-15",
      _bodyText: "Full body describing architecture review gate mechanisms and rules.",
    },
    {
      file: "docs/bugfix-testing.md",
      name: "Failing Test First Bugfix",
      summary: "Reproduce bugs with red test before modifying code.",
      category: "testing",
      keywords: ["testing", "bugfix", "reproduction"],
      headings: ["Reproduction Phase"],
      references: [],
      referenced_by: [],
      last_updated: "2026-09-15",
      _bodyText: "Write failing test first to guarantee fix correctness.",
    },
  ];

  engine.prepareIndex();

  // Test multi-word query
  const results1 = engine.search("architecture review gate");
  assert.ok(results1.length > 0);
  assert.equal(results1[0].entry.file, "docs/architecture-gate.md");
  assert.ok(results1[0].score > 0);

  // Test phrase query
  const results2 = engine.search("failing test first");
  assert.ok(results2.length > 0);
  assert.equal(results2[0].entry.file, "docs/bugfix-testing.md");
});

test("HyperSeekEngine: snippet fallback when summary is empty", () => {
  const engine = new HyperSeekEngine();
  engine.entries = [
    {
      file: "src/failure.ts",
      name: "failure.ts",
      summary: "",
      category: "src",
      keywords: ["failure", "ts"],
      headings: [],
      references: [],
      referenced_by: [],
      last_updated: "2026-09-15",
      _bodyText: "export function retryWithBackoff() { /* handles transient network failure */ }",
    },
  ];
  engine.prepareIndex();

  const results = engine.search("network failure");
  assert.equal(results.length, 1);
  assert.equal(results[0].entry.summary, "");
  assert.ok(results[0].entry.snippet.includes("network failure"));
});

test("HyperSeekEngine: categoryDepth controls category granularity", () => {
  const shallow = new HyperSeekEngine({ categoryDepth: 1 });
  const deep = new HyperSeekEngine({ categoryDepth: 2 });
  assert.equal(shallow.categoryDepth, 1);
  assert.equal(deep.categoryDepth, 2);
  // "Notes/Learning/topic.md" -> dirname "Notes/Learning"
  assert.equal("Notes/Learning".split("/").slice(0, shallow.categoryDepth).join("/"), "Notes");
  assert.equal("Notes/Learning".split("/").slice(0, deep.categoryDepth).join("/"), "Notes/Learning");
});

test("HyperSeekEngine: bodyCap option overrides the default indexed-body length", () => {
  const engine = new HyperSeekEngine({ bodyCap: 20 });
  assert.equal(engine.bodyCap, 20);
  const longContent = "x".repeat(50);
  assert.equal(longContent.slice(0, engine.bodyCap).length, 20);
});

// ---------------------------------------------------------------------------
// Change 1 tests: query-driven search, match_ratio/matched_terms, graceful degradation
// ---------------------------------------------------------------------------

test("HyperSeekEngine: graceful degradation — _bodyText-only entries (no precomputed fields) still return correct results", async () => {
  // These fixtures only set _bodyText, no _bodyTokens/_pathTokens/etc.
  // This is the exact same fixture style used by all tests above.
  const engine = new HyperSeekEngine();
  engine.entries = [
    {
      file: "src/pricing.ts",
      name: "pricing.ts",
      summary: "Pricing engine module",
      category: "src",
      keywords: ["pricing", "engine"],
      headings: ["computePrice"],
      references: [],
      referenced_by: [],
      last_updated: "2026-09-15",
      _bodyText: "export function computePrice(qty, rate) { return qty * rate; }",
    },
    {
      file: "src/auth.ts",
      name: "auth.ts",
      summary: "Authentication module",
      category: "src",
      keywords: ["auth", "token"],
      headings: ["verifyToken"],
      references: [],
      referenced_by: [],
      last_updated: "2026-09-15",
      _bodyText: "export function verifyToken(token) { return jwt.verify(token); }",
    },
  ];
  engine.prepareIndex();
  const results = engine.search("pricing compute");
  assert.ok(results.length > 0, "must return results");
  assert.equal(results[0].entry.file, "src/pricing.ts", "pricing.ts must rank first");
});

test("HyperSeekEngine: match_ratio === 1.0 when all query terms match", () => {
  const engine = new HyperSeekEngine();
  engine.entries = [
    {
      file: "src/pricing.ts",
      name: "pricing.ts",
      summary: "Pricing and calculation engine",
      category: "src",
      keywords: ["pricing", "calculation"],
      headings: [],
      references: [],
      referenced_by: [],
      last_updated: "2026-09-15",
      _bodyText: "pricing calculation formula here",
    },
  ];
  engine.prepareIndex();
  const results = engine.search("pricing calculation");
  assert.ok(results.length > 0);
  assert.equal(results[0].entry.match_ratio, 1.0, "match_ratio must be 1.0 when all terms match");
  assert.deepEqual(results[0].entry.matched_terms.sort(), ["calculation", "pricing"].sort());
});

test("HyperSeekEngine: match_ratio < 1.0 for genuinely partial match", () => {
  const engine = new HyperSeekEngine();
  engine.entries = [
    {
      file: "docs/overview.md",
      name: "Overview",
      summary: "High-level pricing overview",
      category: "docs",
      keywords: ["pricing"],
      headings: [],
      references: [],
      referenced_by: [],
      last_updated: "2026-09-15",
      _bodyText: "pricing overview document",
    },
  ];
  engine.prepareIndex();
  // "pricing" exists but "calculation" does not — partial match
  const results = engine.search("pricing calculation");
  assert.ok(results.length > 0, "partial match must still return results");
  assert.ok(results[0].entry.match_ratio < 1.0, "match_ratio must be < 1.0 for partial match");
  assert.ok(results[0].entry.matched_terms.includes("pricing"), "matched_terms must include 'pricing'");
  assert.ok(!results[0].entry.matched_terms.includes("calculation"), "matched_terms must NOT include unmatched term");
});

// ---------------------------------------------------------------------------
// Change 3 tests: custom fields, annotateEntry, feedback multiplier
// ---------------------------------------------------------------------------

test("HyperSeekEngine: custom field extracted from non-standard frontmatter keys", () => {
  // parseMarkdown is already imported at the top of this file
  const content = `---
title: Billing Service
tags: [billing]
owner: payments-team
tier: critical
---
# Billing Service

Handles invoice and payment processing.
`;
  const parsed = parseMarkdown(content, "billing/README.md");
  // Non-standard keys: owner, tier
  assert.ok(parsed.frontmatter.owner === "payments-team", "owner must be in frontmatter");
  assert.ok(parsed.frontmatter.tier === "critical", "tier must be in frontmatter");
});

test("HyperSeekEngine: annotateEntry sets custom field without touching other fields", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-annotate-"));
  const cleanup2 = () => fs.rmSync(dir, { recursive: true, force: true });

  try {
    // Write a simple indexed file
    fs.writeFileSync(path.join(dir, "pricing.ts"), "export function computePrice() {}");

    const engine = new HyperSeekEngine({ rootDir: dir });
    engine.buildIndex();
    engine.saveIndex();

    // Annotate without re-indexing
    engine.annotateEntry("pricing.ts", "owner", "payments-team");

    // Reload and verify
    const data = JSON.parse(fs.readFileSync(path.join(dir, "hyperseek.json"), "utf8"));
    const entry = data.entries.find((e) => e.file === "pricing.ts");
    assert.ok(entry, "entry must exist");
    assert.equal(entry.custom?.owner, "payments-team", "owner must be set");
    // Other fields must be untouched
    assert.ok(entry._bodyTokens !== undefined, "_bodyTokens must still be present");
    assert.ok(entry._contentHash, "_contentHash must still be present");
  } finally {
    cleanup2();
  }
});

test("HyperSeekEngine: positive feedback boosts score by exactly 1.3x, negative by exactly 0.5x", async () => {
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-feedback-"));
  const cleanup3 = () => fs.rmSync(dir2, { recursive: true, force: true });

  try {
    fs.writeFileSync(path.join(dir2, "pricing.ts"), "export function computePrice() { return price; }");
    fs.writeFileSync(path.join(dir2, "constants.ts"), "export const price = 100;");

    const engine = new HyperSeekEngine({ rootDir: dir2 });
    engine.buildIndex();
    engine.saveIndex();

    // Baseline: score before any feedback
    const baseline = engine.search("price");
    const pricingBase = baseline.find((r) => r.entry.file === "pricing.ts")?.score;
    const constantsBase = baseline.find((r) => r.entry.file === "constants.ts")?.score;
    assert.ok(pricingBase > 0, "pricing.ts must score > 0");
    assert.ok(constantsBase > 0, "constants.ts must score > 0");

    // Write feedback signals
    const feedbackPath = path.join(dir2, "hyperseek-feedback.json");
    fs.writeFileSync(feedbackPath, JSON.stringify([
      { file: "pricing.ts",  query_tokens: ["price"], signal: "positive", ts: new Date().toISOString() },
      { file: "constants.ts", query_tokens: ["price"], signal: "negative", ts: new Date().toISOString() },
    ]), "utf8");

    // Reload and search again (feedback loaded per search call)
    const engine2 = new HyperSeekEngine({ rootDir: dir2 });
    engine2.loadIndex();
    const withFeedback = engine2.search("price");

    const pricingBoosted   = withFeedback.find((r) => r.entry.file === "pricing.ts")?.score;
    const constantsDemoted = withFeedback.find((r) => r.entry.file === "constants.ts")?.score;

    assert.ok(pricingBoosted, "pricing.ts must appear in results");
    assert.ok(constantsDemoted, "constants.ts must appear in results");

    // Verify exact multiplier ratios (within floating point tolerance)
    assert.ok(
      Math.abs(pricingBoosted / pricingBase - 1.3) < 0.001,
      `positive multiplier must be exactly 1.3x (got ${(pricingBoosted / pricingBase).toFixed(4)})`
    );
    assert.ok(
      Math.abs(constantsDemoted / constantsBase - 0.5) < 0.001,
      `negative multiplier must be exactly 0.5x (got ${(constantsDemoted / constantsBase).toFixed(4)})`
    );
  } finally {
    cleanup3();
  }
});

test("HyperSeekEngine: reads workspace options from hyperseek.config.json when present", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-cfg-"));
  try {
    fs.writeFileSync(
      path.join(dir, "hyperseek.config.json"),
      JSON.stringify({
        categoryDepth: 3,
        bodyCap: 8000,
        excludeDirs: ["legacy_vendor"],
      }),
      "utf8"
    );

    const engine = new HyperSeekEngine({ rootDir: dir });
    assert.equal(engine.categoryDepth, 1, "Constructor must not perform disk I/O to load config");
    assert.equal(engine.bodyCap, 12000, "Constructor must not perform disk I/O to load config");

    engine.loadConfig();
    assert.equal(engine.categoryDepth, 3);
    assert.equal(engine.bodyCap, 8000);
    assert.deepEqual(engine.config.excludeDirs, ["legacy_vendor"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("HyperSeek CLI: handleInit onboarding wizard installs modular skills and pre-injects topology config", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-init-"));
  try {
    // Simulate a monorepo
    fs.mkdirSync(path.join(dir, "packages", "auth"), { recursive: true });
    fs.writeFileSync(path.join(dir, "packages", "auth", "index.ts"), "export const auth = true;", "utf8");

    const { runCli } = await import("../src/cli.mjs");
    await runCli(["init", dir]);

    // Check pre-injected config
    const cfgPath = path.join(dir, "hyperseek.config.json");
    assert.ok(fs.existsSync(cfgPath), "hyperseek.config.json must be created");
    const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
    assert.equal(cfg.categoryDepth, 2, "Monorepo profile must use categoryDepth 2");

    // Check modular skills installed
    assert.ok(fs.existsSync(path.join(dir, ".agents", "skills", "hseek-search", "SKILL.md")), "hseek-search skill must exist");
    assert.ok(fs.existsSync(path.join(dir, ".agents", "skills", "hseek-feedback", "SKILL.md")), "hseek-feedback skill must exist");
    assert.ok(fs.existsSync(path.join(dir, ".agents", "skills", "hseek-annotate", "SKILL.md")), "hseek-annotate skill must exist");
    assert.ok(fs.existsSync(path.join(dir, ".agents", "skills", "hseek-graph", "SKILL.md")), "hseek-graph skill must exist");
    assert.ok(fs.existsSync(path.join(dir, ".agents", "skills", "hseek-symbols", "SKILL.md")), "hseek-symbols skill must exist");

    // Check dedicated navigator agent installed
    const agentPath = path.join(dir, ".agents", "agents", "hyperseek-navigator.md");
    assert.ok(fs.existsSync(agentPath), "hyperseek-navigator agent must exist");
    const agentContent = fs.readFileSync(agentPath, "utf8");
    assert.ok(agentContent.includes("hseek-symbols"), "hyperseek-navigator must include hseek-symbols skill");
    assert.ok(agentContent.includes("symbols"), "hyperseek-navigator must include symbols command in tools");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Engine: loadIndex enforces schema_version 1.2.0 and rejects invalid/older schemas", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-schema-test-"));
  try {
    fs.writeFileSync(path.join(dir, "sample.md"), "# Hello\nWorld\n", "utf8");
    const engine1 = new HyperSeekEngine({ rootDir: dir });
    engine1.buildIndex();
    engine1.saveIndex();

    const indexPath = path.join(dir, "hyperseek.json");
    const validData = JSON.parse(fs.readFileSync(indexPath, "utf8"));
    assert.equal(validData.schema_version, SCHEMA_VERSION);

    // Missing schema_version rejected
    const noSchema = { ...validData };
    delete noSchema.schema_version;
    fs.writeFileSync(indexPath, JSON.stringify(noSchema), "utf8");
    const engine2 = new HyperSeekEngine({ rootDir: dir });
    assert.equal(engine2.loadIndex(), false);

    // Outdated schema_version rejected
    const oldSchema = { ...validData, schema_version: "1.0.0" };
    fs.writeFileSync(indexPath, JSON.stringify(oldSchema), "utf8");
    const engine3 = new HyperSeekEngine({ rootDir: dir });
    assert.equal(engine3.loadIndex(), false);

    // Corrupted file rejected
    fs.writeFileSync(indexPath, "{ not json ...", "utf8");
    const engine4 = new HyperSeekEngine({ rootDir: dir });
    assert.equal(engine4.loadIndex(), false);

    // Missing avg_field_lengths rejected
    const noAvgfl = { ...validData };
    delete noAvgfl.avg_field_lengths;
    fs.writeFileSync(indexPath, JSON.stringify(noAvgfl), "utf8");
    const engine5 = new HyperSeekEngine({ rootDir: dir });
    assert.equal(engine5.loadIndex(), false);

    // Valid schema loads successfully
    fs.writeFileSync(indexPath, JSON.stringify(validData), "utf8");
    const engine6 = new HyperSeekEngine({ rootDir: dir });
    assert.equal(engine6.loadIndex(), true);
    assert.equal(engine6.entries.length, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Engine: legacy methods _prepareIndexLegacy and _searchLegacy are deleted", () => {
  const engine = new HyperSeekEngine();
  assert.equal(typeof engine._prepareIndexLegacy, "undefined", "_prepareIndexLegacy must be deleted");
  assert.equal(typeof engine._searchLegacy, "undefined", "_searchLegacy must be deleted");
});

test("Engine: buildNonBodyTokens and mergeTokensIntoString deduplication helpers", () => {
  const entry = {
    _pathTokens: "src auth",
    _nameTokens: "login",
    _kwTokens: "security token",
    _sumTokens: "handles auth",
    _hdgTokens: "overview",
  };
  assert.equal(
    buildNonBodyTokens(entry),
    "src auth login security token handles auth overview"
  );
  assert.equal(buildNonBodyTokens(null), "");

  // mergeTokensIntoString: merges unique tokens without duplicates
  const merged1 = mergeTokensIntoString("existing token", "token auth session");
  assert.equal(merged1, "existing token auth session");

  // no-op if no new tokens
  const merged2 = mergeTokensIntoString("existing token", "token");
  assert.equal(merged2, "existing token");

  // empty initial tokens
  const merged3 = mergeTokensIntoString("", "fresh token");
  assert.equal(merged3, "fresh token");
});

test("Engine: resolveFile and annotateEntry handle exact, suffix, and ambiguous paths", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-engine-resolve-"));
  try {
    fs.mkdirSync(path.join(dir, "pkg-a"), { recursive: true });
    fs.mkdirSync(path.join(dir, "pkg-b"), { recursive: true });
    fs.writeFileSync(path.join(dir, "pkg-a/login.js"), "function loginA() {}", "utf8");
    fs.writeFileSync(path.join(dir, "pkg-b/login.js"), "function loginB() {}", "utf8");
    fs.writeFileSync(path.join(dir, "single.js"), "function single() {}", "utf8");

    const engine = new HyperSeekEngine({ rootDir: dir });
    engine.buildIndex();
    engine.saveIndex();

    // Exact match
    const resExact = engine.resolveFile("pkg-a/login.js");
    assert.equal(resExact.file, "pkg-a/login.js");

    // Unique suffix
    const resSuffix = engine.resolveFile("single.js");
    assert.equal(resSuffix.file, "single.js");

    // Ambiguous suffix throws
    assert.throws(
      () => engine.resolveFile("login.js"),
      /Ambiguous target "login\.js" matches multiple files: pkg-a\/login\.js, pkg-b\/login\.js/
    );

    // annotateEntry with ambiguous suffix throws
    assert.throws(
      () => engine.annotateEntry("login.js", "owner", "sec-team"),
      /Ambiguous target "login\.js" matches multiple files/
    );

    // annotateEntry with unambiguous path updates disk and in-memory entry
    engine.annotateEntry("pkg-a/login.js", "owner", "sec-team");
    const reloaded = engine.resolveFile("pkg-a/login.js");
    assert.equal(reloaded.custom.owner, "sec-team");
    assert.ok(reloaded._kwTokens.includes("sec"));
    assert.ok(reloaded._allNonBodyTokens.includes("sec"));

    const onDisk = JSON.parse(fs.readFileSync(path.join(dir, "hyperseek.json"), "utf8"));
    const diskEntry = onDisk.entries.find((e) => e.file === "pkg-a/login.js");
    assert.equal(diskEntry.custom.owner, "sec-team");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});


