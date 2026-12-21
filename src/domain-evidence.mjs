/** Read current source only on explicit domain commands. Reviews never run tests. */
import fs from "node:fs";
import path from "node:path";
import {
  REVIEW_VERSION, digest, meaningDigest, fingerprint, compareReview, validFingerprint,
} from "./domain-review.mjs";
import { scanWorkspace } from "./scanner.mjs";
import { extractSymbolsAndCalls } from "./parser.mjs";
import { defaultLanguageRegistry } from "./languages.mjs";
import { writeJsonAtomic } from "./store.mjs";
import { id, localPath, parseReference, relativeFile, text } from "./domain-schema.mjs";
import { tokenize } from "./tokenizer.mjs";
import { MAX_DOMAIN_FILE_SIZE } from "./ontology.mjs";

const snapshotFile = (root, key) => localPath(root, ".hyperseek/evidence/" + id(key) + ".json");

function previous(root, key) {
  const file = snapshotFile(root, key);
  if (!fs.existsSync(file)) return null;
  const stat = fs.statSync(file);
  if (!stat.isFile() || stat.size > MAX_DOMAIN_FILE_SIZE) throw new Error("Invalid review file");
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  if (
    ![1, REVIEW_VERSION].includes(data?.version) ||
    data.entity !== key ||
    !Array.isArray(data.rules) ||
    !data.rules.every((r) => /^[a-f0-9]{64}$/.test(r?.digest) && id(r.id) &&
      (data.version === 1 || validFingerprint(r)))
  ) {
    throw new Error("Malformed review for " + key);
  }
  if (new Set(data.rules.map((r) => r.id)).size !== data.rules.length)
    throw new Error("Duplicate rule in review");
  return { version: data.version, reviewer: text(data.reviewer), reviewedAt: text(data.reviewedAt), rules: data.rules };
}

function headings(body) {
  const result = [];
  let fence = "";
  for (const [i, line] of body.split(/\r?\n/).entries()) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1];
    if (marker) {
      if (!fence) fence = marker;
      else if (marker.startsWith(fence)) fence = "";
    } else if (!fence) {
      const name = line.match(/^ {0,3}#{1,6}\s+(.+)/)?.[1]?.trim();
      if (name) result.push({ name, line: i + 1 });
    }
  }
  return result;
}

function reference(role, value) {
  const ref = parseReference(value);
  return { role, ...ref, selector: ref.line ? "occurrence" : "declaration" };
}

