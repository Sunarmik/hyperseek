/**
 * HyperSeek Architecture Explainer - External Generalization & Anti-Echo-Chamber Test Suite
 * Verifies that hseek explain functions dynamically on foreign, un-annotated codebases
 * with zero HyperSeek domain leakage and zero hardcoded workspace constants.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { HyperSeekEngine } from "../src/engine.mjs";
import { buildExplanationModel, renderStudioHtml } from "../src/explain.mjs";
import { buildEngineInMemory } from "./test-helpers.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FIXTURE_ROOT = path.join(__dirname, "fixtures", "generic-workspace");
const REPO_ROOT = path.resolve(__dirname, "..");

test("Generalization: buildExplanationModel on foreign codebase with zero domain files", () => {
  const engine = new HyperSeekEngine({ rootDir: FIXTURE_ROOT });
  engine.buildIndex();

  const model = buildExplanationModel({ rootDir: FIXTURE_ROOT }, engine);

  // 1. Files analyzed
  assert.equal(model.nodes.length, 3, "Should index all 3 fixture modules");

  // 2. Dynamic execution flow pipeline synthesis (zero HyperSeek BM25F leakage)
  assert.ok(Array.isArray(model.pipelines));
  assert.equal(model.pipelines.length, 2, "Foreign workspace must synthesize 2 execution pipelines from symbol calls");
  assert.ok(!model.pipelines.some((p) => p.name.includes("BM25F")), "Must NOT leak BM25F pipeline");
  assert.ok(model.pipelines.some((p) => p.name.includes("Authenticator")), "Must synthesize Authenticator pipeline");
  assert.ok(model.pipelines.some((p) => p.name.includes("Invoice")), "Must synthesize Invoice pipeline");

  // 3. Dynamic Subsystems derived from directory hierarchy
  const loginNode = model.nodes.find((n) => n.file === "auth/login.js");
  assert.ok(loginNode, "auth/login.js must exist in model");
  assert.equal(loginNode.subsystem, "Auth", "Subsystem must be dynamically derived from top directory 'auth'");
  assert.ok(
    loginNode.plain.includes("Authentication module handling user login"),
    "Plain explanation must fall back to JSDoc header comment"
  );
  assert.ok(
    loginNode.analogy.includes("passport control checkpoint"),
    "Analogy must dynamically synthesize software archetype for auth"
  );
  assert.ok(!loginNode.analogy.includes("flight control tower"), "Must not leak HyperSeek flight control tower");

  const invoiceNode = model.nodes.find((n) => n.file === "billing/invoice.js");
  assert.ok(invoiceNode, "billing/invoice.js must exist in model");
  assert.equal(invoiceNode.subsystem, "Billing", "Subsystem must be dynamically derived from top directory 'billing'");
  assert.ok(
    invoiceNode.plain.includes("Billing service calculating invoices"),
    "Plain explanation must fall back to JSDoc header comment"
  );

  const cryptoNode = model.nodes.find((n) => n.file === "utils/crypto.js");
  assert.ok(cryptoNode, "utils/crypto.js must exist in model");
  assert.equal(cryptoNode.subsystem, "Utils", "Subsystem must be dynamically derived from top directory 'utils'");
  assert.ok(
    cryptoNode.plain.includes("Cryptographic helper functions"),
    "Plain explanation must fall back to JSDoc header comment"
  );
});

test("Generalization: renderStudioHtml renders empty-state pipelines card with zero HyperSeek terminology", () => {
  const model = {
    title: "Empty Workspace",
    scope: { kind: "workspace", target: "." },
    layers: [],
    nodes: [],
    symbolNodes: [],
    symbolCalls: [],
    pipelines: [],
    domain: []
  };
  const html = renderStudioHtml(model);

  // Assert empty state handling in studio template
  assert.ok(html.includes("empty-pipelines-card"), "Must include empty pipelines placeholder card");
  assert.ok(html.includes("No Custom Execution Pipelines Defined"), "Must display clean empty state message");

  // Assert absolute zero leakage of HyperSeek internal terms
  assert.ok(!html.includes("BM25F Ranking Pipeline"), "Must NOT leak BM25F Ranking Pipeline");
  assert.ok(!html.includes("flight control tower"), "Must NOT leak HyperSeek flight control tower analogy");
  assert.ok(!html.includes("library card catalog"), "Must NOT leak HyperSeek card catalog analogy");
  assert.ok(!html.includes("src/engine.mjs::search"), "Must NOT leak HyperSeek search engine step symbol");
});

test("Dogfooding Parity: HyperSeek repo loads rich analogies and pipelines from hyperseek-domain.json", () => {
  const engine = buildEngineInMemory(REPO_ROOT);

  const model = buildExplanationModel({ rootDir: REPO_ROOT, scope: "src" }, engine);
  // Compare against what the domain file declares, so editing its prose or adding a pipeline never breaks this test.
  const domain = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "hyperseek-domain.json"), "utf8"));

  // 1. Every declared pipeline is loaded
  assert.ok(Array.isArray(model.pipelines));
  assert.ok(domain.pipelines.length > 0, "fixture precondition: domain declares pipelines");
  assert.equal(model.pipelines.length, domain.pipelines.length, "all pipelines from hyperseek-domain.json must load");

  // 2. Declared module enrichments (subsystem, analogy) reach the model nodes
  const enriched = Object.entries(domain.enrichments).filter(([file, e]) => file.startsWith("src/") && e.analogy);
  assert.ok(enriched.length > 0, "fixture precondition: domain declares src/ enrichments with analogies");
  for (const [file, e] of enriched) {
    const node = model.nodes.find((n) => n.file === file);
    assert.ok(node, `${file} must be a model node`);
    assert.equal(node.analogy, e.analogy, `${file} analogy must come from hyperseek-domain.json`);
    if (e.subsystem) assert.equal(node.subsystem, e.subsystem, `${file} subsystem must come from hyperseek-domain.json`);
  }
});

test("Studio Generalization (P-05 & P-06): Dynamic symbol grouping and zero fabricated fallback edges", () => {
  const model = {
    title: "Foreign Project",
    scope: { kind: "workspace", target: "." },
    layers: [
      { id: "L0", name: "Mission", question: "Why?" },
      { id: "L1", name: "Subsystems", question: "How?" }
    ],
    nodes: [
      { id: "billing/calc.rs", file: "billing/calc.rs", name: "calc.rs", category: "billing", subsystem: "Billing", layer: "L1", refsIn: [], refsOut: [], symbols: ["compute_tax"] },
      { id: "shipping/track.go", file: "shipping/track.go", name: "track.go", category: "shipping", subsystem: "Shipping", layer: "L1", refsIn: [], refsOut: [], symbols: ["track_shipment"] },
    ],
    symbolNodes: [
      { id: "billing/calc.rs::compute_tax", name: "compute_tax", file: "billing/calc.rs", subsystem: "Billing", category: "billing", calls: [] },
      { id: "shipping/track.go::track_shipment", name: "track_shipment", file: "shipping/track.go", subsystem: "Shipping", category: "shipping", calls: [] },
    ],
    symbolCalls: [],
    pipelines: [],
    domain: []
  };

  const html = renderStudioHtml(model);

  // P-06: Zero fabricated fallback edges
  assert.ok(!html.includes("exercises & verifies"), "Must NOT invent 'exercises & verifies' fallback edge");
  assert.ok(!html.includes("governs & audits"), "Must NOT invent 'governs & audits' fallback edge");
  assert.ok(!html.includes("implements RFC specs"), "Must NOT invent 'implements RFC specs' fallback edge");
  assert.ok(html.includes("No cross-subsystem relationships detected"), "Must render explicit empty state for macro relationships");

  // P-05: Dynamic symbol stages (must NOT contain hardcoded HyperSeek filenames like CLI & Dispatch or Search Core)
  assert.ok(!html.includes('s.file.includes("cli")'), "Must NOT contain hardcoded cli filter in Level 2 stages");
  assert.ok(!html.includes('s.file.includes("tokenizer")'), "Must NOT contain hardcoded tokenizer filter");
});

test("Studio Generalization (P7-S2): Zero hardcoded category labels and dynamic layer rendering from MODEL.layers", () => {
  const templatePath = path.join(__dirname, "..", "src", "assets", "studio.html");
  const rawTemplate = fs.readFileSync(templatePath, "utf8");

  // 1. Assert template contains no hardcoded repo-specific category descriptions or SDLC labels
  assert.ok(!rawTemplate.includes("Tooling & SDLC (scripts/)"), "Must NOT contain hardcoded Tooling & SDLC label");
  assert.ok(!rawTemplate.includes("Verification harness, review tooling, and scripts"), "Must NOT contain repo-specific scripts desc");
  assert.ok(!rawTemplate.includes("Core Architecture (src/)"), "Must NOT contain hardcoded Core Architecture (src/) label");

  // 2. Assert SEED_MODEL does not duplicate or drift layer definitions
  assert.ok(rawTemplate.includes("layers: []"), "SEED_MODEL layers must be empty array, populated by MODEL injection");

  // 3. Render studio HTML with custom layers and assert they appear in injected payload
  const model = {
    title: "Fixture Workspace",
    scope: { kind: "workspace", target: "." },
    layers: [
      { id: "L0", name: "System Mission & Core Paradigms", question: "Why does this system exist and what are its core capabilities?" },
      { id: "L1", name: "Subsystems & Data Pipelines", question: "How do core subsystems and data pipelines coordinate?" },
      { id: "L2", name: "Architectural Modules & Responsibilities", question: "What roles and public interfaces do individual modules provide?" },
      { id: "L3", name: "Low-Level Algorithms & Execution Mechanics", question: "How do low-level algorithms, data structures, and execution mechanics execute?" }
    ],
    nodes: [
      { id: "app/main.py", file: "app/main.py", name: "main.py", category: "app", subsystem: "App", layer: "L1", symbols: [] }
    ],
    symbolNodes: [],
    symbolCalls: [],
    pipelines: [],
    domain: []
  };

  const html = renderStudioHtml(model);
  for (const layer of model.layers) {
    assert.ok(html.includes(layer.name), `Rendered studio HTML must include layer name "${layer.name}"`);
  }
});

