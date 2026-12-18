import { test } from "node:test";
import assert from "node:assert/strict";
import { parseYamlFrontmatter, parseMarkdown, parseCode, parseJson, extractReferences, extractSymbolsAndCalls } from "../src/parser.mjs";

test("Parser: YAML frontmatter with unclosed opening hyphens", () => {
  const content = `---
title: Unclosed frontmatter
tags: [test]
# Missing closing delimiter
Some body content here
`;
  // Should handle gracefully without infinite loop or crash
  const res = parseYamlFrontmatter(content);
  assert.ok(res);
});

test("Parser: Markdown with Byte Order Mark (BOM)", () => {
  const content = `\uFEFF---
title: BOM Document
---
# Heading
Body text.`;
  const res = parseMarkdown(content, "bom.md");
  assert.ok(res.title === "BOM Document" || res.title === "bom");
});

test("Parser: Markdown empty file (0 bytes)", () => {
  const res = parseMarkdown("", "empty.md");
  assert.equal(res.title, "empty");
  assert.equal(res.summary, "");
  assert.deepEqual(res.headings, []);
  assert.equal(res.content, "");
});

test("Parser: Markdown only frontmatter with no body", () => {
  const content = `---
title: Only Frontmatter
category: meta
---`;
  const res = parseMarkdown(content, "meta.md");
  assert.equal(res.title, "Only Frontmatter");
  assert.equal(res.summary, "");
  assert.equal(res.content, "");
});

test("Parser: Code docstring extraction and shebang handling", () => {
  const code = `#!/usr/bin/env node
/**
 * AuthService handles token issuance and revocation.
 * Encapsulates OAuth2 standard flows.
 * @param token - input JWT
 */
export function AuthService() {}
`;
  const res = parseCode(code, "auth-service.ts");
  assert.equal(res.title, "auth-service.ts");
  assert.ok(res.summary.includes("AuthService handles token issuance and revocation"));
  assert.ok(!res.summary.includes("@param"), "@param JSDoc tags should be filtered from summary");
});

test("Parser: Code without docstrings or comments", () => {
  const code = `export const PORT = 8080;\nexport const HOST = "localhost";`;
  const res = parseCode(code, "config.ts");
  assert.equal(res.title, "config.ts");
  assert.equal(res.summary, "");
});

test("Parser: JSON valid schema / package extraction", () => {
  const jsonContent = JSON.stringify({
    name: "hyperseek",
    description: "Ultra-fast search engine",
    version: "1.3.0"
  });
  const res = parseJson(jsonContent, "package.json");
  assert.equal(res.title, "hyperseek");
  assert.equal(res.summary, "Ultra-fast search engine");
});

test("Parser: JSON malformed and truncated content fail-soft", () => {
  const brokenJson = `{\n  "title": "Broken",\n  "incomplete": `;
  const res = parseJson(brokenJson, "broken.json");
  assert.equal(res.title, "broken");
  assert.equal(res.summary, "");
  assert.equal(res.json, null);
});

test("Parser: JSON array root or primitive values", () => {
  const arrayJson = `[1, 2, 3]`;
  const res = parseJson(arrayJson, "list.json");
  assert.equal(res.title, "list");
  assert.equal(res.summary, "");
});

test("Parser: extractReferences finds wikilinks, markdown links, and imports", () => {
  const content = `
See [[target-note]] or [[path/to/spec#section]] for details.
Check [External Guide](./guide.md) and [Api Docs](../api/v1.md).
import { helper } from "./utils.mjs";
const service = require("../services/auth.js");
`;
  const refsMd = extractReferences(content, ".md");
  const refsCode = extractReferences(content, ".mjs");
  assert.ok(refsMd.some(r => r.includes("target-note")));
  assert.ok(refsMd.some(r => r.includes("guide.md")));
  assert.ok(refsCode.some(r => r.includes("utils.mjs")));
});

test("Parser: extractSymbolsAndCalls extracts JS/TS declarations and intra-file calls", () => {
  const code = `
export class TestService {
  constructor() {}
  init() {
    this.setupConfig();
  }
  setupConfig() {}
}

export function startServer() {
  const svc = new TestService();
  init();
}
`;
  const { symbols, calls } = extractSymbolsAndCalls(code, "service.ts");
  assert.ok(symbols.includes("TestService"));
  assert.ok(symbols.includes("startServer"));
  assert.ok(symbols.includes("init"));
  assert.ok(symbols.includes("setupConfig"));
  assert.ok(calls["startServer"] && calls["startServer"].includes("init"));
});

test("Parser: extractSymbolsAndCalls — class-only .mjs file with instance methods", () => {
  const code = `export class ReferenceGraph {
  constructor() {}
  registerEntries(entries) {}
  resolve(entries) {}
  getReferences(filePath, entries, direction = "both") {}
}`;
  const { symbols, calls } = extractSymbolsAndCalls(code, "graph.mjs");
  assert.ok(symbols.includes("ReferenceGraph"));
  assert.ok(symbols.includes("constructor"));
  assert.ok(symbols.includes("registerEntries"));
  assert.ok(symbols.includes("resolve"));
  assert.ok(symbols.includes("getReferences"));
  assert.ok(!symbols.includes("if"));
  assert.ok(!symbols.includes("for"));
  assert.ok(!symbols.includes("while"));
  assert.equal(typeof calls, "object");
});

test("Parser: extractSymbolsAndCalls — non-code extension returns empty", () => {
  const { symbols, calls } = extractSymbolsAndCalls("export class Foo {}", "config.json");
  assert.deepEqual(symbols, []);
  assert.deepEqual(calls, {});
});

test("Parser: block-comment docstring summary has no stray closing-marker remnant", () => {
  const multi = parseCode("/**\n * Billing service calculating invoices.\n */\nexport const x = 1;\n", "invoice.js");
  assert.equal(multi.summary, "Billing service calculating invoices.");
  const inline = parseCode("/** Token helpers for sessions. */\nexport const y = 2;\n", "token.ts");
  assert.equal(inline.summary, "Token helpers for sessions.");
  const plain = parseCode("/*\n * Plain block comment header.\n */\nexport const z = 3;\n", "plain.js");
  assert.equal(plain.summary, "Plain block comment header.");
});

test("Parser: comment-header summary never includes the code that follows the comment", () => {
  const slashes = parseCode("// Retry helper for flaky I/O.\n// Exponential backoff.\nimport fs from \"node:fs\";\n", "retry.js");
  assert.equal(slashes.summary, "Retry helper for flaky I/O. Exponential backoff.");
  const unterminated = parseCode("/**\n * Unterminated header\n\nexport const a = 1;\n", "u.js");
  assert.equal(unterminated.summary, "Unterminated header");
  const none = parseCode("export const b = 2;\n", "none.js");
  assert.equal(none.summary, "");
});
