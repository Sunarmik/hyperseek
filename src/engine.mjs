/**
 * HyperSeek BM25F Search & Indexing Engine
 * High-performance probabilistic multi-field retrieval with phrase boosting.
 *
 * v1.2.0: Query-driven search — instead of building a global inverted index on
 * every CLI invocation (O(N×V) where V = vocabulary size), we pre-tokenize five
 * per-field token strings at buildIndex() time, persist avg_field_lengths in the
 * index header, and scan only for the actual query terms at search time.
 * At 32K files this drops prepareIndex() from ~4,530ms to ~8ms.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { tokenize, generateBigrams } from "./tokenizer.mjs";
import { scanWorkspace } from "./scanner.mjs";
import { parseMarkdown, parseCode, parseJson, extractReferences, extractSymbolsAndCalls } from "./parser.mjs";
import { ReferenceGraph } from "./graph.mjs";
import { DomainOntology } from "./ontology.mjs";
import { defaultLanguageRegistry } from "./languages.mjs";
import { writeJsonAtomic, readJson } from "./store.mjs";
import { resolveFile } from "./cli/resolve-file.mjs";

export const SCHEMA_VERSION = "1.2.0";

/**
 * Reconstructs the derived fast-gate token string (_allNonBodyTokens) for an entry.
 * Joins path, name, keyword, summary, and heading token strings.
 * @param {object} entry
 * @returns {string}
 */
export function buildNonBodyTokens(entry) {
  if (!entry || typeof entry !== "object") return "";
  return [
    entry._pathTokens || "",
    entry._nameTokens || "",
    entry._kwTokens   || "",
    entry._sumTokens  || "",
    entry._hdgTokens  || "",
  ].join(" ");
}

/**
 * Merges new tokens from a value into an entry's _kwTokens string without duplicate token stuffing.
 * Returns the updated _kwTokens string.
 * @param {string} currentTokens - Existing whitespace-separated tokens
 * @param {*} value - Value whose tokens should be merged
 * @returns {string}
 */
export function mergeTokensIntoString(currentTokens, value) {
  const newToks = tokenize(String(value));
  if (newToks.length === 0) return currentTokens || "";
  const existing = currentTokens ? currentTokens.split(" ").filter(Boolean) : [];
  const existingSet = new Set(existing);
  const uniqueNewToks = newToks.filter((t) => !existingSet.has(t));
  if (uniqueNewToks.length === 0) return currentTokens || "";
  return [...existing, ...uniqueNewToks].join(" ");
}

export class HyperSeekEngine {
  constructor(options = {}) {
    this._options = options;
    this.rootDir = options.rootDir || "";
    this.entries = [];
    this.N = 0;
    // Kept as empty Maps for structural/back-compat reasons (old-format indexes use
    // the legacy path which populates them; new-format indexes leave them empty).
    this.invertedIndex = new Map();
    this.phraseIndex = new Map();
    // fieldLengths is only used by the legacy path.
    this.fieldLengths = [];
    this.avgFieldLengths = {};

    this.fieldWeights = {
      path: 8.0,
      name: 6.0,
      keywords: 4.5,
      summary: 3.5,
      headings: 3.0,
      body: 1.0,
    };

    this.bValues = {
      path: 0.3,
      name: 0.3,
      keywords: 0.3,
      summary: 0.5,
      headings: 0.4,
      body: 0.75,
    };

    this.k1 = 1.2;

    this.bodyCap = options.bodyCap ?? 12000;
    this.categoryDepth = options.categoryDepth ?? 1;
    this.config = options.config ? { ...options.config } : {};

    // True when the loaded index uses the new 1.2.0 format. Controls whether
    // search() / prepareIndex() use the new query-driven path or the legacy path.
    this._isNewFormat = false;

    // Instantiate DomainOntology for optional Domain-Driven Retrieval
    this.domainOntology = new DomainOntology(this.rootDir, options);

    // Language Registry and language/extension configuration
    this.registry = options.registry || defaultLanguageRegistry;
    this.languages = options.languages || null;
    this.extensions = options.extensions || null;
  }

  /**
   * Loads optional workspace configuration (hyperseek.config.json) if present.
   * Explicit constructor options take precedence over file-level configs.
   * @returns {object} The effective config object
   */
  loadConfig() {
    if (!this.rootDir) return this.config;
    try {
      const cfgPath = path.join(this.rootDir, "hyperseek.config.json");
      if (fs.existsSync(cfgPath)) {
        const fileConfig = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
        this.config = { ...fileConfig, ...this.config };
        if (this._options.bodyCap === undefined && fileConfig.bodyCap !== undefined) {
          this.bodyCap = fileConfig.bodyCap;
        }
        if (this._options.categoryDepth === undefined && fileConfig.categoryDepth !== undefined) {
          this.categoryDepth = fileConfig.categoryDepth;
        }
      }
    } catch {
      // Ignore unreadable or malformed config
    }
    return this.config;
  }

