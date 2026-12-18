/** Target file resolver with exact precedence, path boundaries, and ambiguity reporting. */
import fs from "node:fs";
import path from "node:path";

const BACKSLASH_RE = /\\/g;
const LEADING_DOT_SLASH_RE = /^\.\/+/;
const LEADING_SLASH_RE = /^\/+/;
const MULTI_SLASH_RE = /\/+/g;
const TRAILING_SLASH_RE = /\/+$/;

/** Normalizes an indexed file path: POSIX separators, no leading/trailing slashes. */
export function normalizeIndexedPath(filePath) {
  if (!filePath || typeof filePath !== "string") return "";
  return filePath
    .replace(BACKSLASH_RE, "/")
    .replace(LEADING_DOT_SLASH_RE, "")
    .replace(LEADING_SLASH_RE, "")
    .replace(MULTI_SLASH_RE, "/")
    .replace(TRAILING_SLASH_RE, "");
}

/** Validates target path against rootDir, rejecting traversal escapes (e.g. `../`). */
export function normalizeTargetPath(target, rootDir = process.cwd()) {
  if (!target || typeof target !== "string") return null;
  const raw = normalizeIndexedPath(target);
  if (!raw) return null;
  const abs = path.isAbsolute(target) ? path.resolve(target) : path.resolve(rootDir, target);
  const rel = path.relative(rootDir, abs);
  const isOutside =
    rel === ".." ||
    rel.startsWith(".." + path.sep) ||
    rel.startsWith("../") ||
    path.isAbsolute(rel);
  if (isOutside) {
    return { relativePath: "", rawTarget: raw, lowerRelative: "", lowerRaw: raw.toLowerCase(), isOutside: true };
  }
  const normRel = normalizeIndexedPath(rel);
  return { relativePath: normRel, rawTarget: raw, lowerRelative: normRel.toLowerCase(), lowerRaw: raw.toLowerCase(), isOutside: false };
}

/** Fast-path helper to avoid regex overhead on already-clean indexed paths. */
function getNormalizedIndexedPath(filePath) {
  if (!filePath || typeof filePath !== "string") return "";
  if (
    !filePath.includes("\\") &&
    !filePath.startsWith("./") &&
    !filePath.startsWith("/") &&
    !filePath.includes("//") &&
    !filePath.endsWith("/")
  ) {
    return filePath;
  }
  return normalizeIndexedPath(filePath);
}

/** Evaluates exact match across all entries with global precedence. Case-sensitive wins. */
export function findExactMatch(entries, targetInfo) {
  if (!Array.isArray(entries) || !targetInfo || targetInfo.isOutside) return null;
  const { relativePath, rawTarget, lowerRelative, lowerRaw } = targetInfo;
  let caseInsensitiveMatch = null;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry || typeof entry.file !== "string") continue;
    const normFile = getNormalizedIndexedPath(entry.file);
    if (normFile === relativePath || normFile === rawTarget) return entry;
    if (!caseInsensitiveMatch) {
      const lower = normFile.toLowerCase();
      if (lower === lowerRelative || lower === lowerRaw) caseInsensitiveMatch = entry;
    }
  }
  return caseInsensitiveMatch;
}

/** Evaluates path-boundary suffix matches: `bar.js` matches `foo/bar.js`, not `foobar.js`. */
export function findSuffixMatch(entries, targetInfo) {
  if (!Array.isArray(entries) || !targetInfo || targetInfo.isOutside) {
    return { match: null, candidates: [], ambiguous: false };
  }
  const slashSuffix = "/" + targetInfo.rawTarget;
  const lowerSlashSuffix = "/" + targetInfo.lowerRaw;
  const caseSens = [];
  const caseInsens = [];
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry || typeof entry.file !== "string") continue;
    const norm = getNormalizedIndexedPath(entry.file);
    if (norm.endsWith(slashSuffix)) caseSens.push(entry);
    else if (norm.toLowerCase().endsWith(lowerSlashSuffix)) caseInsens.push(entry);
  }
  const candidates = caseSens.length > 0 ? caseSens : caseInsens;
  if (candidates.length === 1) return { match: candidates[0], candidates, ambiguous: false };
  if (candidates.length > 1) return { match: null, candidates, ambiguous: true };
  return { match: null, candidates: [], ambiguous: false };
}

