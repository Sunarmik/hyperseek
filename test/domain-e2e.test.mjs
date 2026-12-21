/**
 * HyperSeek Domain-Driven Retrieval (DDR) End-to-End Test Matrix
 * Covers CLI permutations, symbol extraction, bidirectional references,
 * multiplier calculus, in-place annotations, and adversarial resilience.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { HyperSeekEngine } from "../src/engine.mjs";
import { runCli } from "../src/cli.mjs";
import { createTempWorkspace, writeFixtureFile } from "./test-helpers.mjs";

// ─────────────────────────────────────────────────────────────────────────────
// 1. Intra-File Symbol & Anchor Extraction
// ─────────────────────────────────────────────────────────────────────────────

test("E2E TC-SYM-01 & TC-SYM-02: JS exported symbols and class methods extracted and boosted", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-sym-e2e-");
  try {
    writeFixtureFile(dir, "src/theme/use-theme.ts", `/**
 * Theme restoration hook.
 */
export function useTheme() {
  return "dark";
}
export function applyAppearanceMode() {}
`);

    writeFixtureFile(dir, "src/theme/manager.ts", `/**
 * Theme manager class.
 */
export class ThemeManager {
  useTheme() {
    return "light";
  }
}
`);

    const domainData = {
      domain: "sym-test",
      entities: {
        theme_preference: {
          definition: "User appearance mode",
          business_terms: ["theme preference", "dark mode"],
          code_anchors: ["applyAppearanceMode", "useTheme"],
        },
      },
    };
    fs.writeFileSync(path.join(dir, "hyperseek-domain.json"), JSON.stringify(domainData, null, 2), "utf8");

    const engine = new HyperSeekEngine({ rootDir: dir });
    const entries = engine.buildIndex();

    const hookEntry = entries.find((e) => e.file.includes("use-theme.ts"));
    assert.ok(hookEntry.symbols.includes("useTheme"), "Must contain useTheme symbol");
    assert.ok(hookEntry.symbols.includes("applyAppearanceMode"), "Must contain applyAppearanceMode symbol");

    const classEntry = entries.find((e) => e.file.includes("manager.ts"));
    assert.ok(classEntry.symbols.includes("ThemeManager"), "Must contain ThemeManager class symbol");
    assert.ok(classEntry.symbols.includes("useTheme"), "Must contain useTheme method symbol");

    const results = engine.search("theme preference");
    assert.ok(results.length >= 2);
    for (const r of results) {
      assert.ok(r.entry.domain_matches, "All anchor-bearing files must have domain_matches");
      assert.strictEqual(r.entry.domain_matches[0].multiplier, 1.50);
    }
  } finally {
    cleanup();
  }
});

test("end session boosts the anchor across filler words, word order and plurals", async (t) => {
  const { dir, cleanup } = createTempWorkspace();
  t.after(cleanup);
  writeFixtureFile(dir, "auth.ts", "export function closeSession(sessions) {}");
  writeFixtureFile(dir, "list.ts", "export function listSession(sessions) {}");
  writeFixtureFile(dir, "hyperseek-domain.json", JSON.stringify({
    domain: "auth",
    entities: {
      logout: { business_terms: ["end session"], code_anchors: ["closeSession"] },
    },
  }));
  const engine = new HyperSeekEngine({ rootDir: dir });
  engine.buildIndex();
  const original = "how does a user log out and end their session";
  for (const query of [
    original,
    "session end", "end the sessions", "end a session", "end an active session", "end session",
  ]) {
    const baseline = engine.search(query, { noDomain: true });
    const results = engine.search(query);
    assert.equal(baseline.length, 2, query);
    for (const before of baseline) {
      const hit = results.find(r => r.entry.file === before.entry.file);
      const anchored = before.entry.file === "auth.ts";
      assert.equal(hit.entry.domain_matches?.[0].multiplier, anchored ? 1.5 : undefined, query);
      assert.ok(Math.abs(hit.score / before.score - (anchored ? 1.5 : 1)) < 1e-12, query);
    }
  }
  assert.deepEqual(engine.domainOntology.matchEntities(["session"], "session"), []);
  const lines = [];
  await runCli(["search", original, "--root", dir, "--explain-ontology"], {
    log: line => lines.push(line), error: assert.fail,
  });
  assert.match(lines.join("\n"), /Matched Query Terms: \["end session"\]/);
  assert.match(lines.join("\n"), /boosted 1\.50x \(anchor: closeSession\)/);
});

test("log out requires both words and an exact term wins over reordered words", (t) => {
  const { dir, cleanup } = createTempWorkspace();
  t.after(cleanup);
  writeFixtureFile(dir, "hyperseek-domain.json", JSON.stringify({
    domain: "auth",
    entities: {
      user_session_logout: { business_terms: ["end session", "log out"] },
    },
  }));
  const { domainOntology } = new HyperSeekEngine({ rootDir: dir });
  assert.deepEqual(domainOntology.matchEntities(["log"], "log"), []);
  const matches = domainOntology.matchEntities(["session", "end", "log"], "session end and log out");
  assert.equal(matches[0].matchedTerm, "log out");
});

test("E2E TC-SYM-03 & TC-SYM-04: Python function symbol extracted and Markdown non-code symbol empty", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-py-sym-");
  try {
    writeFixtureFile(dir, "services/billing/reconcile.py", `"""
Dispute and merchant settlement service.
"""
def reverse_merchant_credit(txn_id):
    pass
