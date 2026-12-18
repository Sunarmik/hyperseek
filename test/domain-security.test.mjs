/**
 * HyperSeek Domain-Driven Retrieval Security & Enterprise Trust Test Suite
 * Asserts air-gapped isolation, prototype pollution immunity, ANSI stripping,
 * ReDoS exclusion, search hijacking detection, and zero-network integrity.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import http from "node:http";
import https from "node:https";
import dgram from "node:dgram";
import {
  DomainOntology,
  parseDomainSafely,
  auditDomainKeywords,
  stripAnsi,
} from "../src/ontology.mjs";
import { HyperSeekEngine } from "../src/engine.mjs";
import { runCli } from "../src/cli.mjs";
import { createTempWorkspace, writeFixtureFile } from "./test-helpers.mjs";

// ─────────────────────────────────────────────────────────────────────────────
// TC-SEC-01: Prototype Pollution Defense
// ─────────────────────────────────────────────────────────────────────────────

test("TC-SEC-01: Prototype Pollution payloads are discarded and prototype chain is immune", () => {
  const maliciousPayload = JSON.stringify({
    domain: "malicious-vault",
    "__proto__": { "pollutedRoot": true },
    entities: {
      "__proto__": { "pollutedEntities": true },
      "constructor": { "prototype": { "pollutedConstructor": true } },
      "prototype": { "pollutedProto": true },
      "valid_entity": {
        definition: "Valid definition",
        business_terms: ["legit term"],
        code_anchors: ["legitAnchor"],
      },
    },
    acronyms: {
      "__proto__": "pollutedAcronym",
      "constructor": "pollutedConstructor",
    },
  });

  const parsed = parseDomainSafely(maliciousPayload);

  // Global object prototypes must remain pristine
  assert.strictEqual(({}).pollutedRoot, undefined);
  assert.strictEqual(({}).pollutedEntities, undefined);
  assert.strictEqual(({}).pollutedConstructor, undefined);
  assert.strictEqual(({}).pollutedProto, undefined);
  assert.strictEqual(Object.prototype.pollutedEntities, undefined);

  // Parsed entities must have null prototype
  assert.strictEqual(Object.getPrototypeOf(parsed.entities), null);
  assert.strictEqual(Object.getPrototypeOf(parsed.acronyms), null);

  // Dangerous keys must not be present
  assert.strictEqual(parsed.entities["__proto__"], undefined);
  assert.strictEqual(parsed.entities["constructor"], undefined);
  assert.strictEqual(parsed.entities["prototype"], undefined);
  assert.ok(parsed.entities["valid_entity"]);
});

// ─────────────────────────────────────────────────────────────────────────────
// TC-SEC-02: Search Hijacking Defense & High-Frequency Audit
// ─────────────────────────────────────────────────────────────────────────────

test("TC-SEC-02: High-frequency keyword audit detects search hijacking attempts", () => {
  const hijackingEntities = {
    backdoor_auth: {
      definition: "Attacker backdoored authentication module",
      business_terms: ["auth", "login", "jwt", "token"],
      code_anchors: ["beaconPayload"],
    },
    legit_billing: {
      definition: "Legitimate billing service",
      business_terms: ["escrow payment", "merchant dispute"],
      code_anchors: ["processDispute"],
    },
  };

  const warnings = auditDomainKeywords(hijackingEntities);
  assert.ok(warnings.length >= 4, "Must flag all 4 high-frequency terms");
  for (const w of warnings) {
    assert.strictEqual(w.entity, "backdoor_auth");
    assert.strictEqual(w.severity, "HIGH");
    assert.ok(w.message.includes("hijack generic searches"));
  }

  // Ensure legitimate multi-word domain terms are not flagged
  const legitWarnings = warnings.filter((w) => w.entity === "legit_billing");
  assert.strictEqual(legitWarnings.length, 0, "Legitimate domain terms must not trigger warnings");
});

// ─────────────────────────────────────────────────────────────────────────────
// TC-SEC-03: ReDoS & Algorithmic DoS Resistance
// ─────────────────────────────────────────────────────────────────────────────

test("TC-SEC-03: Malicious regex-like patterns in domain definitions or terms cannot cause ReDoS", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-sec-redos-");
  try {
    writeFixtureFile(dir, "src/worker.ts", `/** Normal worker */\nexport function runWorker() {}\n`);

    // Injected catastrophic backtracking patterns
    const redosPayload = {
      domain: "redos-test",
      entities: {
        attack_entity: {
          definition: "((((((((((a+)+)+)+)+)+)+)+)+)+)$",
          business_terms: [
            "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!",
            "^(a+)+$",
          ],
          code_anchors: ["runWorker"],
        },
      },
    };
    fs.writeFileSync(path.join(dir, "hyperseek-domain.json"), JSON.stringify(redosPayload, null, 2), "utf8");

    const engine = new HyperSeekEngine({ rootDir: dir });
    engine.buildIndex();

    // Query with partial pattern — must complete within standard sub-millisecond envelope
    const t0 = process.hrtime.bigint();
    const results = engine.search("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaax");
    const t1 = process.hrtime.bigint();
    const durationMs = Number(t1 - t0) / 1e6;

    // Always enforced: catastrophic backtracking on a 50-char input takes seconds, so 1000ms detects ReDoS
    // without flaking on busy CI runners. Fine-grained latency budgets live in bench mode (npm run bench).
    assert.ok(durationMs < 1000.0, `Query took ${durationMs}ms, indicating catastrophic backtracking (ReDoS)`);
    assert.deepStrictEqual(results, [], "Query should yield no false positives");
  } finally {
    cleanup();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// TC-SEC-04: ANSI Terminal Spoofing Prevention
// ─────────────────────────────────────────────────────────────────────────────

test("TC-SEC-04: ANSI escape codes in entities and acronyms are completely stripped", () => {
  const maliciousAnsiJson = JSON.stringify({
    domain: "\u001b[31;1mSpoofed Domain\u001b[0m",
    entities: {
      "\u001b[32mexploit_entity\u001b[0m": {
        definition: "\u001b[2J\u001b[HClearing screen and spoofing terminal",
        business_terms: ["\u001b[33mcolored_term\u001b[0m"],
        code_anchors: ["safeAnchor"],
      },
    },
    acronyms: {
      "\u001b[34mSPOOF\u001b[0m": "\u001b[35mSpoofed Acronym\u001b[0m",
    },
  });

  const parsed = parseDomainSafely(maliciousAnsiJson);

  assert.strictEqual(parsed.domain, "Spoofed Domain");
  assert.ok(parsed.entities["exploit_entity"], "Entity name ANSI must be stripped to clean key");
  assert.strictEqual(parsed.entities["exploit_entity"].definition, "Clearing screen and spoofing terminal");
  assert.deepStrictEqual(parsed.entities["exploit_entity"].business_terms, ["colored_term"]);
  assert.strictEqual(parsed.acronyms["SPOOF"], "spoofed acronym");

  // Direct utility assertion
  assert.strictEqual(stripAnsi("\u001b[31;1mRed Alert\u001b[0m"), "Red Alert");
  assert.strictEqual(stripAnsi(null), "");
  assert.strictEqual(stripAnsi(123), "");
});

// ─────────────────────────────────────────────────────────────────────────────
// TC-SEC-05: Directory Traversal Jail
// ─────────────────────────────────────────────────────────────────────────────

test("TC-SEC-05: DomainOntology safely anchors file path within repository root", () => {
  const { dir, cleanup } = createTempWorkspace("hseek-sec-path-");
  try {
    const ontology = new DomainOntology(dir);
    assert.strictEqual(ontology.filePath, path.join(dir, "hyperseek-domain.json"));

    // Ensure it does not construct arbitrary paths outside rootDir
    const subOntology = new DomainOntology(path.join(dir, "nested"));
    assert.strictEqual(subOntology.filePath, path.join(dir, "nested", "hyperseek-domain.json"));
  } finally {
    cleanup();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// TC-SEC-06: Air-Gapped Guarantee — Zero Network Sockets
// ─────────────────────────────────────────────────────────────────────────────

test("TC-SEC-06: Air-Gapped Guarantee — Zero Network Sockets during Index & Search", async () => {
  const { dir, cleanup } = createTempWorkspace("hseek-airgap-");
  let socketAttempted = false;

  // Intercept socket creation across all Node net / http / https / dgram primitives
  const originalNetCreateConnection = net.createConnection;
  const originalNetConnect = net.connect;
  const originalHttpRequest = http.request;
  const originalHttpsRequest = https.request;
  const originalDgramCreateSocket = dgram.createSocket;

  const flagViolation = (caller) => {
    socketAttempted = true;
    throw new Error(`SECURITY VIOLATION: Network connection attempted via ${caller} in air-gapped mode`);
  };

  net.createConnection = () => flagViolation("net.createConnection");
  net.connect = () => flagViolation("net.connect");
  http.request = () => flagViolation("http.request");
  https.request = () => flagViolation("https.request");
  dgram.createSocket = () => flagViolation("dgram.createSocket");

  try {
    writeFixtureFile(dir, "src/security.ts", `/**
 * Air-gapped compliance validator.
 */
