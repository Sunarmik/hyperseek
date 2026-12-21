/**
 * HyperSeek Domain Ontology & Ubiquitous Language Mapper Tests
 * Tests lifecycle, schema bounds, prototype defense, two-stage re-ranking, and CLI tooling.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  DomainOntology,
  DOMAIN_PRESETS,
  IDENTIFIER_REGEX,
  MAX_DOMAIN_FILE_SIZE,
  loadDomain,
  parseDomainSafely,
  saveDomainOntology,
  checkDomainIntegrity,
  auditDomainKeywords,
} from "../src/ontology.mjs";
import { HyperSeekEngine } from "../src/engine.mjs";
import { tokenize } from "../src/tokenizer.mjs";
import { runCli } from "../src/cli.mjs";
import { createTempWorkspace, writeFixtureFile } from "./test-helpers.mjs";

test("DomainOntology: Presets integrity & identifier validation", () => {
  const presetKeys = Object.keys(DOMAIN_PRESETS);
  assert.deepStrictEqual(presetKeys.sort(), ["ai", "devops", "ecommerce", "fintech", "health", "hseek", "hyperseek", "web"]);

  for (const [key, preset] of Object.entries(DOMAIN_PRESETS)) {
    assert.ok(preset.domain, `Preset ${key} must have a domain name`);
    assert.ok(preset.entities, `Preset ${key} must have entities`);
    for (const [entityName, entity] of Object.entries(preset.entities)) {
      assert.ok(entity.definition, `Entity ${entityName} in ${key} must have a definition`);
      assert.ok(Array.isArray(entity.code_anchors), `Entity ${entityName} must have code_anchors`);
      for (const anchor of entity.code_anchors) {
        assert.match(anchor, IDENTIFIER_REGEX, `Anchor "${anchor}" in ${entityName} must match IDENTIFIER_REGEX`);
      }
    }
    for (const [acronym, expansion] of Object.entries(preset.acronyms || {})) {
      const isUpper = acronym === acronym.toUpperCase();
      assert.ok(acronym.length >= 2, `Acronym "${acronym}" must be at least 2 chars`);
      assert.ok(acronym.length >= 3 || isUpper, `Short acronym "${acronym}" must be uppercase`);
      assert.ok(expansion.length > 0, `Acronym "${acronym}" must have an expansion`);
    }
  }
});

test("DomainOntology: Prototype pollution protection and safe parsing", () => {
  const maliciousJson = JSON.stringify({
    domain: "exploited",
    entities: {
      "__proto__": { polluted: true },
      "constructor": { polluted: true },
      "prototype": { polluted: true },
      "valid_entity": {
        definition: "A safe entity",
        business_terms: ["safe query"],
        code_anchors: ["safeFunction"],
      },
    },
    acronyms: {
      "__proto__": "polluted",
      "API": "application programming interface",
    },
  });

  const parsed = parseDomainSafely(maliciousJson);
  assert.strictEqual(({}).polluted, undefined, "Global Object must not be polluted");
  assert.strictEqual(parsed.entities["__proto__"], undefined, "__proto__ entity must be stripped");
  assert.strictEqual(parsed.entities["constructor"], undefined, "constructor entity must be stripped");
  assert.ok(parsed.entities.valid_entity, "Valid entity must be preserved");
  assert.strictEqual(parsed.acronyms["__proto__"], undefined, "__proto__ acronym must be stripped");
  assert.strictEqual(parsed.acronyms.API, "application programming interface");
});

test("DomainOntology: Oversized file protection (256KB cap)", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-domain-overflow-");
  try {
    const domainPath = path.join(dir, "hyperseek-domain.json");
    // Generate an oversized domain file (> 256KB)
    const bigData = {
      domain: "overflow",
      entities: {},
      acronyms: {},
    };
    for (let i = 0; i < 3000; i++) {
      bigData.entities[`entity_${i}`] = {
        definition: "Repeated long definition to exceed file size boundaries " + "x".repeat(100),
        business_terms: [`term_${i}`, `another_term_${i}`],
        code_anchors: [`anchor_${i}`],
      };
    }
    fs.writeFileSync(domainPath, JSON.stringify(bigData, null, 2), "utf8");
    assert.ok(fs.statSync(domainPath).size > MAX_DOMAIN_FILE_SIZE, "Fixture must exceed 256KB");

    const ontology = new DomainOntology(dir);
    const loaded = ontology.load();
    assert.strictEqual(loaded, false, "load() must return false for files > 256KB");
    assert.strictEqual(ontology.loaded, false);
  } finally {
    cleanup();
  }
});

test("DomainOntology: addEntity, removeEntity, and atomic persistence", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-domain-crud-");
  try {
    const domainPath = path.join(dir, "hyperseek-domain.json");
    saveDomainOntology(domainPath, { domain: "test-crud", entities: {}, acronyms: {} });

    const ontology = new DomainOntology(dir);
    assert.strictEqual(ontology.load(), true);

    // 1. Add Entity
    ontology.addEntity("chargeback", {
      definition: "Customer payment dispute",
      business_terms: ["dispute", "clawback"],
      team_jargon: ["PAY-DISPUTES"],
      code_anchors: ["applyChargebackHold"],
      architectural_concepts: ["DisputeResolutionWorker"],
    });

    assert.ok(ontology.entities.chargeback, "Entity must be added to in-memory state");
    assert.strictEqual(ontology.entities.chargeback.code_anchors[0], "applyChargebackHold");

    // Verify written to disk atomically
    const onDisk = JSON.parse(fs.readFileSync(domainPath, "utf8"));
    assert.ok(onDisk.entities.chargeback, "Entity must be written to disk");

    // 2. Reject invalid anchors in addEntity
    ontology.addEntity("invalid_test", {
      definition: "Invalid anchors test",
      code_anchors: ["obj.method()", "validAnchor"],
    });
    assert.deepStrictEqual(ontology.entities.invalid_test.code_anchors, ["validAnchor"], "Invalid anchor must be dropped");

    // 3. Remove Entity
    const removed = ontology.removeEntity("chargeback");
    assert.strictEqual(removed, true);
    assert.strictEqual(ontology.entities.chargeback, undefined);

    const onDiskAfter = JSON.parse(fs.readFileSync(domainPath, "utf8"));
    assert.strictEqual(onDiskAfter.entities.chargeback, undefined);
  } finally {
    cleanup();
  }
});

test("DomainOntology: checkDomainIntegrity detects dead anchors and keyword warnings", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-domain-check-");
  try {
    const domainPath = path.join(dir, "hyperseek-domain.json");
    const indexPath = path.join(dir, "hyperseek.json");

    // Create index with active symbols
    const indexData = {
      entries: [
        {
          file: "src/theme.ts",
          name: "theme.ts",
          symbols: ["useTheme", "applyAppearanceMode"],
        },
      ],
    };
    fs.writeFileSync(indexPath, JSON.stringify(indexData, null, 2), "utf8");

    // Create domain with one verified anchor, one dead anchor, and one high-frequency keyword
    const domainData = {
      domain: "audit-test",
      entities: {
        theme_preference: {
          definition: "Theme customization",
          business_terms: ["dark mode", "auth"], // "auth" is high-frequency
          code_anchors: ["useTheme", "deadAnchorMethod"], // "deadAnchorMethod" is dead
        },
      },
      acronyms: {
        KYC: "know your customer",
      },
    };
    fs.writeFileSync(domainPath, JSON.stringify(domainData, null, 2), "utf8");

    const audit = checkDomainIntegrity(domainPath, indexPath);
    assert.strictEqual(audit.valid, true);
    assert.strictEqual(audit.verifiedAnchorCount, 1);
    assert.strictEqual(audit.deadAnchorCount, 1);
    assert.strictEqual(audit.deadAnchors[0].anchor, "deadAnchorMethod");
    assert.ok(audit.keywordWarnings.length >= 1, "Should warn about 'auth' high-frequency keyword");
    assert.strictEqual(audit.keywordWarnings[0].term, "auth");
  } finally {
    cleanup();
  }
});

test("HyperSeekEngine + Domain: Two-stage re-ranking boosts canonical code anchor", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-engine-domain-");
  try {
    // 1. Write target file with code anchor
    writeFixtureFile(dir, "src/theme/use-theme.ts", `/**
 * Canonical theme restoration hook.
 */
