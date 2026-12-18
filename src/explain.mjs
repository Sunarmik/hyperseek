/**
 * HyperSeek Architecture Explainer & Studio Generator
 * Projects pre-indexed AST symbols, caller trees, reference graphs, and
 * domain ontologies into multi-layered cognitive models and standalone studio UIs.
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadDomain } from "./ontology.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_STUDIO_TEMPLATE = path.join(__dirname, "assets", "studio.html");

const DEFAULT_LAYERS = [
  { id: "L0", name: "System Mission & Core Paradigms", question: "Why does this system exist and what are its core capabilities?" },
  { id: "L1", name: "Subsystems & Data Pipelines", question: "How do core subsystems and data pipelines coordinate?" },
  { id: "L2", name: "Architectural Modules & Responsibilities", question: "What roles and public interfaces do individual modules provide?" },
  { id: "L3", name: "Low-Level Algorithms & Execution Mechanics", question: "How do low-level algorithms, data structures, and execution mechanics execute?" }
];

/**
 * Escapes characters for safe JSON injection inside HTML script tags.
 */
function escapeForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/**
 * Escapes string for safe HTML rendering.
 */
function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Resolves changed files from git diff if a diff ref is provided.
 * When diffRef is "HEAD", empty, or "working", inspects working tree changes against HEAD.
 * Falls back to null (full workspace) if the diff yields zero modified files.
 */
function resolveDiffFiles(diffRef, cwd) {
  try {
    const isWorkingTree = !diffRef || diffRef === "HEAD" || diffRef === "working" || diffRef === "diff";
    const args = isWorkingTree
      ? ["diff", "--name-only", "HEAD"]
      : ["diff", "--name-only", diffRef.includes("...") ? diffRef : `${diffRef}...HEAD`];
    const out = execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"]
    });
    const files = new Set(out.split("\n").map((f) => f.trim()).filter(Boolean));
    return files.size > 0 ? files : null;
  } catch {
    return null;
  }
}

/**
 * Resolves intra-module and inter-module function/class call graphs and symbol nodes.
 */
