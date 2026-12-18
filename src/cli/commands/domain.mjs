/** HyperSeek CLI domain command managing ubiquitous language ontology. */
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

SUBCOMMANDS:
  init [--preset=<type>] [--force]     Initialize starter hyperseek-domain.json (presets: ai, fintech, web, health, ecommerce, devops, hyperseek)
  add <entity> [options]               Add or update a domain entity mapping
  list                                 List all registered domain entities and anchors
  check                                Audit domain integrity and detect dead anchors against index
  remove <entity>                      Remove a domain entity

OPTIONS FOR 'add':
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
    preset: { type: "string" },
    force: { type: "boolean", short: "f" },
    business: { type: "string" },
    jargon: { type: "string" },
    anchors: { type: "string" },
    arch: { type: "string" },
    definition: { type: "string" },
    json: { type: "boolean" },
    root: { type: "string" },
  },
  async run({ positionals = [], flags = {}, io }) {
    const sub = positionals[0];
    const subTarget = positionals[1];

    if (!sub || sub === "help") {
      io.log(DOMAIN_HELP);
      return { command: "domain", subcommand: "help" };
    }

    const rootDir = resolveRootDir(flags);

    if (sub === "init") {
      const presetName = flags.preset || "web";
      const presetData = DOMAIN_PRESETS[presetName] || DOMAIN_PRESETS.web;
      const targetPath = path.join(rootDir, "hyperseek-domain.json");

      if (fs.existsSync(targetPath) && !flags.force) {
        io.error(`❌ File already exists: ${targetPath}. Use --force to overwrite.`);
        process.exitCode = 1;
        return;
      }

      saveDomainOntology(targetPath, presetData);
      io.log(`✨ Initialized domain ontology in ${targetPath} using preset '${presetName}' (${Object.keys(presetData.entities).length} entities, ${Object.keys(presetData.acronyms).length} acronyms)`);
      return { command: "domain", subcommand: "init", targetPath, preset: presetName };
    }

    const domainOntology = new DomainOntology(rootDir);

    if (sub === "list") {
      const ok = domainOntology.load();
      if (!ok) {
        if (flags.json) {
          io.log(JSON.stringify({ domain: null, entities: {}, acronyms: {} }, null, 2));
        } else {
          io.log("ℹ️ No domain ontology found. Run 'hseek domain init' to create one.");
        }
        return { command: "domain", subcommand: "list", found: false };
      }

      if (flags.json) {
        io.log(JSON.stringify({
          domain: domainOntology.domain,
          entities: domainOntology.entities,
          acronyms: domainOntology.acronyms,
        }, null, 2));
      } else {
        io.log(`\n📚 HyperSeek Domain Ontology: ${domainOntology.domain}\n`);
        const entityKeys = Object.keys(domainOntology.entities);
        if (entityKeys.length === 0) {
          io.log("No entities registered.");
        } else {
          for (const key of entityKeys) {
            const e = domainOntology.entities[key];
            io.log(`📦 [${key}] ${e.definition || ""}`);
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
        io.error("❌ Please specify an entity name. Example: hseek domain add chargeback --anchors \"applyChargebackHold\"");
        process.exitCode = 1;
        return;
      }

      const businessTerms = flags.business ? flags.business.split(",").map((s) => s.trim()).filter(Boolean) : [];
      const teamJargon = flags.jargon ? flags.jargon.split(",").map((s) => s.trim()).filter(Boolean) : [];
      const codeAnchors = flags.anchors ? flags.anchors.split(",").map((s) => s.trim()).filter(Boolean) : [];
      const archConcepts = flags.arch ? flags.arch.split(",").map((s) => s.trim()).filter(Boolean) : [];

      try {
        domainOntology.addEntity(entityName, {
          definition: flags.definition || "",
          business_terms: businessTerms,
          team_jargon: teamJargon,
          code_anchors: codeAnchors,
          architectural_concepts: archConcepts,
        });
        io.log(`✅ Added domain entity '${entityName}' (${codeAnchors.length} anchors, ${businessTerms.length} business terms)`);
        return { command: "domain", subcommand: "add", entity: entityName };
      } catch (err) {
        io.error(`❌ ${err.message}`);
        process.exitCode = 1;
        return;
      }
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
      const report = checkDomainIntegrity(domainPath, indexPath);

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

        if (report.deadAnchors.length === 0 && (!report.keywordWarnings || report.keywordWarnings.length === 0)) {
          io.log(`\n✅ Domain ontology is 100% healthy. All anchors match codebase symbols.`);
        }
        io.log("");
      }
      return { command: "domain", subcommand: "check", valid: report.valid };
    }

    io.error(`❌ Unknown domain subcommand: '${sub}'. Run 'hseek domain help' for usage.`);
    process.exitCode = 1;
  },
};
