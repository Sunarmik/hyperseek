/**
 * HyperSeek Document Parser
 * Deterministic single-pass parser for Markdown (YAML frontmatter + AST), Code, and JSON.
 */

import path from "node:path";
import { defaultLanguageRegistry } from "./languages.mjs";

/**
 * Single-pass deterministic YAML Frontmatter Parser
 */
export function parseYamlFrontmatter(content) {
  const lines = content.split("\n");
  if (lines.length === 0 || lines[0].trim() !== "---") {
    return { frontmatter: {}, bodyStartIndex: 0 };
  }

  const frontmatter = {};
  let bodyStartIndex = 0;
  let currentKey = null;

  for (let i = 1; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = rawLine.replace(/#.*$/, "").trimEnd();

    if (line.trim() === "---") {
      bodyStartIndex = i + 1;
      break;
    }

    if (!line.trim()) continue;

    // Check for multiline list item: '  - item'
    const listMatch = line.match(/^(\s*)-\s+(.*)$/);
    if (listMatch && currentKey) {
      if (!Array.isArray(frontmatter[currentKey])) {
        frontmatter[currentKey] = [];
      }
      const listItemValue = listMatch[2].trim().replace(/^["']|["']$/g, "");
      frontmatter[currentKey].push(listItemValue);
      continue;
    }

    // Key-value pair
    const colonIdx = line.indexOf(":");
    if (colonIdx !== -1) {
      const key = line.substring(0, colonIdx).trim();
      const value = line.substring(colonIdx + 1).trim();

      currentKey = key;

      if (!value) {
        frontmatter[key] = [];
      } else if (value.startsWith("[") && value.endsWith("]")) {
        frontmatter[key] = value
          .slice(1, -1)
          .split(",")
          .map((s) => s.trim().replace(/^["']|["']$/g, ""))
          .filter(Boolean);
      } else if (value === "true") {
        frontmatter[key] = true;
      } else if (value === "false") {
        frontmatter[key] = false;
      } else {
        frontmatter[key] = value.replace(/^["']|["']$/g, "");
      }
    }
  }

  return { frontmatter, bodyStartIndex };
}

/**
 * Extracts links and structural references
 */
export function extractReferences(content, ext, filePath = "", registry = defaultLanguageRegistry) {
  if (!content || typeof content !== "string") return [];
  const normalizedExt = ext?.startsWith(".") ? ext.toLowerCase() : (ext ? `.${ext.toLowerCase()}` : "");
  return registry.extractReferences(content, normalizedExt, filePath);
}

function findJsonPointers(obj, refs) {
  if (!obj || typeof obj !== "object") return;
  for (const key in obj) {
    if (key === "$ref" && typeof obj[key] === "string" && !obj[key].startsWith("#")) {
      refs.add(obj[key]);
    } else if (typeof obj[key] === "object") {
      findJsonPointers(obj[key], refs);
    }
  }
}

/**
 * Parses markdown file content into structured metadata
 */
export function parseMarkdown(content, filePath) {
  const { frontmatter, bodyStartIndex } = parseYamlFrontmatter(content);
  const bodyLines = content.split("\n").slice(bodyStartIndex);

  let title = frontmatter.title;
  let summary = "";
  const headings = [];

  for (const rawLine of bodyLines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith("#")) {
      const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
      if (headingMatch) {
        const text = headingMatch[2].trim();
        headings.push(text);
        if (!title && headingMatch[1].length === 1) {
          title = text;
        }
      }
      continue;
    }

    if (!summary) {
      if (line.startsWith(">")) {
        summary = line.replace(/^>\s*/, "").trim();
      } else if (line.length > 20) {
        summary = line;
      }
    }

    if (title && summary && headings.length >= 3) break;
  }

  if (!title) {
    title = path.basename(filePath, ".md");
  }

  return {
    title,
    summary: summary.slice(0, 300),
    frontmatter,
    headings,
    content: bodyLines.join("\n"),
  };
}

/**
 * Extracts declared symbols (functions, classes, methods) and intra-file invocation calls
 * from source code using the Language Strategy & Registry architecture.
 */
export function extractSymbolsAndCalls(content, filePath, registry = defaultLanguageRegistry) {
  return registry.extractSymbolsAndCalls(content, filePath);
}

/**
 * Parses code files extracting top docstrings, exported symbols, and intra-file calls
 */
export function parseCode(content, filePath, registry = defaultLanguageRegistry) {
  const ext = path.extname(filePath).toLowerCase();
  const summary = registry.parseDocstring(content, ext);
  const { symbols, calls } = extractSymbolsAndCalls(content, filePath, registry);

  return {
    title: path.basename(filePath),
    summary: summary.slice(0, 300),
    symbols,
    calls,
    content,
  };
}

/**
 * Parses JSON files extracting schema descriptions or manifest summaries
 */
export function parseJson(content, filePath) {
  try {
    const json = JSON.parse(content);
    const title = json.title || json.name || json.$id || path.basename(filePath, ".json");
    const summary = json.description || (json.version ? `Version: ${json.version}` : "");

    return {
      title,
      summary: summary.slice(0, 300),
      json,
      content,
    };
  } catch {
    return {
      title: path.basename(filePath, ".json"),
      summary: "",
      json: null,
      content,
    };
  }
}