/** Resolves an indexed file entry with exact precedence, path boundaries, and ambiguity detection. */
export function resolveIndexedFile(entries, target, rootDir = process.cwd()) {
  if (!Array.isArray(entries)) return { match: null, error: "invalid_entries", candidates: [] };
  const targetInfo = normalizeTargetPath(target, rootDir);
  if (!targetInfo) return { match: null, error: "invalid_target", candidates: [] };
  if (targetInfo.isOutside) return { match: null, error: "outside_workspace", candidates: [] };

  const exact = findExactMatch(entries, targetInfo);
  if (exact) return { match: exact, error: null, candidates: [exact], file: exact.file };

  const suffix = findSuffixMatch(entries, targetInfo);
  if (suffix.ambiguous) return { match: null, error: "ambiguous", candidates: suffix.candidates };
  if (suffix.match) return { match: suffix.match, error: null, candidates: suffix.candidates, file: suffix.match.file };

  return { match: null, error: "not_found", candidates: [] };
}

/** Fast check whether a non-indexed target file physically exists on disk. */
function targetFileExistsOnDisk(target, rootDir) {
  if (!target || typeof target !== "string") return false;
  try {
    const absCwd = path.isAbsolute(target) ? path.resolve(target) : path.resolve(process.cwd(), target);
    if (fs.existsSync(absCwd) && fs.statSync(absCwd).isFile()) return true;
    const absRoot = path.isAbsolute(target) ? absCwd : path.resolve(rootDir, target);
    if (fs.existsSync(absRoot) && fs.statSync(absRoot).isFile()) return true;
  } catch {
    return false;
  }
  return false;
}

/**
 * Resolves a target file or formats and reports standardized error to CLI io.
 * Sets process.exitCode = 1 on failure. Returns matching entry or null.
 */
export function resolveTargetOrReport(entries, target, rootDir = process.cwd(), io = console) {
  const result = resolveIndexedFile(entries, target, rootDir);
  if (result.match) return result.match;

  if (result.error === "outside_workspace") {
    io.error(`❌ Target is outside workspace root: ${target}`);
  } else if (result.error === "ambiguous") {
    io.error(
      `❌ Ambiguous target "${target}" matches multiple files:\n` +
      result.candidates.map((c) => `     • ${c.file}`).join("\n") +
      `\nPlease specify a more specific path.`
    );
  } else if (targetFileExistsOnDisk(target, rootDir)) {
    io.error(`❌ ${target} is not in the index. The file exists on disk — run \`hseek index\` to rebuild the index.`);
  } else {
    io.error(`❌ File not found in index: ${target}`);
  }
  process.exitCode = 1;
  return null;
}

/**
 * Resolves a target file with exact match first, then a unique path-segment suffix.
 * Throws an Error on ambiguity (listing candidate paths) or when not found.
 *
 * @param {string|Array<object>} rootOrEntries - Root directory path or entries array
 * @param {string} query - Target file query
 * @param {Array<object>|string} [entriesOrRoot] - Optional entries array or rootDir
 * @returns {object} The matched entry
 */
export function resolveFile(rootOrEntries, query, entriesOrRoot = null) {
  let rootDir = process.cwd();
  let fileEntries = [];

  if (Array.isArray(rootOrEntries)) {
    fileEntries = rootOrEntries;
    if (typeof entriesOrRoot === "string") rootDir = entriesOrRoot;
  } else if (typeof rootOrEntries === "string") {
    rootDir = rootOrEntries;
    if (Array.isArray(entriesOrRoot)) fileEntries = entriesOrRoot;
  }

  const result = resolveIndexedFile(fileEntries, query, rootDir);
  if (result.match) return result.match;

  if (result.error === "ambiguous") {
    const candidateList = result.candidates.map((c) => c.file).join(", ");
    throw new Error(`Ambiguous target "${query}" matches multiple files: ${candidateList}`);
  }

  if (result.error === "outside_workspace") {
    throw new Error(`Target is outside workspace root: ${query}`);
  }

  throw new Error(`File not found in index: ${query}`);
}
