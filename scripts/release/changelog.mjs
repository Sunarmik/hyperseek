#!/usr/bin/env node
/**
 * HyperSeek Release Tooling: Conventional Commit Changelog Generator.
 * Parses git commits between tags/refs and formats Keep-a-Changelog Markdown.
 *
 * Usage:
 *   node scripts/release/changelog.mjs [--since <ref>] [--to <ref>] [--version <semver>] [--stdout] [--check]
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CONVENTIONAL_RE = /^([a-z]+)(?:\(([^)]+)\))?!?: (.+)$/;

const TYPE_SECTION_MAP = Object.freeze(Object.assign(Object.create(null), {
  feat: "Added",
  fix: "Fixed",
  perf: "Performance",
  refactor: "Changed",
  docs: "Documentation",
  chore: "Maintenance",
  build: "Build & Packaging",
  ci: "CI & Tooling",
  test: "Tests",
}));

const SECTION_ORDER = Object.freeze([
  "Added",
  "Fixed",
  "Changed",
  "Performance",
  "Documentation",
  "Maintenance",
  "Build & Packaging",
  "CI & Tooling",
  "Tests",
  "Other",
]);

/**
 * Parses a single commit line into structured components.
 * @param {string} rawSubject
 * @param {string} [hash=""]
 * @param {string} [author=""]
 * @returns {{ type: string, scope: string|null, subject: string, raw: string, hash: string, author: string, section: string }}
 */
export function parseCommit(rawSubject, hash = "", author = "") {
  const line = (rawSubject || "").trim();
  const match = CONVENTIONAL_RE.exec(line);
  if (!match) {
    return {
      type: "other",
      scope: null,
      subject: line,
      raw: line,
      hash,
      author,
      section: "Other",
    };
  }
  const [, type, scope, subject] = match;
  const section = TYPE_SECTION_MAP[type] || "Other";
  return {
    type,
    scope: scope || null,
    subject,
    raw: line,
    hash,
    author,
    section,
  };
}

/**
 * Groups parsed commits into Keep-a-Changelog sections.
 * @param {Array<{ section: string, scope: string|null, subject: string, hash: string }>} commits
 * @returns {Record<string, Array<{ scope: string|null, subject: string, hash: string }>>}
 */
export function groupCommits(commits) {
  const groups = Object.create(null);
  for (const c of commits) {
    const sec = c.section || "Other";
    if (!groups[sec]) groups[sec] = [];
    groups[sec].push(c);
  }
  return groups;
}

/**
 * Renders a markdown section for a release.
 * @param {{ version?: string, date?: string, commits: Array<any>, unreleased?: boolean }} options
 * @returns {string}
 */
export function renderChangelogSection({ version = "Unreleased", date = "", commits = [], unreleased = false }) {
  const groups = groupCommits(commits);
  const title = unreleased ? "## [Unreleased]" : `## [${version}] - ${date || new Date().toISOString().slice(0, 10)}`;
  const lines = [title, ""];

  for (const sec of SECTION_ORDER) {
    const items = groups[sec];
    if (!items || items.length === 0) continue;
    lines.push(`### ${sec}`);
    for (const item of items) {
      const scopePrefix = item.scope ? `**${item.scope}**: ` : "";
      const hashSuffix = item.hash ? ` ([${item.hash.slice(0, 7)}])` : "";
      lines.push(`- ${scopePrefix}${item.subject}${hashSuffix}`);
    }
    lines.push("");
  }

  return lines.join("\n").trimEnd();
}

/**
 * Retrieves commits from git log between refs.
 * @param {string} rootDir
 * @param {string} since
 * @param {string} to
 * @returns {Array<{ type: string, scope: string|null, subject: string, hash: string, author: string, section: string }>}
 */
export function getCommits(rootDir, since, to = "HEAD") {
  const range = since ? `${since}..${to}` : to;
  try {
    const output = execFileSync(
      "git",
      ["log", range, "--pretty=format:%s%x1f%h%x1f%an", "--no-merges"],
      { cwd: rootDir, encoding: "utf8" }
    );
    if (!output.trim()) return [];
    return output
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const [subject, hash, author] = line.split("\x1f");
        return parseCommit(subject, hash, author);
      });
  } catch {
    return [];
  }
}

/**
 * Finds the latest release tag in the repository.
 * @param {string} rootDir
 * @returns {string|null}
 */
export function getLatestTag(rootDir) {
  try {
    const tag = execFileSync("git", ["describe", "--tags", "--abbrev=0"], {
      cwd: rootDir,
      encoding: "utf8",
    }).trim();
    return tag || null;
  } catch {
    return null;
  }
}

// CLI entrypoint
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  const args = process.argv.slice(2);
  let since = null;
  let to = "HEAD";
  let stdout = false;
  let check = false;
  let version = null;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--since" && args[i + 1]) since = args[++i];
    else if (args[i] === "--to" && args[i + 1]) to = args[++i];
    else if (args[i] === "--version" && args[i + 1]) version = args[++i];
    else if (args[i] === "--stdout") stdout = true;
    else if (args[i] === "--check") check = true;
  }

  if (!since) {
    since = getLatestTag(rootDir);
  }

  const pkgPath = path.join(rootDir, "package.json");
  if (!version && fs.existsSync(pkgPath)) {
    try {
      version = JSON.parse(fs.readFileSync(pkgPath, "utf8")).version;
    } catch {
      version = "Unreleased";
    }
  }

  const commits = getCommits(rootDir, since, to);
  const rendered = renderChangelogSection({
    version: version || "Unreleased",
    date: new Date().toISOString().slice(0, 10),
    commits,
    unreleased: false,
  });

  if (check) {
    const changelogPath = path.join(rootDir, "CHANGELOG.md");
    if (!fs.existsSync(changelogPath)) {
      console.error("❌ CHANGELOG.md missing");
      process.exit(1);
    }
    console.log(`✅ CHANGELOG check pass: ${commits.length} commits parsed since ${since || "initial"}`);
    process.exit(0);
  }

  console.log(rendered);
}
