/**
 * HyperSeek Explain & Studio Workbench Tests
 * Verifies positive, negative, edge-case, and scenario-based test matrices
 * for `hseek explain`, terminal tree formatting, and studio UI compilation.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { HyperSeekEngine } from "../src/engine.mjs";
import { assertPerf, buildEngineInMemory } from "./test-helpers.mjs";
import {
  buildExplanationModel,
  formatTerminalTree,
  renderStudioHtml,
  resolveCognitiveLayer,
} from "../src/explain.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");
const BIN_PATH = path.join(REPO_ROOT, "bin", "hyperseek.mjs");

function runCli(args, cwd = REPO_ROOT) {
  try {
    const stdout = execFileSync("node", [BIN_PATH, ...args], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { status: 0, stdout, stderr: "" };
  } catch (err) {
    return {
      status: err.status ?? 1,
      stdout: err.stdout ? err.stdout.toString() : "",
      stderr: err.stderr ? err.stderr.toString() : "",
    };
  }
}

// ── Positive Tests (Happy Paths) ─────────────────────────────────────────────

test("Positive: buildExplanationModel derives structured model from in-memory engine", () => {
  const engine = buildEngineInMemory(REPO_ROOT);
  assert.ok(engine.entries.length > 0, "Index should have entries");

  const model = buildExplanationModel({ scope: "src" }, engine);
  assert.equal(model.version, 1);
  assert.ok(Array.isArray(model.layers));
  assert.equal(model.layers.length, 4);
  assert.ok(Array.isArray(model.nodes));
  assert.ok(model.nodes.length >= 10, "Should have indexed src/ files");
  assert.ok(model.stats.scopedFiles >= 10);
});

test("Positive: formatTerminalTree returns non-empty formatted ANSI tree", () => {
  const engine = buildEngineInMemory(REPO_ROOT);

  const model = buildExplanationModel({ scope: "src" }, engine);
  const tree = formatTerminalTree(model, { color: false });

  assert.ok(tree.includes("HyperSeek Architecture & Ontology"));
  assert.ok(tree.includes("[L0]"));
  assert.ok(tree.includes("[L2]"));
  assert.ok(tree.includes("src/engine.mjs"));
});

test("Positive: renderStudioHtml injects model and title into template", () => {
  const engine = buildEngineInMemory(REPO_ROOT);

  const model = buildExplanationModel({ scope: "src" }, engine);
  const html = renderStudioHtml(model);

  assert.ok(html.includes("<!DOCTYPE html>"));
  assert.ok(html.includes("HyperSeek Studio"));
  assert.ok(html.includes("const MODEL ="));
  assert.ok(html.includes("src/engine.mjs"));
});

test("Positive: CLI hseek explain src/ runs and exits 0", () => {
  const res = runCli(["explain", "src/"]);
  assert.equal(res.status, 0);
  assert.ok(res.stdout.includes("HyperSeek Architecture & Ontology"));
  assert.ok(res.stdout.includes("src/engine.mjs"));
});

test("Positive: CLI hseek explain --json outputs valid schema JSON", () => {
  const res = runCli(["explain", "src/", "--json"]);
  assert.equal(res.status, 0);
  const parsed = JSON.parse(res.stdout);
  assert.equal(parsed.version, 1);
  assert.ok(Array.isArray(parsed.nodes));
  assert.ok(parsed.nodes.some((n) => n.file === "src/engine.mjs"));
});

test("Positive: CLI hseek explain -c src filters strictly to src category", () => {
  const res = runCli(["explain", "-c", "src", "--json"]);
  assert.equal(res.status, 0);
  const parsed = JSON.parse(res.stdout);
  assert.ok(parsed.nodes.length > 0);
  assert.ok(parsed.nodes.every((n) => n.category === "src" || n.folder.startsWith("src")));
});

test("Positive: CLI hseek explain --out writes standalone studio HTML", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hseek-explain-test-"));
  const tmpOut = path.join(tmpDir, "studio.html");

  try {
    const res = runCli(["explain", "src/", "--out", tmpOut]);
    assert.equal(res.status, 0);
    assert.ok(fs.existsSync(tmpOut));
    const content = fs.readFileSync(tmpOut, "utf8");
    assert.ok(content.includes("<!DOCTYPE html>"));
    assert.ok(content.includes("HyperSeek Studio"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ── Negative Tests (Fail-Soft & Validation) ──────────────────────────────────

test("Negative: non-existent category yields 0 scoped nodes cleanly", () => {
  const res = runCli(["explain", "-c", "non_existent_category_xyz", "--json"]);
  assert.equal(res.status, 0);
  const parsed = JSON.parse(res.stdout);
  assert.equal(parsed.nodes.length, 0);
});

test("Negative: invalid --category-depth exits non-zero with error message", () => {
  const res = runCli(["explain", "--category-depth", "0"]);
  assert.notEqual(res.status, 0);
  assert.ok(res.stderr.includes("--category-depth must be an integer >= 1"));
});

test("Security: --port and --serve options are removed in accordance with offline policy (PR-02)", () => {
  const helpRes = runCli(["explain", "--help"]);
  assert.ok(!helpRes.stdout.includes("--serve"), "Help text must not include --serve");
  assert.ok(!helpRes.stdout.includes("--port"), "Help text must not include --port");
});

test("Negative: missing studio template throws clear error", () => {
  const model = { version: 1, title: "Test", nodes: [], layers: [] };
  assert.throws(
    () => renderStudioHtml(model, "/path/to/missing/template.html"),
    /Studio template not found/
  );
});

// ── Edge Cases ───────────────────────────────────────────────────────────────

test("Edge Case: --depth restricts active layer hierarchy", () => {
  const engine = buildEngineInMemory(REPO_ROOT);

  const model = buildExplanationModel({ scope: "src", depth: 2 }, engine);
  assert.equal(model.layers.length, 2);
  assert.equal(model.layers[0].id, "L0");
  assert.equal(model.layers[1].id, "L1");
});

test("Edge Case: HTML escaping prevents script injection (XSS defense)", () => {
  const dangerousModel = {
    version: 1,
    title: "<script>alert('xss')</script>",
    nodes: [
      {
        id: "evil.js",
        file: "evil.js",
        plain: "</script><script>window.pwned=true</script>",
      },
    ],
    layers: [],
  };

  const html = renderStudioHtml(dangerousModel);
  assert.ok(!html.includes("</script><script>window.pwned=true</script>"));
  assert.ok(html.includes("\\u003c/script\\u003e"));
});

test("Security (PR-01): Studio template has zero innerHTML sinks and resists hostile stored DOM XSS", () => {
  const studioTemplatePath = path.join(REPO_ROOT, "src", "assets", "studio.html");
  const studioTemplate = fs.readFileSync(studioTemplatePath, "utf8");

  // Invariant 1: Static audit guarantees ZERO innerHTML, outerHTML, or insertAdjacentHTML sinks
  const dangerousSinkRegex = /\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/g;
  const sinkMatches = studioTemplate.match(dangerousSinkRegex) || [];
  assert.deepStrictEqual(sinkMatches, [], "Studio template must have ZERO innerHTML/outerHTML/insertAdjacentHTML sinks");

  // Invariant 2: Hostile model with XSS payloads across all entity surfaces
  const hostilePayloads = {
    file: "evil<img src=x onerror=alert(1)>.js",
    symbol: "sym<script>alert('sym-xss')</script>",
    pipeline: "Pipe<svg onload=alert('pipe-xss')>",
    step: "Step<iframe src=javascript:alert('step-xss')>",
    domain: "Domain<audio src=x onerror=alert('domain-xss')>",
    definition: "Def<body onload=alert('def-xss')>",
  };

  const hostileModel = {
    version: 1,
    title: hostilePayloads.pipeline,
    layers: [{ id: "L2", name: "Modules", question: "What?" }],
    pipelines: [
      {
        id: "pipe_1",
        name: hostilePayloads.pipeline,
        description: hostilePayloads.definition,
        steps: [
          {
            step: 1,
            label: hostilePayloads.step,
            symbol: hostilePayloads.symbol,
            module: hostilePayloads.file,
            action: hostilePayloads.definition,
            input: hostilePayloads.definition,
            output: hostilePayloads.definition,
          },
        ],
      },
    ],
    domain: [
      {
        entity: hostilePayloads.domain,
        definition: hostilePayloads.definition,
      },
    ],
    symbolNodes: [
      {
        id: `${hostilePayloads.file}::${hostilePayloads.symbol}`,
        name: hostilePayloads.symbol,
        file: hostilePayloads.file,
        kind: "function",
        calledBy: [`caller<img src=x onerror=alert(9)>`],
        calls: [`callee<img src=x onerror=alert(10)>`],
        domain: [hostilePayloads.domain],
      },
    ],
    symbolCalls: [],
    nodes: [
      {
        id: hostilePayloads.file,
        layer: "L2",
        parent: "L1_core",
        file: hostilePayloads.file,
        name: hostilePayloads.file,
        category: "src",
        folder: "src",
        subsystem: "Core",
        plain: hostilePayloads.definition,
        analogy: hostilePayloads.definition,
        why: hostilePayloads.definition,
        symbols: [hostilePayloads.symbol],
        calls: { [hostilePayloads.symbol]: [] },
        refsIn: ["caller<img src=x onerror=alert(11)>.js"],
        refsOut: ["callee<img src=x onerror=alert(12)>.js"],
        domain: [hostilePayloads.domain],
        lines: 10,
      },
    ],
  };

  const renderedHtml = renderStudioHtml(hostileModel);

  // Invariant 3: Literal script tag injections inside JSON model are unicode-escaped
  assert.ok(!renderedHtml.includes("<script>alert('sym-xss')</script>"));
  assert.ok(renderedHtml.includes("\\u003cscript\\u003ealert('sym-xss')\\u003c/script\\u003e"));

  // Invariant 4: No innerHTML DOM injection sinks exist in client code that would decode model into markup
  assert.ok(renderedHtml.includes("replaceChildren"), "Client code must use DOM replaceChildren for safe rendering");
  assert.ok(!renderedHtml.includes(".innerHTML = '<div"), "No dynamic markup string concatenation");
});

test("Edge Case: un-annotated file gracefully falls back to summary without throwing", () => {
  const mockEngine = {
    rootDir: REPO_ROOT,
    entries: [
      {
        file: "src/orphan.mjs",
        name: "orphan.mjs",
        folder: "src",
        category: "src",
        summary: "An un-annotated module.",
        symbols: ["doSomething"],
      },
    ],
  };

  const model = buildExplanationModel({}, mockEngine);
  assert.equal(model.nodes.length, 1);
  assert.equal(model.nodes[0].plain, "An un-annotated module.");
  assert.equal(model.nodes[0].analogy, null);
});

// ── Scenario-Based Tests ─────────────────────────────────────────────────────

test("Scenario: 100% offline air-gapped invariant (zero CDN URLs in generated HTML)", () => {
  const engine = buildEngineInMemory(REPO_ROOT);

  const model = buildExplanationModel({ scope: "src" }, engine);
  const html = renderStudioHtml(model);

  // Assert no external script tags, stylesheets, or remote images
  assert.ok(!html.includes('src="http'), "Should not include external script sources");
  assert.ok(!html.includes('href="http'), "Should not include external stylesheet links");
  assert.ok(!html.includes("fonts.googleapis.com"), "Should not link to Google Fonts");
  assert.ok(!html.includes("cdn.jsdelivr.net"), "Should not link to CDNs");
});

// Network imports in src/ are rejected by scripts/ci/static.mjs (see test/static-check.test.mjs STATIC-04).
test("Security: explain.mjs exports no server entry point (PR-02)", async () => {
  const mod = await import("../src/explain.mjs");
  assert.equal("serveStudio" in mod, false, "Must not export serveStudio");
});

test("Positive: buildExplanationModel extracts symbolNodes and resolves symbolCalls", () => {
  const engine = buildEngineInMemory(REPO_ROOT);

  const model = buildExplanationModel({ scope: "src" }, engine);
  assert.ok(Array.isArray(model.symbolNodes), "Should have symbolNodes array");
  assert.ok(model.symbolNodes.length >= 50, "Should extract symbols from src/");
  assert.ok(Array.isArray(model.symbolCalls), "Should have symbolCalls array");
  assert.ok(model.symbolCalls.length >= 20, "Should resolve call edges");

  const searchSym = model.symbolNodes.find((s) => s.name === "search");
  assert.ok(searchSym, "Should contain search symbol");
  assert.equal(searchSym.file, "src/engine.mjs");
  assert.ok(Array.isArray(searchSym.calledBy));

  const interCalls = model.symbolCalls.filter((e) => e.kind === "inter");
  assert.ok(interCalls.length > 0, "Should have resolved inter-module calls");
});

test("Positive: buildExplanationModel includes 4 core execution pipelines", () => {
  const engine = buildEngineInMemory(REPO_ROOT);

  const model = buildExplanationModel({ scope: "src" }, engine);
  assert.ok(Array.isArray(model.pipelines));
  assert.equal(model.pipelines.length, 4);

  const queryPipeline = model.pipelines.find((p) => p.id === "query_retrieval");
  assert.ok(queryPipeline, "Should contain query_retrieval pipeline");
  assert.equal(queryPipeline.steps.length, 7);
  assert.equal(queryPipeline.steps[0].symbol, "src/cli.mjs::runCli");
  assert.equal(queryPipeline.steps[1].symbol, "src/engine.mjs::search");
});

test("Scenario: renderStudioHtml includes symbol-level data flow and pipeline UI elements", () => {
  const engine = buildEngineInMemory(REPO_ROOT);

  const model = buildExplanationModel({ scope: "src" }, engine);
  const html = renderStudioHtml(model);

  assert.ok(html.includes("btn-view-pipelines"), "Should include pipelines view button");
  assert.ok(html.includes("btn-graph-symbols"), "Should include symbol-level graph toggle");
  assert.ok(html.includes("view-pipelines-container"), "Should include pipelines timeline container");
  assert.ok(html.includes("marker id=\"arrow\""), "Should include SVG arrow markers for directed flow");
});

test("Edge Case: --diff with clean working tree falls back gracefully to full workspace", () => {
  const engine = buildEngineInMemory(REPO_ROOT);

  const model = buildExplanationModel({ diff: "HEAD" }, engine);
  assert.ok(model.nodes.length > 0, "Should fall back gracefully to full workspace entries instead of yielding 0 nodes");
});

test("Security: resolveSymbolCallGraph enforces path confinement against traversal attempts (ADV-01)", () => {
  const mockEngine = {
    rootDir: REPO_ROOT,
    index: {
      entries: [
        {
          file: "../../etc/passwd",
          name: "passwd",
          folder: "etc",
          category: "etc",
          symbols: ["rootUser"],
        },
      ],
    },
  };

  const model = buildExplanationModel({}, mockEngine);
  assert.ok(Array.isArray(model.symbolCalls));
  assert.equal(model.symbolCalls.length, 0, "Traversed paths outside rootDir should be blocked from reading");
});

test("Dynamic Layer Promotion: resolveCognitiveLayer correctly categorizes L0, L1, L2, L3", () => {
  // L0: Root documentation and entry manifests
  assert.equal(resolveCognitiveLayer({ file: "README.md", folder: "." }), "L0");
  assert.equal(resolveCognitiveLayer({ file: "rules.md", folder: "" }), "L0");
  assert.equal(resolveCognitiveLayer({ file: "AGENTS.md", folder: "." }), "L0");
  assert.equal(resolveCognitiveLayer({ file: "package.json", folder: "." }), "L0");
  assert.equal(resolveCognitiveLayer({ file: "Cargo.toml", folder: "." }), "L0");

  // L3: Test suites, fixtures, benchmarks
  assert.equal(resolveCognitiveLayer({ file: "test/engine.test.mjs", folder: "test" }), "L3");
  assert.equal(resolveCognitiveLayer({ file: "packages/core/src/__tests__/schema.test.ts", folder: "packages/core/src/__tests__" }), "L3");
  assert.equal(resolveCognitiveLayer({ file: "benchmarks/latency.mjs", folder: "benchmarks" }), "L3");

  // L1: Primary entrypoint scripts and facades
  assert.equal(resolveCognitiveLayer({ file: "src/index.mjs", folder: "src" }), "L1");
  assert.equal(resolveCognitiveLayer({ file: "src/engine.mjs", folder: "src" }), "L1");
  assert.equal(resolveCognitiveLayer({ file: "src/cli.mjs", folder: "src" }), "L1");
  assert.equal(resolveCognitiveLayer({ file: "packages/core/src/index.ts", folder: "packages/core/src" }), "L1");

  // L2: General modules
  assert.equal(resolveCognitiveLayer({ file: "src/tokenizer.mjs", folder: "src" }), "L2");
  assert.equal(resolveCognitiveLayer({ file: "src/scanner.mjs", folder: "src" }), "L2");

  // Invariant: Custom layer annotation has absolute precedence
  assert.equal(resolveCognitiveLayer({ file: "README.md", folder: "." }, { layer: "L2" }), "L2");
  assert.equal(resolveCognitiveLayer({ file: "test/engine.test.mjs", folder: "test" }, { layer: "L1" }), "L1");
});

test("Terminal Tree: renders execution pipelines under L1 and caps large subsystems (> 20 modules)", () => {
  // Create mock model with pipelines and > 20 nodes in a subsystem
  const manyNodes = [];
  for (let i = 1; i <= 25; i++) {
    manyNodes.push({
      file: `src/workers/worker_${i}.mjs`,
      name: `worker_${i}.mjs`,
      layer: "L2",
      subsystem: "Workers",
      plain: `Worker module ${i}`,
    });
  }

  const mockModel = {
    scope: { target: "test-workspace" },
    layers: [
      { id: "L0", name: "System Mission", question: "Why?" },
      { id: "L1", name: "Subsystems & Pipelines", question: "How?" },
      { id: "L2", name: "Architectural Modules", question: "What?" },
    ],
    pipelines: [
      {
        id: "p1",
        name: "Data Flow Pipeline",
        description: "End-to-end data processing flow",
        steps: [
          { label: "Ingest", symbol: "worker::ingest" },
          { label: "Transform", symbol: "worker::transform" },
          { label: "Persist", symbol: "worker::persist" },
        ],
      },
    ],
    nodes: [
      { file: "README.md", name: "README.md", layer: "L0", plain: "Root mission docs" },
      { file: "src/index.mjs", name: "index.mjs", layer: "L1", plain: "Main entrypoint" },
      ...manyNodes,
    ],
  };

  const tree = formatTerminalTree(mockModel, { color: false });

  // 1. Verify pipeline display under L1
  assert.ok(tree.includes("⚡ Execution Pipelines:"));
  assert.ok(tree.includes("Data Flow Pipeline"));
  assert.ok(tree.includes("Ingest ➔ Transform ➔ Persist"));

  // 2. Verify subsystem grouping & capping
  assert.ok(tree.includes("▾ Subsystem: Workers (25 modules)"));
  assert.ok(tree.includes("worker_1.mjs"));
  assert.ok(tree.includes("worker_4.mjs"));
  assert.ok(tree.includes("... (+21 more modules in Workers. Use -c \"workers\" or --json)"));
  assert.ok(!tree.includes("worker_5.mjs"), "Modules past the cap should not be printed individually");
});

test("Scenario: buildExplanationModel strictly adheres to JSON schema with nodes[].parent on every node (PR-07)", () => {
  const engine = buildEngineInMemory(REPO_ROOT);

  const model = buildExplanationModel({ scope: "src" }, engine);

  assert.equal(model.version, 1, "Model version must be 1");
  assert.ok(model.scope && typeof model.scope === "object", "Model scope must exist");
  assert.ok(Array.isArray(model.layers), "Layers must be an array");
  assert.ok(model.layers.length >= 3, "Must contain cognitive layers");
  assert.ok(Array.isArray(model.nodes), "Nodes must be an array");
  assert.ok(model.nodes.length > 0, "Must have nodes");

  for (const node of model.nodes) {
    assert.ok(node.id, `Node must have an id: ${JSON.stringify(node)}`);
    assert.ok(node.file, `Node must have a file: ${node.id}`);
    assert.ok(node.layer, `Node must have a layer: ${node.id}`);
    assert.ok(
      node.parent === null || typeof node.parent === "string",
      `Node parent must be null or string identifier: ${node.id} has ${node.parent}`
    );
    assert.ok(typeof node.subsystem === "string", `Node must have subsystem: ${node.id}`);
    assert.ok(typeof node.plain === "string", `Node must have plain explanation: ${node.id}`);
  }
});

test("Benchmark (R2-01): buildExplanationModel latency and heap bounds meet DoD budgets at 10,000-file scale", () => {
  // Construct 10,000 deterministic synthetic index entries across subsystems
  const syntheticEntries = [];
  const subsystems = ["auth", "billing", "storage", "analytics", "gateway"];

  for (let i = 0; i < 10000; i++) {
    const sub = subsystems[i % subsystems.length];
    const file = `services/${sub}/handler_${i}.mjs`;
    syntheticEntries.push({
      file,
      folder: `services/${sub}`,
      name: `handler_${i}.mjs`,
      summary: `Synthetic service handler ${i} processing ${sub} domain transactions.`,
      category: `services/${sub}`,
      symbols: [`handleRequest_${i}`, `validatePayload_${i}`],
      calls: { [`handleRequest_${i}`]: [`validatePayload_${i}`] },
      references: [file],
      referenced_by: [],
      custom: {
        plain: `Handles ${sub} workflow for record ${i}.`,
        why: `Core transaction gateway for ${sub}.`,
        analogy: `A dedicated dispatch clerk for ${sub}.`,
      },
      lines: 45,
    });
  }

  const mockEngine = {
    rootDir: "/workspace",
    entries: syntheticEntries,
    domainOntology: {
      load() { return true; },
      entities: {},
      acronyms: {},
    },
  };

  if (global.gc) global.gc();
  const heapBefore = process.memoryUsage().heapUsed;
  const startNano = process.hrtime.bigint();

  const model = buildExplanationModel({}, mockEngine);

  let durationMs = Number(process.hrtime.bigint() - startNano) / 1_000_000;
  if (durationMs > 80) {
    // Protect against transient GC / scheduler contention during heavy test suite execution
    const retryStart = process.hrtime.bigint();
    buildExplanationModel({}, mockEngine);
    durationMs = Math.min(durationMs, Number(process.hrtime.bigint() - retryStart) / 1_000_000);
  }
  const heapAfter = process.memoryUsage().heapUsed;
  const heapDeltaMb = (heapAfter - heapBefore) / (1024 * 1024);

  assert.equal(model.nodes.length, 10000, "Must process all 10,000 entries");
  assert.equal(model.symbolNodes.length, 20000, "Must extract all 20,000 symbol nodes");
  // Wall-clock and heap budgets depend on machine load and GC timing: enforced in bench mode only.
  assertPerf(
    durationMs <= 80,
    `Model derivation latency (${durationMs.toFixed(2)}ms) must be <= 80ms budget at 10,000-file scale`
  );
  assertPerf(
    heapDeltaMb <= 40,
    `Heap consumption delta (${heapDeltaMb.toFixed(2)}MB) must be <= 40MB budget`
  );
});

test("Explain Spec (P-02): Depth filtering restricts layers and active nodes/symbols", () => {
  const sampleEntries = [
    { file: "README.md", folder: ".", summary: "Root doc", symbols: [] }, // L0
    { file: "src/cli.mjs", folder: "src", summary: "CLI entrypoint", symbols: ["runCli"] }, // L1
    { file: "src/parser.mjs", folder: "src", summary: "Parser module", symbols: ["parseFile"] }, // L2
    { file: "test/engine.test.mjs", folder: "test", summary: "Test suite", symbols: ["testEngine"] }, // L3
  ];
  const engine = {
    rootDir: "/workspace",
    entries: sampleEntries,
  };

  const depth2Model = buildExplanationModel({ depth: 2 }, engine);
  assert.equal(depth2Model.layers.length, 2, "Depth 2 must produce exactly 2 layers (L0, L1)");
  assert.deepEqual(depth2Model.layers.map(l => l.id), ["L0", "L1"]);
  assert.ok(depth2Model.nodes.every(n => n.layer === "L0" || n.layer === "L1"), "All nodes in depth 2 model must be L0 or L1");
  assert.equal(depth2Model.stats.scopedFiles, depth2Model.nodes.length);
  // Symbol nodes must only belong to active nodes
  assert.ok(depth2Model.symbolNodes.every(s => s.file === "README.md" || s.file === "src/cli.mjs"));
});

test("Explain Spec (P-03): categoryDepth derives node categories at requested depth", () => {
  const sampleEntries = [
    { file: "packages/core/auth/token.mjs", folder: "packages/core/auth", summary: "Token module", symbols: [] },
  ];
  const engine = {
    rootDir: "/workspace",
    entries: sampleEntries,
  };

  const modelDepth1 = buildExplanationModel({ categoryDepth: 1 }, engine);
  assert.equal(modelDepth1.nodes[0].category, "packages");

  const modelDepth2 = buildExplanationModel({ categoryDepth: 2 }, engine);
  assert.equal(modelDepth2.nodes[0].category, "packages/core");

  const modelDepth3 = buildExplanationModel({ categoryDepth: 3 }, engine);
  assert.equal(modelDepth3.nodes[0].category, "packages/core/auth");
});

test("Explain Spec (P-04): Terminal output is globally bounded under 8KB for 2,100 nodes and 100 subsystems", () => {
  const syntheticEntries = [];
  for (let s = 0; s < 100; s++) {
    for (let f = 0; f < 21; f++) {
      syntheticEntries.push({
        file: `subsys_${s}/file_${f}.mjs`,
        folder: `subsys_${s}`,
        name: `file_${f}.mjs`,
        summary: `Module ${f} in subsystem ${s}`,
        category: `subsys_${s}`,
        subsystem: `Subsystem_${s}`,
        symbols: [`fn_${s}_${f}`],
        calls: {},
        references: [],
        referenced_by: [],
      });
    }
  }
  const engine = {
    rootDir: "/workspace",
    entries: syntheticEntries,
  };

  const model = buildExplanationModel({}, engine);
  assert.equal(model.nodes.length, 2100);

  const formatted = formatTerminalTree(model, { color: false });
  const byteLen = Buffer.byteLength(formatted, "utf8");

  assert.ok(
    byteLen < 8192,
    `Terminal output (${byteLen} bytes) must be strictly under 8,192 bytes (8KB)`
  );
  assert.ok(
    formatted.includes("Output truncated to preserve terminal budget"),
    "Output must include deterministic truncation notice"
  );
});