  // ---------------------------------------------------------------------------
  // Index building
  // ---------------------------------------------------------------------------

  /**
   * Scans workspace and builds a fresh in-memory index.
   *
   * v1.2.0 addition: after parsing/tokenizing each entry, we precompute five
   * per-field token strings (_pathTokens, _nameTokens, _kwTokens, _sumTokens,
   * _hdgTokens) and a per-field length object (_fl). These are persisted so that
   * loadIndex() can reconstruct the fast-gate string (_allNonBodyTokens) with a
   * single cheap join() instead of re-tokenizing raw fields on every CLI call.
   *
   * Content-hash caching (unchanged from 1.1.0): files whose SHA-1 hash matches
   * the previous index skip re-parsing entirely and reuse all analyzed fields,
   * including the new precomputed token strings when they exist.
   */
  buildIndex(scanOptions = {}, { indexPath } = {}) {
    this.loadConfig();
    // Attempt lazy load of domainOntology to retrieve configured languages/extensions if available
    this.domainOntology.load();

    const domainExtensions = (this.domainOntology && this.domainOntology.loaded) ? (this.domainOntology.extensions || []) : [];
    const domainLanguages = (this.domainOntology && this.domainOntology.loaded) ? (this.domainOntology.languages || []) : [];

    const explicitExts = (scanOptions.extensions && (Array.isArray(scanOptions.extensions) ? scanOptions.extensions.length > 0 : scanOptions.extensions.size > 0))
      ? scanOptions.extensions
      : (this.extensions && (Array.isArray(this.extensions) ? this.extensions.length > 0 : this.extensions.size > 0) ? this.extensions : null);

    const explicitLangs = (scanOptions.languages && (Array.isArray(scanOptions.languages) ? scanOptions.languages.length > 0 : scanOptions.languages.size > 0))
      ? scanOptions.languages
      : (this.languages && (Array.isArray(this.languages) ? this.languages.length > 0 : this.languages.size > 0) ? this.languages : null);

    const effectiveFilter = explicitExts
      ? { extensions: explicitExts }
      : explicitLangs
        ? { languages: explicitLangs }
        : domainExtensions.length
          ? { extensions: domainExtensions }
          : domainLanguages.length
            ? { languages: domainLanguages }
            : this.config.extensions && (Array.isArray(this.config.extensions) ? this.config.extensions.length > 0 : this.config.extensions.size > 0)
              ? { extensions: this.config.extensions }
              : this.config.languages && (Array.isArray(this.config.languages) ? this.config.languages.length > 0 : this.config.languages.size > 0)
                ? { languages: this.config.languages }
                : {};

    const effectiveScanOptions = {
      ...scanOptions,
      excludeDirs: scanOptions.excludeDirs || this.config.excludeDirs,
      ...effectiveFilter,
      registry: this.registry,
    };
    const files = scanWorkspace(this.rootDir, effectiveScanOptions);
    const rawEntries = [];
    const prevEntries = this._readPreviousEntriesForCache(
      indexPath || path.join(this.rootDir, "hyperseek.json")
    );

    for (const file of files) {
      let content = "";
      try {
        content = fs.readFileSync(file.fullPath, "utf8");
      } catch {
        continue;
      }

      // Reference extraction is independent of the heavier markdown/code/JSON parsing
      // and always re-runs so the reference graph can be rebuilt whole-corpus.
      const rawRefs = extractReferences(content, file.ext, file.relativePath, this.registry);
      const contentHash = crypto.createHash("sha1").update(content).digest("hex");
      const folder = path.dirname(file.relativePath).replace(/\\/g, "/");
      const prev = prevEntries.get(file.relativePath);

      if (prev && prev._contentHash === contentHash) {
        // Unchanged: reuse all previously analyzed fields. If the previous index
        // was already 1.2.0-format, the new precomputed fields are present and
        // get reused for free; if it was 1.1.0-format, we compute them now once.
        const entry = {
          file: file.relativePath,
          folder,
          name: prev.name,
          summary: prev.summary || "",
          category: prev.category,
          keywords: prev.keywords || [],
          headings: prev.headings || [],
          references: [],
          referenced_by: [],
          last_updated: prev.last_updated,
          _bodyTokens: prev._bodyTokens || "",
          _contentHash: contentHash,
          _rawRefs: rawRefs,
        };
        if (prev.symbols !== undefined) {
          // Happy path: symbols were already extracted at least once (possibly empty array — that's
          // a valid, final result, not a signal to re-extract). Reuse verbatim.
          entry.symbols = prev.symbols;
          if (prev.calls) entry.calls = prev.calls;
        } else {
          // prev entry has no `symbols` key at all (indexed before symbol extraction existed, or is a
          // non-code file where symbols were never applicable). Re-extract now using the content
          // already read into `content`. For code files this is a one-time heal — after save+reload
          // the happy path above applies on every subsequent run. For non-code files, only persist
          // `symbols` if this is unambiguously a code extension (matches the isCode guard used inside
          // extractSymbolsAndCalls itself) — otherwise leave `symbols` unset, matching Change 2's
          // behavior for non-code files on the fresh-parse path.
          const { symbols, calls } = extractSymbolsAndCalls(content, file.relativePath, this.registry);
          const ext = path.extname(file.relativePath).toLowerCase();
          const isCodeExt = this.registry.isCodeExtension(ext);
          if (isCodeExt) entry.symbols = symbols; // persist even if [] — this IS the sentinel now
          if (Object.keys(calls).length > 0) entry.calls = calls;
        }
        if (prev.custom) entry.custom = prev.custom;
        this._addPrecomputedFields(entry, prev);
        rawEntries.push(entry);
        continue;
      }

      let parsed = {};
      const lang = this.registry.getByExtension(file.ext);
      if (lang && lang.id === "markdown") {
        parsed = parseMarkdown(content, file.relativePath);
      } else if (lang && lang.id === "json") {
        parsed = parseJson(content, file.relativePath);
      } else {
        parsed = parseCode(content, file.relativePath, this.registry);
      }

      const category =
        parsed.frontmatter?.category ||
        folder.split("/").slice(0, this.categoryDepth).join("/") ||
        "root";

      // Extract keywords from title, tags, path
      const keywords = new Set();
      tokenize(parsed.title || file.name).forEach((t) => keywords.add(t));
      tokenize(file.relativePath).forEach((t) => keywords.add(t));
      if (parsed.frontmatter?.tags) {
        const tags = Array.isArray(parsed.frontmatter.tags)
          ? parsed.frontmatter.tags
          : [parsed.frontmatter.tags];
        tags.forEach((t) => tokenize(String(t)).forEach((token) => keywords.add(token)));
      }

      let lastUpdated = "";
      try {
        const stats = fs.statSync(file.fullPath);
        lastUpdated = new Date(stats.mtime).toISOString().split("T")[0];
      } catch {
        lastUpdated = new Date().toISOString().split("T")[0];
      }

      const bodyText = this._capBody(parsed.content);
      const keywordsArr = Array.from(keywords).slice(0, 20);
      const headingsArr = parsed.headings || [];

      // Extract non-standard frontmatter keys into entry.custom (Change 3 prep:
      // these are auto-populated without any schema file needed).
      const STANDARD_KEYS = new Set(["title", "tags", "category", "updated"]);
      let custom = {};
      if (parsed.frontmatter) {
        for (const [k, v] of Object.entries(parsed.frontmatter)) {
          if (!STANDARD_KEYS.has(k)) {
            custom[k] = v;
          }
        }
      }

      // Preserve previously saved custom annotations (e.g. added via `hseek annotate`)
      if (prev && prev.custom) {
        custom = { ...prev.custom, ...custom };
      }

      const entry = {
        file: file.relativePath,
        folder,
        name: parsed.title || file.name,
        summary: parsed.summary || "",
        category,
        keywords: keywordsArr,
        headings: headingsArr,
        references: [],
        referenced_by: [],
        last_updated: parsed.frontmatter?.updated
          ? String(parsed.frontmatter.updated)
          : lastUpdated,
        // _bodyText only lives in memory (same-process snippet extraction).
        // _bodyTokens is the persisted, reusable form.
        _bodyText: bodyText,
        _bodyTokens: tokenize(bodyText).join(" "),
        _contentHash: contentHash,
        _rawRefs: rawRefs,
      };
      // Always persist `symbols` (even when empty) for code files so the cache-hit path below
      // can distinguish "extracted, genuinely zero symbols" from "never extracted" (prev.symbols
      // === undefined). parseMarkdown()/parseJson() never set parsed.symbols at all, so this
      // stays undefined for non-code files, which is the desired behavior (no spurious
      // `symbols: []` noise on markdown/json entries).
      if (parsed.symbols !== undefined) entry.symbols = parsed.symbols;
      if (parsed.calls && Object.keys(parsed.calls).length > 0) entry.calls = parsed.calls;
      if (Object.keys(custom).length > 0) entry.custom = custom;

      // Precompute per-field token strings and field-length object.
      this._addPrecomputedFields(entry, null);
      rawEntries.push(entry);
    }

    // Resolve reference graph — always a whole-corpus pass.
    const graph = new ReferenceGraph();
    graph.resolve(rawEntries);

    this.entries = rawEntries;
    this._isNewFormat = true;
    this.prepareIndex();
    return this.entries;
  }

