/**
 * HyperSeek Test Data & Fixture Helpers
 * Provides deterministic, isolated test workspaces and fixture datasets
 * covering happy paths, edge cases, adversarial inputs, and false-positive traps.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import assert from "node:assert/strict";

import { HyperSeekEngine } from "../src/engine.mjs";

/** Bench mode (`npm run bench`, sets HSEEK_PERF=1): wall-clock budgets are enforced. */
export const PERF_MODE = process.env.HSEEK_PERF === "1";

/**
 * Wall-clock budget assertion. Enforced only in bench mode; in the default suite a miss is printed,
 * never failed, because absolute timings depend on the machine and CI runner load.
 * Correctness assertions must use assert directly, never this.
 */
export function assertPerf(withinBudget, message) {
  if (PERF_MODE) assert.ok(withinBudget, message);
  else if (!withinBudget) console.log(`# perf budget missed (not enforced outside bench mode): ${message}`);
}

/**
 * Builds an in-memory index of `rootDir` without reading or writing `<rootDir>/hyperseek.json`.
 * hyperseek.json is a generated, untracked artifact; tests must never depend on a local copy.
 * @param {string} rootDir
 * @param {string} [indexPath] cache path; defaults to a path that never exists (cold build)
 */
export function buildEngineInMemory(rootDir, indexPath = path.join(os.tmpdir(), `hseek-no-cache-${process.pid}.json`)) {
  const engine = new HyperSeekEngine({ rootDir });
  engine.buildIndex({}, { indexPath });
  return engine;
}

/**
 * Creates an isolated temp directory with automated cleanup
 */
export function createTempWorkspace(prefix = "hseek-test-") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const cleanup = () => {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup failures on exit
    }
  };
  return { dir, cleanup };
}

/**
 * Writes a file with automatic parent directory creation
 */
export function writeFixtureFile(rootDir, relPath, content) {
  const fullPath = path.join(rootDir, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, "utf8");
  return fullPath;
}

/**
 * Populates a realistic multi-topology test workspace
 */
export function setupFullTestWorkspace(rootDir) {
  // 1. Happy Path: Auth Service (Standard Code & Docs)
  writeFixtureFile(rootDir, "services/auth/jwt.ts", `/**
 * JsonWebToken validation and rotation service.
 * Handles HMAC SHA256 signature verification and expiration checking.
 */
export function verifyJwtToken(token: string): boolean {
  return token.length > 0;
}
`);

  writeFixtureFile(rootDir, "docs/architecture/auth-flow.md", `---
title: "Authentication & Token Architecture"
category: architecture
tags: [auth, security, jwt]
related:
  - services/auth/jwt.ts
---
# Authentication Architecture

> Executive specification of session handling and token rotation.

Our system uses dual-token architecture: short-lived access tokens and rotated refresh tokens.
Refer to [[services/auth/jwt.ts]] for implementation details and [[docs/architecture/session-store.md]] for storage.
`);

  writeFixtureFile(rootDir, "docs/architecture/session-store.md", `---
title: "Session Storage Specification"
category: architecture
---
# Session Store

> Redis-backed distributed session store with lease renewal.

Stores active sessions and tracks revoked refresh tokens.
`);

  // 2. False-Positive Trap: Common vs Distinctive Words
  writeFixtureFile(rootDir, "services/auth/noisy-session.ts", `/**
 * Noisy session logger.
 */
export const sessionLogs = "${"session token user ".repeat(30)}";
`);

  writeFixtureFile(rootDir, "services/auth/token-revocation.ts", `/**
 * Token revocation blacklist.
 * Implements instant cryptographic revocation for compromised credentials.
 */
export function revokeToken(tokenId: string) {
  return true;
}
`);

  // 3. Substring Collision Trap: "log" vs "dialog" vs "catalog" vs "logical"
  writeFixtureFile(rootDir, "ui/components/dialog.tsx", `/**
 * Modal dialog component for user confirmations.
 */
export function ConfirmDialog() {
  return <div className="dialog-catalog logical">Dialog Content</div>;
}
`);

  writeFixtureFile(rootDir, "utils/logger.ts", `/**
 * Structured application log writer.
 * Emits JSON log events to stdout with trace identifiers.
 */
export function writeLog(msg: string) {
  console.log(msg);
}
`);

  // 4. Edge Cases: Malformed, Empty, and Extreme Files
  writeFixtureFile(rootDir, "empty/zero-byte.md", "");

  writeFixtureFile(rootDir, "edge/unclosed-frontmatter.md", `---
title: Broken Frontmatter Without Closing Hyphens
category: broken

# Headings Without Proper Frontmatter Ending
`);

  writeFixtureFile(rootDir, "edge/bom-encoded.md", `\uFEFF---
title: "BOM Encoded Document"
category: encoding
---
# UTF-8 with BOM
This file starts with a zero-width byte order mark.
`);

  writeFixtureFile(rootDir, "edge/corrupt-config.json", `{\n  "title": "Broken JSON",\n  "incomplete": `);

  writeFixtureFile(rootDir, "schemas/user.schema.json", JSON.stringify({
    $id: "https://example.com/user.schema.json",
    title: "User Profile Schema",
    description: "Defines the JSON schema for authenticated user profiles",
    version: "2.1.0",
    properties: {
      id: { type: "string" },
      email: { type: "string" }
    }
  }, null, 2));

  writeFixtureFile(rootDir, "docs/i18n/cafe-resume.md", `---
title: "Café Employee Résumé & Über Specification"
category: i18n
---
# Internationalization Features
Supports café orders and résumé uploads with naïve algorithms and façade patterns.
`);

  writeFixtureFile(rootDir, "graph/node-a.md", `# Node A\nSee [[node-b.md]] for details.`);
  writeFixtureFile(rootDir, "graph/node-b.md", `# Node B\nSee [[node-a.md]] and [[node-b.md]] (self-reference).`);
}
