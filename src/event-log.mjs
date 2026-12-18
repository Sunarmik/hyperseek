/**
 * HyperSeek optional local event log.
 *
 * Opt-in only: the CLI calls appendEventLog() when the HSEEK_TRACE (or legacy
 * HSEEK_EVENT_LOG) environment variable names a file whose parent directory ALREADY exists.
 * It never creates directories, never throws, and never touches the network.
 *
 * Format: JSONL, one event per line. Appends use fs.appendFileSync (O_APPEND, one small write per
 * record) so concurrent writers on a local filesystem do not lose each other's events. Each record is
 * written with a leading newline so a torn previous line cannot merge with it. When the file exceeds
 * EVENT_LOG_MAX_BYTES it is rotated (tmp + rename) down to the last EVENT_LOG_MAX_ENTRIES events;
 * a race during rotation can drop events but never leaves an invalid line.
 * readEventLog() also reads the legacy JSON-array format.
 *
 * External tooling and agents point HSEEK_TRACE at a trace JSONL file to collect telemetry.
 * No code in src/ or bin/ hard-codes that path.
 */

import fs from "node:fs";
import path from "node:path";
import { writeAtomic } from "./store.mjs";

export const EVENT_LOG_MAX_ENTRIES = 200;
export const EVENT_LOG_MAX_BYTES = 256 * 1024;
const FIELD_MAX = 256;

const clip = (v, fallback) => (typeof v === "string" && v ? v.slice(0, FIELD_MAX) : fallback);

/**
 * Parses an event log (JSONL, legacy pretty/compact JSON array, or legacy array followed by JSONL).
 * @param {string} text
 * @returns {object[]}
 */
function parseEvents(text) {
  const events = [];
  const pushAll = (v) => {
    if (Array.isArray(v)) v.forEach(pushAll);
    else if (v && typeof v === "object") events.push(v);
  };
  let rest = text;
  if (rest.trimStart().startsWith("[")) {
    // Legacy pretty-printed array ends with a line that is exactly "]".
    const end = rest.search(/\n\]/);
    if (end !== -1) {
      try {
        pushAll(JSON.parse(rest.slice(0, end + 2)));
        rest = rest.slice(end + 2);
      } catch { /* fall through to line parsing */ }
    }
  }
  for (const line of rest.split("\n")) {
    const t = line.trim();
    if (!t) continue;
    try { pushAll(JSON.parse(t)); } catch { /* skip malformed line */ }
  }
  return events;
}

/**
 * Reads all events from an event log. Never throws.
 * @param {string} logPath
 * @returns {object[]} events, or [] when the file is missing or unreadable
 */
export function readEventLog(logPath) {
  try {
    return parseEvents(fs.readFileSync(path.resolve(logPath), "utf8"));
  } catch {
    return [];
  }
}

function rotate(fullPath) {
  try {
    const kept = readEventLog(fullPath).slice(-EVENT_LOG_MAX_ENTRIES);
    writeAtomic(fullPath, kept.map((e) => JSON.stringify(e)).join("\n") + "\n");
  } catch {
    /* best effort */
  }
}

/**
 * Appends one CLI event as a JSON line.
 * @param {string} logPath absolute or relative path
 * @param {{command: string, query?: string, target?: string, hitCount?: number, type?: string}} event
 * @returns {boolean} true when the event was written
 */
export function appendEventLog(logPath, event) {
  try {
    if (typeof logPath !== "string" || !logPath.trim() || !event || !event.command) return false;
    const fullPath = path.resolve(logPath);
    if (!fs.existsSync(path.dirname(fullPath))) return false;

    const record = {
      timestamp: new Date().toISOString(),
      command: clip(String(event.command), ""),
      query: clip(event.query, ""),
      target: clip(event.target, ""),
      hitCount: typeof event.hitCount === "number" ? event.hitCount : 0,
      type: clip(event.type, "hseek"),
    };
    fs.appendFileSync(fullPath, "\n" + JSON.stringify(record) + "\n", "utf8");
    try {
      if (fs.statSync(fullPath).size > EVENT_LOG_MAX_BYTES) rotate(fullPath);
    } catch { /* rotation is best effort */ }
    return true;
  } catch {
    return false;
  }
}
