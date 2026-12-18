/**
 * Unit tests for store.mjs: atomic persistence, crash simulation, read validation, and in-process locking.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { writeAtomic, writeJsonAtomic, readJson, withLock, _getActiveLocksCount } from "../src/store.mjs";
import { createTempWorkspace } from "./test-helpers.mjs";

test("Store: writeJsonAtomic creates valid formatted JSON file atomically", () => {
  const { dir, cleanup } = createTempWorkspace();
  try {
    const target = path.join(dir, "data.json");
    const payload = { hello: "world", count: 42, active: true };

    const res = writeJsonAtomic(target, payload);
    assert.equal(res, path.resolve(target));
    assert.ok(fs.existsSync(target));

    const parsed = JSON.parse(fs.readFileSync(target, "utf8"));
    assert.deepEqual(parsed, payload);
  } finally {
    cleanup();
  }
});

test("Store: writeAtomic creates parent directory recursively if missing", () => {
  const { dir, cleanup } = createTempWorkspace();
  try {
    const target = path.join(dir, "nested", "sub", "file.txt");

    writeAtomic(target, "hello nested");
    assert.equal(fs.readFileSync(target, "utf8"), "hello nested");
  } finally {
    cleanup();
  }
});

test("Store crash simulation: write failure leaves original file intact and removes temp file", () => {
  const { dir, cleanup } = createTempWorkspace();
  const target = path.join(dir, "critical.json");
  const originalData = { status: "original", version: 1 };
  writeJsonAtomic(target, originalData);

  const origRename = fs.renameSync;
  try {
    fs.renameSync = () => {
      throw new Error("Simulated I/O crash during atomic rename");
    };

    assert.throws(
      () => writeJsonAtomic(target, { status: "corrupted", version: 2 }),
      /Simulated I\/O crash during atomic rename/,
    );

    // Original file must stay 100% intact
    const current = JSON.parse(fs.readFileSync(target, "utf8"));
    assert.deepEqual(current, originalData);

    // No leftover temporary files in the directory
    const files = fs.readdirSync(dir);
    const tmpFiles = files.filter((f) => f.includes(".tmp-"));
    assert.equal(tmpFiles.length, 0);
  } finally {
    fs.renameSync = origRename;
    cleanup();
  }
});

test("Store: readJson returns default or throws if file is missing", () => {
  const { dir, cleanup } = createTempWorkspace();
  try {
    const missing = path.join(dir, "missing.json");

    assert.equal(readJson(missing), null);
    assert.deepEqual(readJson(missing, { default: [] }), []);
    assert.throws(
      () => readJson(missing, { required: true }),
      /File not found/,
    );
  } finally {
    cleanup();
  }
});

test("Store: readJson validates schema and respects maxBytes cap", () => {
  const { dir, cleanup } = createTempWorkspace();
  try {
    const target = path.join(dir, "schema-test.json");
    writeJsonAtomic(target, { version: 2, name: "hyperseek" });

    // Schema predicate passes
    const valid = readJson(target, { schema: (obj) => obj.version === 2 });
    assert.equal(valid.version, 2);

    // Schema predicate fails
    assert.throws(
      () => readJson(target, { schema: (obj) => obj.version === 1 }),
      /Schema validation failed/,
    );

    // maxBytes cap exceeded
    assert.throws(
      () => readJson(target, { maxBytes: 5 }),
      /exceeds 5 bytes limit/,
    );
  } finally {
    cleanup();
  }
});

test("Store: readJson handles invalid JSON gracefully with failSoft or error", () => {
  const { dir, cleanup } = createTempWorkspace();
  try {
    const malformed = path.join(dir, "broken.json");
    fs.writeFileSync(malformed, "{ not valid json", "utf8");

    assert.throws(
      () => readJson(malformed),
      /Failed to parse JSON/,
    );

    const soft = readJson(malformed, { failSoft: true, default: { fallback: true } });
    assert.deepEqual(soft, { fallback: true });
  } finally {
    cleanup();
  }
});

test("Store: withLock serializes concurrent operations for the same file", async () => {
  const { dir, cleanup } = createTempWorkspace();
  try {
    const target = path.join(dir, "counter.json");
    writeJsonAtomic(target, { count: 0 });

    const executions = [];

    const task = async (id, delayMs) => {
      return withLock(target, async () => {
        executions.push(`start-${id}`);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        const data = readJson(target);
        data.count += 1;
        writeJsonAtomic(target, data);
        executions.push(`end-${id}`);
        return data.count;
      });
    };

    const results = await Promise.all([
      task(1, 15),
      task(2, 5),
      task(3, 10),
    ]);

    assert.deepEqual(results, [1, 2, 3]);
    assert.deepEqual(executions, [
      "start-1", "end-1",
      "start-2", "end-2",
      "start-3", "end-3",
    ]);

    const final = readJson(target);
    assert.equal(final.count, 3);
  } finally {
    cleanup();
  }
});

test("Store: defensive type checks throw TypeError on invalid inputs", async () => {
  assert.throws(() => writeAtomic(null, "text"), TypeError);
  assert.throws(() => writeAtomic("", "text"), TypeError);
  assert.throws(() => writeJsonAtomic(undefined, {}), TypeError);
  assert.throws(() => readJson(123), TypeError);
  await assert.rejects(() => withLock(null, () => {}), TypeError);
  await assert.rejects(() => withLock("path", null), TypeError);
});

test("Store: atomic replacement preserves existing restricted file mode", () => {
  const { dir, cleanup } = createTempWorkspace();
  try {
    const target = path.join(dir, "restricted.json");
    fs.writeFileSync(target, JSON.stringify({ initial: true }), { mode: 0o600 });
    fs.chmodSync(target, 0o600);
    assert.equal(fs.statSync(target).mode & 0o777, 0o600);

    writeJsonAtomic(target, { updated: true, secure: true });

    const currentMode = fs.statSync(target).mode & 0o777;
    assert.equal(currentMode, 0o600, `Expected 0o600 mode to be preserved, got 0o${currentMode.toString(8)}`);
    const content = JSON.parse(fs.readFileSync(target, "utf8"));
    assert.deepEqual(content, { updated: true, secure: true });
  } finally {
    cleanup();
  }
});

test("Store: atomic replacement follows symlinks and preserves link pointer", () => {
  const { dir, cleanup } = createTempWorkspace();
  try {
    const realTarget = path.join(dir, "real.json");
    const linkPath = path.join(dir, "link.json");
    writeJsonAtomic(realTarget, { version: 1, name: "real" });
    fs.symlinkSync(realTarget, linkPath);

    assert.ok(fs.lstatSync(linkPath).isSymbolicLink(), "linkPath must be a symlink initially");

    writeJsonAtomic(linkPath, { version: 2, name: "updated-via-link" });

    // The symlink must remain a symbolic link (not replaced with regular file)
    assert.ok(fs.lstatSync(linkPath).isSymbolicLink(), "linkPath must remain a symlink");
    // The real target file must have been updated
    const realContent = JSON.parse(fs.readFileSync(realTarget, "utf8"));
    assert.deepEqual(realContent, { version: 2, name: "updated-via-link" });
  } finally {
    cleanup();
  }
});

test("Store: withLock cleans up settled entries from activeLocks map", async () => {
  const { dir, cleanup } = createTempWorkspace();
  try {
    const target = path.join(dir, "locked.json");
    writeJsonAtomic(target, { ready: true });

    const beforeCount = _getActiveLocksCount();
    const res = await withLock(target, async () => {
      assert.ok(_getActiveLocksCount() >= 1, "lock entry must be present while running");
      return "done";
    });
    assert.equal(res, "done");
    assert.equal(_getActiveLocksCount(), beforeCount, "lock map must clean up settled entries");
  } finally {
    cleanup();
  }
});

