/**
 * HyperSeek Language & Extension Registry
 * Strategy and Registry pattern for extensible language handling, symbol extraction,
 * reference tracing, and configurable file extension management.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

let cachedPackageVersion = null;
let cachedTokenizerSource = null;

function getPackageVersion() {
  if (cachedPackageVersion === null) {
    try {
      const pkgPath = new URL("../package.json", import.meta.url);
      const raw = fs.readFileSync(pkgPath, "utf8");
      cachedPackageVersion = JSON.parse(raw).version || "0.0.0";
    } catch {
      cachedPackageVersion = "0.0.0";
    }
  }
  return cachedPackageVersion;
}

function getTokenizerSource() {
  if (cachedTokenizerSource === null) {
    try {
      const tokPath = new URL("./tokenizer.mjs", import.meta.url);
      cachedTokenizerSource = fs.readFileSync(tokPath, "utf8");
    } catch {
      cachedTokenizerSource = "";
    }
  }
  return cachedTokenizerSource;
}

/**
 * Locates matching balanced brace block {...} starting at or after startIndex.
 */
function findBraceBlock(content, startIndex) {
  const openBrace = content.indexOf("{", startIndex);
  if (openBrace === -1) return "";
  let depth = 1;
  let inString = false;
  let stringChar = "";
  for (let i = openBrace + 1; i < content.length; i++) {
    const ch = content[i];
    if (inString) {
      if (ch === "\\" && i + 1 < content.length) {
        i++;
      } else if (ch === stringChar) {
        inString = false;
      }
    } else if (ch === '"' || ch === "'" || ch === "`") {
      inString = true;
      stringChar = ch;
    } else if (ch === "{") {
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) {
        return content.substring(openBrace, i + 1);
      }
    }
  }
  return content.substring(openBrace);
}

/**
 * Locates indented body block for Python functions.
 */
function findPythonBlock(content, startIndex) {
  const newline = content.indexOf("\n", startIndex);
  if (newline === -1) return content.substring(startIndex);
  const lines = content.substring(newline + 1).split("\n");
  const blockLines = [];
  const declLine = content.substring(0, newline).split("\n").pop() || "";
  const baseIndentMatch = declLine.match(/^(\s*)/);
  const baseIndent = baseIndentMatch ? baseIndentMatch[1].length : 0;

  for (const line of lines) {
    if (!line.trim()) {
      blockLines.push(line);
      continue;
    }
    const indentMatch = line.match(/^(\s*)/);
    const lineIndent = indentMatch ? indentMatch[1].length : 0;
    if (lineIndent <= baseIndent) {
      break;
    }
    blockLines.push(line);
  }
  return blockLines.join("\n");
}

/**
 * Maps intra-file invocations among declared symbols.
 * Scans each symbol's definition block to identify invocations of other declared symbols.
 *
 * @param {string} content - Full source code text
 * @param {string[]} symbolList - Extracted declared symbols
 * @param {boolean} [isPython=false] - Whether parsing Python indentation syntax
 * @returns {Record<string, string[]>} Caller-to-callees invocation mapping
 */
export function resolveIntraFileCalls(content, symbolList, isPython = false) {
  if (!content || typeof content !== "string" || !Array.isArray(symbolList) || symbolList.length === 0) {
    return {};
  }

  const calls = {};

  for (const caller of symbolList) {
    const callerEscaped = caller.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    let blockBody = "";

    if (isPython) {
      const declMatch = content.match(new RegExp(`(?:^|\\n)(\\s*(?:async\\s+)?def\\s+${callerEscaped}\\b[\\s\\S]*)`));
      if (declMatch) {
        blockBody = findPythonBlock(declMatch[1], 0);
      }
    } else {
      const declRegex = new RegExp(`(?:\\b(?:function|class|const|let|var|def|fn|fun|func|type|struct|interface|enum|record|void)\\s+|\\b)${callerEscaped}\\s*(?:\\([^)]*\\)|=|[^{]*)\\{`);
      const declMatch = content.match(declRegex);
      if (declMatch && declMatch.index !== undefined) {
        const startIdx = declMatch.index + declMatch[0].length - 1;
        blockBody = findBraceBlock(content, startIdx);
      } else {
        const idx = content.search(new RegExp(`\\b${callerEscaped}\\b[^{]*\\{`));
        if (idx !== -1) {
          blockBody = findBraceBlock(content, idx);
        }
      }
    }

    if (!blockBody) continue;

    const invoked = new Set();
    for (const callee of symbolList) {
      if (callee === caller) continue;
      const calleeEscaped = callee.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`\\b${calleeEscaped}\\s*\\(`).test(blockBody)) {
        invoked.add(callee);
      }
    }

    if (invoked.size > 0) {
      calls[caller] = Array.from(invoked);
    }
  }

  return calls;
}