`);

    writeFixtureFile(dir, "docs/billing.md", `---
title: Billing Architecture
---
# Billing Architecture
Executive guide to merchant credit.
`);

    const engine = new HyperSeekEngine({ rootDir: dir });
    const entries = engine.buildIndex();

    const pyEntry = entries.find((e) => e.file.endsWith(".py"));
    assert.ok(pyEntry.symbols.includes("reverse_merchant_credit"), "Python symbol must be extracted");

    const mdEntry = entries.find((e) => e.file.endsWith(".md"));
    assert.strictEqual(mdEntry.symbols, undefined, "Markdown file must have undefined symbols");
  } finally {
    cleanup();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Bidirectional Graph Verification
// ─────────────────────────────────────────────────────────────────────────────

test("E2E TC-REF-01 & TC-REF-02: Inbound anchor reference and circular dependency stability", async () => {
  const { dir, cleanup } = createTempWorkspace("hseek-ref-e2e-");
  try {
    writeFixtureFile(dir, "src/theme/core.ts", `/**
 * Core theme provider.
 */
import { helperTheme } from "./helper.mjs";
export function useTheme() {
  return helperTheme();
}
`);

    writeFixtureFile(dir, "src/theme/helper.ts", `/**
 * Helper theme util.
 */
import { useTheme } from "./core.mjs";
export function helperTheme() {
  return "ok";
}
`);

    const domainData = {
      domain: "ref-test",
      entities: {
        theme_preference: {
          definition: "Theme mode",
          business_terms: ["theme preference"],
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
      await runCli(["refs", "src/theme/core.ts", "--root", dir, "--json"]);
      const refData = JSON.parse(stdout.trim());
      assert.ok(refData.referenced_by.some((r) => r.includes("helper.ts")), "Helper must be in referenced_by");

      // Verify search doesn't infinite loop on circular dependency
      stdout = "";
      await runCli(["search", "theme preference", "--root", dir, "--json"]);
      const searchData = JSON.parse(stdout.trim());
      assert.ok(searchData.length >= 2, "Search must return results cleanly");
    } finally {
      console.log = origLog;
    }
  } finally {
    cleanup();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Multiplier Calculus Verification
// ─────────────────────────────────────────────────────────────────────────────

test("E2E TC-FDB-01, TC-FDB-02, TC-FDB-03: Combined domain and feedback multipliers & domain immutability", async () => {
  const { dir, cleanup } = createTempWorkspace("hseek-calc-e2e-");
  try {
    writeFixtureFile(dir, "src/theme/use-theme.ts", `/**
 * Canonical theme restoration hook.
 */
