import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveFile } from "../src/cli/resolve-file.mjs";

test("resolveFile: exact precedence, suffix matches, and parameter flexibility", () => {
  const entries = [{ file: "pkg/bar.js" }, { file: "bar.js" }, { file: "src/utils/token.ts" }];
  const root = "/workspace";
  assert.equal(resolveFile(root, "bar.js", entries).file, "bar.js");
  assert.equal(resolveFile(entries, "bar.js", root).file, "bar.js");
  assert.equal(resolveFile(root, "token.ts", entries).file, "src/utils/token.ts");
});

test("resolveFile: throws on ambiguity, outside workspace, or not found", () => {
  const entries = [{ file: "src/auth/login.ts" }, { file: "src/admin/login.ts" }, { file: "src/main.js" }];
  const root = "/workspace";
  assert.throws(
    () => resolveFile(root, "login.ts", entries),
    /Ambiguous target "login\.ts" matches multiple files: src\/auth\/login\.ts, src\/admin\/login\.ts/
  );
  assert.throws(() => resolveFile(root, "../secret.txt", entries), /Target is outside workspace root/);
  assert.throws(() => resolveFile(root, "missing.js", entries), /File not found in index: missing\.js/);
});
