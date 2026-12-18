/** HyperSeek CLI manifest command inspecting monorepo workspace topology. */
import { getEngine } from "../engine.mjs";

export function computeManifestOnTheFly(engine) {
  const byCategory = new Map();
  for (const entry of (engine?.entries || [])) {
    const cat = entry.category || ".";
    if (!byCategory.has(cat)) byCategory.set(cat, []);
    byCategory.get(cat).push(entry);
  }
  const repos = [];
  for (const [cat, entries] of byCategory) {
    const exts = new Set();
    let hasTests = false, hasDocs = false, description = "";
    const pkgNames = [];
    for (const e of entries) {
      const ext = e.file.split(".").pop();
      if (ext && ext.length <= 6) exts.add(ext);
      if (/[\\/](test|tests|spec)[\\/]/i.test(e.file)) hasTests = true;
      if (/[\\/]docs[\\/]|\.md$/i.test(e.file)) hasDocs = true;
      if (e.file.endsWith("package.json") && e.summary) {
        description = description || e.summary.slice(0, 120);
        if (e.name && e.name !== "package.json") pkgNames.push(e.name);
      } else if ((e.file.endsWith("README.md") || e.file.endsWith("README")) && !description) {
        description = e.summary || e.name || "";
      }
    }
    repos.push({
      name: cat,
      path: cat,
      description: description.slice(0, 120),
      file_count: entries.length,
      languages: Array.from(exts).slice(0, 5),
      has_tests: hasTests,
      has_docs: hasDocs,
      workspace_packages: pkgNames,
    });
  }
  return { repos, inter_repo_deps: [] };
}

export const manifestCommand = {
  name: "manifest",
  flags: { json: { type: "boolean" }, root: { type: "string" } },
  async run({ positionals = [], flags = {}, io }) {
    const { engine } = getEngine(flags);
    const manifest = computeManifestOnTheFly(engine);
    const repoFilter = positionals[0] ? positionals[0].toLowerCase() : null;

    if (flags.json) {
      io.log(JSON.stringify(manifest, null, 2));
    } else if (repoFilter) {
      const repo = manifest.repos.find((r) => r.name.toLowerCase() === repoFilter || r.path.toLowerCase() === repoFilter);
      if (!repo) {
        io.log(`❌ Repo not found in manifest: ${repoFilter}`);
      } else {
        io.log(`\n📦 Repo: ${repo.name}`);
        io.log(`   Path:       ${repo.path}`);
        io.log(`   Desc:       ${repo.description || "(none)"}`);
        io.log(`   Files:      ${repo.file_count}`);
        io.log(`   Languages:  ${(repo.languages || []).join(", ") || "(none)"}`);
        io.log(`   Has tests:  ${repo.has_tests ? "yes" : "no"}`);
        io.log(`   Has docs:   ${repo.has_docs ? "yes" : "no"}`);
        if (repo.workspace_packages && repo.workspace_packages.length > 0) {
          io.log(`   Packages:   ${repo.workspace_packages.join(", ")}`);
        }
        const deps = (manifest.inter_repo_deps || []).filter((d) => d.from === repo.name || d.to === repo.name);
        if (deps.length > 0) {
          io.log(`   Cross-repo deps:`);
          for (const d of deps) {
            io.log(`     ${d.from} → ${d.to} via ${d.via_package} (${d.import_count} imports)`);
          }
        }
        io.log("");
      }
    } else {
      io.log(`\n📦 Workspace Manifest (${manifest.repos.length} repo${manifest.repos.length === 1 ? "" : "s"}):\n`);
      const headers = ["Repo", "Files", "Languages", "Tests", "Docs", "Description"];
      const rows = manifest.repos.map((r) => [
        r.name,
        String(r.file_count),
        (r.languages || []).slice(0, 3).join(","),
        r.has_tests ? "✅" : "—",
        r.has_docs  ? "✅" : "—",
        (r.description || "").slice(0, 40),
      ]);
      const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => String(r[i]).length)));
      io.log("| " + headers.map((h, i) => h.padEnd(widths[i])).join(" | ") + " |");
      io.log("|" + widths.map((w) => "-".repeat(w + 2)).join("|") + "|");
      for (const row of rows) {
        io.log("| " + row.map((r, i) => String(r).padEnd(widths[i])).join(" | ") + " |");
      }
      if (manifest.inter_repo_deps && manifest.inter_repo_deps.length > 0) {
        io.log("\nCross-repo dependencies:");
        for (const d of manifest.inter_repo_deps) {
          io.log(`  ${d.from} → ${d.to}  via ${d.via_package}  (${d.import_count} imports)`);
        }
      }
      io.log("");
    }
    return { command: "manifest", hitCount: manifest.repos.length };
  },
};
