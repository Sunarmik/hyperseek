---
id: release-report-v2-1-0
title: HyperSeek v2.1.0 Release Report
sidebar_label: Release Report (v2.1.0)
slug: /release-report-v2-1-0
---

# HyperSeek v2.1.0 Release Report

**Compatibility:** Node.js `>= 18.0.0` · Zero Runtime Dependencies

---

## Highlights

- **Opt-in CLI event log.** Set `HSEEK_TRACE` or `HSEEK_EVENT_LOG` to record CLI events locally.
- **Offline runtime.** The CLI and library use Node.js built-ins and do not require external runtime dependencies.
- **AI agent integration.** `hseek init` installs skills and configures supported agent instruction files in a target workspace.

---

## What's New

### Opt-in CLI Event Log (`src/event-log.mjs`)

Set `HSEEK_TRACE` to a file path whose parent directory already exists, and the CLI appends events as JSON lines:

```bash
HSEEK_TRACE=./hseek-events.jsonl hseek search "bm25f ranking"
```

Each record contains a timestamp, command, query or target, and hit count. When the file exceeds 256 KB, rotation keeps
the most recent 200 events. Logging is best-effort: it does not create directories or send data over the network, and a
rotation race can drop events. With neither `HSEEK_TRACE` nor `HSEEK_EVENT_LOG` set, no event log is written.

---

## Compatibility & Migration

- **Node.js floor**: `>= 18.0.0`.
- **Runtime dependencies**: Zero.
- **Event log**: Off unless `HSEEK_TRACE` or `HSEEK_EVENT_LOG` is set.

---

## Test Verification

Run the current suite and static checks from the repository:

```bash
npm test
npm run check:static
```

---

## Upgrade

```bash
git -C "$HOME/hyperseek" pull --ff-only
node "$HOME/hyperseek/bin/hyperseek.mjs" --version
```