export function useTheme() {
  return "dark";
}
`);

    const domainData = {
      domain: "calc-test",
      entities: {
        theme_preference: {
          definition: "Theme preference",
          business_terms: ["theme preference"],
          code_anchors: ["useTheme"],
        },
      },
    };
    const domainFilePath = path.join(dir, "hyperseek-domain.json");
    fs.writeFileSync(domainFilePath, JSON.stringify(domainData, null, 2), "utf8");
    const domainHashBefore = crypto.createHash("sha256").update(fs.readFileSync(domainFilePath)).digest("hex");

    const engine = new HyperSeekEngine({ rootDir: dir });
    engine.buildIndex();
    engine.saveIndex();

    // 1. Base search with domain boost (1.50x)
    const baseResults = engine.search("theme preference");
    const baseScoreWithDomain = baseResults[0].score;

    // 2. Search without domain boost (pure BM25F)
    const pureResults = engine.search("theme preference", { noDomain: true });
    const pureBM25FScore = pureResults[0].score;

    assert.strictEqual(
      Number((pureBM25FScore * 1.50).toFixed(4)),
      Number(baseScoreWithDomain.toFixed(4)),
      "Domain score must equal pure score * 1.50"
    );

    // 3. Apply positive feedback: 1.50 * 1.30 = 1.95x pure score
    await runCli(["feedback", "src/theme/use-theme.ts", "Primary theme hook", "--positive", "--query", "theme preference", "--root", dir]);
    const posResults = engine.search("theme preference");
    assert.strictEqual(
      Number((pureBM25FScore * 1.50 * 1.30).toFixed(4)),
      Number(posResults[0].score.toFixed(4)),
      "Combined score must equal pure * 1.50 * 1.30 = pure * 1.95"
    );

    // 4. Verify domain file immutability after feedback
    const domainHashAfter = crypto.createHash("sha256").update(fs.readFileSync(domainFilePath)).digest("hex");
    assert.strictEqual(domainHashBefore, domainHashAfter, "Feedback must not alter hyperseek-domain.json");

    // 5. Apply negative feedback: reset feedback file first to isolate negative signal
    fs.rmSync(path.join(dir, "hyperseek-feedback.json"));
    await runCli(["feedback", "src/theme/use-theme.ts", "Deprecated hook", "--negative", "--query", "theme preference", "--root", dir]);
    const negResults = engine.search("theme preference");
    assert.strictEqual(
      Number((pureBM25FScore * 1.50 * 0.50).toFixed(4)),
      Number(negResults[0].score.toFixed(4)),
      "Combined score with negative feedback must equal pure * 1.50 * 0.50 = pure * 0.75"
    );
  } finally {
    cleanup();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. In-Place Annotation Verification
// ─────────────────────────────────────────────────────────────────────────────

test("E2E TC-ANN-01 & TC-ANN-02: Surgical annotation and filtered domain search", async () => {
  const { dir, cleanup } = createTempWorkspace("hseek-ann-e2e-");
  try {
    writeFixtureFile(dir, "src/auth/login.ts", `/**
 * Core authentication handler.
 */
export function authenticateUser() {}
`);

    writeFixtureFile(dir, "src/auth/mock-login.ts", `/**
 * Mock authentication handler for test suite.
 */
export function authenticateUser() {}
`);

    const domainData = {
      domain: "ann-test",
      entities: {
        authentication: {
          definition: "Auth service",
          business_terms: ["user login"],
          code_anchors: ["authenticateUser"],
        },
      },
    };
    fs.writeFileSync(path.join(dir, "hyperseek-domain.json"), JSON.stringify(domainData, null, 2), "utf8");

    await runCli(["index", dir]);

    // Annotate login.ts as tier=critical
    await runCli(["annotate", "src/auth/login.ts", "tier", "critical", "--root", dir]);

    // Search with filter tier=critical
    let stdout = "";
    const origLog = console.log;
    console.log = (...args) => { stdout += args.join(" ") + "\n"; };

    try {
      await runCli(["search", "user login", "--filter", "tier=critical", "--root", dir, "--json"]);
      const filteredResults = JSON.parse(stdout.trim());
      assert.strictEqual(filteredResults.length, 1, "Only annotated file should match filter");
      assert.strictEqual(filteredResults[0].file, "src/auth/login.ts");
      assert.strictEqual(filteredResults[0].custom.tier, "critical");
      assert.ok(filteredResults[0].domain_matches, "Domain match boost should still apply to filtered file");
    } finally {
      console.log = origLog;
    }
  } finally {
    cleanup();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Core CLI Search Permutations
// ─────────────────────────────────────────────────────────────────────────────

test("E2E TC-PERM-01 to TC-PERM-06: CLI formats, fallback probe, and polysemy guard", async () => {
  const { dir, cleanup } = createTempWorkspace("hseek-perm-e2e-");
  try {
    writeFixtureFile(dir, "src/theme/theme-hook.ts", `/**
 * Visual styling theme hook.
 */