export function useTheme() {
  return "dark";
}
export function applyAppearanceMode() {}
`);

    // 2. Write sibling file with generic theme terms but NO code anchor
    writeFixtureFile(dir, "src/theme/generic-theme.ts", `/**
 * Helper utilities for theme calculations.
 */
export function calculateThemePadding() {
  return 10;
}
`);

    // 3. Write domain ontology
    const domainData = {
      domain: "test-engine",
      entities: {
        theme_preference: {
          definition: "User interface appearance preferences",
          business_terms: ["dark mode", "light mode", "theme preference"],
          team_jargon: ["Project NightOwl"],
          architectural_concepts: ["ThemeProvider"],
          code_anchors: ["useTheme", "applyAppearanceMode"],
        },
      },
      acronyms: {},
    };
    fs.writeFileSync(path.join(dir, "hyperseek-domain.json"), JSON.stringify(domainData, null, 2), "utf8");

    const engine = new HyperSeekEngine({ rootDir: dir });
    engine.buildIndex();

    // Query: "theme preference"
    const results = engine.search("theme preference");
    assert.ok(results.length >= 2, "Both files should be found by Stage 1 BM25F");

    // Target file with anchor 'useTheme' must rank #1 and contain domain_matches
    const topHit = results[0];
    assert.strictEqual(topHit.entry.file, "src/theme/use-theme.ts", "File with code anchor must rank #1");
    assert.ok(topHit.entry.domain_matches, "Must have domain_matches metadata");
    assert.strictEqual(topHit.entry.domain_matches[0].entity, "theme_preference");
    assert.strictEqual(topHit.entry.domain_matches[0].matched_anchor, "useTheme");
    assert.strictEqual(topHit.entry.domain_matches[0].multiplier, 1.50);

    // Verify second file does not have domain match boost
    const secondHit = results[1];
    assert.strictEqual(secondHit.entry.domain_matches, undefined);

    // Score of anchor file must be significantly higher due to 1.5x boost
    assert.ok(topHit.score > secondHit.score * 1.3);

    // Invariance: match_ratio must remain unpolluted (primary tokens only)
    assert.strictEqual(topHit.entry.match_ratio, 0.5);
  } finally {
    cleanup();
  }
});

test("HyperSeekEngine + Domain: Zero-hit Fallback Probe executes canonical anchor", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-fallback-probe-");
  try {
    writeFixtureFile(dir, "src/theme/theme-manager.ts", `/**
 * Core appearance controller.
 */
