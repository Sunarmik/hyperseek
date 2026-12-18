#!/usr/bin/env node
/**
 * HyperSeek static check: the single blocking non-test check (pre-commit and CI).
 *
 * Checks:
 *   1. Syntax: every tracked .mjs parses as an ES module (`node --check`).
 *   2. Pure ESM (src/, bin/): no `require(` / `module.exports`.
 *   3. Offline + zero-dep (src/, bin/): imports are `node:*` builtins or relative paths that stay inside
 *      src/ or bin/; no network builtins; no network globals (fetch, XMLHttpRequest, WebSocket, EventSource).
 *   4. package.json declares no runtime dependencies and ships only bin, src, README.md, LICENSE.
 *
 * A line may opt out of rules 2-3 with a trailing `// static-allow: <reason>` comment.
 *
 * Usage:
 *   node scripts/ci/static.mjs            # all tracked .mjs files (CI)
 *   node scripts/ci/static.mjs --staged   # staged content only (pre-commit)
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PRODUCT_PREFIXES = ["src/", "bin/"];
const PACKAGE_FILES = new Set(["bin", "src", "README.md", "LICENSE"]);
const NETWORK_BUILTINS = new Set(["http", "https", "http2", "net", "tls", "dgram", "dns"]);
const NETWORK_GLOBALS = /\b(fetch\s*\(|XMLHttpRequest\b|WebSocket\b|EventSource\b)/;
const COMMONJS = /\brequire\s*\(|\bmodule\.exports\b/;
const IMPORT_PATTERNS = [
  // import x from "y" / export { x } from "y" (clause may span lines, but never contains = " ' ( ) ;)
  /^\s*(?:import|export)\b[^;="'()]*?\bfrom\s*["']([^"']+)["']/gm,
  /^\s*import\s*["']([^"']+)["']/gm,                          // import "y"
  /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,                    // import("y")
];

const isComment = (line) => /^\s*(\/\/|\/?\*)/.test(line);
const isAllowed = (line) => line.includes("static-allow:");

/** @returns {string[]} module specifiers imported by `content` */
export function extractImports(content) {
  const specs = [];
  for (const re of IMPORT_PATTERNS) {
    for (const m of content.matchAll(re)) {
      const lineStart = content.lastIndexOf("\n", m.index) + 1;
      const lineEnd = content.indexOf("\n", m.index);
      const line = content.slice(lineStart, lineEnd === -1 ? undefined : lineEnd);
      if (!isComment(line) && !isAllowed(line)) specs.push(m[1]);
    }
  }
  return specs;
}

/** @returns {string[]} violations for one product file (src/, bin/) */
export function checkProductSource(rel, content) {
  const out = [];
  content.split("\n").forEach((line, i) => {
    if (isComment(line) || isAllowed(line)) return;
    if (COMMONJS.test(line)) out.push(`${rel}:${i + 1} CommonJS is forbidden (pure ESM)`);
    if (NETWORK_GLOBALS.test(line)) out.push(`${rel}:${i + 1} network API is forbidden (offline invariant)`);
  });
  for (const spec of extractImports(content)) {
    if (spec.startsWith("./") || spec.startsWith("../")) {
      // Product code may only import product code (no tooling under scripts/, .agents/, test/ …).
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), spec));
      if (!PRODUCT_PREFIXES.some((p) => target.startsWith(p))) {
        out.push(`${rel} imports "${spec}" (${target}): product code may only import from src/ or bin/`);
      }
      continue;
    }
    if (!spec.startsWith("node:")) {
      out.push(`${rel} imports "${spec}": only node:* builtins and relative paths are allowed (zero-dependency)`);
    } else if (NETWORK_BUILTINS.has(spec.slice(5).split("/")[0])) {
      out.push(`${rel} imports "${spec}": network builtins are forbidden (offline invariant)`);
    }
  }
  return out;
}

/** @returns {string|null} syntax error text, or null when `content` parses as an ES module */
export function checkSyntax(content) {
  const r = spawnSync(process.execPath, ["--input-type=module", "--check", "-"], { input: content, encoding: "utf8" });
  return r.status === 0 ? null : (r.stderr || "syntax error").split("\n").slice(0, 5).join("\n");
}

/** @returns {string[]} violations in package.json text */
export function checkPackageJson(text) {
  const pkg = JSON.parse(text);
  const out = ["dependencies", "optionalDependencies", "peerDependencies"]
    .filter((k) => pkg[k] && Object.keys(pkg[k]).length > 0)
    .map((k) => `package.json declares ${k}: ${Object.keys(pkg[k]).join(", ")} (zero-dependency invariant)`);
  const extra = (pkg.files || []).filter((f) => !PACKAGE_FILES.has(f));
  if (extra.length > 0) out.push(`package.json "files" ships ${extra.join(", ")}: only ${[...PACKAGE_FILES].join(", ")} may ship`);
  return out;
}

const git = (args, cwd) => execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

/** @returns {{ files: number, errors: string[] }} */
export function runStatic({ cwd = process.cwd(), staged = false } = {}) {
  // Working-tree mode also checks untracked (non-ignored) files, so uncommitted new files are covered
  // (the factory gate runs before commit); files deleted in the working tree are skipped.
  const list = staged
    ? git(["diff", "--cached", "--name-only", "--diff-filter=ACMR"], cwd)
    : git(["ls-files", "--cached", "--others", "--exclude-standard"], cwd);
  const files = [...new Set(list.split("\n"))]
    .filter((f) => f.endsWith(".mjs") && !f.startsWith("website/"))
    .filter((f) => staged || fs.existsSync(path.join(cwd, f)));
  const read = (f) => (staged ? git(["show", `:${f}`], cwd) : fs.readFileSync(path.join(cwd, f), "utf8"));
  const errors = [];
  for (const f of files) {
    const content = read(f);
    const syntax = checkSyntax(content);
    if (syntax) errors.push(`${f}: ${syntax}`);
    if (PRODUCT_PREFIXES.some((p) => f.startsWith(p))) errors.push(...checkProductSource(f, content));
  }
  errors.push(...checkPackageJson(staged ? git(["show", ":package.json"], cwd) : fs.readFileSync(path.join(cwd, "package.json"), "utf8")));
  return { files: files.length, errors };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { files, errors } = runStatic({ staged: process.argv.includes("--staged") });
  if (errors.length > 0) {
    console.error(`❌ static: ${errors.length} problem(s) in ${files} file(s)\n` + errors.map((e) => `  - ${e}`).join("\n"));
    process.exit(1);
  }
  console.log(`✅ static: ${files} file(s) OK`);
}