// Share a single inventory across rules and entities in one command. Never follow
// untrusted paths from an index or a domain document to read arbitrary files.
export function evidenceResolver(root, domain, { discovery = false } = {}) {
  // Parsing also builds a call graph. Skip it unless a requested identifier
  // occurs in the file. Always scan the live file tree for new duplicates.
  const wanted = new Set();
  for (const e of Object.values(domain.entities)) {
    for (const anchor of e.code_anchors) wanted.add(anchor.toLowerCase());
    for (const rule of e.business_rules || []) {
      for (const ref of [...(rule.implementation || []), ...(rule.tests || [])]) {
        wanted.add(parseReference(ref).symbol.toLowerCase());
      }
    }
  }
  function needsSymbols(body) {
    if (discovery) return true;
    for (const m of body.matchAll(/[A-Za-z_$][A-Za-z0-9_$]*/g)) {
      if (wanted.has(m[0].toLowerCase())) return true;
    }
    return false;
  }
  const configFile = localPath(root, "hyperseek.config.json");
  const config = fs.existsSync(configFile) ? JSON.parse(fs.readFileSync(configFile, "utf8")) : {};
  const options = { excludeDirs: config.excludeDirs };
  for (const filters of [domain, config]) {
    if (filters.extensions?.length) {
      options.extensions = filters.extensions;
      break;
    }
    if (filters.languages?.length) {
      options.languages = filters.languages;
      break;
    }
  }
  let inventory;
  function files() {
    if (!inventory) {
      inventory = new Map();
      for (const f of scanWorkspace(root, options)) {
        if (f.name.startsWith(".") || /[:\x00-\x1f\x7f-\x9f]/.test(f.relativePath)) continue;
        if (path.resolve(root, f.relativePath) !== path.resolve(f.fullPath)) continue;
        inventory.set(f.relativePath, f);
      }
    }
    return inventory;
  }
  const parsed = new Map();
  function inspect(file) {
    if (parsed.has(file)) return parsed.get(file);
    const entry = files().get(file);
    if (!entry) return null;
    const source = localPath(root, relativeFile(file));
    if (!fs.statSync(source).isFile()) throw new Error("Expected regular source file");
    const bytes = fs.readFileSync(source);
    const body = bytes.toString("utf8");
    const md = defaultLanguageRegistry.getByExtension(entry.ext)?.id === "markdown";
    const record = {
      file,
      digest: digest(bytes),
      md,
      headings: md ? headings(body) : [],
      symbols: !md && needsSymbols(body) ? extractSymbolsAndCalls(body, file).symbols : [],
    };
    parsed.set(file, record);
    return record;
  }

  // The search parser returns unique names. Recheck individual declarations
  // so two overloads in the same file cannot silently become one review hit.
  function locations(record, symbol, occurrence) {
    const body = fs.readFileSync(localPath(root, record.file));
    if (digest(body) !== record.digest) throw new Error("File changed during lookup. Retry the command.");
    const lines = [];
    for (const [i, line] of body.toString("utf8").split(/\r?\n/).entries()) {
      if (!line.includes(symbol)) continue;
      if (occurrence) {
        if (i + 1 === occurrence && line.split(/[^\p{L}\p{N}_$]+/u).includes(symbol)) lines.push(i + 1);
        continue;
      }
      for (const fragment of line.split(/(?<=[;}])/)) {
        if (extractSymbolsAndCalls(fragment, record.file).symbols.includes(symbol)) lines.push(i + 1);
      }
    }
    return lines;
  }

  function resolve(ref) {
    const hits = [];
    const candidates = ref.file ? [ref.file] : files().keys();
    for (const file of candidates) {
      const record = inspect(file);
      if (!record) continue;
      const add = (extra) => hits.push({ file, digest: record.digest, ...extra });
      if (ref.heading) {
        if (!record.md) return { ...ref, state: "unsupported", hits };
        for (const h of record.headings) if (h.name === ref.heading) add({ line: h.line });
      } else if (ref.line) {
        for (const line of locations(record, ref.symbol, ref.line)) add({ symbol: ref.symbol, line });
      } else if (ref.symbol) {
        const name =
          ref.role === "anchor"
            ? record.symbols.find((s) => s.toLowerCase() === ref.symbol.toLowerCase())
            : record.symbols.includes(ref.symbol) && ref.symbol;
        if (name) {
          const lines = ref.role === "anchor" ? [] : locations(record, name);
          if (!lines.length) add({ symbol: name });
          for (const line of lines) add({ symbol: name, line });
        } else if (ref.role === "anchor") {
          if (path.parse(file).name.toLowerCase() === ref.symbol.toLowerCase()) add({});
          else
            for (const h of record.headings) {
              if (h.name.replace(/\s+/g, "").toLowerCase() === ref.symbol.toLowerCase())
                add({ line: h.line });
            }
        }
      } else add({});
    }
    let state = hits.length === 1 ? "found" : hits.length ? "ambiguous" : "missing";
    if (!hits.length && ref.file && !files().has(ref.file) && fs.existsSync(localPath(root, ref.file))) {
      state = "unsupported";
    }
    return { ...ref, state, hits };
  }

  function describe(key) {
    const entity = domain.entities[key];
    const review = entity.business_rules?.length ? previous(root, key) : null;
    const meaning = meaningDigest(key, entity, domain.acronyms);
    const rules = (entity.business_rules || []).map((rule) => {
      const refs = [];
      if (rule.source) refs.push({ role: "policy", file: rule.source, heading: rule.heading });
      for (const symbol of rule.implementation || []) refs.push(reference("implementation", symbol));
      for (const symbol of rule.tests || []) refs.push(reference("test", symbol));
      const evidence = refs.map(resolve);
      const current = fingerprint(meaning, rule, evidence);
      const saved = review?.rules.find((r) => r.id === rule.id);
      const changes = compareReview(review, saved, current);
      const problem = evidence.find((e) => e.state !== "found");
      const state =
        problem?.state ||
        (!evidence.length
          ? "missing"
          : !saved
            ? "unreviewed"
            : !changes.length
              ? "unchanged"
              : "changed");
      return { ...rule, state, execution: "unknown", evidence, changes, ...current };
    });
    const removedRules =
      review?.rules.filter((old) => !rules.some((rule) => old.id === rule.id)).map((old) => old.id) || [];
    return {
      id: key,
      removedRules,
      definition: entity.definition,
      owner: entity.owner,
      scope: entity.scope,
      terms: entity.business_terms,
      jargon: entity.team_jargon,
      relationships: entity.relationships || {},
      anchors: entity.code_anchors.map((symbol) => resolve({ role: "anchor", symbol })),
      rules,
      review: review && { reviewer: review.reviewer, reviewedAt: review.reviewedAt },
    };
  }

  function review(key, reviewer) {
    const item = describe(key);
    if (
      !item.rules.length ||
      item.rules.some((r) => !["unchanged", "changed", "unreviewed"].includes(r.state))
    ) {
      throw new Error("Each rule needs unambiguous, existing evidence before review");
    }
    const data = {
      version: REVIEW_VERSION,
      entity: key,
      reviewer: text(reviewer),
      reviewedAt: new Date().toISOString(),
      rules: item.rules.map(({ id, digest, parts, evidence }) => ({ id, digest, parts, evidence })),
    };
    if (Buffer.byteLength(JSON.stringify(data, null, 2) + "\n") > MAX_DOMAIN_FILE_SIZE)
      throw new Error("Review exceeds size limit");
    writeJsonAtomic(snapshotFile(root, key), data);
    return describe(key);
  }

  function discover(phrase) {
    const words = new Set(tokenize(phrase));
    if (!words.size) throw new Error("Supply a phrase containing searchable words");
    const suggestions = [];
    for (const file of files().keys()) {
      const record = inspect(file);
      const consider = (name, fields) => {
        const matched = [...new Set(tokenize(name))].filter((w) => words.has(w));
        if (matched.length) suggestions.push({ file, ...fields, matched });
      };
      for (const symbol of record.symbols) consider(symbol, { symbol });
      for (const h of record.headings) consider(h.name, { heading: h.name, line: h.line });
    }
    return suggestions.sort((a, b) => b.matched.length - a.matched.length).slice(0, 20);
  }
  function orphans() {
    const dir = localPath(root, ".hyperseek/evidence");
    if (!fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => f.slice(0, -5))
      .filter((key) => !domain.entities[key]?.business_rules?.length)
      .map((entity) => ({ entity, state: "orphan", detail: "review without rules" }));
  }
  return { describe, review, discover, orphans };
}
