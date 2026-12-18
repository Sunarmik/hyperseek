import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { HyperSeekEngine } from "../src/engine.mjs";

function makeTempWorkspace() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "hyperseek-incremental-"));
}

function writeFile(dir, relPath, content) {
  const full = path.join(dir, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, "utf8");
}

function cleanup(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

test("Incremental index: unchanged file is reused, not re-parsed", () => {
  const dir = makeTempWorkspace();
  try {
    writeFile(dir, "note.md", "# Note\n\nThis is the original body content about backoff retries.\n");

    const engine1 = new HyperSeekEngine({ rootDir: dir });
    engine1.buildIndex();
    engine1.saveIndex();

    // Plant a marker into the saved index's entry for note.md, distinguishable from
    // whatever a fresh parse of the (untouched) source file would produce. If the next
    // buildIndex() reuses the cached entry (because the content hash still matches),
    // this planted marker must survive verbatim.
    const indexPath = path.join(dir, "hyperseek.json");
    const saved = JSON.parse(fs.readFileSync(indexPath, "utf8"));
    const entry = saved.entries.find((e) => e.file === "note.md");
    entry.summary = "PLANTED_MARKER_PROVING_REUSE";
    fs.writeFileSync(indexPath, JSON.stringify(saved, null, 2), "utf8");

    // Source file on disk is untouched, so its content hash is unchanged.
    const engine2 = new HyperSeekEngine({ rootDir: dir });
    const entries2 = engine2.buildIndex();

    const rebuilt = entries2.find((e) => e.file === "note.md");
    assert.equal(rebuilt.summary, "PLANTED_MARKER_PROVING_REUSE");
  } finally {
    cleanup(dir);
  }
});

test("Incremental index: changed file is re-parsed, untouched sibling is left alone", () => {
  const dir = makeTempWorkspace();
  try {
    writeFile(dir, "a.md", "# A\n\nOriginal content for file A about caching strategies.\n");
    writeFile(dir, "b.md", "# B\n\nOriginal content for file B about retry logic.\n");

    const engine1 = new HyperSeekEngine({ rootDir: dir });
    engine1.buildIndex();
    engine1.saveIndex();
    const savedBefore = JSON.parse(fs.readFileSync(path.join(dir, "hyperseek.json"), "utf8"));
    const bBefore = savedBefore.entries.find((e) => e.file === "b.md");

    // Only edit a.md
    writeFile(dir, "a.md", "# A Renamed\n\nCompletely different content about eviction policies.\n");

    const engine2 = new HyperSeekEngine({ rootDir: dir });
    const entries2 = engine2.buildIndex();

    const aAfter = entries2.find((e) => e.file === "a.md");
    const bAfter = entries2.find((e) => e.file === "b.md");

    assert.equal(aAfter.name, "A Renamed");
    assert.notEqual(aAfter._contentHash, savedBefore.entries.find((e) => e.file === "a.md")._contentHash);
    // b.md untouched: its persisted shape (minus the always-recomputed references/referenced_by,
    // which are legitimately whole-corpus every run) must be identical to before.
    assert.equal(bAfter.name, bBefore.name);
    assert.equal(bAfter.summary, bBefore.summary);
    assert.equal(bAfter._contentHash, bBefore._contentHash);
    assert.equal(bAfter._bodyTokens, bBefore._bodyTokens);
  } finally {
    cleanup(dir);
  }
});

test("Incremental index: deleted file drops out of the rebuilt index", () => {
  const dir = makeTempWorkspace();
  try {
    writeFile(dir, "keep.md", "# Keep\n\nThis file stays around.\n");
    writeFile(dir, "gone.md", "# Gone\n\nThis file will be deleted before the next index run.\n");

    const engine1 = new HyperSeekEngine({ rootDir: dir });
    engine1.buildIndex();
    engine1.saveIndex();

    fs.rmSync(path.join(dir, "gone.md"));

    const engine2 = new HyperSeekEngine({ rootDir: dir });
    const entries2 = engine2.buildIndex();

    assert.ok(entries2.some((e) => e.file === "keep.md"));
    assert.ok(!entries2.some((e) => e.file === "gone.md"));
  } finally {
    cleanup(dir);
  }
});

test("Incremental index: reference graph stays correct for an unchanged file when a linking file is edited", () => {
  const dir = makeTempWorkspace();
  try {
    writeFile(dir, "a.md", "# A\n\nStandalone note, not linking anywhere yet.\n");
    writeFile(dir, "b.md", "# B\n\nA note that does not yet link to A.\n");

    const engine1 = new HyperSeekEngine({ rootDir: dir });
    engine1.buildIndex();
    engine1.saveIndex();

    // a.md is left untouched. b.md is edited to add a link to a.md.
    writeFile(dir, "b.md", "# B\n\nNow linking to [[a]].\n");

    const engine2 = new HyperSeekEngine({ rootDir: dir });
    const entries2 = engine2.buildIndex();

    const a = entries2.find((e) => e.file === "a.md");
    assert.ok(a.referenced_by.includes("b.md"), "a.md's referenced_by must pick up the new link from b.md even though a.md itself did not change");
  } finally {
    cleanup(dir);
  }
});

test("Incremental index: body-only search term is found after save + reload (regression test)", () => {
  const dir = makeTempWorkspace();
  try {
    writeFile(
      dir,
      "service.md",
      "# Service Notes\n\nGeneral notes with no distinguishing summary line here at all.\n\nDomain: Inventory Reconciliation workstream.\n"
    );

    const engine1 = new HyperSeekEngine({ rootDir: dir });
    engine1.buildIndex();
    engine1.saveIndex();

    // Fresh engine instance, load the saved index from disk exactly like the CLI's
    // search command does — no buildIndex() call in this process at all.
    const engine2 = new HyperSeekEngine({ rootDir: dir });
    const loaded = engine2.loadIndex();
    assert.ok(loaded);

    const results = engine2.search("Inventory Reconciliation");
    assert.ok(results.some((r) => r.entry.file === "service.md"), "body-only term must be findable after loadIndex()");
  } finally {
    cleanup(dir);
  }
});

test("Incremental index: empty-body file does not poison the index with a bogus empty token", () => {
  const dir = makeTempWorkspace();
  try {
    writeFile(dir, "empty.md", "---\ntitle: Empty\n---\n");
    writeFile(dir, "normal.md", "# Normal\n\nSome normal searchable content about pagination.\n");

    const engine1 = new HyperSeekEngine({ rootDir: dir });
    engine1.buildIndex();
    engine1.saveIndex();

    const engine2 = new HyperSeekEngine({ rootDir: dir });
    engine2.loadIndex();

    // On the new 1.2.0 format, invertedIndex is always empty (query-driven path).
    // The underlying guarantee is: an empty _bodyTokens string must never cause
    // a bogus hit. Verify this by checking search("") returns [] (the qTokens.length
    // === 0 guard) and that empty.md does NOT appear in a normal search.
    const emptyQuery = engine2.search("");
    assert.deepEqual(emptyQuery, [], "empty query must return [] regardless of corpus");

    const results = engine2.search("pagination");
    assert.ok(results.some((r) => r.entry.file === "normal.md"), "normal.md must be found");
    assert.ok(!results.some((r) => r.entry.file === "empty.md"), "empty.md must not appear for a specific query");
  } finally {
    cleanup(dir);
  }
});

test("Incremental index: reloaded-index snippet strips frontmatter the same way a fresh build does", () => {
  const dir = makeTempWorkspace();
  try {
    writeFile(
      dir,
      "note.md",
      "---\ntitle: Note\ntags: [pagination]\n---\n# Note\n\nok pagination\n"
    );

    const engine1 = new HyperSeekEngine({ rootDir: dir });
    engine1.buildIndex();
    const sameProcessResults = engine1.search("pagination");
    const sameProcessSnippet = sameProcessResults.find((r) => r.entry.file === "note.md").entry.snippet;

    engine1.saveIndex();

    const engine2 = new HyperSeekEngine({ rootDir: dir });
    engine2.loadIndex();
    const reloadedResults = engine2.search("pagination");
    const reloadedSnippet = reloadedResults.find((r) => r.entry.file === "note.md").entry.snippet;

    assert.equal(reloadedSnippet, sameProcessSnippet, "snippet must be identical whether extracted same-process or after save+reload");
    assert.ok(!reloadedSnippet.includes("---"), "snippet must not contain raw frontmatter delimiters");
    assert.ok(!reloadedSnippet.includes("title:"), "snippet must not leak frontmatter keys");
  } finally {
    cleanup(dir);
  }
});

test("Incremental index: changing bodyCap invalidates the cache instead of reusing stale analysis", () => {
  const dir = makeTempWorkspace();
  try {
    writeFile(dir, "note.md", "# Note\n\nSome content.\n");

    const engine1 = new HyperSeekEngine({ rootDir: dir, bodyCap: 12000 });
    engine1.buildIndex();
    engine1.saveIndex();

    // Same content, but a different bodyCap setting — the previous cache must not be
    // silently reused, since the persisted _bodyTokens were derived under the old cap.
    const engine2 = new HyperSeekEngine({ rootDir: dir, bodyCap: 5 });
    const entries2 = engine2.buildIndex();
    const rebuilt = entries2.find((e) => e.file === "note.md");

    // A full reparse under the new cap must have happened (not a cache hit reusing the
    // old bodyCap's tokens) — verifiable via the entry's _bodyTokens reflecting the tiny cap.
    assert.ok(rebuilt._bodyTokens.length <= 5 + 1, "expected body tokens derived from the new, smaller bodyCap");
  } finally {
    cleanup(dir);
  }
});

test("Incremental index: schema 1.2.0 round-trip — avg_field_lengths persisted and reloaded correctly", () => {
  const dir = makeTempWorkspace();
  try {
    writeFile(dir, "doc.md", "# Search Engine\n\nFull body text about search and indexing engines.\n");
    writeFile(dir, "code.ts", "export function search(query) { return results; }");

    const engine1 = new HyperSeekEngine({ rootDir: dir });
    engine1.buildIndex();
    engine1.saveIndex();

    // Verify schema_version and avg_field_lengths are written to disk.
    const savedData = JSON.parse(fs.readFileSync(path.join(dir, "hyperseek.json"), "utf8"));
    assert.equal(savedData.schema_version, "1.2.0", "saved schema_version must be 1.2.0");
    assert.ok(savedData.avg_field_lengths, "avg_field_lengths must be in the header");
    assert.ok(savedData.avg_field_lengths.body >= 0, "avg body length must be a non-negative number");

    // Load via engine to test the actual loadIndex() path.
    const engine2 = new HyperSeekEngine({ rootDir: dir });
    engine2.loadIndex();

    assert.equal(engine2._isNewFormat, true, "must load as new 1.2.0 format");
    assert.ok(Object.keys(engine2.avgFieldLengths).length > 0, "avgFieldLengths must be populated");
    assert.ok(engine2.avgFieldLengths.body >= 0, "body avgFieldLength must be a non-negative number");
    assert.ok(engine2.avgFieldLengths.name > 0, "name avgFieldLength must be > 0");

    // Search must work after reload.
    const results = engine2.search("search engine");
    assert.ok(results.length > 0, "search must return results after 1.2.0 round-trip");
    assert.ok(results[0].entry.match_ratio !== undefined, "match_ratio must be present on results");
  } finally {
    cleanup(dir);
  }
});


test("Incremental index: unsupported or older schema_version triggers index rebuild on load", () => {
  const dir = makeTempWorkspace();
  try {
    writeFile(dir, "doc.md", "# Legacy Format\n\nContent about billing and invoices.\n");

    // Build with new engine (produces 1.2.0 format).
    const engine1 = new HyperSeekEngine({ rootDir: dir });
    engine1.buildIndex();
    engine1.saveIndex();

    // Manually downgrade the saved index to 1.1.0 format by setting schema_version to "1.1.0"
    const indexPath = path.join(dir, "hyperseek.json");
    const data = JSON.parse(fs.readFileSync(indexPath, "utf8"));
    delete data.avg_field_lengths;
    data.schema_version = "1.1.0";
    for (const e of data.entries) {
      delete e._pathTokens;
      delete e._nameTokens;
      delete e._kwTokens;
      delete e._sumTokens;
      delete e._hdgTokens;
      delete e._fl;
    }
    fs.writeFileSync(indexPath, JSON.stringify(data, null, 2), "utf8");

    // Load the old-format index — must return false to trigger rebuild.
    const engine2 = new HyperSeekEngine({ rootDir: dir });
    const loaded = engine2.loadIndex();
    assert.equal(loaded, false, "loadIndex() must reject older 1.1.0 schema_version");

    // Verify missing schema_version is also rejected
    delete data.schema_version;
    fs.writeFileSync(indexPath, JSON.stringify(data, null, 2), "utf8");
    const engine3 = new HyperSeekEngine({ rootDir: dir });
    assert.equal(engine3.loadIndex(), false, "loadIndex() must reject missing schema_version");

    // Rebuild index and verify search works
    engine2.buildIndex();
    const results = engine2.search("billing invoices");
    assert.ok(results.length > 0, "rebuilt index must return valid search results");
    assert.ok(results.some((r) => r.entry.file === "doc.md"), "doc.md must be found in rebuilt index");
  } finally {
    cleanup(dir);
  }
});

test("Incremental index: custom annotations (annotate) are preserved when file is modified", () => {
  const dir = makeTempWorkspace();
  try {
    writeFile(dir, "service.ts", "// Payment processing handler\nexport function processPayment() {}\n");

    const engine1 = new HyperSeekEngine({ rootDir: dir });
    engine1.buildIndex();
    engine1.saveIndex();

    // Annotate service.ts with custom metadata
    engine1.annotateEntry("service.ts", "owner", "payments-team");
    engine1.annotateEntry("service.ts", "domain", "checkout");

    // Modify service.ts content on disk
    writeFile(dir, "service.ts", "// Updated payment processing handler with retry logic\nexport function processPayment() { return true; }\n");

    // Rebuild index with new engine instance
    const engine2 = new HyperSeekEngine({ rootDir: dir });
    const entries2 = engine2.buildIndex();

    const updated = entries2.find((e) => e.file === "service.ts");
    assert.ok(updated, "service.ts must be found in updated index");
    assert.ok(updated.custom, "custom metadata map must be present");
    assert.equal(updated.custom.owner, "payments-team", "custom.owner annotation must be preserved");
    assert.equal(updated.custom.domain, "checkout", "custom.domain annotation must be preserved");
  } finally {
    cleanup(dir);
  }
});

test("Incremental index: symbols are re-extracted on cache hit when prev entry had no symbols", () => {
  const dir = makeTempWorkspace();
  try {
    writeFile(
      dir,
      "payment.ts",
      "export class PaymentService {\n  process() {}\n  validate() {}\n}\n"
    );

    const engine1 = new HyperSeekEngine({ rootDir: dir });
    engine1.buildIndex();
    engine1.saveIndex();

    // Corrupt the saved index so payment.ts's entry looks like it predates symbol
    // extraction entirely (no `symbols` key at all) — the source file itself is left
    // untouched, so its content hash still matches on the next build.
    const indexPath = path.join(dir, "hyperseek.json");
    const saved = JSON.parse(fs.readFileSync(indexPath, "utf8"));
    const entry = saved.entries.find((e) => e.file === "payment.ts");
    delete entry.symbols;
    delete entry.calls;
    fs.writeFileSync(indexPath, JSON.stringify(saved, null, 2), "utf8");

    const engine2 = new HyperSeekEngine({ rootDir: dir });
    const entries2 = engine2.buildIndex();

    const rebuilt = entries2.find((e) => e.file === "payment.ts");
    assert.ok(rebuilt.symbols.includes("PaymentService"), "class symbol must be re-extracted");
    assert.ok(rebuilt.symbols.includes("process"), "method symbol must be re-extracted");
    assert.ok(rebuilt.symbols.includes("validate"), "method symbol must be re-extracted");
    assert.ok(rebuilt.symbols.length > 0, "symbols must be non-empty after re-extraction");
  } finally {
    cleanup(dir);
  }
});

test("Incremental index: a genuinely symbol-free code file gets symbols persisted as [] on first build and is NOT re-extracted on the next cache-hit build", () => {
  const dir = makeTempWorkspace();
  try {
    writeFile(
      dir,
      "bootstrap.mjs",
      "console.log(\"starting up\");\nprocess.on(\"exit\", () => console.log(\"bye\"));\n"
    );

    const engine1 = new HyperSeekEngine({ rootDir: dir });
    engine1.buildIndex();
    engine1.saveIndex();

    const indexPath = path.join(dir, "hyperseek.json");
    const savedFirst = JSON.parse(fs.readFileSync(indexPath, "utf8"));
    const entryFirst = savedFirst.entries.find((e) => e.file === "bootstrap.mjs");
    assert.notEqual(entryFirst.symbols, undefined, "symbols sentinel must be persisted even when empty");
    assert.deepEqual(entryFirst.symbols, [], "a file with zero top-level declarations must yield an empty symbols array");
    assert.equal(entryFirst._contentHash.length, 40, "content hash must be a 40-char SHA-1 hex digest");

    // Source file is left untouched, so the next build takes the cache-hit path.
    const engine2 = new HyperSeekEngine({ rootDir: dir });
    engine2.buildIndex();
    engine2.saveIndex();

    const savedSecond = JSON.parse(fs.readFileSync(indexPath, "utf8"));
    const entrySecond = savedSecond.entries.find((e) => e.file === "bootstrap.mjs");
    // This is a behavioral/black-box proof of the cache-hit "happy path" being taken,
    // not a direct call-count proof that extractSymbolsAndCalls was skipped: Node's ESM
    // live bindings make spying on a named export impractical without a mocking library,
    // and this codebase has zero dependencies. Since prev.symbols !== undefined ([] counts
    // as defined), the happy path must have been taken; symbols staying [] and the content
    // hash staying identical across both builds is consistent with that and with no
    // corruption having occurred.
    assert.deepEqual(entrySecond.symbols, [], "symbols must still be [] after the cache-hit build");
    assert.equal(entrySecond._contentHash, entryFirst._contentHash, "content hash must be unchanged since the source file was never modified");
  } finally {
    cleanup(dir);
  }
});

test("Incremental index: symbols are preserved intact on cache hit when prev entry has symbols", () => {
  const dir = makeTempWorkspace();
  try {
    writeFile(
      dir,
      "invoice.ts",
      "export class InvoiceService {\n  generate() {}\n  send() {}\n}\n"
    );

    const engine1 = new HyperSeekEngine({ rootDir: dir });
    const entries1 = engine1.buildIndex();
    engine1.saveIndex();

    const entryFirst = entries1.find((e) => e.file === "invoice.ts");
    assert.ok(entryFirst.symbols.length > 0, "symbols must be non-empty after first build");

    // Source file is left untouched, so the next build takes the cache-hit path,
    // where prev.symbols !== undefined must be reused verbatim (happy path).
    const engine2 = new HyperSeekEngine({ rootDir: dir });
    const entries2 = engine2.buildIndex();
    const entrySecond = entries2.find((e) => e.file === "invoice.ts");

    assert.deepEqual(entrySecond.symbols, entryFirst.symbols, "symbols must be preserved intact on cache hit");
    assert.equal(entrySecond._contentHash, entryFirst._contentHash, "content hash must be unchanged since the source file was never modified");
  } finally {
    cleanup(dir);
  }
});

