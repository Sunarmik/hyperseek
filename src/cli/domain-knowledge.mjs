import { evidenceResolver } from "../domain-evidence.mjs";
import { relativeFile, text } from "../domain-schema.mjs";
import { hasTestIntent } from "../ontology.mjs";
import { tokenize } from "../tokenizer.mjs";

export const fields = [
  "scope",
  "owner",
  "depends-on",
  "affects",
  "rule-id",
  "rule",
  "source",
  "heading",
  "implementation",
  "tests",
  "acceptance",
  "open",
  "reviewer",
  "symbol",
];

export function entityPatch(flags) {
  const patch = {};
  const split = (s) =>
    s
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
  for (const [flag, key] of Object.entries({
    business: "business_terms",
    jargon: "team_jargon",
    anchors: "code_anchors",
    arch: "architectural_concepts",
  })) {
    if (flags[flag] !== undefined) patch[key] = split(flags[flag]);
  }
  for (const key of ["definition", "owner", "scope"]) {
    if (flags[key] !== undefined) patch[key] = flags[key];
  }
  for (const key of ["depends-on", "affects"]) {
    if (flags[key] !== undefined) (patch.relationships ??= {})[key.replace("-", "_")] = split(flags[key]);
  }
  const rule = {};
  for (const key of [
    "rule-id",
    "rule",
    "source",
    "heading",
    "implementation",
    "tests",
    "acceptance",
    "open",
  ]) {
    if (flags[key] === undefined) continue;
    const name = key === "rule" ? "description" : key === "rule-id" ? "id" : key;
    rule[name] = ["implementation", "tests"].includes(key)
      ? split(flags[key])
      : ["acceptance", "open"].includes(key)
        ? flags[key].split(";").filter(Boolean)
        : flags[key];
  }
  if (Object.keys(rule).length) {
    if (!rule.id) throw new Error("Supply --rule-id to edit a rule");
    patch.rule = rule;
  }
  return patch;
}

function references(item) {
  return [...item.anchors, ...item.rules.flatMap((r) => r.evidence)];
}

function affectedBy(items, ids) {
  const affected = new Set(ids);
  const edges = new Map(items.map((e) => [e.id, new Set(e.relationships.affects)]));
  for (const item of items) {
    for (const dep of item.relationships.depends_on || []) edges.get(dep)?.add(item.id);
  }
  for (const key of affected) {
    for (const target of edges.get(key)) if (edges.has(target)) affected.add(target);
  }
  return [...affected].sort();
}

function drift(rule) {
  return rule.changes.map((component) => {
    if (component === "legacy") return "legacy review needs renewal";
    const problems = rule.evidence.filter((ref) => ref.role === component && ref.state !== "found");
    return (
      component +
      " " +
      (problems.length ? [...new Set(problems.map((ref) => ref.state))].join(", ") : "changed")
    );
  });
}

export function gaps(items) {
  const issues = [];
  const known = new Set(items.map((e) => e.id));
  for (const item of items) {
    const report = (state, detail) => issues.push({ entity: item.id, state, detail });
    for (const key of item.removedRules) report("orphan", "removed rule " + key);
    if (!item.owner) report("unspecified", "owner");
    if (!item.rules.length) report("unspecified", "rules");
    for (const ref of item.anchors) if (ref.state !== "found") report(ref.state, ref.symbol);
    for (const target of Object.values(item.relationships).flat()) {
      if (!known.has(target)) report("missing", "entity " + target);
    }
    for (const rule of item.rules) {
      for (const question of rule.open || []) report("open", rule.id + " " + question);
      if (rule.state !== "unchanged") report(rule.state, [rule.id, ...drift(rule)].join(" · "));
      for (const key of ["source", "implementation", "tests", "acceptance"]) {
        if (!rule[key]?.length) report("unspecified", rule.id + " " + key);
      }
    }
  }
  return issues;
}

// Presentation order must never affect the stored review or search scores.
function prioritizeEvidence(item, tokens) {
  const first = tokens.some(hasTestIntent)
    ? "test"
    : tokens.some((t) => ["why", "policy", "policies"].includes(t))
      ? "policy"
      : tokens.some((t) => ["how", "implementation", "code"].includes(t))
        ? "implementation"
        : null;
  if (first) {
    const relevant = (rule) => rule.evidence.some((ref) => ref.role === first);
    item.rules.sort((a, b) => Number(relevant(b)) - Number(relevant(a)));
    for (const rule of item.rules) {
      rule.evidence.sort((a, b) => Number(b.role === first) - Number(a.role === first));
    }
  }
  return item;
}

