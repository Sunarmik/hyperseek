/** HyperSeek CLI search command executing BM25F semantic queries and formatting results. */
import { tokenize } from "../../tokenizer.mjs";
import { getEngine, extractEngineOptions } from "../engine.mjs";
import { printHelp } from "../../cli.mjs";

export function formatTable(results) {
  if (results.length === 0) return "No results.";

  const headers = ["File", "Category", "Score", "Name", "Summary"];
  const rows = results.map((r) => [
    r.entry.file,
    r.entry.category,
    r.score ? r.score.toFixed(1) : "-",
    (r.entry.name || "").slice(0, 30),
    (r.entry.summary || r.entry.snippet || "").slice(0, 45).replace(/\|/g, " "),
  ]);

  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map((r) => String(r[i]).length))
  );

  let out = "\n| " + headers.map((h, i) => h.padEnd(widths[i])).join(" | ") + " |\n";
  out += "|" + widths.map((w) => "-".repeat(w + 2)).join("|") + "|\n";
  for (const row of rows) {
    out += "| " + row.map((r, i) => String(r).padEnd(widths[i])).join(" | ") + " |\n";
  }
  return out;
}

export function formatDetail(r) {
  const e = r.entry || r;
  let out = `📄 ${e.file}\n`;
  out += `   Name:     ${e.name}\n`;
  out += `   Category: ${e.category}\n`;
  if (r.score) {
    out += `   Score:    ${r.score.toFixed(2)}\n`;
  }
  if (!e.is_fallback && e.match_ratio !== undefined) {
    const pct = Math.round(e.match_ratio * 100);
    const terms = e.matched_terms && e.matched_terms.length > 0 ? ` (${e.matched_terms.join(", ")})` : "";
    if (e.match_ratio < 1.0) {
      out += `   Match:    ${pct}% — partial match${terms}\n`;
    }
  }
  if (e.summary) {
    out += `   Summary:  ${e.summary}\n`;
  } else if (e.snippet) {
    out += `   Snippet:  ${e.snippet}\n`;
  }
  if (e.custom && Object.keys(e.custom).length > 0) {
    for (const [k, v] of Object.entries(e.custom)) {
      out += `   ${k.charAt(0).toUpperCase() + k.slice(1)}: ${v}\n`;
    }
  }
  if (e.keywords && e.keywords.length > 0) {
    out += `   Keywords: ${e.keywords.slice(0, 8).join(", ")}\n`;
  }
  if (e.references && e.references.length > 0) {
    out += `   References (${e.references.length}): ${e.references.slice(0, 4).join(", ")}`;
    if (e.references.length > 4) out += ` ... +${e.references.length - 4} more`;
    out += "\n";
  }
  if (e.referenced_by && e.referenced_by.length > 0) {
    out += `   Referenced By (${e.referenced_by.length}): ${e.referenced_by.slice(0, 4).join(", ")}`;
    if (e.referenced_by.length > 4) out += ` ... +${e.referenced_by.length - 4} more`;
    out += "\n";
  }
  if (!e.is_fallback && e.domain_matches && e.domain_matches.length > 0) {
    const dm = e.domain_matches[0];
    out += `   Domain:   Entity [${dm.entity}] boosted ${dm.multiplier.toFixed(2)}x (anchor: ${dm.matched_anchor})\n`;
  }
  if (e.is_fallback) {
    out += `   Fallback: Retrieved directly by domain anchor "${e.fallback_anchor}"\n`;
  }
  out += `   Updated:  ${e.last_updated}\n`;
  return out;
}