export function applyAppearanceMode() {}
`);

    const domainData = {
      domain: "test-fallback",
      entities: {
        theme_preference: {
          definition: "UI theme switcher",
          business_terms: ["theme mode"],
          team_jargon: ["Project NightOwl"],
          code_anchors: ["applyAppearanceMode"],
        },
      },
    };
    fs.writeFileSync(path.join(dir, "hyperseek-domain.json"), JSON.stringify(domainData, null, 2), "utf8");

    const engine = new HyperSeekEngine({ rootDir: dir });
    engine.buildIndex();

    // Query using pure JIRA jargon that does NOT appear anywhere in the source files
    const results = engine.search("Project NightOwl");
    assert.ok(results.length > 0, "Fallback probe must return target file");
    assert.strictEqual(results[0].entry.file, "src/theme/theme-manager.ts");
    assert.strictEqual(results[0].entry.is_fallback, true, "Must be tagged as is_fallback = true");
    assert.strictEqual(results[0].entry.fallback_anchor, "applyAppearanceMode");
    assert.strictEqual(results[0].entry.match_ratio, 1.0);
  } finally {
    cleanup();
  }
});

test("HyperSeekEngine + Domain: Polysemy guard prevents single-word trigger", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-polysemy-");
  try {
    writeFixtureFile(dir, "src/worker/batch-mode.ts", `/**
 * Batch processing mode worker.
 */