export function useTheme() {
  return "dark";
}
`);

    const domainData = {
      domain: "perm-test",
      entities: {
        theme_preference: {
          definition: "Visual theme appearance",
          business_terms: ["dark mode", "light mode", "theme preference"],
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
      // TC-PERM-01: --json schema validation
      stdout = "";
      await runCli(["search", "theme preference", "--root", dir, "--json"]);
      const jsonRes = JSON.parse(stdout.trim());
      assert.ok(jsonRes.length > 0);
      assert.ok(Array.isArray(jsonRes[0].domain_matches));
      assert.strictEqual(jsonRes[0].domain_matches[0].entity, "theme_preference");
      assert.strictEqual(jsonRes[0].domain_matches[0].matched_anchor, "useTheme");
      assert.strictEqual(jsonRes[0].domain_matches[0].multiplier, 1.50);

      // TC-PERM-02: --explain-ontology
      stdout = "";
      await runCli(["search", "theme preference", "--explain-ontology", "--root", dir]);
      assert.ok(stdout.includes("📚 Domain Match: Entity [theme_preference]"));
      assert.ok(stdout.includes("Target Code Anchors: [\"useTheme\"]"));

      // TC-PERM-03: --table format
      stdout = "";
      await runCli(["search", "theme preference", "--table", "--root", dir]);
      assert.ok(stdout.includes("| File"));
      assert.ok(stdout.includes("src/theme/theme-hook.ts"));

      // TC-PERM-04: --no-domain bypass
      stdout = "";
      await runCli(["search", "theme preference", "--no-domain", "--root", dir, "--json"]);
      const noDomainRes = JSON.parse(stdout.trim());
      assert.strictEqual(noDomainRes[0].domain_matches, undefined);

      stdout = "";
      await runCli(["search", "theme preference", "--no-domain", "--explain-ontology", "--root", dir]);
      assert.doesNotMatch(stdout, /Domain Match: Entity|Affinity Boost|boosted/);

      // TC-PERM-05: Fallback Probe for team jargon
      stdout = "";
      await runCli(["search", "Project NightOwl", "--root", dir, "--json"]);
      const fallbackRes = JSON.parse(stdout.trim());
      assert.ok(fallbackRes.length > 0, "Fallback probe must locate target file");
      assert.strictEqual(fallbackRes[0].is_fallback, true);
      assert.strictEqual(fallbackRes[0].fallback_anchor, "useTheme");

      // TC-PERM-06: Polysemy Guard for single word "mode"
      stdout = "";
      await runCli(["search", "mode", "--root", dir, "--json"]);
      const polysemyRes = JSON.parse(stdout.trim());
      for (const hit of polysemyRes) {
        assert.strictEqual(hit.domain_matches, undefined, "Single word 'mode' must not trigger entity 'dark mode'");
      }
    } finally {
      console.log = origLog;
    }
  } finally {
    cleanup();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. Negative & Adversarial Resilience
// ─────────────────────────────────────────────────────────────────────────────

test("E2E TC-NEG-01 to TC-NEG-06: Negative, corrupted, empty, and stopword-only queries", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-neg-e2e-");
  try {
    writeFixtureFile(dir, "src/index.ts", `export const name = "hyperseek";\n`);

    // TC-NEG-01: Missing domain file
    const engineNoDomain = new HyperSeekEngine({ rootDir: dir });
    engineNoDomain.buildIndex();
    const resNoDomain = engineNoDomain.search("hyperseek");
    assert.strictEqual(resNoDomain.length, 1);

    // TC-NEG-02: Corrupted JSON syntax
    fs.writeFileSync(path.join(dir, "hyperseek-domain.json"), `{\n  "entities": { invalid `, "utf8");
    const engineCorrupt = new HyperSeekEngine({ rootDir: dir });
    engineCorrupt.buildIndex();
    const resCorrupt = engineCorrupt.search("hyperseek");
    assert.strictEqual(resCorrupt.length, 1, "Must fail soft and return BM25F results");

    // TC-NEG-05: Empty / whitespace query
    assert.deepStrictEqual(engineNoDomain.search(""), []);
    assert.deepStrictEqual(engineNoDomain.search("   "), []);

    // TC-NEG-06: Stopword-only query
    assert.deepStrictEqual(engineNoDomain.search("the in at on"), []);
  } finally {
    cleanup();
  }
});
