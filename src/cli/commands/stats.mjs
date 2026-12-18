/**
 * HyperSeek CLI 'stats' command.
 * Displays index statistics, entity counts, and category distribution.
 */
import { getEngine } from "../engine.mjs";

export const statsCommand = {
  name: "stats",
  summary: "Display index statistics and category breakdown",
  flags: {
    json: { type: "boolean" },
    root: { type: "string" },
  },
  async run({ flags = {}, io }) {
    const { engine } = getEngine(flags);

    const categories = {};
    for (const e of engine.entries) {
      categories[e.category] = (categories[e.category] || 0) + 1;
    }

    let domainInfo = null;
    if (engine.domainOntology && engine.domainOntology.load()) {
      domainInfo = {
        domain: engine.domainOntology.domain,
        entities: Object.keys(engine.domainOntology.entities).length,
        acronyms: Object.keys(engine.domainOntology.acronyms).length,
      };
    }

    if (flags.json) {
      io.log(JSON.stringify({
        total_files: engine.entries.length,
        categories,
        ...(domainInfo ? { domain: domainInfo } : {}),
      }, null, 2));
    } else {
      io.log(`\n📊 HyperSeek Workspace Statistics\nTotal Files Indexed: ${engine.entries.length}`);
      if (domainInfo) {
        io.log(`Domain Ontology:     ${domainInfo.domain} (${domainInfo.entities} entities, ${domainInfo.acronyms} acronyms)`);
      }
      io.log("\nDistribution by Category:");
      for (const [cat, count] of Object.entries(categories)) {
        io.log(`  • ${cat.padEnd(20)}: ${count}`);
      }
      io.log("");
    }
    return { command: "stats", hitCount: engine.entries.length };
  },
};