export function runBatchMode() {}
`);

    // Entity has multi-word business term: "dark mode"
    const domainData = {
      domain: "test-polysemy",
      entities: {
        theme_preference: {
          definition: "Theme mode",
          business_terms: ["dark mode", "light mode"],
          code_anchors: ["applyAppearanceMode"],
        },
      },
    };
    fs.writeFileSync(path.join(dir, "hyperseek-domain.json"), JSON.stringify(domainData, null, 2), "utf8");

    const engine = new HyperSeekEngine({ rootDir: dir });
    engine.buildIndex();

    // Query "mode" alone must NOT activate "dark mode" entity
    const results = engine.search("mode");
    assert.ok(results.length > 0);
    assert.strictEqual(results[0].entry.domain_matches, undefined, "Single word 'mode' must not activate 'dark mode'");
  } finally {
    cleanup();
  }
});

test("CLI: domain subcommands (init, add, list, check, remove)", async () => {
  const { dir, cleanup } = createTempWorkspace("hseek-cli-domain-");
  try {
    let stdout = "";
    const originalLog = console.log;
    console.log = (...args) => { stdout += args.join(" ") + "\n"; };

    try {
      // 1. domain init
      await runCli(["domain", "init", "--preset", "fintech", "--root", dir]);
      assert.ok(stdout.includes("Initialized domain ontology"));
      const domainFile = path.join(dir, "hyperseek-domain.json");
      assert.ok(fs.existsSync(domainFile), "hyperseek-domain.json must be created");

      // 2. domain list --json
      stdout = "";
      await runCli(["domain", "list", "--root", dir, "--json"]);
      const listJson = JSON.parse(stdout.trim());
      assert.ok(listJson.entities.chargeback, "Must list chargeback entity from fintech preset");
      assert.strictEqual(listJson.domain, "fintech-payments");

      // 3. domain add
      stdout = "";
      await runCli([
        "domain", "add", "custom_recon",
        "--business", "payout reconciliation,daily ledger",
        "--anchors", "reconcilePayouts,settleBatch",
        "--root", dir,
      ]);
      assert.ok(stdout.includes("Added domain entity 'custom_recon'"));

      // Verify added to file
      const updated = JSON.parse(fs.readFileSync(domainFile, "utf8"));
      assert.ok(updated.entities.custom_recon);
      assert.deepStrictEqual(updated.entities.custom_recon.code_anchors, ["reconcilePayouts", "settleBatch"]);

      // 4. domain check
      // First build index so check has something to check against
      await runCli(["index", dir]);
      stdout = "";
      await runCli(["domain", "check", "--root", dir, "--json"]);
      const checkJson = JSON.parse(stdout.trim());
      assert.strictEqual(checkJson.valid, true);
      assert.ok(checkJson.deadAnchorCount > 0, "Empty workspace should flag dead anchors");

      // 5. domain remove
      stdout = "";
      await runCli(["domain", "remove", "custom_recon", "--root", dir]);
      assert.ok(stdout.includes("Removed domain entity 'custom_recon'"));
      const afterRemove = JSON.parse(fs.readFileSync(domainFile, "utf8"));
      assert.strictEqual(afterRemove.entities.custom_recon, undefined);
    } finally {
      console.log = originalLog;
    }
  } finally {
    cleanup();
  }
});

test("CLI: search with --explain-ontology and --no-domain", async () => {
  const { dir, cleanup } = createTempWorkspace("hseek-cli-explain-");
  try {
    writeFixtureFile(dir, "src/theme.ts", `/** Theme controller */\nexport function useTheme() {}\n`);
    const domainData = {
      domain: "cli-test",
      entities: {
        theme_preference: {
          definition: "Theme preference",
          business_terms: ["dark mode", "theme preference"],
          code_anchors: ["useTheme"],
        },
      },
    };
    fs.writeFileSync(path.join(dir, "hyperseek-domain.json"), JSON.stringify(domainData, null, 2), "utf8");

    await runCli(["index", dir]);

    let stdout = "";
    const originalLog = console.log;
    console.log = (...args) => { stdout += args.join(" ") + "\n"; };

    try {
      // 1. Search with --explain-ontology
      await runCli(["search", "theme preference", "--explain-ontology", "--root", dir]);
      assert.ok(stdout.includes("Domain Match: Entity [theme_preference]"));
      assert.ok(stdout.includes("Target Code Anchors: [\"useTheme\"]"));

      // 2. Search with --no-domain
      stdout = "";
      await runCli(["search", "theme preference", "--no-domain", "--json", "--root", dir]);
      const noDomainJson = JSON.parse(stdout.trim());
      assert.ok(noDomainJson.length > 0);
      assert.strictEqual(noDomainJson[0].domain_matches, undefined, "--no-domain must disable domain boost");
    } finally {
      console.log = originalLog;
    }
  } finally {
    cleanup();
  }
});

test("Domain Comparative: side-by-side search with domain vs without domain (--no-domain)", async () => {
  const { dir, cleanup } = createTempWorkspace("hseek-domain-compare-");
  try {
    // File 1: Generic doc with repeated business terms (higher raw lexical BM25F score)
    writeFixtureFile(dir, "docs/preferences.md", `---
title: User Theme Preferences
summary: System theme preference documentation
---
# Theme Preferences
Theme preference configuration guide. Customizing theme preferences for users.
theme preference theme preference theme preference.
`);

    // File 2: Implementation code file declaring canonical code anchor useTheme
    writeFixtureFile(dir, "src/theme.ts", `/**
 * Theme controller implementing theme preference.
 */