/**
 * Extracts docstring / header comment summary from C-family source files.
 */
function extractCStyleDocstring(content) {
  if (!content || typeof content !== "string") return "";
  const cleanContent = content.replace(/^#![^\n]*\n/, "").trimStart();
  // Match only the leading comment itself: a /* or /** block up to its closing */ (or a blank line /
  // EOF if unterminated), or a run of // lines. The old pattern kept consuming after the comment and
  // pulled the first lines of code into the summary.
  const docMatch = cleanContent.match(/^(?:\/\*[\s\S]*?(?:\*\/|\n\s*\n|$)|(?:\/\/[^\n]*(?:\n|$))+)/);
  if (!docMatch) return "";

  return docMatch[0]
    .split("\n")
    // Strip the closing "*/" before leading markers: otherwise the "*" alternative eats the "*" of a
    // lone " */" line and leaves a stray "/" in the summary.
    .map((l) => l.replace(/\*\/\s*$/, "").replace(/^\s*(?:\/\*\*?|\*|\/\/)\s?/, "").trim())
    .filter((l) => Boolean(l) && !l.startsWith("@"))
    .slice(0, 3)
    .join(" ")
    .slice(0, 300);
}

/**
 * Extracts module docstring or comment header summary from Python files.
 */
function extractPythonDocstring(content) {
  if (!content || typeof content !== "string") return "";
  const cleanContent = content.replace(/^#![^\n]*\n/, "").trimStart();
  const tripleQuoteMatch = cleanContent.match(/^(?:"""([\s\S]*?)"""|'''([\s\S]*?)''')/);
  if (tripleQuoteMatch) {
    const raw = tripleQuoteMatch[1] || tripleQuoteMatch[2] || "";
    return raw
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 3)
      .join(" ")
      .slice(0, 300);
  }

  const commentMatch = cleanContent.match(/^(?:#[^\n]*\n)+/);
  if (commentMatch) {
    return commentMatch[0]
      .split("\n")
      .map((l) => l.replace(/^#\s?/, "").trim())
      .filter((l) => Boolean(l) && !l.startsWith("!"))
      .slice(0, 3)
      .join(" ")
      .slice(0, 300);
  }

  return "";
}

/**
 * Extracts relative import and require references from JavaScript / TypeScript code.
 */
function extractJsTsReferences(content) {
  if (!content || typeof content !== "string") return [];
  const references = new Set();
  const importMatches = content.matchAll(/(?:import|from|require)\s*\(?['"]([^'"]+)['"]\)?/g);
  for (const match of importMatches) {
    if (match[1].startsWith(".")) {
      references.add(match[1]);
    }
  }
  return Array.from(references);
}

// -----------------------------------------------------------------------------
// Built-in Language Strategies
// -----------------------------------------------------------------------------

// Indexing consumes unique names. Evidence resolution also needs every
// declaration offset, including duplicates and multiline signatures. Enable
// capture indices only for that consumer, keeping normal indexing lightweight.
function declarations(content, onDeclaration) {
  const symbols = new Set();
  const seen = onDeclaration && new Set();
  function scan(pattern, excluded = [], group = 0) {
    const regex = onDeclaration ? new RegExp(pattern.source, pattern.flags + "d") : pattern;
    for (const match of content.matchAll(regex)) {
      const index = group || match.findIndex((name, i) => i > 0 && name);
      const name = match[index];
      if (!name || excluded.includes(name)) continue;
      if (onDeclaration) {
        // A method and a function pattern may capture the same token.
        const offset = match.indices[index][0];
        if (!seen.has(offset)) onDeclaration(name, offset);
        seen.add(offset);
      }
      symbols.add(name);
    }
  }
  return { symbols, scan };
}

export const javaScriptStrategy = {
  id: "javascript",
  name: "JavaScript",
  extensions: [".js", ".mjs", ".cjs", ".jsx"],
  isCode: true,
  parseDocstring: extractCStyleDocstring,
  extractSymbolsAndCalls(content, _filePath, onDeclaration) {
    const { symbols, scan } = declarations(content, onDeclaration);
    const declRegex = /(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(|(?:export\s+)?class\s+([A-Za-z0-9_$]+)|(?:export\s+)?(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z0-9_$]+)\s*=>|(?:export\s+)?(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*function\b/g;
    scan(declRegex);

    const methodRegex = /^\s{2,4}(?:async\s+)?([A-Za-z0-9_$]+)\s*\([^)]*\)\s*\{/gm;
    scan(methodRegex, ["if", "for", "while", "switch", "catch"]);

    const symbolList = Array.from(symbols);
    const calls = resolveIntraFileCalls(content, symbolList);
    return { symbols: symbolList, calls };
  },
  extractReferences: extractJsTsReferences,
};

export const typeScriptStrategy = {
  id: "typescript",
  name: "TypeScript",
  extensions: [".ts", ".mts", ".cts", ".tsx"],
  isCode: true,
  parseDocstring: extractCStyleDocstring,
  extractSymbolsAndCalls(content, _filePath, onDeclaration) {
    const { symbols, scan } = declarations(content, onDeclaration);
    const declRegex = /(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(|(?:export\s+)?class\s+([A-Za-z0-9_$]+)|(?:export\s+)?interface\s+([A-Za-z0-9_$]+)|(?:export\s+)?type\s+([A-Za-z0-9_$]+)\s*=|(?:\bexport\s+)?enum\s+([A-Za-z0-9_$]+)|(?:export\s+)?(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\s*)?(?:\([^)]*\)(?:\s*:\s*[\w$.<>[\]| ]+)?|[A-Za-z0-9_$]+)\s*=>|(?:export\s+)?(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*function\b/g;
    scan(declRegex);

    // Indexed names are candidates. A read target needs a body and cannot
    // consume the next declaration's brace after a TypeScript signature.
    const methodRegex = onDeclaration
      ? /^[ \t]+(?:(?:public|private|protected|readonly|static|async|override)\s+)*([A-Za-z0-9_$]+)\s*\([^)]*\)\s*(?::\s*[^{};]+)?\{/gm
      : /^\s{2,4}(?:async\s+)?(?:public|private|protected|readonly|\s)*([A-Za-z0-9_$]+)\s*\([^)]*\)\s*(?::\s*[^{]+)?\{/gm;
    scan(methodRegex, ["if", "for", "while", "switch", "catch"]);

    const symbolList = Array.from(symbols);
    const calls = resolveIntraFileCalls(content, symbolList);
    return { symbols: symbolList, calls };
  },
  extractReferences: extractJsTsReferences,
};

export const pythonStrategy = {
  id: "python",
  name: "Python",
  extensions: [".py"],
  isCode: true,
  parseDocstring: extractPythonDocstring,
  extractSymbolsAndCalls(content, _filePath, onDeclaration) {
    const { symbols, scan } = declarations(content, onDeclaration);
    const declRegex = /^(?:async\s+)?def\s+([A-Za-z0-9_]+)\s*\(|^class\s+([A-Za-z0-9_]+)/gm;
    scan(declRegex);

    const symbolList = Array.from(symbols);
    const calls = resolveIntraFileCalls(content, symbolList, true);
    return { symbols: symbolList, calls };
  },
  extractReferences(content) {
    if (!content || typeof content !== "string") return [];
    const references = new Set();
    const importRegex = /(?:^|\n)\s*(?:from\s+([A-Za-z0-9_.]+)\s+import|import\s+([A-Za-z0-9_.]+))/g;
    for (const m of content.matchAll(importRegex)) {
      const target = m[1] || m[2];
      if (target) references.add(target);
    }
    return Array.from(references);
  },
};

export const javaStrategy = {
  id: "java",
  name: "Java",
  extensions: [".java"],
  isCode: true,
  parseDocstring: extractCStyleDocstring,
  extractSymbolsAndCalls(content, _filePath, onDeclaration) {
    const { symbols, scan } = declarations(content, onDeclaration);
    // Classes, interfaces, records, enums
    const typeRegex = /\b(?:class|interface|record|enum)\s+([A-Za-z0-9_]+)/g;
    scan(typeRegex);

    // Method declarations with optional modifiers (supports public, protected, private, static, final, package-private)
    const methodRegex = /^\s*(?:(?:public|protected|private|static|final|abstract|synchronized|native|default)\s+)*(?:<[^>]+>\s+)?(?:[A-Za-z0-9_<>[\]]+\s+)?([A-Za-z0-9_]+)\s*\([^;\n{]*\)\s*(?:throws\s+[^{]+)?\{/gm;
    scan(methodRegex, ["if", "for", "while", "switch", "catch", "synchronized", "class", "interface", "record", "enum"]);

    const symbolList = Array.from(symbols);
    const calls = resolveIntraFileCalls(content, symbolList);
    return { symbols: symbolList, calls };
  },
  extractReferences(content) {
    if (!content || typeof content !== "string") return [];
    const references = new Set();
    const importRegex = /(?:^|\n)\s*import\s+(?:static\s+)?([A-Za-z0-9_.]+);/g;
    for (const m of content.matchAll(importRegex)) {
      if (m[1]) references.add(m[1]);
    }
    return Array.from(references);
  },
};

export const kotlinStrategy = {
  id: "kotlin",
  name: "Kotlin",
  extensions: [".kt", ".kts"],
  isCode: true,
  parseDocstring: extractCStyleDocstring,
  extractSymbolsAndCalls(content, _filePath, onDeclaration) {
    const { symbols, scan } = declarations(content, onDeclaration);
    // Functions: fun foo(...)
    const funRegex = /\b(?:suspend\s+)?fun\s+(?:<[^>]+>\s+)?([A-Za-z0-9_]+)\s*\(/g;
    scan(funRegex);

    // Classes, interfaces, objects
    const classRegex = /\b(?:data\s+|sealed\s+|enum\s+|open\s+|abstract\s+)?(?:class|interface|object)\s+([A-Za-z0-9_]+)/g;
    scan(classRegex);

    const symbolList = Array.from(symbols);
    const calls = resolveIntraFileCalls(content, symbolList);
    return { symbols: symbolList, calls };
  },
  extractReferences(content) {
    if (!content || typeof content !== "string") return [];
    const references = new Set();
    const importRegex = /(?:^|\n)\s*import\s+([A-Za-z0-9_.]+)/g;
    for (const m of content.matchAll(importRegex)) {
      if (m[1]) references.add(m[1]);
    }
    return Array.from(references);
  },
};

export const rustStrategy = {
  id: "rust",
  name: "Rust",
  extensions: [".rs"],
  isCode: true,
  parseDocstring(content) {
    if (!content || typeof content !== "string") return "";
    const cleanContent = content.replace(/^#![^\n]*\n/, "").trimStart();
    const docMatch = cleanContent.match(/^(?:\/\/[!/][^\n]*\n)+/);
    if (docMatch) {
      return docMatch[0]
        .split("\n")
        .map((l) => l.replace(/^\/\/[!/]\s?/, "").trim())
        .filter(Boolean)
        .slice(0, 3)
        .join(" ")
        .slice(0, 300);
    }
    return extractCStyleDocstring(content);
  },
  extractSymbolsAndCalls(content, _filePath, onDeclaration) {
    const { symbols, scan } = declarations(content, onDeclaration);
    // Functions: fn foo(...)
    const fnRegex = /\b(?:pub(?:\([^)]+\))?\s+)?(?:async\s+)?(?:const\s+)?fn\s+([A-Za-z0-9_]+)\s*(?:<[^>]+>)?\s*\(/g;
    scan(fnRegex);

    // Types: struct, enum, trait, union
    const typeRegex = /\b(?:pub(?:\([^)]+\))?\s+)?(?:struct|enum|trait|union)\s+([A-Za-z0-9_]+)/g;
    scan(typeRegex);

    const symbolList = Array.from(symbols);
    const calls = resolveIntraFileCalls(content, symbolList);
    return { symbols: symbolList, calls };
  },
  extractReferences(content) {
    if (!content || typeof content !== "string") return [];
    const references = new Set();
    const useRegex = /(?:^|\n)\s*(?:pub\s+)?use\s+([A-Za-z0-9_:]+);/g;
    for (const m of content.matchAll(useRegex)) {
      if (m[1]) references.add(m[1]);
    }
    const modRegex = /(?:^|\n)\s*mod\s+([A-Za-z0-9_]+);/g;
    for (const m of content.matchAll(modRegex)) {
      if (m[1]) references.add(m[1]);
    }
    return Array.from(references);
  },
};

export const goStrategy = {
  id: "go",
  name: "Go",
  extensions: [".go"],
  isCode: true,
  parseDocstring: extractCStyleDocstring,
  extractSymbolsAndCalls(content, _filePath, onDeclaration) {
    const { symbols, scan } = declarations(content, onDeclaration);
    // Functions and methods: func (r *Receiver) Method(...) or func Function(...)
    const funcRegex = /\bfunc\s+(?:\([^)]+\)\s+)?([A-Za-z0-9_]+)\s*\(/g;
    scan(funcRegex);

    // Types: type Name struct / type Name interface
    const typeRegex = /\btype\s+([A-Za-z0-9_]+)\s+(?:struct|interface)\b/g;
    scan(typeRegex);

    const symbolList = Array.from(symbols);
    const calls = resolveIntraFileCalls(content, symbolList);
    return { symbols: symbolList, calls };
  },
  extractReferences(content) {
    if (!content || typeof content !== "string") return [];
    const references = new Set();
    // Single-line import "package"
    const singleImport = /(?:^|\n)\s*import\s+"([^"]+)"/g;
    for (const m of content.matchAll(singleImport)) {
      if (m[1]) references.add(m[1]);
    }

    // Multi-line import ( ... )
    const multiImport = /import\s*\(\s*([\s\S]*?)\s*\)/g;
    for (const block of content.matchAll(multiImport)) {
      const strMatches = block[1].matchAll(/"([^"]+)"/g);
      for (const m of strMatches) {
        if (m[1]) references.add(m[1]);
      }
    }
    return Array.from(references);
  },
};

export const cCppStrategy = {
  id: "c_cpp",
  name: "C/C++",
  extensions: [".c", ".cpp", ".cc", ".cxx", ".h", ".hpp"],
  isCode: true,
  parseDocstring: extractCStyleDocstring,
  extractSymbolsAndCalls(content, _filePath, onDeclaration) {
    const { symbols, scan } = declarations(content, onDeclaration);
    // Structs, classes, unions, enums
    const typeRegex = /\b(?:class|struct|union|enum)\s+([A-Za-z0-9_]+)/g;
    scan(typeRegex);

    // Functions and methods with optional specifiers: static, inline, virtual, constexpr, const, etc.
    const funcRegex = /^\s*(?:(?:static|inline|virtual|constexpr|consteval|explicit|friend|extern)\s+)*(?:(?:const|unsigned|signed|struct|class|enum)\s+)?([A-Za-z0-9_:<>[\]*&]+)\s+(?:[A-Za-z0-9_]+::)?([A-Za-z0-9_]+)\s*\([^;{]*\)(?:\s*(?:const|noexcept|override|final))*\s*\{/gm;
    scan(funcRegex, ["if", "for", "while", "switch", "catch", "sizeof", "return", "case"], 2);

    const symbolList = Array.from(symbols);
    const calls = resolveIntraFileCalls(content, symbolList);
    return { symbols: symbolList, calls };
  },
  extractReferences(content) {
    if (!content || typeof content !== "string") return [];
    const references = new Set();
    const incRegex = /#include\s+["<]([^">]+)[">]/g;
    for (const m of content.matchAll(incRegex)) {
      if (m[1]) references.add(m[1]);
    }
    return Array.from(references);
  },
};

export const markdownStrategy = {
  id: "markdown",
  name: "Markdown",
  extensions: [".md", ".markdown"],
  isCode: false,
  extractSymbolsAndCalls() {
    return { symbols: [], calls: {} };
  },
  extractReferences(content) {
    if (!content || typeof content !== "string") return [];
    const references = new Set();

    // Wikilinks: [[path/to/target]] or [[path/to/target|label]]
    const wikiMatches = content.matchAll(/\[\[([^[\]|]+)(?:\|[^[\]]+)?\]\]/g);
    for (const match of wikiMatches) {
      references.add(match[1].trim());
    }

    // Markdown links: [label](path)
    const mdMatches = content.matchAll(/\[.*?\]\(([\w\-./\\]+(?:\.[a-zA-Z0-9]+)?)\)/g);
    for (const match of mdMatches) {
      const link = match[1].trim();
      if (!link.startsWith("http://") && !link.startsWith("https://") && !link.startsWith("#") && !link.startsWith("mailto:")) {
        references.add(link);
      }
    }

    return Array.from(references);
  },
};

export const jsonStrategy = {
  id: "json",
  name: "JSON",
  extensions: [".json"],
  isCode: false,
  extractSymbolsAndCalls() {
    return { symbols: [], calls: {} };
  },
  extractReferences(content) {
    if (!content || typeof content !== "string") return [];
    const references = new Set();

    function findPointers(obj) {
      if (!obj || typeof obj !== "object") return;
      for (const key in obj) {
        if (key === "$ref" && typeof obj[key] === "string" && !obj[key].startsWith("#")) {
          references.add(obj[key]);
        } else if (typeof obj[key] === "object") {
          findPointers(obj[key]);
        }
      }
    }

    try {
      const parsed = JSON.parse(content);
      findPointers(parsed);
    } catch {
      // Fail-soft on JSON parse errors
    }

    return Array.from(references);
  },
};

export const yamlStrategy = {
  id: "yaml",
  name: "YAML",
  extensions: [".yaml", ".yml"],
  isCode: false,
  extractSymbolsAndCalls() {
    return { symbols: [], calls: {} };
  },
  extractReferences(content) {
    if (!content || typeof content !== "string") return [];
    const references = new Set();
    const refMatches = content.matchAll(/\$ref:\s*['"]?([^'"\s#]+)/g);
    for (const m of refMatches) {
      if (m[1]) references.add(m[1].trim());
    }
    return Array.from(references);
  },
};

// -----------------------------------------------------------------------------
// Language Registry Architecture
// -----------------------------------------------------------------------------

/**
 * Extensible registry managing language strategies, file extension lookups,
 * and dynamic configuration.
 */
export class LanguageRegistry {
  constructor() {
    this._strategies = new Map();
    this._extensionMap = new Map();
    this._nameMap = new Map();
    this._revision = 0;
  }

  /**
   * Registers a language strategy.
   * @param {object} strategy
   */
  register(strategy) {
    if (!strategy || typeof strategy !== "object") {
      throw new Error("Language strategy must be a non-null object");
    }
    if (!strategy.id || typeof strategy.id !== "string") {
      throw new Error("Language strategy requires a string 'id'");
    }
    if (!strategy.name || typeof strategy.name !== "string") {
      throw new Error("Language strategy requires a string 'name'");
    }
    if (!Array.isArray(strategy.extensions) || strategy.extensions.length === 0) {
      throw new Error(`Language strategy '${strategy.id}' requires a non-empty 'extensions' array`);
    }

    const id = strategy.id.toLowerCase();
    if (this._strategies.has(id)) {
      const prev = this._strategies.get(id);
      this._nameMap.delete(prev.name.toLowerCase());
      for (const ext of prev.extensions || []) {
        if (typeof ext !== "string") continue;
        const normalized = ext.startsWith(".") ? ext.toLowerCase() : `.${ext.toLowerCase()}`;
        if (this._extensionMap.get(normalized) === prev) {
          this._extensionMap.delete(normalized);
        }
      }
    }

    this._strategies.set(id, strategy);
    this._nameMap.set(strategy.name.toLowerCase(), strategy);

    for (const ext of strategy.extensions) {
      if (typeof ext !== "string") continue;
      const normalized = ext.startsWith(".") ? ext.toLowerCase() : `.${ext.toLowerCase()}`;
      this._extensionMap.set(normalized, strategy);
    }

    this._revision++;
    return this;
  }

  /**
   * Computes a deterministic fingerprint of registered strategies, revisions,
   * package version, and tokenizer source.
   * @param {object} [options]
   * @param {string} [options.packageVersion] - Optional version override (for testing)
   * @param {string} [options.tokenizerSource] - Optional tokenizer source override (for testing)
   * @returns {string}
   */
  getFingerprint(options = {}) {
    const pkgVersion = options.packageVersion ?? getPackageVersion();
    const tokSource = options.tokenizerSource ?? getTokenizerSource();
    const tokHash = crypto.createHash("sha1").update(tokSource).digest("hex");

    const parts = [
      `pkg:${pkgVersion}`,
      `tok:${tokHash}`,
    ];
    const sortedIds = Array.from(this._strategies.keys()).sort();
    for (const id of sortedIds) {
      const strategy = this._strategies.get(id);
      const exts = Array.from(strategy.extensions || []).map((e) => e.toLowerCase()).sort().join(",");
      const fnSig = [
        strategy.extractSymbolsAndCalls ? String(strategy.extractSymbolsAndCalls) : "",
        strategy.parseDocstring ? String(strategy.parseDocstring) : "",
        strategy.extractReferences ? String(strategy.extractReferences) : "",
      ].join("|");
      parts.push(`${id}:${strategy.name.toLowerCase()}:${exts}:${strategy._revision ?? 0}:${fnSig}`);
    }
    parts.push(`rev:${this._revision ?? 0}`);
    return crypto.createHash("sha1").update(parts.join(";")).digest("hex");
  }

  /**
   * Unregisters a language strategy by ID or name.
   * @param {string} idOrName
   */
  unregister(idOrName) {
    if (!idOrName || typeof idOrName !== "string") return false;
    const key = idOrName.toLowerCase();
    const strategy = this._strategies.get(key) || this._nameMap.get(key);
    if (!strategy) return false;

    this._strategies.delete(strategy.id.toLowerCase());
    this._nameMap.delete(strategy.name.toLowerCase());

    for (const ext of strategy.extensions) {
      const normalized = ext.startsWith(".") ? ext.toLowerCase() : `.${ext.toLowerCase()}`;
      if (this._extensionMap.get(normalized) === strategy) {
        this._extensionMap.delete(normalized);
      }
    }

    this._revision++;
    return true;
  }

  /**
   * Retrieves a strategy by language ID or display name.
   * @param {string} idOrName
   * @returns {object|null}
   */
  get(idOrName) {
    if (!idOrName || typeof idOrName !== "string") return null;
    const key = idOrName.toLowerCase();
    return this._strategies.get(key) || this._nameMap.get(key) || null;
  }

  /**
   * Retrieves a strategy by file extension (e.g. ".js" or "js").
   * @param {string} ext
   * @returns {object|null}
   */
  getByExtension(ext) {
    if (!ext || typeof ext !== "string") return null;
    const normalized = ext.startsWith(".") ? ext.toLowerCase() : `.${ext.toLowerCase()}`;
    return this._extensionMap.get(normalized) || null;
  }

  /**
   * Returns a Set of all registered file extensions.
   * @returns {Set<string>}
   */
  getAllExtensions() {
    return new Set(this._extensionMap.keys());
  }

  /**
   * Resolves list of file extensions for given array of language IDs or names.
   * @param {string[]|Set<string>} languages
   * @returns {string[]}
   */
  getExtensionsForLanguages(languages) {
    if (!languages) return [];
    const list = Array.from(languages);
    const extensions = new Set();

    for (const langKey of list) {
      if (typeof langKey !== "string") continue;
      const strategy = this.get(langKey);
      if (strategy && Array.isArray(strategy.extensions)) {
        for (const ext of strategy.extensions) {
          const normalized = ext.startsWith(".") ? ext.toLowerCase() : `.${ext.toLowerCase()}`;
          extensions.add(normalized);
        }
      }
    }

    return Array.from(extensions);
  }

  /**
   * Checks whether a file extension corresponds to a code language.
   * @param {string} ext
   * @returns {boolean}
   */
  isCodeExtension(ext) {
    const strategy = this.getByExtension(ext);
    if (!strategy) return false;
    return strategy.isCode !== false;
  }

  /**
   * Extracts declared symbols and intra-file calls for a given file.
   * @param {string} content
   * @param {string} filePath
   * @returns {{ symbols: string[], calls: Record<string, string[]> }}
   */
  extractSymbolsAndCalls(content, filePath, onDeclaration) {
    if (!content || typeof content !== "string" || !filePath || typeof filePath !== "string") {
      return { symbols: [], calls: {} };
    }

    const ext = path.extname(filePath).toLowerCase();
    const strategy = this.getByExtension(ext);
    if (!strategy || strategy.isCode === false) {
      return { symbols: [], calls: {} };
    }

    if (typeof strategy.extractSymbolsAndCalls === "function") {
      return strategy.extractSymbolsAndCalls(content, filePath, onDeclaration);
    }

    return { symbols: [], calls: {} };
  }

  /**
   * Extracts import/reference links from file content.
   * @param {string} content
   * @param {string} ext
   * @param {string} [filePath]
   * @returns {string[]}
   */
  extractReferences(content, ext, filePath = "") {
    if (!content || typeof content !== "string") return [];
    const strategy = this.getByExtension(ext);
    if (strategy && typeof strategy.extractReferences === "function") {
      return strategy.extractReferences(content, filePath);
    }
    return [];
  }

  /**
   * Parses docstring/comment header summary for a given extension.
   * @param {string} content
   * @param {string} ext
   * @returns {string}
   */
  parseDocstring(content, ext) {
    if (!content || typeof content !== "string") return "";
    const strategy = this.getByExtension(ext);
    if (strategy && typeof strategy.parseDocstring === "function") {
      return strategy.parseDocstring(content);
    }
    return extractCStyleDocstring(content);
  }
}

/**
 * Creates and initializes a LanguageRegistry populated with all default language strategies.
 * @returns {LanguageRegistry}
 */
export function createDefaultRegistry() {
  const registry = new LanguageRegistry();
  registry.register(javaScriptStrategy);
  registry.register(typeScriptStrategy);
  registry.register(pythonStrategy);
  registry.register(javaStrategy);
  registry.register(kotlinStrategy);
  registry.register(rustStrategy);
  registry.register(goStrategy);
  registry.register(cCppStrategy);
  registry.register(markdownStrategy);
  registry.register(jsonStrategy);
  registry.register(yamlStrategy);
  registry._revision = 0; // Baseline revision for default built-in strategies
  return registry;
}

/**
 * Singleton default LanguageRegistry used throughout HyperSeek.
 */
export const defaultLanguageRegistry = createDefaultRegistry();