  /**
   * Adds the six new 1.2.0 precomputed fields to an entry object.
   * When `prev` is supplied and already has these fields (cache-hit from a 1.2.0
   * index), they are copied directly. Otherwise they are computed from the entry's
   * structured fields. _allNonBodyTokens is always derived (not persisted).
   */
  _addPrecomputedFields(entry, prev) {
    if (prev && prev._pathTokens !== undefined) {
      // Fast path: copy pre-computed fields from the previous 1.2.0-format entry.
      entry._pathTokens = prev._pathTokens;
      entry._nameTokens = prev._nameTokens;
      entry._kwTokens   = prev._kwTokens;
      entry._sumTokens  = prev._sumTokens;
      entry._hdgTokens  = prev._hdgTokens;
      entry._fl         = prev._fl;
    } else {
      // Compute from structured fields.
      const pathToks = tokenize(entry.file);
      const nameToks = tokenize(entry.name);
      const kwToks   = (entry.keywords || []).flatMap((k) => tokenize(k));
      const sumToks  = tokenize(entry.summary || "");
      const hdgToks  = (entry.headings || []).flatMap((h) => tokenize(h));
      const bodyToks = entry._bodyTokens
        ? entry._bodyTokens.split(" ").filter(Boolean)
        : [];

      entry._pathTokens = pathToks.join(" ");
      entry._nameTokens = nameToks.join(" ");
      entry._kwTokens   = kwToks.join(" ");
      entry._sumTokens  = sumToks.join(" ");
      entry._hdgTokens  = hdgToks.join(" ");
      entry._fl = {
        path:     pathToks.length,
        name:     nameToks.length,
        keywords: kwToks.length,
        summary:  sumToks.length,
        headings: hdgToks.length,
        body:     bodyToks.length,
      };
    }
    // _allNonBodyTokens: derived, never persisted — cheap join at load time.
    entry._allNonBodyTokens = buildNonBodyTokens(entry);
  }

