/**
 * HyperSeek Release Tooling Tests: Changelog Generator.
 * Verifies conventional commit parsing, grouping, and Keep-a-Changelog Markdown rendering.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  parseCommit,
  groupCommits,
  renderChangelogSection,
} from "../scripts/release/changelog.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const SCRIPT = path.join(ROOT, "scripts", "release", "changelog.mjs");

test("Changelog: parseCommit parses conventional commit messages", () => {
  const feat = parseCommit("feat(engine): add BM25F phrase acceleration", "abc1234", "Dev");
  assert.equal(feat.type, "feat");
  assert.equal(feat.scope, "engine");
  assert.equal(feat.subject, "add BM25F phrase acceleration");
  assert.equal(feat.section, "Added");
  assert.equal(feat.hash, "abc1234");

  const fixNoScope = parseCommit("fix: handle corrupted JSON fail-soft", "def5678", "Dev");
  assert.equal(fixNoScope.type, "fix");
  assert.equal(fixNoScope.scope, null);
  assert.equal(fixNoScope.subject, "handle corrupted JSON fail-soft");
  assert.equal(fixNoScope.section, "Fixed");

  const perf = parseCommit("perf(tokenizer): optimize contiguous bigram loop", "1112223", "Dev");
  assert.equal(perf.type, "perf");
  assert.equal(perf.scope, "tokenizer");
  assert.equal(perf.section, "Performance");

  const docs = parseCommit("docs(readme): trim verbose CLI table", "3334445", "Dev");
  assert.equal(docs.type, "docs");
  assert.equal(docs.section, "Documentation");

  const chore = parseCommit("chore(deps): bump internal versions", "5556667", "Dev");
  assert.equal(chore.type, "chore");
  assert.equal(chore.section, "Maintenance");

  const nonConventional = parseCommit("misc changes without prefix", "7778889", "Dev");
  assert.equal(nonConventional.type, "other");
  assert.equal(nonConventional.scope, null);
  assert.equal(nonConventional.subject, "misc changes without prefix");
  assert.equal(nonConventional.section, "Other");
});

test("Changelog: groupCommits organizes commits by mapped section", () => {
  const commits = [
    parseCommit("feat(search): multi-word query support", "1111111"),
    parseCommit("fix(store): lock cleanup", "2222222"),
    parseCommit("feat(cli): add --explain-ontology flag", "3333333"),
  ];

  const groups = groupCommits(commits);
  assert.equal(groups["Added"].length, 2);
  assert.equal(groups["Fixed"].length, 1);
  assert.equal(groups["Added"][0].subject, "multi-word query support");
  assert.equal(groups["Added"][1].subject, "add --explain-ontology flag");
});

test("Changelog: renderChangelogSection outputs valid Keep-a-Changelog Markdown", () => {
  const commits = [
    parseCommit("feat(engine): add BM25F scoring", "aaa1111"),
    parseCommit("fix(parser): ignore BOM mark", "bbb2222"),
  ];

  const rendered = renderChangelogSection({
    version: "2.2.0",
    date: "2026-10-16",
    commits,
    unreleased: false,
  });

  assert.ok(rendered.includes("## [2.2.0] - 2026-10-16"));
  assert.ok(rendered.includes("### Added"));
  assert.ok(rendered.includes("- **engine**: add BM25F scoring ([aaa1111])"));
  assert.ok(rendered.includes("### Fixed"));
  assert.ok(rendered.includes("- **parser**: ignore BOM mark ([bbb2222])"));

  const unreleased = renderChangelogSection({
    commits,
    unreleased: true,
  });
  assert.ok(unreleased.includes("## [Unreleased]"));
});

test("Changelog CLI: runs with --check and --stdout without error", () => {
  const resCheck = spawnSync(process.execPath, [SCRIPT, "--check"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  assert.equal(resCheck.status, 0, `Changelog check failed: ${resCheck.stderr}`);
  assert.ok(resCheck.stdout.includes("CHANGELOG check pass"));

  const resStdout = spawnSync(process.execPath, [SCRIPT, "--stdout"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  assert.equal(resStdout.status, 0);
  assert.ok(resStdout.stdout.includes("## ["));
});