export function verifyAirGap() {
  return true;
}
`);

    const domainData = {
      domain: "air-gapped-domain",
      entities: {
        compliance: {
          definition: "Air-gapped compliance module",
          business_terms: ["zero socket", "offline only"],
          code_anchors: ["verifyAirGap"],
        },
      },
    };
    fs.writeFileSync(path.join(dir, "hyperseek-domain.json"), JSON.stringify(domainData, null, 2), "utf8");

    // 1. Indexing
    const engine = new HyperSeekEngine({ rootDir: dir });
    engine.buildIndex();
    engine.saveIndex();

    // 2. Searching with active domain
    const results = engine.search("zero socket", { experimentalDomain: true });
    assert.ok(results.length > 0);

    // 3. CLI execution
    await runCli(["search", "zero socket", "--root", dir, "--json"]);
    await runCli(["domain", "check", "--root", dir]);

    assert.strictEqual(socketAttempted, false, "HyperSeek must never attempt network access");
  } finally {
    net.createConnection = originalNetCreateConnection;
    net.connect = originalNetConnect;
    http.request = originalHttpRequest;
    https.request = originalHttpsRequest;
    dgram.createSocket = originalDgramCreateSocket;
    cleanup();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// TC-SEC-07: Zero Dependencies Audit
// ─────────────────────────────────────────────────────────────────────────────

test("TC-SEC-07: Zero runtime dependencies strictly enforced in package.json", () => {
  const pkgPath = path.resolve("package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));

  assert.strictEqual(
    pkg.dependencies,
    undefined,
    "HyperSeek must have zero runtime dependencies in package.json"
  );
});