  // ---------------------------------------------------------------------------
  // Index preparation (the bottleneck that's now a near-no-op for new format)
  // ---------------------------------------------------------------------------

  /**
   * Prepares index parameters: sets N and calculates avgFieldLengths if not already
   * loaded from header.
   */
  prepareIndex() {
    this.N = this.entries.length;

    if (Object.keys(this.avgFieldLengths).length === 0) {
      const fieldSums = {};
      for (const entry of this.entries) {
        if (entry._fl) {
          for (const [f, len] of Object.entries(entry._fl)) {
            fieldSums[f] = (fieldSums[f] || 0) + len;
          }
        }
      }
      for (const [f, sum] of Object.entries(fieldSums)) {
        this.avgFieldLengths[f] = sum / (this.N || 1);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Search
  // ---------------------------------------------------------------------------

  /**
   * BM25F multi-field search.
   *
   * v1.2.0 (new format): 3-pass query-driven linear scan — no global inverted
   * index, no pre-built posting lists. Pass 1 gates on presence (word-boundary-
   * aware substring check), counts DF. Pass 2 scores candidates only. Pass 3
   * applies phrase boost on candidates only. Result objects include match_ratio
   * and matched_terms unconditionally (so agents can check match_ratio < 1.0
   * as an explicit partial-match warning without a null guard).
   *
   * Legacy (old format): delegates to _searchLegacy() which uses the populated
   * invertedIndex / phraseIndex maps from _prepareIndexLegacy().
   */
  search(query, options = {}) {
    const qTokens = tokenize(query);
    if (qTokens.length === 0) return [];

    const limit    = options.limit    || 10;
    const category = options.category || null;
    const filter   = options.filter   || null;  // { key, value } for --filter

    // Per-field token string lookup for scoring pass.
    const FIELD_TOKEN_KEYS = [
      ["path",     "_pathTokens"],
      ["name",     "_nameTokens"],
      ["keywords", "_kwTokens"],
      ["summary",  "_sumTokens"],
      ["headings", "_hdgTokens"],
      ["body",     "_bodyTokens"],
    ];

    // ── Pass 1: presence gate + DF count ────────────────────────────────────
    // Uses word-boundary-aware check: pad gate string and token with spaces so
    // "log" does not match inside "dialog". Tokens never contain spaces.
    const df = {};
    const candidateSet = new Set();

    for (const entry of this.entries) {
      // Apply hard filters before scoring.
      if (category && entry.category !== category) continue;
      if (filter && !(entry.custom && String(entry.custom[filter.key]) === filter.value)) continue;

      // Ensure gate strings exist (graceful degradation for entries without the
      // new precomputed fields — e.g. in-memory test fixtures built without
      // going through the new buildIndex() path).
      const nonBodyGate = entry._allNonBodyTokens !== undefined
        ? ` ${entry._allNonBodyTokens} `
        : ` ${[tokenize(entry.file), tokenize(entry.name),
               (entry.keywords||[]).flatMap(k=>tokenize(k)),
               tokenize(entry.summary||""),
               (entry.headings||[]).flatMap(h=>tokenize(h))].flat().join(" ")} `;
      const bodyGate = entry._bodyTokens !== undefined
        ? ` ${entry._bodyTokens} `
        : ` ${tokenize(entry._bodyText||"").join(" ")} `;

      let hit = false;
      for (const qt of qTokens) {
        const padded = ` ${qt} `;
        if (nonBodyGate.includes(padded) || bodyGate.includes(padded)) {
          df[qt] = (df[qt] || 0) + 1;
          hit = true;
        }
      }
      if (hit) candidateSet.add(entry);
    }

    // ── Pass 2: score candidates only ───────────────────────────────────────
    const candidateScores = new Map();  // entry → { score, matchedTerms }

    for (const entry of candidateSet) {
      let totalScore = 0;
      const matchedTerms = [];

      for (const qt of qTokens) {
        const dfq = df[qt] || 1;
        const idf = Math.log(1 + (this.N - dfq + 0.5) / (dfq + 0.5));

        // Get or lazily compute per-field token strings.
        let compositeTf = 0;
        for (const [field, tokenKey] of FIELD_TOKEN_KEYS) {
          let tokenStr = entry[tokenKey];
          if (tokenStr === undefined) {
            // Graceful degradation fallback for entries without precomputed fields.
            tokenStr = this._lazytokenStr(entry, field);
          }
          const tf = this._countToken(tokenStr, qt);
          if (tf > 0) {
            const bVal = this.bValues[field];
            const fl = entry._fl ? entry._fl[field] : tokenStr.split(" ").filter(Boolean).length;
            const avg = this.avgFieldLengths[field] || 1;
            const normLen = fl / avg;
            compositeTf += (this.fieldWeights[field] * tf) / (1 - bVal + bVal * normLen);
          }
        }

        if (compositeTf > 0) {
          totalScore += idf * ((compositeTf * (this.k1 + 1)) / (this.k1 + compositeTf));
          matchedTerms.push(qt);
        }
      }

      candidateScores.set(entry, { score: totalScore, matchedTerms });
    }

    // ── Pass 3: phrase boost on candidates only ──────────────────────────────
    for (const bg of generateBigrams(qTokens)) {
      const paddedBg = ` ${bg} `;
      for (const entry of candidateSet) {
        const nonBodyGate = ` ${entry._allNonBodyTokens || ""} `;
        const bodyGate    = ` ${entry._bodyTokens || ""} `;
        if (nonBodyGate.includes(paddedBg) || bodyGate.includes(paddedBg)) {
          const candScore = candidateScores.get(entry);
          if (candScore) candScore.score *= 1.5;
        }
      }
    }

    // ── Pass 3.5: Domain Affinity Re-Ranking ─────────────────────────────────
    const domainMatchMap = new Map();
    const useDomain = options.experimentalDomain !== false && !options.noDomain;
    let matchedEntities = [];

    if (useDomain && this.domainOntology && this.domainOntology.load()) {
      matchedEntities = this.domainOntology.matchEntities(qTokens, query);
      if (matchedEntities.length > 0) {
        for (const [entry, candData] of candidateScores) {
          const affinity = this.domainOntology.computeAffinityMultiplier(entry, matchedEntities);
          if (affinity.multiplier > 1.0) {
            candData.score *= affinity.multiplier;
            domainMatchMap.set(entry, affinity);
          }
        }
      }
    }

    // ── Stage 3 Fallback: Zero-Hit Fallback Probe ────────────────────────────
    if (candidateScores.size === 0 && useDomain && this.domainOntology && this.domainOntology.load()) {
      if (matchedEntities.length === 0) {
        matchedEntities = this.domainOntology.matchEntities(qTokens, query);
      }
      if (matchedEntities.length > 0 && matchedEntities[0].code_anchors && matchedEntities[0].code_anchors.length > 0) {
        const fallbackAnchor = matchedEntities[0].code_anchors[0];
        const fallbackResults = this.search(fallbackAnchor, {
          ...options,
          experimentalDomain: false, // Prevent infinite recursion
        });
        if (fallbackResults.length > 0) {
          return fallbackResults.map((r) => {
            r.score = Number((r.score * 1.50).toFixed(3));
            r.entry.is_fallback = true;
            r.entry.fallback_anchor = fallbackAnchor;
            r.entry.match_ratio = 1.0;
            r.entry.domain_matches = [{
              entity: matchedEntities[0].name,
              matched_anchor: fallbackAnchor,
              multiplier: 1.50,
            }];
            return r;
          });
        }
      }
    }

    // ── Load feedback signals if present ─────────────────────────────────────
    const feedbackMap = this._loadFeedback();

    // ── Rank and return top-limit results ────────────────────────────────────
    const ranked = [];
    for (const [entry, { score, matchedTerms }] of candidateScores) {
      if (score <= 0) continue;
      const coordFactor = matchedTerms.length / qTokens.length;
      let finalScore = score * coordFactor;

      // Apply feedback multipliers (transparent post-BM25F adjustment).
      if (feedbackMap.size > 0) {
        const signals = feedbackMap.get(entry.file);
        if (signals) {
          for (const sig of signals) {
            const overlap = sig.query_tokens.some((qt) => qTokens.includes(qt));
            if (overlap) {
              finalScore *= sig.signal === "positive" ? 1.3 : 0.5;
            }
          }
        }
      }

      ranked.push({ entry, score: finalScore, matchedTerms, matchedCount: matchedTerms.length });
    }
    ranked.sort((a, b) => b.score - a.score);

    return ranked.slice(0, limit).map(({ entry, score, matchedTerms }) => {
      const cleaned = this.toPublicResult(entry);
      if (!cleaned.summary) {
        cleaned.snippet = this._getSnippetFor(entry, qTokens);
      }
      cleaned.match_ratio    = matchedTerms.length / qTokens.length;
      cleaned.matched_terms  = matchedTerms;
      if (domainMatchMap.has(entry)) {
        const domainMatch = domainMatchMap.get(entry);
        cleaned.domain_matches = [{
          entity: domainMatch.entity,
          matched_anchor: domainMatch.anchor,
          multiplier: domainMatch.multiplier,
        }];
      }
      return { score, entry: cleaned };
    });
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  /**
   * Word-boundary-aware token count in a token string.
   * The token string is space-separated (produced by tokenize(...).join(" ")),
   * so padding with spaces and using indexOf gives exact word matches without
   * false-positives from substrings (e.g. "log" inside "dialog").
   * Only ever called on fields that passed the .includes() gate, so in practice
   * this only runs for documents/fields that actually contain the term.
   */
  _countToken(tokenStr, tok) {
    if (!tokenStr) return 0;
    const padded   = ` ${tokenStr} `;
    const paddedTok = ` ${tok} `;
    let count = 0;
    let pos   = 0;
    while ((pos = padded.indexOf(paddedTok, pos)) !== -1) {
      count++;
      pos += paddedTok.length - 1; // -1 so adjacent tokens can share the boundary space
    }
    return count;
  }

  /**
   * Lazily tokenizes a single field for entries that don't have the precomputed
   * token strings (e.g. in-memory test fixtures built directly without going
   * through the new buildIndex()). Called at most once per entry per field per
   * search call — never a corpus-wide operation.
   */
  _lazytokenStr(entry, field) {
    switch (field) {
      case "path":     return tokenize(entry.file).join(" ");
      case "name":     return tokenize(entry.name).join(" ");
      case "keywords": return (entry.keywords || []).flatMap((k) => tokenize(k)).join(" ");
      case "summary":  return tokenize(entry.summary || "").join(" ");
      case "headings": return (entry.headings || []).flatMap((h) => tokenize(h)).join(" ");
      case "body":     return entry._bodyTokens || tokenize(entry._bodyText || "").join(" ");
      default:         return "";
    }
  }

  /**
   * Caps raw parsed body text at bodyCap characters.
   */
  _capBody(content) {
    return (content || "").slice(0, this.bodyCap);
  }

  /**
   * Re-derives the same "body text" a fresh buildIndex() would have produced.
   * Used only by the lazy snippet fallback after loadIndex().
   */
  _deriveBodyText(content, relativePath) {
    const ext = path.extname(relativePath).toLowerCase();
    const lang = this.registry.getByExtension(ext);
    let parsed;
    if (lang && lang.id === "markdown") {
      parsed = parseMarkdown(content, relativePath);
    } else if (lang && lang.id === "json") {
      parsed = parseJson(content, relativePath);
    } else {
      parsed = parseCode(content, relativePath);
    }
    return this._capBody(parsed.content);
  }

  /**
   * Reads the previously saved index for the incremental-rebuild cache.
   */
  _readPreviousEntriesForCache(indexPath) {
    const map = new Map();
    try {
      const cacheData = readJson(indexPath, { failSoft: true });
      if (!cacheData || typeof cacheData !== "object") return map;
      if (cacheData.schema_version !== SCHEMA_VERSION) {
        return map;
      }
      if (cacheData.bodyCap !== this.bodyCap || cacheData.categoryDepth !== this.categoryDepth) {
        return map;
      }
      const activeFingerprint = this.registry && typeof this.registry.getFingerprint === "function"
        ? this.registry.getFingerprint()
        : null;
      if (!cacheData.registry_fingerprint || (activeFingerprint && cacheData.registry_fingerprint !== activeFingerprint)) {
        return map;
      }
      for (const e of cacheData.entries || []) {
        if (e && e.file) map.set(e.file, e);
      }
    } catch {
      // No previous index, or unreadable — treat as no cache.
    }
    return map;
  }

  /**
   * Loads hyperseek-feedback.json if it exists. Returns a Map keyed by file
   * path, each value being an array of { query_tokens, signal } objects.
   * Returns an empty Map when the file is absent (most workspaces).
   */
  _loadFeedback() {
    const feedbackPath = path.join(this.rootDir, "hyperseek-feedback.json");
    const map = new Map();
    try {
      const records = JSON.parse(fs.readFileSync(feedbackPath, "utf8"));
      for (const rec of records) {
        if (!rec.file || !rec.signal || !Array.isArray(rec.query_tokens)) continue;
        if (!map.has(rec.file)) map.set(rec.file, []);
        map.get(rec.file).push({ query_tokens: rec.query_tokens, signal: rec.signal });
      }
    } catch {
      // File absent or malformed — ignore silently.
    }
    return map;
  }

  // ---------------------------------------------------------------------------
  // Persistence
  // ---------------------------------------------------------------------------

  /**
   * Saves index to disk.
   *
   * v1.2.0 additions:
   * - schema_version bumped to "1.2.0"
   * - avg_field_lengths written to the header (O(1) read on next loadIndex())
   */
  saveIndex(indexPath) {
    const outPath = indexPath || path.join(this.rootDir, "hyperseek.json");
    const cleanEntries = this.entries.map((e) => this.toPersistedEntry(e));

    // Compute avg_field_lengths from _fl objects if not already set.
    let avgfl = this.avgFieldLengths;
    if (!avgfl || Object.keys(avgfl).length === 0) {
      const sums = {};
      for (const e of this.entries) {
        if (e._fl) {
          for (const [f, len] of Object.entries(e._fl)) {
            sums[f] = (sums[f] || 0) + len;
          }
        }
      }
      avgfl = {};
      const totalEntries = this.entries.length || 1;
      for (const [f, s] of Object.entries(sums)) avgfl[f] = parseFloat((s / totalEntries).toFixed(4));
    }

    const payload = {
      // Index file format version. Deliberately not tied to package.json version;
      // both bump together in this release for simplicity, but the policy allows
      // them to diverge in future releases.
      schema_version: SCHEMA_VERSION,
      generator:      "hyperseek",
      generated_at:   new Date().toISOString(),
      total_files:    cleanEntries.length,
      bodyCap:        this.bodyCap,
      categoryDepth:  this.categoryDepth,
      registry_fingerprint: this.registry && typeof this.registry.getFingerprint === "function" ? this.registry.getFingerprint() : null,
      avg_field_lengths: avgfl,
      entries: cleanEntries,
    };

    writeJsonAtomic(outPath, payload);
    return outPath;
  }

  /**
   * Loads precomputed index from disk.
   *
   * Enforces schema_version: must match SCHEMA_VERSION ("1.2.0").
   * Older or unrecognized formats return false, signaling to callers that
   * the index must be rebuilt.
   */
  loadIndex(indexPath) {
    this.loadConfig();
    const targetPath = indexPath || path.join(this.rootDir, "hyperseek.json");
    if (!fs.existsSync(targetPath)) return false;

    let indexPayload;
    try {
      indexPayload = readJson(targetPath, { failSoft: true });
    } catch {
      return false;
    }
    if (!indexPayload || typeof indexPayload !== "object") return false;

    if (indexPayload.schema_version !== SCHEMA_VERSION) {
      return false;
    }

    if (!Array.isArray(indexPayload.entries) || !indexPayload.avg_field_lengths) {
      return false;
    }

    this.entries = indexPayload.entries;
    this._isNewFormat = true;
    this.avgFieldLengths = indexPayload.avg_field_lengths;

    // Reconstruct derived gate string for each entry — cheap string join.
    for (const entry of this.entries) {
      entry._allNonBodyTokens = buildNonBodyTokens(entry);
    }

    this.prepareIndex();
    return true;
  }

  /**
   * Shape written to hyperseek.json.
   * Strips _bodyText (never persisted — keeps index bounded by --body-cap).
   * Strips _allNonBodyTokens (derived — reconstructed cheaply at loadIndex time).
   * Strips _rawRefs (only needed during buildIndex's reference graph resolution).
   * Keeps _bodyTokens, _contentHash, and the new per-field token strings + _fl.
   */
  toPersistedEntry(entry) {
    const { _bodyText, _allNonBodyTokens, _rawRefs, ...rest } = entry;
    return rest;
  }

  /**
   * Shape returned to callers (CLI JSON/table output, library search() results).
   * Strips every internal _-prefixed field. match_ratio and matched_terms are
   * NOT stripped — they are part of the public API from v1.2.0 onwards.
   */
  toPublicResult(entry) {
    const { _bodyText, _bodyTokens, _contentHash, _rawRefs,
            _allNonBodyTokens, _pathTokens, _nameTokens,
            _kwTokens, _sumTokens, _hdgTokens, _fl, ...rest } = entry;
    return rest;
  }

  // ---------------------------------------------------------------------------
  // Snippet extraction
  // ---------------------------------------------------------------------------

  /**
   * Resolves body text for snippet extraction on a single result.
   */
  _getSnippetFor(entry, queryTokens) {
    let bodyText = entry._bodyText;
    if (bodyText === undefined) {
      try {
        const rawContent = fs.readFileSync(path.join(this.rootDir, entry.file), "utf8");
        bodyText = this._deriveBodyText(rawContent, entry.file);
      } catch {
        bodyText = "";
      }
    }
    return this.extractSnippet(bodyText, queryTokens);
  }

  /**
   * Fallback context window around the first matched query token.
   */
  extractSnippet(bodyText, queryTokens) {
    if (!bodyText) return "";
    const lower = bodyText.toLowerCase();
    for (const qt of queryTokens) {
      const idx = lower.indexOf(qt);
      if (idx !== -1) {
        const start = Math.max(0, idx - 40);
        const end   = Math.min(bodyText.length, idx + qt.length + 80);
        let snippet = bodyText.slice(start, end).replace(/\s+/g, " ").trim();
        if (start > 0) snippet = `…${snippet}`;
        if (end < bodyText.length) snippet += "…";
        return snippet;
      }
    }
    return "";
  }

  // ---------------------------------------------------------------------------
  // Annotation / Feedback (Change 3 — surgical per-entry write)
  // ---------------------------------------------------------------------------

  /**
   * Resolves a target file against this engine's loaded entries using exact match
   * or a unique path-segment suffix. Throws on ambiguous match or not found.
   * @param {string} query
   * @returns {object} The matched entry
   */
  resolveFile(query) {
    return resolveFile(this.rootDir, query, this.entries);
  }

  /**
   * Writes entry.custom[field] = value for the entry matching `filePath`, then
   * saves the updated index back to disk. Does NOT re-parse the source file or
   * rebuild the whole index — this is the entire point. The updated custom value
   * is also folded into _kwTokens / _allNonBodyTokens so it becomes searchable
   * immediately without a re-index.
   */
  annotateEntry(filePath, field, value, indexPath) {
    const targetPath = indexPath || path.join(this.rootDir, "hyperseek.json");
    if (!fs.existsSync(targetPath)) {
      throw new Error(`No index found at ${targetPath}. Run 'hseek index' first.`);
    }

    const indexPayload = JSON.parse(fs.readFileSync(targetPath, "utf8"));
    const entry = resolveFile(this.rootDir, filePath, indexPayload.entries || []);

    if (!entry.custom) entry.custom = {};
    entry.custom[field] = value;

    // Fold the new value's tokens into _kwTokens so it's immediately searchable
    // without duplicate token stuffing.
    entry._kwTokens = mergeTokensIntoString(entry._kwTokens, value);

    writeJsonAtomic(targetPath, indexPayload);

    // Also update the in-memory entry if this engine has one loaded.
    try {
      const memEntry = resolveFile(this.rootDir, entry.file, this.entries);
      if (memEntry) {
        if (!memEntry.custom) memEntry.custom = {};
        memEntry.custom[field] = value;
        memEntry._kwTokens = mergeTokensIntoString(memEntry._kwTokens, value);
        memEntry._allNonBodyTokens = buildNonBodyTokens(memEntry);
      }
    } catch {
      // In-memory entry not loaded or not found — disk update succeeded.
    }
  }
}
