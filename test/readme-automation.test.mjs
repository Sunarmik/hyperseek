import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readmePath = path.resolve(__dirname, "../README.md");

test("README: Version badge is present and matches package.json", () => {
  const pkgPath = path.resolve(__dirname, "../package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  const content = fs.readFileSync(readmePath, "utf8");

  const badgePattern = new RegExp(`\\[!\\[npm version\\]\\(https:\\/\\/img\\.shields\\.io\\/badge\\/version-${pkg.version}-blue\\.svg\\)\\]\\(package\\.json\\)`);
  assert.ok(badgePattern.test(content), `README.md must contain badge for version ${pkg.version}`);

  const titlePattern = new RegExp(`^# HyperSeek \\(⚡ \`hseek\` - v${pkg.version}\\)`, "m");
  assert.ok(titlePattern.test(content), `README.md title must contain '# HyperSeek (⚡ \`hseek\` - v${pkg.version})'`);
});
