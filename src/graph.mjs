/**
 * HyperSeek Reference Graph
 * Bidirectional link resolution and dependency mapping.
 */

import path from "node:path";

export class ReferenceGraph {
  constructor() {
    this.pathToEntry = new Map();
    this.basenameToEntries = new Map();
  }

  registerEntries(entries) {
    for (const entry of entries) {
      const norm = entry.file.toLowerCase();
      this.pathToEntry.set(norm, entry);

      const base = path.basename(norm, path.extname(norm));
      if (!this.basenameToEntries.has(base)) {
        this.basenameToEntries.set(base, []);
      }
      this.basenameToEntries.get(base).push(entry);
    }
  }

  resolve(entries) {
    this.registerEntries(entries);

    for (const entry of entries) {
      const resolvedOutbound = new Set();
      const sourceDir = path.dirname(entry.file);

      for (const rawRef of entry._rawRefs || []) {
        const cleanRef = rawRef.trim().replace(/^["']|["']$/g, "").replace(/^\.\//, "");
        if (!cleanRef) continue;

        // 1. Try relative to the source document's directory
        const relPath = path.normalize(path.join(sourceDir, cleanRef)).replace(/\\/g, "/").toLowerCase();
        if (this.pathToEntry.has(relPath)) {
          resolvedOutbound.add(this.pathToEntry.get(relPath).file);
          continue;
        }
        if (this.pathToEntry.has(relPath + ".md")) {
          resolvedOutbound.add(this.pathToEntry.get(relPath + ".md").file);
          continue;
        }

        // 2. Try relative to the repository / workspace root
        const rootPath = cleanRef.toLowerCase();
        if (this.pathToEntry.has(rootPath)) {
          resolvedOutbound.add(this.pathToEntry.get(rootPath).file);
          continue;
        }
        if (this.pathToEntry.has(rootPath + ".md")) {
          resolvedOutbound.add(this.pathToEntry.get(rootPath + ".md").file);
          continue;
        }

        // 3. Match unambiguous unique basename (e.g. [[MyComponent]])
        const base = path.basename(cleanRef, path.extname(cleanRef)).toLowerCase();
        const matches = this.basenameToEntries.get(base);
        if (matches && matches.length === 1) {
          resolvedOutbound.add(matches[0].file);
        }
      }

      entry.references = Array.from(resolvedOutbound);
      delete entry._rawRefs;
    }

    // Build reverse inbound references
    for (const entry of entries) {
      for (const refTarget of entry.references) {
        const targetEntry = this.pathToEntry.get(refTarget.toLowerCase());
        if (targetEntry && !targetEntry.referenced_by.includes(entry.file)) {
          targetEntry.referenced_by.push(entry.file);
        }
      }
    }
  }

  getReferences(filePath, entries, direction = "both") {
    const norm = filePath.toLowerCase().replace(/^\.\//, "");
    let target = this.pathToEntry.get(norm);
    if (!target && !norm.endsWith(".md")) {
      target = this.pathToEntry.get(norm + ".md");
    }

    if (!target) {
      const base = path.basename(norm, path.extname(norm));
      const candidates = this.basenameToEntries.get(base);
      if (candidates && candidates.length > 0) {
        target = candidates[0];
      }
    }

    if (!target) return null;

    return {
      file: target.file,
      name: target.name,
      references: target.references || [],
      referenced_by: target.referenced_by || [],
    };
  }
}