export function useTheme() {
  return "dark";
}
`);

    const domainData = {
      domain: "compare-test",
      entities: {
        theme_preference: {
          definition: "User visual theme preferences",
          business_terms: ["dark mode", "theme preference"],
          team_jargon: ["Project NightOwl"],
          code_anchors: ["useTheme"],
        },
      },
    };
    fs.writeFileSync(path.join(dir, "hyperseek-domain.json"), JSON.stringify(domainData, null, 2), "utf8");

    await runCli(["index", dir]);

    let stdout = "";
    const origLog = console.log;
    console.log = (...args) => { stdout += args.join(" ") + "\n"; };

    try {
      // 1. Search WITH domain (default)
      stdout = "";
      await runCli(["search", "theme preference", "--json", "--root", dir]);
      const withDomain = JSON.parse(stdout.trim());
      assert.strictEqual(withDomain.length, 2);

      // In withDomain, src/theme.ts must rank #1 due to the 1.50x code anchor boost
      assert.strictEqual(withDomain[0].file, "src/theme.ts");
      assert.ok(withDomain[0].domain_matches);
      assert.strictEqual(withDomain[0].domain_matches[0].multiplier, 1.50);

      // 2. Search WITHOUT domain (--no-domain)
      stdout = "";
      await runCli(["search", "theme preference", "--no-domain", "--json", "--root", dir]);
      const withoutDomain = JSON.parse(stdout.trim());
      assert.strictEqual(withoutDomain.length, 2);

      // In withoutDomain, docs/preferences.md ranks #1 because of raw keyword frequency
      assert.strictEqual(withoutDomain[0].file, "docs/preferences.md");
      assert.strictEqual(withoutDomain[0].domain_matches, undefined);
      assert.strictEqual(withoutDomain[1].file, "src/theme.ts");
      assert.strictEqual(withoutDomain[1].domain_matches, undefined);

      // 3. Mathematical Score Comparison:
      // The score of src/theme.ts with domain must equal its score without domain multiplied by exactly 1.50
      const scoreWithDomain = withDomain.find((r) => r.file === "src/theme.ts").score;
      const scoreWithoutDomain = withoutDomain.find((r) => r.file === "src/theme.ts").score;
      const expectedBoostedScore = scoreWithoutDomain * 1.50;
      assert.ok(
        Math.abs(scoreWithDomain - expectedBoostedScore) < 0.01,
        `Expected score ${expectedBoostedScore.toFixed(3)}, got ${scoreWithDomain.toFixed(3)}`
      );

      // 4. Fallback Probe Comparison:
      // Search for team jargon "Project NightOwl"
      // With domain: fallback probe succeeds and returns src/theme.ts with is_fallback = true
      stdout = "";
      await runCli(["search", "Project NightOwl", "--json", "--root", dir]);
      const fallbackWithDomain = JSON.parse(stdout.trim());
      assert.ok(fallbackWithDomain.length > 0, "Fallback probe must return candidate files");
      assert.strictEqual(fallbackWithDomain[0].file, "src/theme.ts");
      assert.strictEqual(fallbackWithDomain[0].is_fallback, true);
      assert.strictEqual(fallbackWithDomain[0].fallback_anchor, "useTheme");

      // Without domain (--no-domain): fallback probe is bypassed, returns 0 results
      stdout = "";
      await runCli(["search", "Project NightOwl", "--no-domain", "--json", "--root", dir]);
      const fallbackWithoutDomain = JSON.parse(stdout.trim());
      assert.strictEqual(fallbackWithoutDomain.length, 0);
    } finally {
      console.log = origLog;
    }
  } finally {
    cleanup();
  }
});

test("DomainOntology: Partial words, acronym stems, hyphen-tolerant jargon & polysemy guard", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-domain-partial-");
  try {
    const domainData = {
      domain: "test-partial",
      entities: {
        bm25f_ranking: {
          definition: "BM25F probabilistic ranking",
          business_terms: ["bm25", "bm25f scoring", "field weights"],
          team_jargon: ["BM25-CORE", "field-boost"],
          architectural_concepts: ["HyperSeekEngine", "BM25FScorer"],
          code_anchors: ["buildIndex", "search"],
        },
        theme_preference: {
          definition: "User theme",
          business_terms: ["dark mode", "light mode"],
          team_jargon: ["UI-THEME"],
          architectural_concepts: ["ThemeProvider"],
          code_anchors: ["useTheme"],
        },
        ubiquitous_language_mapping: {
          definition: "Domain mapping",
          business_terms: ["ddr", "domain driven retrieval"],
          team_jargon: ["DDR-MAPPER"],
          architectural_concepts: ["UbiquitousLanguageMapper"],
          code_anchors: ["matchEntities"],
        },
      },
      acronyms: {
        BM25F: "best matching 25 field weighted probabilistic ranking",
        DDR: "domain driven retrieval",
        ULM: "ubiquitous language mapper",
        AST: "abstract syntax tree",
      },
    };
    fs.writeFileSync(path.join(dir, "hyperseek-domain.json"), JSON.stringify(domainData, null, 2), "utf8");

    const ontology = new DomainOntology(dir);
    assert.strictEqual(ontology.load(), true);

    // 1. Valid exact query: "bm25" matches entity with canonical business term "bm25"
    const bm25Match = ontology.matchEntities(["bm25"], "bm25");
    assert.ok(bm25Match.length > 0, "Query 'bm25' must match bm25f_ranking entity");
    assert.strictEqual(bm25Match[0].name, "bm25f_ranking");

    // 2. Acronym expansion correlation: "ddr" expands to "domain driven retrieval", activating entity
    const ddrMatch = ontology.matchEntities(["ddr"], "ddr");
    assert.ok(ddrMatch.length > 0, "Acronym query 'ddr' must match ubiquitous_language_mapping");
    assert.strictEqual(ddrMatch[0].name, "ubiquitous_language_mapping");

    // 3. Hyphen-normalized jargon: "bm25 core" matches "BM25-CORE"
    const jargonMatch = ontology.matchEntities(["bm25", "core"], "bm25 core");
    assert.ok(jargonMatch.length > 0, "Query 'bm25 core' must match BM25-CORE jargon");
    assert.strictEqual(jargonMatch[0].name, "bm25f_ranking");

    // 4. Polysemy Guard: Single generic dictionary word "mode" must NOT trigger "dark mode"
    const modeMatch = ontology.matchEntities(["mode"], "mode");
    assert.deepStrictEqual(modeMatch, [], "Single generic word 'mode' must NOT activate 'dark mode'");

    // 5. Multi-word phrase: "dark mode" activates theme_preference
    const darkModeMatch = ontology.matchEntities(["dark", "mode"], "dark mode");
    assert.ok(darkModeMatch.length > 0, "Exact phrase 'dark mode' must activate theme_preference");
    assert.strictEqual(darkModeMatch[0].name, "theme_preference");

    // 6. Adversarial False-Positive Defenses: Generic dictionary words must NOT activate entities
    assert.deepStrictEqual(ontology.matchEntities(["asterisk"], "asterisk"), [], "'asterisk' must not match 'AST'");
    assert.deepStrictEqual(ontology.matchEntities(["core"], "core"), [], "'core' must not match 'BM25-CORE'");
    assert.deepStrictEqual(ontology.matchEntities(["tree"], "tree"), [], "'tree' must not match 'SYM-TREE'");
    assert.deepStrictEqual(ontology.matchEntities(["call"], "call"), [], "'call' must not match 'caller callee map'");
    assert.deepStrictEqual(ontology.matchEntities(["gate"], "gate"), [], "'gate' must not match compound gates");
    assert.deepStrictEqual(ontology.matchEntities(["trip"], "trip"), [], "'trip' must not match 'BREAKER-TRIP'");
  } finally {
    cleanup();
  }
});

test("Regression (PR-05): DomainOntology mutations preserve languages and extensions", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-ontology-lang-persist-");
  try {
    const domainData = {
      $schema: "https://hyperseek.dev/schemas/domain-v1.json",
      version: 1,
      domain: "polyglot-service",
      languages: ["rust", "solidity"],
      extensions: [".rs", ".sol"],
      entities: {
        order: {
          definition: "Order processing entity",
          business_terms: ["order", "purchase"],
          team_jargon: [],
          architectural_concepts: [],
          code_anchors: ["processOrder"],
        },
      },
      acronyms: {},
    };
    fs.writeFileSync(path.join(dir, "hyperseek-domain.json"), JSON.stringify(domainData, null, 2), "utf8");

    const ontology = new DomainOntology(dir);
    assert.strictEqual(ontology.load(), true);
    assert.deepStrictEqual(ontology.languages, ["rust", "solidity"]);
    assert.deepStrictEqual(ontology.extensions, [".rs", ".sol"]);

    // Mutate ontology by adding a new entity and saving
    ontology.addEntity("payment", {
      definition: "Payment settlement",
      business_terms: ["settlement"],
      code_anchors: ["processPayment"],
    });
    ontology.save();

    // Reload from disk into a fresh instance
    const reloaded = new DomainOntology(dir);
    assert.strictEqual(reloaded.load(), true);
    assert.deepStrictEqual(reloaded.languages, ["rust", "solidity"], "languages array must survive round-trip save");
    assert.deepStrictEqual(reloaded.extensions, [".rs", ".sol"], "extensions array must survive round-trip save");
    assert.ok(reloaded.entities.payment, "Newly added entity must exist");
    assert.ok(reloaded.entities.order, "Original entity must exist");
  } finally {
    cleanup();
  }
});

test("Regression (R2-03): Deleting domain configuration clears stale language filters on rebuild", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-domain-reset-");
  try {
    writeFixtureFile(dir, "src/main.rs", "fn main() {}");
    writeFixtureFile(dir, "src/app.js", "function app() {}");

    const domainPath = path.join(dir, "hyperseek-domain.json");
    fs.writeFileSync(
      domainPath,
      JSON.stringify({
        domain: "rust-service",
        languages: ["rust"],
        entities: {},
      }),
      "utf8"
    );

    const engine = new HyperSeekEngine({ rootDir: dir });
    const initialEntries = engine.buildIndex();
    assert.strictEqual(initialEntries.length, 1, "Initial index should restrict to rust files based on domain config");
    assert.strictEqual(initialEntries[0].file, "src/main.rs");

    // Delete the domain configuration file
    fs.unlinkSync(domainPath);

    // Rebuild on the EXACT SAME engine instance
    const rebuiltEntries = engine.buildIndex();
    const indexedFiles = rebuiltEntries.map((e) => e.file).sort();
    assert.deepStrictEqual(
      indexedFiles,
      ["src/app.js", "src/main.rs"],
      "Deleting domain file must clear domain language filters on subsequent rebuilds"
    );
  } finally {
    cleanup();
  }
});

test("loadDomain: unified loading from root or fallback with safety checks", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-load-domain-");
  try {
    // 1. When absent, returns null
    assert.strictEqual(loadDomain(dir), null);

    // 2. Primary path: hyperseek-domain.json
    const primaryPayload = {
      domain: "primary-test",
      entities: { user: { definition: "A user entity", code_anchors: [] } },
      enrichments: { "user.ts": { tier: "core" } },
      pipelines: [{ name: "auth-flow", steps: ["login"] }],
    };
    fs.writeFileSync(path.join(dir, "hyperseek-domain.json"), JSON.stringify(primaryPayload), "utf8");
    const loadedPrimary = loadDomain(dir);
    assert.ok(loadedPrimary);
    assert.strictEqual(loadedPrimary.domain, "primary-test");
    assert.strictEqual(loadedPrimary.entities.user.definition, "A user entity");
    assert.deepStrictEqual(loadedPrimary.enrichments["user.ts"], { tier: "core" });
    assert.deepStrictEqual(loadedPrimary.pipelines, [{ name: "auth-flow", steps: ["login"] }]);

    // Remove primary file
    fs.unlinkSync(path.join(dir, "hyperseek-domain.json"));

    // 3. Fallback path: .hyperseek/domain.json
    const dotDir = path.join(dir, ".hyperseek");
    fs.mkdirSync(dotDir, { recursive: true });
    const fallbackPayload = { domain: "fallback-test", entities: {} };
    fs.writeFileSync(path.join(dotDir, "domain.json"), JSON.stringify(fallbackPayload), "utf8");
    const loadedFallback = loadDomain(dir);
    assert.ok(loadedFallback);
    assert.strictEqual(loadedFallback.domain, "fallback-test");

    // 4. Exceeds MAX_DOMAIN_FILE_SIZE cap -> returns null
    const largeContent = JSON.stringify({ domain: "huge", padding: "x".repeat(MAX_DOMAIN_FILE_SIZE + 100) });
    fs.writeFileSync(path.join(dotDir, "domain.json"), largeContent, "utf8");
    assert.strictEqual(loadDomain(dir), null);

    // 5. Corrupted JSON -> returns null fail-soft
    fs.writeFileSync(path.join(dotDir, "domain.json"), "{ invalid-json...", "utf8");
    assert.strictEqual(loadDomain(dir), null);
  } finally {
    cleanup();
  }
});

test("DomainOntology: constructor performs zero disk I/O and defers load", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-ont-zero-io-");
  try {
    fs.writeFileSync(
      path.join(dir, "hyperseek-domain.json"),
      JSON.stringify({ domain: "deferred-test", entities: { a: { definition: "test" } } }),
      "utf8"
    );

    const ont = new DomainOntology(dir);
    assert.strictEqual(ont.loaded, false, "Constructor must not load domain from disk");
    assert.strictEqual(ont.domain, "unspecified", "Domain must be default unspecified prior to load");
    assert.strictEqual(Object.keys(ont.entities).length, 0, "Entities must be empty prior to load");

    // Explicit load reads from disk
    assert.strictEqual(ont.load(), true);
    assert.strictEqual(ont.loaded, true);
    assert.strictEqual(ont.domain, "deferred-test");
    assert.ok(ont.entities.a);

    // Empty workspaceDir does not fall back to process.cwd()
    const emptyOnt = new DomainOntology("");
    assert.strictEqual(emptyOnt.workspaceDir, "");
    assert.strictEqual(emptyOnt.load(), false);
  } finally {
    cleanup();
  }
});



function matchFixture(t, entities, acronyms = {}) {
  const { dir, cleanup } = createTempWorkspace();
  t.after(cleanup);
  writeFixtureFile(dir, "hyperseek-domain.json", JSON.stringify({ entities, acronyms }));
  const ontology = new DomainOntology(dir);
  return query => ontology.matchEntities(tokenize(query), query).map(m => m.matchedTerm);
}

test("overlapping business terms select the same eligible term in all 24 orders", t => {
  function permutations(words) {
    if (!words.length) return [[]];
    return words.flatMap((word, i) =>
      permutations(words.filter((_, j) => i !== j)).map(rest => [word, ...rest]));
  }
  const orders = permutations(["charge", "hold", "charge hold", "charge hold tests"]);
  const entities = Object.fromEntries(orders.map((business_terms, i) => ["payment" + i, { business_terms }]));
  const match = matchFixture(t, entities);
  for (const query of ["charge hold tests", "tests for charge hold", "tests hold charge"]) {
    assert.deepEqual(match(query), Array(24).fill("charge hold tests"), query);
  }
  assert.deepEqual(match("charge hold"), Array(24).fill("charge hold"));
});

test("intent-incompatible terms cannot block acronyms, jargon or entity names", t => {
  const match = matchFixture(t, {
    billing: { business_terms: ["charge hold", "charge hold tests"] },
    payment: { business_terms: ["charge hold"], team_jargon: ["charge hold", "charge hold tests"] },
    charge_hold_tests: { business_terms: ["charge hold"] },
  }, { CHT: "charge hold tests" });
  assert.deepEqual(match("CHT tests"), ["charge hold tests"]);
  assert.deepEqual(match("charge hold tests"), ["charge hold tests", "charge hold tests", "charge_hold_tests"]);
});

test("explicit test identifiers use the same word boundaries as the query", t => {
  for (const term of ["chargeHoldTests", "ChargeHoldTests", "charge_hold_tests", "charge-hold-tests"]) {
    const match = matchFixture(t, { billing: { business_terms: ["charge hold", term] } });
    assert.deepEqual(match(term), [term]);
    assert.deepEqual(match("charge hold tests"), [term]);
  }
});

test("match selection preserves exact precedence and uses stable ties within a category", t => {
  for (const reverse of [false, true]) {
    const order = terms => reverse ? terms.reverse() : terms;
    const match = matchFixture(t, {
      billing: { business_terms: order(["hold tests", "charge hold tests"]) },
      review: { business_terms: order(["review tests", "hold tests"]) },
      checks: { team_jargon: order(["hold tests", "charge hold tests"]) },
    });
    assert.deepEqual(match("charge hold tests review tests"), ["charge hold tests", "hold tests", "charge hold tests"]);
    assert.deepEqual(match("hold tests for charge"), ["hold tests", "hold tests", "hold tests"]);
  }
});

test("equal normalized aliases use a stable spelling and exclude filler words from specificity", t => {
  for (const terms of [["charge-hold", "charge_hold"], ["charge_hold", "charge-hold"]]) {
    const match = matchFixture(t, {
      billing: { business_terms: terms },
      payment: { business_terms: ["the charge hold", "charge hold"] },
      audit: { business_terms: ["charge hold"], team_jargon: ["the charge hold"] },
    });
    assert.deepEqual(match("the charge hold"), ["charge-hold", "charge hold", "charge hold"]);
  }
});

test("identifier queries recover explicit test jargon and entity names", t => {
  const match = matchFixture(t, {
    billing: { business_terms: ["charge hold"], team_jargon: ["charge hold tests"] },
    charge_hold_tests: { business_terms: ["charge hold"] },
  });
  for (const query of ["chargeHoldTests", "ChargeHoldTests", "charge_hold_tests", "charge-hold-tests"]) {
    assert.deepEqual(match(query), ["charge hold tests", "charge_hold_tests"], query);
  }
});

test("intent normalization does not add missing stop words to ordinary identifier queries", t => {
  const match = matchFixture(t, { export_data: { business_terms: ["convert object to text"] } });
  assert.deepEqual(match("convertObjectToText"), []);
  assert.deepEqual(match("convert object to text"), ["convert object to text"]);
});
