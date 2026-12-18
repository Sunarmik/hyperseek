/**
 * test/helpers/vault-generator.mjs
 * Generates deterministic synthetic workspace vaults for empirical benchmarking.
 */

import fs from "node:fs";
import path from "node:path";

/**
 * Deterministically generates a multi-directory vault of TypeScript service files
 * with a canonical anchor file at index 42.
 */
export function generateSyntheticVault(rootDir, fileCount = 5000) {
  fs.mkdirSync(rootDir, { recursive: true });

  const categories = ["billing", "auth", "theme", "core", "analytics", "network"];

  for (let i = 0; i < fileCount; i++) {
    const isAnchorFile = i === 42; // Exactly one canonical target file
    const cat = isAnchorFile ? "theme" : categories[i % categories.length];
    const dir = path.join(rootDir, "src", cat);
    fs.mkdirSync(dir, { recursive: true });

    const fileName = isAnchorFile ? "use-theme.ts" : `service-${i}.ts`;
    const content = isAnchorFile
      ? `/** Canonical theme hook */\nexport function useTheme() {}\nexport function applyAppearanceMode() {}\n`
      : `/** Auto-generated service ${i} */\nexport function executeTask${i}() {}\nconst state${i} = "idle";\n`;

    fs.writeFileSync(path.join(dir, fileName), content, "utf8");
  }

  // Create standard domain ontology table
  const domain = {
    domain: "synthetic-benchmark",
    entities: {
      theme_preference: {
        definition: "User interface visual mode and appearance personalization",
        business_terms: ["dark mode", "light mode", "theme preference"],
        team_jargon: ["Project NightOwl", "UI-THEME"],
        architectural_concepts: ["ThemeProvider", "AppearanceManager"],
        code_anchors: ["useTheme", "applyAppearanceMode"],
      },
    },
    acronyms: {
      UI: "user interface",
    },
  };

  fs.writeFileSync(
    path.join(rootDir, "hyperseek-domain.json"),
    JSON.stringify(domain, null, 2),
    "utf8"
  );
}
