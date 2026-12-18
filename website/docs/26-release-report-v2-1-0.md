---
id: release-report-v2-1-0
title: HyperSeek v2.1.0 Release Report
sidebar_label: Release Report (v2.1.0)
slug: /release-report-v2-1-0
---

# HyperSeek v2.1.0 Release Report

**Release Date:** 2026-10-05
**Release Tag:** `v2.1.0`
**Compatibility:** Node.js `>= 18.0.0` · Zero Runtime Dependencies
**Test Suite:** 272 tests · 0 failures · ~7s

---

## Highlights

- **Search is unchanged.** Ranking, tokenization, the index format, and every existing CLI command behave exactly as in v2.0.0.
- **Opt-in CLI event log (`HSEEK_EVENT_LOG`).** Off by default; when set, `search`, `refs`, and `symbols` append a small event record to a file you choose.
- **Cleaner package boundary.** `bin/hyperseek.mjs` no longer imports contributor tooling from `scripts/`; the log writer now lives in `src/event-log.mjs`.
- **Hardened agentic SDLC gates (1-5).** Each gate now checks real evidence instead of trusting claims, with negative regression tests.
- **Claude Code wiring.** Agent personas, skills, and a PreToolUse guard are connected to the same gates CI enforces.

---

## What's New

### Opt-in CLI Event Log (`src/event-log.mjs`)

Set `HSEEK_EVENT_LOG` to a file path whose parent directory already exists, and the CLI records one JSON event per `search`, `refs`, or `symbols` run:

```bash
HSEEK_EVENT_LOG=.session/feature/discovery.json hseek search "bm25f ranking"
```

Each record holds a timestamp, command, query or target file, and hit count. The log is a 200-entry circular buffer written with an atomic rename. It never creates directories, never throws, and never touches the network. With the variable unset, nothing is written.

`runCli()` now returns the event object and `bin/hyperseek.mjs` decides whether to log it. This replaces the earlier `bin/` → `scripts/` import, so the distributable bundle no longer depends on contributor-only files.

### Agentic SDLC Hardening and Claude Code Integration

These changes affect contributors, not `hseek` users:

- **Gate 1 (RFC):** requires an exact `Ship` or `Ship with constraints` verdict, an allowed reviewer, and exact `Target Modules`.
- **Gate 2 (Standards):** blocks on real analyzer findings; code smells are warnings.
- **Gate 3 (Security):** bundle confinement resolves import specifiers rather than pattern-matching them.
- **Gate 4 (Tests):** test files run serially so timing benchmarks are stable.
- **Gate 5 (Session):** enforces session freshness; `session init` archives stale state.
- **CI and hooks:** GitLab CI diff gates against a fixed base, a pre-commit hook (`npm run prepare:hooks`), and commit-pinned PR verdict verification (`npm run check:pr`).
- **Claude Code:** `.claude/agents/` generated from `.agents/agents/` (`npm run sync:agents`), `.claude/skills` linked to `.agents/skills/`, and a PreToolUse guard in `.claude/settings.json` that blocks `src/` edits without an approved RFC or outside `owned_paths`.

---

## Changes

### Changed

- **Test runner:** `npm test` now runs `scripts/run-tests.mjs`, one runner covering the main suite and the skill tests. Environment-dependent tests were fixed.
- **Test suite:** grew from 133 to 272 tests, including negative regression tests for gates 1-3, PR-verdict immutability and concurrent event-log appends.

### Fixed

- PR verdicts must be recorded directly on top of the reviewed commit and are immutable afterwards.
- `.session/feature/` runtime state is untracked; Gate 5 is labelled SKIPPED in CI range mode when it is absent.
- Event-log appends and rotation are race-safe under concurrent processes.
- Governance code moved out of `src/`: `recordDiscoveryEvent` now lives in `scripts/session/discovery.mjs`.
- Git porcelain parsing keeps leading whitespace so working-tree paths are exact; analyzer inputs are normalized to repo-relative paths.
- GitLab merge request creation works in `create-pr.mjs`.
- The security audit checks only the root `package.json`, so the docs site `website/package.json` is no longer flagged.

---

## Compatibility & Migration

- **Index format**: Unchanged. Existing `hyperseek.json` files from v2.0.0 load without re-indexing.
- **Breaking changes**: None. Public APIs and CLI commands are unchanged; the event log is inactive unless `HSEEK_EVENT_LOG` is set.
- **Node.js floor**: `>= 18.0.0` — unchanged.
- **Runtime dependencies**: Zero — unchanged.

---

## Test Verification

```
npm test output (trimmed):

ℹ tests   272
ℹ pass    272
ℹ fail    0
ℹ duration_ms  ~7160
```

All 272 tests pass. Zero failures. Zero skipped.

---

## Upgrade

```bash
# Clone or pull the latest main branch
git pull origin main

# Install from source
npm install
```

Verify:
```bash
hseek --version   # → 2.1.0
```