export function lookup(domain, sub, target, flags) {
  const resolver = evidenceResolver(domain.workspaceDir, domain, { discovery: sub === "discover" });
  const keys = Object.keys(domain.entities);
  if (sub === "gaps") return { gaps: [...gaps(keys.map(resolver.describe)), ...resolver.orphans()] };
  const query = text(sub === "show" ? target.replace(/[\r\n\t]+/g, " ") : target);
  const key = query.toLowerCase();
  if (sub === "discover") return { suggestions: resolver.discover(query) };
  if (sub === "review") {
    if (!flags.reviewer) throw new Error("Supply --reviewer with the reviewer name");
    if (!keys.includes(key)) throw new Error("Unknown entity " + key);
    return { entities: [resolver.review(key, flags.reviewer)] };
  }
  if (sub === "show") {
    const words = tokenize(query, new Set());
    const candidates =
      keys.includes(key) && (!flags.scope || domain.entities[key].scope === flags.scope)
        ? [{ name: key, matchedTerm: key }]
        : domain.resolveEntities(tokenize(query), query);
    const entities = candidates
      .filter((m) => !flags.scope || domain.entities[m.name].scope === flags.scope)
      .map((m) => ({ ...prioritizeEvidence(resolver.describe(m.name), words), matchedTerm: m.matchedTerm }));
    return { status: entities.length > 1 ? "ambiguous" : entities.length ? "found" : "missing", entities };
  }
  const byId = sub === "impact" && keys.includes(key);
  const file = byId ? null : relativeFile(query);
  const records = keys.map((name) =>
    byId
      ? { item: resolver.describe(name), historical: [] }
      : resolver.reverseLookup(name, file, flags.symbol),
  );
  const historical = records.flatMap((record) => record.historical);
  const items = records.map((record) => record.item);
  const entities = items.filter((item, index) =>
    byId
      ? item.id === key
      : records[index].historical.length ||
        references(item).some(
          (ref) =>
            (!flags.symbol || flags.symbol === ref.symbol) &&
            (ref.file === file || ref.hits.some((h) => h.file === file)),
        ),
  );
  if (sub === "refs") return { entities, historical };
  return {
    entities,
    historical,
    affected: affectedBy(
      items,
      entities.map((e) => e.id),
    ),
  };
}

export function render(result, io) {
  if (result.gaps) {
    for (const issue of result.gaps) io.log([issue.entity, issue.state, issue.detail].join(" · "));
    if (!result.gaps.length) io.log("No recorded gaps.");
    return;
  }
  if (result.suggestions) {
    for (const s of result.suggestions)
      io.log([s.file, s.symbol || s.heading, s.matched.join(", ")].join(" · "));
    if (!result.suggestions.length) io.log("No suggestions.");
    return;
  }
  if (result.status === "ambiguous") io.log("Multiple matches. Use --scope or an entity ID.");
  if (!result.entities.length) io.log("No matching entities.");
  function printRef(ref) {
    const hits = ref.hits.map((h) => h.file + (h.line ? ":" + h.line : ""));
    io.log(
      "  " +
        [ref.role, ref.selector, ref.symbol || ref.heading, ref.state, hits.join(", ") || ref.file]
          .filter(Boolean)
          .join(" · "),
    );
  }
  for (const e of result.entities) {
    io.log([e.id, e.scope, e.owner, e.definition].filter(Boolean).join(" · "));
    if (e.matchedTerm) io.log("Matched · " + e.matchedTerm);
    io.log([...e.terms, ...e.jargon].join(", "));
    for (const [kind, targets] of Object.entries(e.relationships)) io.log(kind + " " + targets.join(", "));
    if (e.review) io.log("Last review by " + e.review.reviewer + " on " + e.review.reviewedAt);
    for (const key of e.removedRules) io.log("Removed since review · " + key);
    e.anchors.forEach(printRef);
    for (const r of e.rules) {
      io.log([r.id, r.description, r.state, "test execution unknown"].join(" · "));
      if (r.changes.length) io.log("  Since review · " + drift(r).join(" · "));
      for (const criterion of r.acceptance || []) io.log("  Acceptance · " + criterion);
      r.evidence.forEach(printRef);
      for (const question of r.open || []) io.log("  Open · " + question);
    }
  }
  for (const h of result.historical || [])
    io.log(
      ["Previously reviewed", h.entity, h.rule, h.role, h.file, h.symbol || h.heading]
        .filter(Boolean)
        .join(" · "),
    );
  if (result.affected)
    io.log(
      (result.historical.length ? "Potentially affected entities · " : "Affected entities · ") +
        result.affected.join(", "),
    );
}

// A fenced block keeps authored text literal in Git viewers, including HTML.
export function markdown(result) {
  const lines = [];
  render(result, { log: (line) => lines.push(line) });
  const body = lines.join("\n");
  const fence = "~".repeat((body.match(/~+/g) || []).reduce((n, s) => Math.max(n, s.length + 1), 3));
  return ["# Domain evidence", "", fence + "text", body, fence].join("\n");
}

// One transport for a tool result and prompt injection. Keep executable read
// arguments separate from display text and omit unreviewed or stale links.
export function agentHandoff({ status, entities }) {
  const packet = { version: 1, status, reads: [] };
  if (status === "ambiguous") {
    packet.candidates = entities.map(({ id, scope }) => ({ id, scope }));
    return packet;
  }
  if (status !== "found") return packet;
  const [entity] = entities;
  const reads = new Map();
  const rules = entity.rules.map(({ id, description, state, execution, open, evidence, changes }) => {
    const links = [];
    if (state === "unchanged") {
      for (const ref of evidence) {
        if (ref.hits.length !== 1) continue;
        const [{ file, line = ref.role === "policy" && !ref.heading ? 1 : undefined }] = ref.hits;
        if (!Number.isSafeInteger(line) || line < 1) continue;
        const key = JSON.stringify([file, line]);
        if (!reads.has(key)) {
          reads.set(key, packet.reads.length);
          packet.reads.push({ file, line });
        }
        links.push({ role: ref.role, selector: ref.selector, readIndex: reads.get(key) });
      }
    }
    return { id, description, state, execution, open, links, ...(changes?.length ? { changes } : {}) };
  });
  return { ...packet, entity: entity.id, scope: entity.scope, matchedTerm: entity.matchedTerm, rules };
}
