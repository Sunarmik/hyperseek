/** Store module: atomic file persistence and safe JSON loading. */
import fs from "node:fs";
import path from "node:path";

const activeLocks = new Map();

/**
 * Atomically writes string content to filePath via temporary file + fsync + rename.
 * Guarantees readers never observe partially written content.
 *
 * @param {string} filePath - Target file path
 * @param {string} content - Text content to write
 * @param {object} [options] - Options (e.g. mode)
 * @returns {string} filePath
 */
export function writeAtomic(filePath, content, options = {}) {
  if (!filePath || typeof filePath !== "string") {
    throw new TypeError("filePath must be a non-empty string");
  }
  let resolved = path.resolve(filePath);
  try {
    const lstat = fs.lstatSync(resolved);
    if (lstat.isSymbolicLink()) {
      resolved = fs.realpathSync(resolved);
    }
  } catch {}

  const dir = path.dirname(resolved);
  fs.mkdirSync(dir, { recursive: true });

  let targetMode = null;
  try {
    const stat = fs.statSync(resolved);
    if (stat.isFile()) {
      targetMode = stat.mode & 0o777;
    }
  } catch {}

  const effectiveMode = options.mode !== undefined ? options.mode : (targetMode !== null ? targetMode : 0o666);
  const text = typeof content === "string" ? content : String(content);
  const tmpPath = path.join(
    dir,
    `.${path.basename(resolved)}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );

  try {
    const fd = fs.openSync(tmpPath, "w", effectiveMode);
    try {
      fs.fchmodSync(fd, effectiveMode);
      fs.writeSync(fd, text, 0, "utf8");
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmpPath, resolved);
    return resolved;
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    throw err;
  }
}

/**
 * Atomically writes a JSON payload via temporary file + fsync + rename.
 *
 * @param {string} filePath - Target file path
 * @param {*} data - JSON-serializable data or serialized string
 * @param {object} [options] - Options
 * @returns {string} filePath
 */
export function writeJsonAtomic(filePath, data, options = {}) {
  const serialized = (typeof data === "string" ? data : JSON.stringify(data, null, 2)) + "\n";
  return writeAtomic(filePath, serialized, options);
}

/**
 * Safely reads and parses a JSON file from disk with optional schema validation and size cap.
 *
 * @param {string} filePath - Target file path
 * @param {object} [options]
 * @param {boolean} [options.required=false] - Throw if file does not exist
 * @param {*} [options.default=null] - Default fallback value if file is missing
 * @param {boolean} [options.failSoft=false] - Return default on parse failure instead of throwing
 * @param {number} [options.maxBytes] - Maximum allowed byte length
 * @param {function} [options.schema] - Predicate validating the parsed data
 * @returns {*} Parsed JSON data
 */
export function readJson(filePath, options = {}) {
  if (!filePath || typeof filePath !== "string") {
    throw new TypeError("filePath must be a non-empty string");
  }
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    if (options.required) {
      throw new Error(`File not found: ${resolved}`);
    }
    return options.default !== undefined ? options.default : null;
  }

  const raw = fs.readFileSync(resolved, "utf8");
  if (options.maxBytes && Buffer.byteLength(raw, "utf8") > options.maxBytes) {
    throw new Error(`File ${resolved} exceeds ${options.maxBytes} bytes limit.`);
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    if (options.failSoft) {
      return options.default !== undefined ? options.default : null;
    }
    throw new Error(`Failed to parse JSON in ${resolved}: ${err.message}`);
  }

  if (typeof options.schema === "function") {
    const valid = options.schema(data);
    if (!valid) {
      throw new Error(`Schema validation failed for ${resolved}`);
    }
  }

  return data;
}

/**
 * In-process mutex executing fn under an exclusive lock for the resolved filePath.
 *
 * @param {string} filePath - File path to lock
 * @param {function} fn - Async or sync operation to run exclusively
 * @returns {Promise<*>} Result of fn()
 */
export async function withLock(filePath, fn) {
  if (!filePath || typeof filePath !== "string") {
    throw new TypeError("filePath must be a non-empty string");
  }
  if (typeof fn !== "function") {
    throw new TypeError("fn must be a function");
  }
  const key = path.resolve(filePath);
  const prev = activeLocks.get(key) || Promise.resolve();
  let release;
  const next = new Promise((resolve) => { release = resolve; });
  const chained = prev.then(() => next);
  activeLocks.set(key, chained);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (activeLocks.get(key) === chained) {
      activeLocks.delete(key);
    }
  }
}

/**
 * Internal helper reporting currently held lock entries (for test verification).
 * @returns {number}
 */
export function _getActiveLocksCount() {
  return activeLocks.size;
}
