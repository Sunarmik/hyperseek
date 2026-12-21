/** HyperSeek CLI domain command managing ubiquitous language ontology. */
import { agentHandoff, fields, entityPatch, lookup, render, markdown } from "../domain-knowledge.mjs";
import { localPath } from "../../domain-schema.mjs";
import fs from "node:fs";
import path from "node:path";
import {
  DomainOntology,
  DOMAIN_PRESETS,
  saveDomainOntology,
  checkDomainIntegrity,
  resolveDomainPath,
} from "../../ontology.mjs";
import { resolveNearestWorkspaceRoot } from "../engine.mjs";

const DOMAIN_HELP = `
⚡ HyperSeek Domain Ontology Commands (Ubiquitous Language Mapper)

USAGE:
  hseek domain <subcommand> [options]
  show, refs, impact, gaps, review and discover support --json or --markdown

SUBCOMMANDS:
  init [--preset=<type>] [--force]     Initialize starter hyperseek-domain.json (presets: ai, fintech, web, health, ecommerce, devops, hyperseek)
  add <entity> [options]               Add or update a domain entity mapping
  list                                 List all registered domain entities and anchors
  check                                Audit domain integrity and detect dead anchors against index
  show <id or phrase> [--agent]        Read rules and evidence
  refs <file> [--symbol name]          Find entities linked to a file
  impact <file or id>                  Follow declared dependencies
  review <id> --reviewer name          Record current rule and evidence hashes
  gaps                                 List incomplete, missing or changed evidence
  discover <phrase>                    Suggest local symbols and headings without saving
  remove <entity>                      Remove a domain entity

OPTIONS FOR 'add':
  --owner <team> --scope <name>        Describe responsibility and context
  --depends-on <ids> --affects <ids>   Comma-separated entity IDs
  --rule-id <id> --rule <description>  Add or edit one business rule
  --source <file> --heading <title>    Link a local policy and optional Markdown heading
  --implementation <refs> --tests <refs>  Comma-separated symbols or file#symbol links
  --acceptance <text> --open <text>    Criteria and questions separated by semicolons
  --business "<terms>"                 Comma-separated business terms / search intent
  --jargon "<jargon>"                  Comma-separated team/JIRA jargon tags
  --anchors "<anchors>"                Comma-separated code anchors (function/class identifiers)
  --arch "<concepts>"                  Comma-separated architectural service concepts
  --definition "<text>"                Summary definition of the business domain entity
`;

function resolveRootDir(flags) {
  let rootDir = flags?.root ? path.resolve(flags.root) : process.cwd();
  if (!flags?.root && !fs.existsSync(path.join(rootDir, "hyperseek.json"))) {
    rootDir = resolveNearestWorkspaceRoot(".", rootDir);
  }
  return rootDir;
}

export const domainCommand = {
  name: "domain",
  flags: {
    ...Object.fromEntries(fields.map((key) => [key, { type: "string" }])),
    preset: { type: "string" },
    force: { type: "boolean", short: "f" },
    business: { type: "string" },
    jargon: { type: "string" },
    anchors: { type: "string" },
    arch: { type: "string" },
    definition: { type: "string" },
    agent: { type: "boolean" },
    markdown: { type: "boolean" },
    json: { type: "boolean" },
    root: { type: "string" },
  },
  async run({ positionals = [], flags = {}, io }) {
    try {
      return runDomain(positionals, flags, io);
    } catch (error) {
      process.exitCode = 1;
      if (flags.json || flags.agent) io.log(JSON.stringify({ valid: false, error: error.message }));
      else io.error("❌ " + error.message);
      return { command: "domain", subcommand: positionals[0], valid: false };
    }
  },
};