export function resolveSymbolCallGraph(nodes, domainEntities = [], rootDir = "") {
  const symbolNodes = [];
  const symbolMap = new Map();

  const hasDomain = Array.isArray(domainEntities) && domainEntities.length > 0;
  const anchorMap = hasDomain ? new Map() : null;
  if (hasDomain) {
    for (const d of domainEntities) {
      for (const a of d.code_anchors || []) {
        if (!anchorMap.has(a)) anchorMap.set(a, []);
        anchorMap.get(a).push(d.entity);
      }
    }
  }

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const symbols = node.symbols || [];
    for (let j = 0; j < symbols.length; j++) {
      const sym = symbols[j];
      const id = `${node.file}::${sym}`;
      const code0 = sym.charCodeAt(0);
      const isClass = code0 >= 65 && code0 <= 90 && !sym.includes("_");
      const isInternal = code0 === 95; // "_"
      const kind = isClass ? "class" : (isInternal ? "method" : "function");

      const matchedDomain = hasDomain && anchorMap.has(sym) ? anchorMap.get(sym) : [];

      const symbolObj = {
        id,
        name: sym,
        file: node.file,
        subsystem: node.subsystem || "General",
        category: node.category || "root",
        layer: node.layer || "L2",
        kind,
        calls: [],
        calledBy: [],
        domain: matchedDomain
      };
      symbolNodes.push(symbolObj);
      symbolMap.set(id, symbolObj);
    }
  }

  const symbolCalls = [];
  const edgeSet = new Set();

  function addEdge(fromId, toId, kind) {
    if (fromId === toId) return;
    const key = `${fromId}->${toId}`;
    if (edgeSet.has(key)) return;
    edgeSet.add(key);

    const fromObj = symbolMap.get(fromId);
    const toObj = symbolMap.get(toId);
    if (fromObj) fromObj.calls.push(toId);
    if (toObj) toObj.calledBy.push(fromId);

    symbolCalls.push({ from: fromId, to: toId, kind });
  }

  // 1. Intra-file calls
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const callsMap = node.calls;
    if (!callsMap) continue;
    for (const caller in callsMap) {
      const callees = callsMap[caller];
      if (!callees || callees.length === 0) continue;
      const fromId = `${node.file}::${caller}`;
      if (!symbolMap.has(fromId)) continue;
      for (let j = 0; j < callees.length; j++) {
        const toId = `${node.file}::${callees[j]}`;
        if (symbolMap.has(toId)) {
          addEdge(fromId, toId, "intra");
        }
      }
    }
  }

  // 2. Inter-file cross-calls
  const resolvedRoot = rootDir ? path.resolve(rootDir) : "";
  if (resolvedRoot && fs.existsSync(resolvedRoot)) {
    const rootPrefix = resolvedRoot + path.sep;
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      if (!node.file || !node.symbols || node.symbols.length === 0) continue;
      if (!node.refsOut || node.refsOut.length === 0) continue;
      if (!/\.(m?js|ts)x?$/i.test(node.file)) continue;

      const filePath = path.join(rootDir, node.file);
      const resolvedFilePath = path.resolve(filePath);
      if (!resolvedFilePath.startsWith(rootPrefix)) continue;
      if (!fs.existsSync(resolvedFilePath)) continue;
      let content = "";
      try {
        content = fs.readFileSync(resolvedFilePath, "utf8").slice(0, 500000);
      } catch {
        continue;
      }

      const callerBlocks = new Map();
      for (const caller of node.symbols) {
        const callerEscaped = caller.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const match = content.match(new RegExp(`(?:function|class|const|let|var|\\b)\\s+${callerEscaped}\\b[\\s\\S]*?\\n(?=(?:export|class|function|const|let|var)\\s+|$)`));
        if (match) {
          callerBlocks.set(caller, match[0]);
        }
      }
      if (callerBlocks.size === 0) continue;

      const importMatches = [...content.matchAll(/import\s*\{([^}]+)\}\s*from\s*["\x27]([^"\x27]+)["\x27]/g)];
      for (const m of importMatches) {
        const symNames = m[1].split(",").map((s) => s.trim().split(/\s+as\s+/)[0]).filter(Boolean);
        const targetRel = m[2];
        const targetNorm = path.normalize(path.join(path.dirname(node.file), targetRel)).replace(/\\/g, "/");

        for (const sym of symNames) {
          const toId = `${targetNorm}::${sym}`;
          if (!symbolMap.has(toId)) continue;
          const symEscaped = sym.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const symCallRe = new RegExp(`\\b${symEscaped}\\s*\\(`);

          for (const [caller, blockText] of callerBlocks) {
            if (symCallRe.test(blockText)) {
              addEdge(`${node.file}::${caller}`, toId, "inter");
            }
          }
        }
      }
    }
  }

  return { symbolNodes, symbolCalls, symbolMap };
}

/**
 * Humanizes identifier names (camelCase, kebab-case, snake_case) into readable title text.
 */
