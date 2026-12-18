#!/usr/bin/env node
/**
 * HyperSeek Git Hooks Installer: installs scripts/hooks/pre-commit (static check on staged content).
 * Removes a pre-push hook left by older versions (merge approval now lives in the GitLab MR).
 */

import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const gitHooksDir = path.join(rootDir, ".git", "hooks");

if (!fs.existsSync(gitHooksDir)) {
  console.log("ℹ️ No .git/hooks directory found; skipping hook installation.");
  process.exit(0);
}

try {
  const preCommitPath = path.join(gitHooksDir, "pre-commit");
  fs.copyFileSync(path.join(rootDir, "scripts", "hooks", "pre-commit"), preCommitPath);
  fs.chmodSync(preCommitPath, 0o755);
  console.log("✅ Installed .git/hooks/pre-commit");

  const prePushPath = path.join(gitHooksDir, "pre-push");
  if (fs.existsSync(prePushPath) && fs.readFileSync(prePushPath, "utf8").includes("verify-pr-verdict")) {
    fs.rmSync(prePushPath);
    console.log("🧹 Removed legacy .git/hooks/pre-push (verdict gate)");
  }
} catch (err) {
  console.error("❌ Failed to install git hooks:", err.message);
  process.exit(1);
}