function runDomain(positionals, flags, io) {
  const sub = positionals[0];
  const subTarget = positionals[1];
  if (flags.agent && (sub !== "show" || flags.markdown)) {
    throw new Error("--agent applies only to domain show and produces JSON");
  }

  if (!sub || sub === "help") {
    io.log(DOMAIN_HELP);
    return { command: "domain", subcommand: "help" };
  }

  const rootDir = resolveRootDir(flags);

  if (sub === "init") {
    const presetName = flags.preset || "web";
    const presetData = DOMAIN_PRESETS[presetName] || DOMAIN_PRESETS.web;
    const targetPath = localPath(
      rootDir,
      path.relative(rootDir, resolveDomainPath(rootDir) || path.join(rootDir, "hyperseek-domain.json")),
    );

    if (fs.existsSync(targetPath) && !flags.force) {
      io.error(`❌ File already exists: ${targetPath}. Use --force to overwrite.`);
      process.exitCode = 1;
      return;
    }

    saveDomainOntology(targetPath, presetData);
    io.log(
      `✨ Initialized domain ontology in ${targetPath} using preset '${presetName}' (${Object.keys(presetData.entities).length} entities, ${Object.keys(presetData.acronyms).length} acronyms)`,
    );
    return { command: "domain", subcommand: "init", targetPath, preset: presetName };
  }

  const domainOntology = new DomainOntology(rootDir);

  if (["show", "refs", "impact", "gaps", "review", "discover"].includes(sub)) {
    if (!domainOntology.load() && (resolveDomainPath(rootDir) || (sub !== "discover" && !flags.agent))) {
      throw new Error("No readable domain ontology found");
    }
    domainOntology.assertValidDocument();
    const view = lookup(domainOntology, sub, positionals.slice(1).join(" "), flags);
    const result = flags.agent ? agentHandoff(view) : {version: 1, ...view};
    if (flags.agent) io.log(JSON.stringify(result));
    else if (flags.json) io.log(JSON.stringify(result, null, 2));
    else if (flags.markdown) io.log(markdown(result));
    else render(result, io);
    return { command: "domain", subcommand: sub, ...result };
  }

  if (sub === "list") {
    const ok = domainOntology.load();
    if (ok) domainOntology.assertValidDocument();
    if (!ok) {
      if (flags.json) {
        io.log(JSON.stringify({ domain: null, entities: {}, acronyms: {} }, null, 2));
      } else {
        io.log("ℹ️ No domain ontology found. Run 'hseek domain init' to create one.");
      }
      return { command: "domain", subcommand: "list", found: false };
    }

    if (flags.json) {
      io.log(
        JSON.stringify(
          {
            domain: domainOntology.domain,
            entities: domainOntology.entities,
            acronyms: domainOntology.acronyms,
          },
          null,
          2,
        ),
      );
    } else {
      io.log(`\n📚 HyperSeek Domain Ontology: ${domainOntology.domain}\n`);
      const entityKeys = Object.keys(domainOntology.entities);
      if (entityKeys.length === 0) {
        io.log("No entities registered.");
      } else {
        for (const key of entityKeys) {
          const e = domainOntology.entities[key];
          io.log(`📦 [${key}] ${e.definition || ""}`);
          if (e.scope || e.owner) io.log([e.scope, e.owner].filter(Boolean).join(" · "));
          for (const rule of e.business_rules || []) io.log("   " + rule.id + " · " + rule.description);
          for (const [kind, targets] of Object.entries(e.relationships || {}))
            io.log("   " + kind + " " + targets.join(", "));
          if (e.business_terms && e.business_terms.length > 0) {
            io.log(`   Business Terms:   ${e.business_terms.join(", ")}`);
          }
          if (e.team_jargon && e.team_jargon.length > 0) {
            io.log(`   Team Jargon:      ${e.team_jargon.join(", ")}`);
          }
          if (e.code_anchors && e.code_anchors.length > 0) {
            io.log(`   Code Anchors:     ${e.code_anchors.join(", ")}`);
          }
          if (e.architectural_concepts && e.architectural_concepts.length > 0) {
            io.log(`   Arch Concepts:    ${e.architectural_concepts.join(", ")}`);
          }
          io.log("");
        }
      }
      const acronymKeys = Object.keys(domainOntology.acronyms);
      if (acronymKeys.length > 0) {
        io.log("Acronyms:");
        for (const [k, v] of Object.entries(domainOntology.acronyms)) {
          io.log(`  • ${k.padEnd(10)}: ${v}`);
        }
        io.log("");
      }
    }
    return { command: "domain", subcommand: "list", found: true };
  }

  if (sub === "add") {
    const entityName = subTarget;
    if (!entityName) {
      io.error(
        '❌ Please specify an entity name. Example: hseek domain add chargeback --anchors "applyChargebackHold"',
      );
      process.exitCode = 1;
      return;
    }

    const entity = domainOntology.addEntity(entityName, entityPatch(flags));
    if (flags.json) io.log(JSON.stringify(entity, null, 2));
    else
      io.log(
        `✅ Added domain entity '${entityName}' (${entity.code_anchors.length} anchors, ${entity.business_terms.length} business terms)`,
      );
    return { command: "domain", subcommand: "add", entity: entityName };
  }

  if (sub === "remove" || sub === "rm") {
    const entityName = subTarget;
    if (!entityName) {
      io.error("❌ Please specify an entity name to remove. Example: hseek domain remove chargeback");
      process.exitCode = 1;
      return;
    }

    const ok = domainOntology.removeEntity(entityName);
    if (ok) {
      io.log(`✅ Removed domain entity '${entityName}'`);
    } else {
      io.log(`ℹ️ Entity '${entityName}' not found in domain ontology.`);
    }
    return { command: "domain", subcommand: "remove", entity: entityName, removed: ok };
  }

  if (sub === "check") {
    const domainPath = resolveDomainPath(rootDir) || path.join(rootDir, "hyperseek-domain.json");
    const indexPath = path.join(rootDir, "hyperseek.json");
    localPath(rootDir, path.relative(rootDir, domainPath));
    const report = checkDomainIntegrity(domainPath, indexPath);
    if (!report.valid) process.exitCode = 1;

    if (report.valid && domainOntology.load()) domainOntology.assertValidDocument();
    if (
      report.valid &&
      domainOntology.loaded &&
      (Object.values(domainOntology.entities).some((e) => e.business_rules || e.relationships) ||
        fs.existsSync(localPath(rootDir, ".hyperseek/evidence")))
    ) {
      report.gaps = lookup(domainOntology, "gaps", null, flags).gaps;
      report.evidenceValid = !report.gaps.some((g) =>
        ["missing", "ambiguous", "unsupported", "changed", "orphan"].includes(g.state),
      );
      if (!report.evidenceValid) process.exitCode = 1;
    }
    if (flags.json) {
      io.log(JSON.stringify(report, null, 2));
    } else if (!report.valid) {
      io.error(`❌ ${report.error}`);
      process.exitCode = 1;
      return;
    } else {
      io.log(`\n🔍 Domain Integrity Audit: ${report.domain}`);
      io.log(`   Entities:          ${report.entityCount}`);
      io.log(`   Verified Anchors:  ${report.verifiedAnchorCount}`);
      io.log(`   Dead Anchors:      ${report.deadAnchorCount}`);

      if (report.deadAnchors.length > 0) {
        io.log(`\n⚠️ Dead Anchors Detected (${report.deadAnchors.length}):`);
        for (const d of report.deadAnchors) {
          io.log(`   • [${d.entity}] ${d.anchor} — not found in any indexed file symbol or filename`);
        }
      }

      if (report.keywordWarnings && report.keywordWarnings.length > 0) {
        io.log(`\n⚠️ High-Frequency Keyword Warnings (${report.keywordWarnings.length}):`);
        for (const w of report.keywordWarnings) {
          io.log(`   • [${w.entity}] maps term "${w.term}" — may hijack generic searches`);
        }
      }

      if (report.gaps?.length) render(report, io);
      else if (
        report.deadAnchors.length === 0 &&
        (!report.keywordWarnings || report.keywordWarnings.length === 0)
      ) {
        io.log(`\n✅ Domain ontology is 100% healthy. All anchors match codebase symbols.`);
      }
      io.log("");
    }
    return { command: "domain", subcommand: "check", valid: report.valid && report.evidenceValid !== false };
  }

  io.error(`❌ Unknown domain subcommand: '${sub}'. Run 'hseek domain help' for usage.`);
  process.exitCode = 1;
}