function humanize(str) {
  if (!str) return "";
  return str
    .replace(/[-_.]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

/**
 * Resolves or synthesizes module explanation, architectural rationale, and software archetype analogy.
 */
function resolveModuleExplanation(entry, custom, enrich, subsystem) {
  const file = entry.file || "";
  const symbols = entry.symbols || [];
  const refsIn = entry.referenced_by || [];
  const refsOut = entry.references || [];
  const ext = (file.split(".").pop() || "").toLowerCase();

  let humanBase = null;
  const getHumanBase = () => {
    if (humanBase === null) {
      const baseName = file.split("/").pop().replace(/\.[^.]+$/, "");
      humanBase = humanize(baseName);
    }
    return humanBase;
  };

  // 1. Plain description
  let plain = custom.plain || enrich.plain || entry.summary;
  if (!plain || plain === "No plain explanation available.") {
    const hb = getHumanBase();
    if (symbols.length > 0) {
      const symSample = symbols.slice(0, 3).join(", ");
      plain = `Primary ${subsystem} module providing ${symSample} and related capabilities for ${hb}.`;
    } else if (refsOut.length > 0) {
      const depSample = refsOut.slice(0, 3).map((f) => f.split("/").pop()).join(", ");
      plain = `Procedural execution script orchestrating ${hb} with dependencies on ${depSample}.`;
    } else if (["json", "yaml", "yml", "toml"].includes(ext)) {
      plain = `Declarative configuration and structured data specification for ${hb}.`;
    } else if (["md", "markdown", "txt"].includes(ext)) {
      plain = `Architectural documentation and specification guide covering ${hb}.`;
    } else {
      plain = `Standalone execution script and procedural routine for ${hb}.`;
    }
  }

  // 2. Architectural rationale (Why)
  let why = custom.why || enrich.why;
  if (!why) {
    if (refsIn.length > 0 && refsOut.length > 0) {
      why = `Crucial intermediary component called by ${refsIn.length} module${refsIn.length > 1 ? "s" : ""} while delegating to ${refsOut.length} subsystem dependenc${refsOut.length > 1 ? "ies" : "y"}.`;
    } else if (refsIn.length > 0) {
      why = `Foundational provider relied upon by ${refsIn.length} upstream consumer${refsIn.length > 1 ? "s" : ""} across the codebase.`;
    } else if (refsOut.length > 0) {
      why = `Top-level driver entry point orchestrating execution across ${refsOut.length} imported module${refsOut.length > 1 ? "s" : ""}.`;
    } else {
      why = `Self-contained standalone unit operating independently within the ${subsystem} subsystem.`;
    }
  }

  // 3. Real-world analogy (Software archetype)
  let analogy = custom.analogy || enrich.analogy || null;
  if (!analogy) {
    const lowerFile = file.toLowerCase();
    if (/(build|generate|import|ingest|scripts\/)/.test(lowerFile)) {
      analogy = "Like an automated assembly line — transforms raw input data and artifacts into structured target deliverables.";
    } else if (/(store|state|context|redux|zustand)/.test(lowerFile)) {
      analogy = "Like a central dispatch switchboard — maintains canonical application state and coordinates reactive updates.";
    } else if (/(adapter|client|connector|driver|mcp)/.test(lowerFile)) {
      analogy = "Like a universal electrical adapter — normalizes disparate external protocol interfaces into unified internal contracts.";
    } else if (/(api|routes|router|controller|handler)/.test(lowerFile)) {
      analogy = "Like a reception desk and concierge — receives external requests, verifies inputs, and routes work to specialized handlers.";
    } else if (/(auth|token|guard|perm|security|login|session)/.test(lowerFile)) {
      analogy = "Like a digital passport control checkpoint — validates identities, verifies permissions, and guards against unauthorized access.";
    } else if (/(db|cache|repo|storage|model)/.test(lowerFile)) {
      analogy = "Like an automated warehouse vault — organizes, indexes, and retrieves persisted domain records on demand.";
    } else if (/(util|helper|format|parse|tool|crypto)/.test(lowerFile)) {
      analogy = "Like a specialized Swiss Army knife — provides reusable helper routines and data transforms to neighboring modules.";
    } else if (/(core|engine|pipeline|runner|orchestrat)/.test(lowerFile)) {
      analogy = "Like a central turbine engine — coordinates end-to-end workflow cycles across specialized subsystems.";
    } else if (/(test|spec|fixture)/.test(lowerFile)) {
      analogy = "Like a rigorous quality inspection proving ground — subjects system components to stress tests to prevent regressions.";
    } else if (/(docs\/|\.md$)/.test(lowerFile)) {
      analogy = "Like an architectural blueprint and operating manual — codifies system invariants, design decisions, and operating procedures.";
    }
  }

  return { plain, why, analogy };
}

/**
 * Synthesizes 2 to 4 high-impact execution flow pipelines directly from the symbol call graph
 * when no user-defined pipelines are provided in hyperseek-domain.json.
 */
function synthesizeExecutionPipelines(nodes, symbolNodes, symbolCalls, symbolMap) {
  if (!symbolNodes || symbolNodes.length === 0 || !symbolCalls || symbolCalls.length === 0) {
    return [];
  }

  // Find candidate root callers directly from symbolNodes
  const actionRe = /^(run|start|init|main|handle|process|build|execute|dispatch|compute|create|retrieve|load|send|sync|parse|render|query|update|read|pull)/i;
  const isTestPath = (p) => /(^|\/)(test|tests|__tests__|fixtures)\/|\.(test|spec)\.[a-zA-Z]+$/.test(p);

  const candidates = [];
  for (let i = 0; i < symbolNodes.length; i++) {
    const node = symbolNodes[i];
    const outs = node.calls;
    if (!outs || outs.length < 2) continue;

    let score = outs.length;
    if (actionRe.test(node.name)) score += 10;
    if (node.calledBy.length === 0) score += 5;
    if (isTestPath(node.file)) score -= 20;

    candidates.push({ node, score, outs });
  }

  // If no candidates with fan-out >= 2, try fan-out >= 1
  if (candidates.length === 0) {
    for (let i = 0; i < symbolNodes.length; i++) {
      const node = symbolNodes[i];
      const outs = node.calls;
      if (!outs || outs.length < 1) continue;
      let score = outs.length;
      if (actionRe.test(node.name)) score += 5;
      if (isTestPath(node.file)) score -= 15;
      candidates.push({ node, score, outs });
    }
  }

  if (candidates.length === 0) {
    return [];
  }

  candidates.sort((a, b) => b.score - a.score);

  // Pick up to 4 roots covering distinct directories/subsystems
  const selectedRoots = [];
  const usedFolders = new Set();

  for (const cand of candidates) {
    const folder = cand.node.file.split("/")[0] || "root";
    if (!usedFolders.has(folder)) {
      usedFolders.add(folder);
      selectedRoots.push(cand.node);
      if (selectedRoots.length >= 4) break;
    }
  }

  // If fewer than 4 distinct folders, take next highest scoring roots
  if (selectedRoots.length < 4) {
    for (const cand of candidates) {
      if (!selectedRoots.some((r) => r.id === cand.node.id)) {
        selectedRoots.push(cand.node);
        if (selectedRoots.length >= 4) break;
      }
    }
  }

  const pipelines = [];
  const actionVerbs = {
    read: "Retrieves or loads",
    get: "Extracts or retrieves",
    load: "Loads",
    pull: "Retrieves",
    write: "Persists or writes",
    save: "Saves",
    store: "Stores",
    add: "Registers or adds",
    insert: "Inserts",
    check: "Validates preconditions for",
    is: "Checks condition for",
    has: "Verifies existence of",
    validate: "Validates integrity of",
    verify: "Verifies",
    format: "Formats output data for",
    render: "Renders visual view for",
    parse: "Parses structured data for",
    transform: "Transforms payload for",
    compute: "Evaluates and computes",
    calc: "Calculates",
    resolve: "Resolves dependency for"
  };

  function synthesizeStepAction(name, file) {
    const base = file ? file.split("/").pop() : "";
    const lower = name.toLowerCase();
    for (const [verb, prefix] of Object.entries(actionVerbs)) {
      if (lower.startsWith(verb)) {
        const rest = name.slice(verb.length);
        const target = rest ? humanize(rest) : humanize(name);
        return `${prefix} ${target} in ${base}`;
      }
    }
    return `Executes ${humanize(name)} in ${base}`;
  }

  for (let pIdx = 0; pIdx < selectedRoots.length; pIdx++) {
    const root = selectedRoots[pIdx];
    const visited = new Set([root.id]);
    const queue = [root.id];
    const stepIds = [root.id];

    // BFS trace up to 7 steps
    while (queue.length > 0 && stepIds.length < 7) {
      const curr = queue.shift();
      const currObj = symbolMap.get(curr);
      const outs = currObj ? currObj.calls : [];
      for (const next of outs) {
        if (!visited.has(next)) {
          visited.add(next);
          stepIds.push(next);
          queue.push(next);
          if (stepIds.length >= 7) break;
        }
      }
    }

    const steps = stepIds.map((symId, sIdx) => {
      const symObj = symbolMap.get(symId);
      const name = symObj ? symObj.name : symId.split("::").pop();
      const file = symObj ? symObj.file : symId.split("::")[0];
      const isEntry = sIdx === 0;

      return {
        step: sIdx + 1,
        symbol: symId,
        label: isEntry ? `${humanize(name)} Entry` : humanize(name),
        module: file,
        action: isEntry
          ? `Initiates ${humanize(name)} execution sequence in ${file.split("/").pop()}`
          : synthesizeStepAction(name, file),
        input: isEntry ? "Invocation parameters and runtime options" : "Context and data from predecessor execution step",
        output: isEntry ? "Dispatched calls to downstream handlers" : "Computed state or intermediate payload"
      };
    });

    const rootFolder = root.file.split("/")[0] || "core";
    const slugName = root.name.toLowerCase().replace(/[^a-z0-9]+/g, "_");

    pipelines.push({
      id: `auto_flow_${slugName}_${pIdx + 1}`,
      name: `${humanize(root.name)} Execution Flow`,
      description: `End-to-end execution flow initiating from ${root.name} in ${root.file} across ${steps.length} call stages`,
      category: rootFolder,
      steps
    });
  }

  return pipelines;
}

/**
 * Resolves the cognitive architectural layer (L0 to L3) for a file entry.
 * Explicit custom annotations and domain enrichments take absolute precedence.
 * In unannotated codebases, dynamic promotion categorizes:
 * - L0: Root mission/architecture documentation and workspace manifests
 * - L1: Primary entrypoints, facades, and pipeline initiators
 * - L2: Architectural domain modules and functional components
 * - L3: Test suites, fixtures, benchmarks, and internal utilities
 */
export function resolveCognitiveLayer(entry, custom = {}, enrich = {}) {
  if (custom && custom.layer) return custom.layer;
  if (enrich && enrich.layer) return enrich.layer;

  const file = (entry && entry.file) || "";
  const lowerFile = file.toLowerCase();
  const base = file.split("/").pop() || "";
  const isRoot = !entry.folder || entry.folder === "." || !file.includes("/");

  // 1. L0 (System Mission & Core Paradigms)
  // Root-level mission/architecture documentation and workspace entry manifests
  if (isRoot && /^(readme|instructions|rules|agents?|architecture|spec|index)\.(md|txt)$/i.test(base)) {
    return "L0";
  }
  if (isRoot && /^(package\.json|cargo\.toml|go\.mod|pom\.xml|build\.gradle|pyproject\.toml|requirements\.txt)$/i.test(base)) {
    return "L0";
  }

  // 2. L3 (Low-Level Algorithms & Execution Mechanics)
  // Test suites, fixtures, benchmarks, internal testing utilities
  if (/(^|\/)(test|tests|__tests__|spec|fixtures?|benchmarks?)\/|\.(test|spec)\.[a-z0-9]+$/i.test(lowerFile)) {
    return "L3";
  }

  // 3. L1 (Subsystems & Data Pipelines / Facades)
  // Root entrypoint scripts or primary package facades
  if (isRoot || /^(index|main|app|cli|server|engine)\.[a-z0-9]+$/i.test(base) || /(^|\/)packages\/[^/]+\/(src\/)?(index|main)\.[a-z0-9]+$/i.test(lowerFile)) {
    return "L1";
  }

  // 4. L2 (Architectural Modules & Responsibilities)
  // All other functional modules
  return "L2";
}

/**
 * Builds the structured explanation model directly from HyperSeek's in-memory index
 * and domain ontology without invoking external LLMs.
 */
export function buildExplanationModel(options = {}, engine) {
  const rootDir = options.rootDir || (engine && engine.rootDir ? engine.rootDir : "");
  const entries = engine && engine.entries ? engine.entries : [];
  const targetScope = options.scope || "";
  const targetCategory = options.category || null;
  const categoryDepth = options.categoryDepth !== undefined && options.categoryDepth !== null
    ? Math.max(1, Number(options.categoryDepth))
    : (engine && engine.categoryDepth !== undefined ? engine.categoryDepth : null);
  const maxDepth = options.depth ? Math.max(1, Math.min(4, Number(options.depth))) : 4;
  const diffRef = options.diff || null;

  const diffFiles = diffRef && rootDir ? resolveDiffFiles(diffRef, rootDir) : null;

  // Filter in-memory entries
  let filtered = entries;
  if (targetScope) {
    const normalizedScope = targetScope.replace(/^\.?\/+/, "").replace(/\/+$/, "");
    filtered = filtered.filter((e) => e.file === normalizedScope || e.file.startsWith(`${normalizedScope}/`));
  }

  if (targetCategory) {
    filtered = filtered.filter((e) => e.category === targetCategory || (e.folder && e.folder.startsWith(targetCategory)));
  }

  if (diffFiles) {
    const diffFiltered = filtered.filter((e) => diffFiles.has(e.file));
    if (diffFiltered.length > 0) {
      filtered = diffFiltered;
    }
  }

  // Load domain ontology, enrichments, and pipelines if available
  let domainEntities = [];
  let domainEnrichments = {};
  let domainPipelines = [];
  const domainData = rootDir ? loadDomain(rootDir) : null;
  if (domainData) {
    if (domainData.entities && typeof domainData.entities === "object") {
      domainEntities = Object.entries(domainData.entities).map(([entity, val]) => ({
        entity,
        definition: val.definition || "",
        business_terms: val.business_terms || [],
        team_jargon: val.team_jargon || [],
        architectural_concepts: val.architectural_concepts || [],
        code_anchors: val.code_anchors || [],
      }));
    }
    if (domainData.enrichments && typeof domainData.enrichments === "object") {
      domainEnrichments = domainData.enrichments;
    }
    if (Array.isArray(domainData.pipelines)) {
      domainPipelines = domainData.pipelines;
    }
  }

  // Pre-index domain entities for fast anchor lookup
  const hasDomain = domainEntities.length > 0;
  const domainAnchorMap = hasDomain ? new Map() : null;
  if (hasDomain) {
    for (const d of domainEntities) {
      for (const a of d.code_anchors || []) {
        if (!domainAnchorMap.has(a)) domainAnchorMap.set(a, []);
        domainAnchorMap.get(a).push(d.entity);
      }
    }
  }

  // Build nodes
  const nodes = new Array(filtered.length);
  for (let idx = 0; idx < filtered.length; idx++) {
    const entry = filtered[idx];
    const custom = entry.custom || {};
    const enrich = domainEnrichments[entry.file] || {};
    const layer = resolveCognitiveLayer(entry, custom, enrich);

    let matchedDomain = [];
    if (hasDomain) {
      const matchedSet = new Set();
      for (const sym of entry.symbols || []) {
        const ents = domainAnchorMap.get(sym);
        if (ents) {
          for (let k = 0; k < ents.length; k++) matchedSet.add(ents[k]);
        }
      }
      if (domainAnchorMap.has(entry.file)) {
        const ents = domainAnchorMap.get(entry.file);
        for (let k = 0; k < ents.length; k++) matchedSet.add(ents[k]);
      }
      if (matchedSet.size > 0) matchedDomain = Array.from(matchedSet);
    }

    let derivedSubsystem = custom.subsystem;
    if (!derivedSubsystem && enrich.subsystem) {
      derivedSubsystem = enrich.subsystem;
    }
    if (!derivedSubsystem) {
      const folder = entry.folder && entry.folder !== "." ? entry.folder : "";
      if (folder) {
        const topDir = folder.split("/")[0];
        derivedSubsystem = topDir.charAt(0).toUpperCase() + topDir.slice(1);
      } else {
        derivedSubsystem = "Root";
      }
    }
    const subsystem = derivedSubsystem;

    const { plain, why, analogy } = resolveModuleExplanation(entry, custom, enrich, subsystem);

    const parentId = subsystem ? `L1_${subsystem.toLowerCase().replace(/[^a-z0-9_]/g, "_")}` : null;

    let nodeCategory = entry.category || "root";
    if (categoryDepth !== null) {
      if (custom.category) {
        nodeCategory = custom.category;
      } else {
        const folder = entry.folder && entry.folder !== "." ? entry.folder : "";
        nodeCategory = folder ? folder.split("/").slice(0, categoryDepth).join("/") || "root" : "root";
      }
    }

    nodes[idx] = {
      id: entry.file,
      layer,
      parent: parentId,
      file: entry.file,
      name: entry.name || entry.file.split("/").pop(),
      category: nodeCategory,
      folder: entry.folder || ".",
      subsystem,
      plain,
      analogy,
      why,
      symbols: entry.symbols || [],
      calls: entry.calls || {},
      refsIn: entry.referenced_by || [],
      refsOut: entry.references || [],
      domain: matchedDomain,
      lines: entry.lines || null
    };
  }

  const activeLayers = DEFAULT_LAYERS.slice(0, maxDepth);
  const activeLayerIds = new Set(activeLayers.map((l) => l.id));
  const activeNodes = nodes.filter((n) => activeLayerIds.has(n.layer));

  const { symbolNodes, symbolCalls, symbolMap } = resolveSymbolCallGraph(activeNodes, domainEntities, rootDir);

  const pipelines = domainPipelines.length > 0
    ? domainPipelines
    : synthesizeExecutionPipelines(activeNodes, symbolNodes, symbolCalls, symbolMap);

  return {
    version: 1,
    title: options.title || `HyperSeek Architecture: ${targetScope || "Workspace"}`,
    scope: {
      kind: targetScope ? (targetScope.includes(".") ? "file" : "folder") : "workspace",
      target: targetScope || ".",
      category: targetCategory,
      diff: diffRef
    },
    summary: `${activeNodes.length} files analyzed across ${activeLayers.length} cognitive layers (${symbolNodes.length} symbols, ${symbolCalls.length} calls)`,
    layers: activeLayers,
    nodes: activeNodes,
    symbolNodes,
    symbolCalls,
    pipelines,
    domain: domainEntities,
    stats: {
      totalFiles: entries.length,
      scopedFiles: activeNodes.length,
      totalSymbols: symbolNodes.length,
      totalCalls: symbolCalls.length,
      domainEntitiesCount: domainEntities.length
    }
  };
}

/**
 * Formats a clean ANSI terminal tree for interactive CLI and agent display.
 */
export function formatTerminalTree(model, options = {}) {
  const isColor = options.color !== false;
  const cyan = (s) => (isColor ? `\x1b[36m${s}\x1b[0m` : s);
  const bold = (s) => (isColor ? `\x1b[1m${s}\x1b[0m` : s);
  const dim = (s) => (isColor ? `\x1b[2m${s}\x1b[0m` : s);
  const yellow = (s) => (isColor ? `\x1b[33m${s}\x1b[0m` : s);
  const green = (s) => (isColor ? `\x1b[32m${s}\x1b[0m` : s);
  const magenta = (s) => (isColor ? `\x1b[35m${s}\x1b[0m` : s);

  let out = "";
  out += `\n${bold("⚡ HyperSeek Architecture & Ontology:")} ${cyan(model.scope.target)} ${dim(`(${model.nodes.length} files)`)}\n`;
  out += `${dim("─".repeat(74))}\n`;

  const layerGroups = {};
  for (const layer of model.layers) {
    layerGroups[layer.id] = [];
  }
  for (const node of model.nodes) {
    if (node.layer && layerGroups[node.layer]) {
      layerGroups[node.layer].push(node);
    } else if (layerGroups["L2"]) {
      layerGroups["L2"].push(node);
    }
  }

  function renderNode(node, isLast, indent = "  ") {
    const prefix = isLast ? `${indent}└── ` : `${indent}├── `;
    let nodeText = `${prefix}${bold(node.file)}\n`;
    if (node.plain) {
      nodeText += `${indent}    ${dim(node.plain)}\n`;
    }
    if (node.analogy) {
      nodeText += `${indent}    💡 ${green("Analogy:")} ${dim(node.analogy)}\n`;
    }
    if (node.symbols && node.symbols.length > 0) {
      const symSnippet = node.symbols.slice(0, 5).join(", ");
      const more = node.symbols.length > 5 ? ` +${node.symbols.length - 5} more` : "";
      nodeText += `${indent}    ${magenta("Symbols:")} ${dim(symSnippet + more)}\n`;
    }
    if (node.domain && node.domain.length > 0) {
      nodeText += `${indent}    🏷️  ${cyan("ULM Domain:")} ${node.domain.join(", ")}\n`;
    }
    return nodeText;
  }

  const MAX_GLOBAL_BYTES = 7000;
  let truncatedGlobally = false;

  for (const layer of model.layers) {
    const nodes = layerGroups[layer.id] || [];
    out += `\n${yellow(`[${layer.id}]`)} ${bold(layer.name)}\n`;
    out += `  ${dim(`"${layer.question}"`)}\n`;

    if (layer.id === "L1" && model.pipelines && model.pipelines.length > 0) {
      out += `  ${cyan("⚡ Execution Pipelines:")}\n`;
      for (const p of model.pipelines) {
        if (Buffer.byteLength(out, "utf8") >= MAX_GLOBAL_BYTES) {
          truncatedGlobally = true;
          break;
        }
        out += `    ▸ ${bold(p.name)}\n`;
        if (p.description) out += `      ${dim(p.description)}\n`;
        if (p.steps && p.steps.length > 0) {
          const flow = p.steps
            .map((st) => st.label || (st.symbol ? st.symbol.split("::").pop() : ""))
            .filter(Boolean)
            .join(" ➔ ");
          if (flow) out += `      ${magenta("Flow:")} ${flow}\n`;
        }
      }
      if (nodes.length > 0 && !truncatedGlobally) {
        out += `  ${cyan("📁 Subsystem Facades & Entrypoints:")}\n`;
      }
    }

    if (truncatedGlobally) break;

    if (nodes.length === 0) {
      out += `  ${dim("└── (no modules mapped in this layer)")}\n`;
      continue;
    }

    if (nodes.length <= 20) {
      for (let idx = 0; idx < nodes.length; idx++) {
        if (Buffer.byteLength(out, "utf8") >= MAX_GLOBAL_BYTES) {
          truncatedGlobally = true;
          break;
        }
        out += renderNode(nodes[idx], idx === nodes.length - 1, "  ");
      }
    } else {
      // Group by subsystem to guarantee bounded terminal output (< 8KB)
      const subGroups = new Map();
      for (const node of nodes) {
        const sub = node.subsystem || "General";
        if (!subGroups.has(sub)) subGroups.set(sub, []);
        subGroups.get(sub).push(node);
      }
      for (const [sub, subNodes] of subGroups) {
        if (Buffer.byteLength(out, "utf8") >= MAX_GLOBAL_BYTES) {
          truncatedGlobally = true;
          break;
        }
        out += `  ▾ ${cyan("Subsystem:")} ${bold(sub)} ${dim(`(${subNodes.length} modules)`)}\n`;
        const visibleNodes = subNodes.slice(0, 4);
        for (let idx = 0; idx < visibleNodes.length; idx++) {
          if (Buffer.byteLength(out, "utf8") >= MAX_GLOBAL_BYTES) {
            truncatedGlobally = true;
            break;
          }
          const isLast = (idx === visibleNodes.length - 1) && (subNodes.length <= 4);
          out += renderNode(visibleNodes[idx], isLast, "    ");
        }
        if (subNodes.length > 4 && !truncatedGlobally) {
          const remaining = subNodes.length - 4;
          out += `    └── ${dim(`... (+${remaining} more modules in ${sub}. Use -c "${sub.toLowerCase()}" or --json)`)}\n`;
        }
      }
    }
  }

  if (truncatedGlobally) {
    out += `\n  ${yellow("...")} ${dim("[Output truncated to preserve terminal budget (<8KB). Use -c <category> to scope or --json for complete output]")}\n`;
  }

  out += `\n${dim("─".repeat(74))}\n`;
  out += `${dim("Run with ")}${cyan("--ui")}${dim(" to launch the interactive Studio Workbench, or ")}${cyan("--json")}${dim(" for structured data.")}\n`;

  return out;
}

/**
 * Injects model payload into the self-contained studio HTML template.
 */
export function renderStudioHtml(model, templatePath = DEFAULT_STUDIO_TEMPLATE) {
  if (!fs.existsSync(templatePath)) {
    throw new Error(`Studio template not found at ${templatePath}`);
  }

  const rawTemplate = fs.readFileSync(templatePath, "utf8").slice(0, 500000);
  const escapedTitle = escapeHtml(model.title || "HyperSeek Studio");
  const escapedModel = escapeForScript(model);

  return rawTemplate
    .replace(/__TITLE__/g, () => escapedTitle)
    .replace(/__MODEL__/g, () => escapedModel);
}