export const searchCommand = {
  name: "search",
  summary: "BM25F probabilistic search with multi-word phrase acceleration",
  flags: {
    json: { type: "boolean" },
    table: { type: "boolean" },
    t: { type: "boolean" },
    limit: { type: "string" },
    l: { type: "string" },
    category: { type: "string" },
    c: { type: "string" },
    filter: { type: "string" },
    "explain-ontology": { type: "boolean" },
    "no-domain": { type: "boolean" },
    root: { type: "string" },
    "body-cap": { type: "string" },
    "category-depth": { type: "string" },
    categorydepth: { type: "string" },
  },
  async run({ positionals = [], flags = {}, io = console }) {
    const engineOptions = extractEngineOptions(flags, io);
    if (!engineOptions) return;

    const rawLimit = flags.limit ?? flags.l;
    const limit = rawLimit !== undefined ? (parseInt(rawLimit, 10) || 10) : 10;
    const category = flags.category ?? flags.c ?? null;
    const query = positionals.join(" ").trim();

    if (!query && !category) {
      printHelp(io);
      return;
    }

    const { engine } = getEngine(flags, engineOptions);

    let filter = null;
    if (flags.filter) {
      const eqIdx = flags.filter.indexOf("=");
      if (eqIdx > 0) {
        filter = { key: flags.filter.slice(0, eqIdx), value: flags.filter.slice(eqIdx + 1) };
      }
    }

    const noDomain = Boolean(flags["no-domain"]);
    const isTable = Boolean(flags.table || flags.t);
    const searchOpts = { category, limit, filter, noDomain, experimentalDomain: !noDomain };

    const t0 = performance.now();
    const results = engine.search(query, searchOpts);
    const t1 = performance.now();

    if (!noDomain && flags["explain-ontology"] && engine.domainOntology && engine.domainOntology.load()) {
      const qTokens = tokenize(query);
      const matched = engine.domainOntology.matchEntities(qTokens, query);
      if (matched.length > 0) {
        io.log(`\n🔎 Query: "${query}"`);
        io.log(`📚 Domain Match: Entity [${matched[0].name}]`);
        io.log(`   ├── Matched Query Terms: [${matched[0].matchedTerm ? `"${matched[0].matchedTerm}"` : ""}]`);
        io.log(`   ├── Target Code Anchors: [${(matched[0].code_anchors || []).map((a) => `"${a}"`).join(", ")}]`);
        io.log(`   └── Action: Domain affinity (1.50x / 1.25x). Unique exact anchors rank first, then shared anchors, then other hits. Score breaks ties.\n`);
      } else {
        io.log(`\n🔎 Query: "${query}"`);
        io.log(`📚 Domain Match: None (No entities matched in hyperseek-domain.json)\n`);
      }
    }

    if (results.length === 0) {
      if (flags.json) {
        io.log(JSON.stringify([], null, 2));
      } else {
        io.log(`ℹ️ No matches found for "${query}" (${(t1 - t0).toFixed(2)}ms). Try broader keywords.`);
      }
      return { command: "search", query, hitCount: 0 };
    }

    if (flags.json) {
      io.log(JSON.stringify(results.map((r) => ({
        file: r.entry.file,
        name: r.entry.name,
        score: Number(r.score.toFixed(3)),
        category: r.entry.category,
        summary: r.entry.summary,
        snippet: r.entry.snippet,
        keywords: r.entry.keywords,
        references: r.entry.references,
        referenced_by: r.entry.referenced_by,
        match_ratio: r.entry.match_ratio,
        matched_terms: r.entry.matched_terms,
        ...(r.entry.custom ? { custom: r.entry.custom } : {}),
        ...(r.entry.domain_matches ? { domain_matches: r.entry.domain_matches } : {}),
        ...(r.entry.is_fallback !== undefined ? { is_fallback: r.entry.is_fallback } : {}),
        ...(r.entry.fallback_anchor ? { fallback_anchor: r.entry.fallback_anchor } : {}),
      })), null, 2));
    } else if (isTable) {
      io.log(`\n🔍 Query: "${query}" (${(t1 - t0).toFixed(2)}ms)`);
      io.log(formatTable(results));
    } else {
      io.log(`\n🔍 Query: "${query}" | Found ${results.length} results in ${(t1 - t0).toFixed(2)}ms:\n`);
      for (const r of results) {
        io.log(formatDetail(r));
      }
    }

    return { command: "search", query, hitCount: results.length };
  },
};
