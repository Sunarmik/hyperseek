import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { appendEventLog, readEventLog, EVENT_LOG_MAX_ENTRIES, EVENT_LOG_MAX_BYTES } from "../src/event-log.mjs";

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "bin", "hyperseek.mjs");
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "hseek-eventlog-"));

test("appendEventLog writes an event when the parent directory exists", () => {
  const dir = tmp();
  try {
    const log = path.join(dir, "events.json");
    assert.equal(appendEventLog(log, { command: "search", query: "q", hitCount: 2 }), true);
    const events = readEventLog(log);
    assert.equal(events.length, 1);
    assert.equal(events[0].command, "search");
    assert.equal(events[0].type, "hseek");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("appendEventLog never creates missing directories", () => {
  const dir = tmp();
  try {
    const log = path.join(dir, "missing", "events.json");
    assert.equal(appendEventLog(log, { command: "search" }), false);
    assert.equal(fs.existsSync(path.join(dir, "missing")), false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("appendEventLog rotates an oversized log to the last EVENT_LOG_MAX_ENTRIES valid lines", () => {
  const dir = tmp();
  try {
    const log = path.join(dir, "events.json");
    const pad = "x".repeat(1000);
    const lines = [];
    for (let i = 0; i < Math.ceil(EVENT_LOG_MAX_BYTES / 1000) + 20; i++) lines.push(JSON.stringify({ command: "search", query: `q${i}`, pad }));
    fs.writeFileSync(log, lines.join("\n") + "\n");
    assert.equal(appendEventLog(log, { command: "search", query: "last" }), true);
    const events = readEventLog(log);
    assert.equal(events.length, EVENT_LOG_MAX_ENTRIES);
    assert.equal(events.at(-1).query, "last");
    for (const l of fs.readFileSync(log, "utf8").split("\n").filter(Boolean)) JSON.parse(l);
    assert.deepEqual(fs.readdirSync(dir), ["events.json"]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("appendEventLog loses no events across concurrent processes", () => {
  const dir = tmp();
  try {
    const log = path.join(dir, "events.json");
    const mod = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "event-log.mjs");
    const code = `import(process.argv[1]).then(m=>{for(let i=0;i<25;i++)m.appendEventLog(process.argv[2],{command:"search",query:process.argv[3]+"-"+i})})`;
    const procs = [];
    for (let p = 0; p < 8; p++) {
      procs.push(new Promise((resolve, reject) => {
        const c = spawn(process.execPath, ["-e", code, mod, log, `p${p}`], { stdio: "ignore" });
        c.on("exit", (n) => (n === 0 ? resolve() : reject(new Error("child failed"))));
      }));
    }
    return Promise.all(procs).then(() => {
      const events = readEventLog(log);
      assert.equal(events.length, 8 * 25);
      assert.equal(new Set(events.map((e) => e.query)).size, 8 * 25);
    }).finally(() => fs.rmSync(dir, { recursive: true, force: true }));
  } catch (e) { fs.rmSync(dir, { recursive: true, force: true }); throw e; }
});

test("readEventLog reads JSONL, legacy arrays, legacy+appended JSONL, and tolerates garbage", () => {
  const dir = tmp();
  try {
    const log = path.join(dir, "e.json");
    const ev = (q) => ({ command: "search", query: q });
    fs.writeFileSync(log, JSON.stringify([ev("a"), ev("b")], null, 2) + "\n");
    assert.equal(readEventLog(log).length, 2);
    fs.appendFileSync(log, "\n" + JSON.stringify(ev("c")) + "\n{broken\n" + JSON.stringify(ev("d")) + "\n");
    assert.deepEqual(readEventLog(log).map((e) => e.query), ["a", "b", "c", "d"]);
    fs.writeFileSync(log, "[]\n" + JSON.stringify(ev("x")) + "\n");
    assert.deepEqual(readEventLog(log).map((e) => e.query), ["x"]);
    assert.deepEqual(readEventLog(path.join(dir, "missing.json")), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("appendEventLog survives a torn previous line and bounds field sizes", () => {
  const dir = tmp();
  try {
    const log = path.join(dir, "e.json");
    fs.writeFileSync(log, '{"command":"search","query":"torn');
    appendEventLog(log, { command: "search", query: "y".repeat(5000), type: "z".repeat(5000) });
    const events = readEventLog(log);
    assert.equal(events.length, 1);
    assert.ok(events[0].query.length <= 256 && events[0].type.length <= 256);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("appendEventLog returns false (no throw) when the target is a directory", () => {
  const dir = tmp();
  try {
    assert.equal(appendEventLog(dir, { command: "search" }), false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("CLI writes nothing when HSEEK_TRACE and HSEEK_EVENT_LOG are unset", () => {
  const dir = tmp();
  try {
    fs.mkdirSync(path.join(dir, ".session", "feature"), { recursive: true });
    const env = { ...process.env };
    delete env.HSEEK_TRACE;
    delete env.HSEEK_EVENT_LOG;
    execFileSync(process.execPath, [BIN, "--version"], { cwd: dir, env, stdio: "ignore" });
    assert.equal(fs.existsSync(path.join(dir, ".session", "feature", "discovery.json")), false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("CLI writes trace events when HSEEK_TRACE is set", () => {
  const dir = tmp();
  try {
    const traceDir = path.join(dir, ".traces");
    fs.mkdirSync(traceDir, { recursive: true });
    const traceFile = path.join(traceDir, "trace.jsonl");
    const env = { ...process.env, HSEEK_TRACE: traceFile };
    delete env.HSEEK_EVENT_LOG;
    execFileSync(process.execPath, [BIN, "stats"], { cwd: dir, env, stdio: "ignore" });
    assert.equal(fs.existsSync(traceFile), true);
    const events = readEventLog(traceFile);
    assert.equal(events.length, 1);
    assert.equal(events[0].command, "stats");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("CLI writes trace events when HSEEK_EVENT_LOG is set (backward compatibility)", () => {
  const dir = tmp();
  try {
    const traceDir = path.join(dir, ".legacy");
    fs.mkdirSync(traceDir, { recursive: true });
    const traceFile = path.join(traceDir, "events.jsonl");
    const env = { ...process.env, HSEEK_EVENT_LOG: traceFile };
    delete env.HSEEK_TRACE;
    execFileSync(process.execPath, [BIN, "stats"], { cwd: dir, env, stdio: "ignore" });
    assert.equal(fs.existsSync(traceFile), true);
    const events = readEventLog(traceFile);
    assert.equal(events.length, 1);
    assert.equal(events[0].command, "stats");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// "bin/ and src/ import nothing outside the package" is enforced by scripts/ci/static.mjs (STATIC-06c).
