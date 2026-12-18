#!/usr/bin/env node

/**
 * Synchronizes version badges and title in README.md with package.json.
 * Strips legacy cosmetic date lines if encountered.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgPath = path.resolve(__dirname, "../package.json");
const readmePath = path.resolve(__dirname, "../README.md");

if (fs.existsSync(readmePath) && fs.existsSync(pkgPath)) {
  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  } catch {
    pkg = null;
  }
  if (!pkg || !pkg.version) process.exit(0);
  let content = fs.readFileSync(readmePath, "utf8");

  content = content.replace(/^_Last updated: \d{4}-\d{2}-\d{2}_\n\n?/m, "");

  content = content.replace(
    /^# HyperSeek \(⚡ `hseek` - v[^)]+\)/m,
    `# HyperSeek (⚡ \`hseek\` - v${pkg.version})`
  );

  content = content.replace(
    /\[!\[npm version\]\(https:\/\/img\.shields\.io\/badge\/version-[^)]+\)\]\(package\.json\)/m,
    `[![npm version](https://img.shields.io/badge/version-${pkg.version}-blue.svg)](package.json)`
  );

  fs.writeFileSync(readmePath, content, "utf8");
  console.log(`📅 Synchronized README.md (version: ${pkg.version})`);
}
