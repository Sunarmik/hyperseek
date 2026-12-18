/**
 * HyperSeek Workspace Scanner
 * Fast directory traversal respecting standard ignore patterns and custom extensions.
 */

import fs from "node:fs";
import path from "node:path";

import { defaultLanguageRegistry } from "./languages.mjs";

export const DEFAULT_EXCLUDE_DIRS = new Set([
  "node_modules",
  ".git",
  ".svn",
  ".hg",
  "dist",
  "build",
  "out",
  ".cache",
  ".next",
  ".nuxt",
  "target",
  "vendor",
  "coverage",
  "drafts",
  ".scratch",
]);

export const DEFAULT_EXTENSIONS = defaultLanguageRegistry.getAllExtensions();

export const DEFAULT_EXCLUDE_FILES = new Set([
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "hyperseek.json",
  "hyperseek-domain.json",
  "hyperseek-feedback.json",
]);

export function scanWorkspace(rootDir, options = {}) {
  const excludeDirs = new Set([...DEFAULT_EXCLUDE_DIRS, ...(options.excludeDirs || [])]);
  const excludeFiles = new Set([...DEFAULT_EXCLUDE_FILES, ...(options.excludeFiles || [])]);

  const registry = options.registry || defaultLanguageRegistry;
  let allowedExtensions = null;

  const hasCustomExts = options.extensions !== undefined && options.extensions !== null && (
    Array.isArray(options.extensions) || options.extensions instanceof Set
  );

  const hasCustomLangs = options.languages !== undefined && options.languages !== null && (
    Array.isArray(options.languages) || options.languages instanceof Set
  );

  if (hasCustomExts) {
    allowedExtensions = new Set(
      Array.from(options.extensions).map((e) =>
        e.startsWith(".") ? e.toLowerCase() : `.${e.toLowerCase()}`
      )
    );
  } else if (hasCustomLangs) {
    const langExts = registry.getExtensionsForLanguages(options.languages);
    allowedExtensions = new Set(langExts);
  } else {
    allowedExtensions = registry.getAllExtensions();
  }

  const results = [];

  function traverse(currentDir, relativePrefix = "") {
    let entries;
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }
    // readdir order is filesystem-specific (sorted on APFS, hash order on ext4). Sort by code point
    // (not localeCompare) so index order, and score ties in search, are identical on every platform.
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

    for (const entry of entries) {
      if (entry.name.startsWith(".") && entry.name !== ".") {
        // Skip hidden dot-directories
        if (entry.isDirectory()) continue;
      }

      if (excludeDirs.has(entry.name) || excludeFiles.has(entry.name)) {
        continue;
      }

      const fullPath = path.join(currentDir, entry.name);
      const relativePath = path.join(relativePrefix, entry.name).replace(/\\/g, "/");

      if (entry.isDirectory()) {
        traverse(fullPath, relativePath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (allowedExtensions.has(ext)) {
          results.push({
            fullPath,
            relativePath,
            name: entry.name,
            ext,
          });
        }
      }
    }
  }

  traverse(rootDir, "");
  return results;
}
