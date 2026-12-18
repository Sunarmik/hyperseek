/**
 * CLI Argument Parser - fast, defensive, schema-driven parser for flags and positionals.
 */
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function parseArgs(argv = [], schema = {}) {
  const flags = Object.create(null);
  const positionals = [];
  const tokens = Array.isArray(argv) ? argv : [];
  const spec = (schema && schema.flags) || {};
  const shortToLong = Object.create(null);

  for (const [name, def] of Object.entries(spec)) {
    if (FORBIDDEN_KEYS.has(name) || !def) continue;
    if (def.default !== undefined) flags[name] = def.default;
    else if (def.type === "boolean") flags[name] = false;
    if (def.short && !FORBIDDEN_KEYS.has(def.short)) shortToLong[def.short] = name;
  }

  let inPositionalsOnly = false;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (inPositionalsOnly) { positionals.push(token); continue; }
    if (token === "--") { inPositionalsOnly = true; continue; }

    let rawName = null;
    let inlineVal = null;
    let isNegated = false;

    if (token.startsWith("--") && token.length > 2) {
      const eq = token.indexOf("=");
      rawName = eq === -1 ? token.slice(2) : token.slice(2, eq);
      inlineVal = eq === -1 ? null : token.slice(eq + 1);
      if (rawName.startsWith("no-") && !spec[rawName] && spec[rawName.slice(3)]) {
        rawName = rawName.slice(3);
        isNegated = true;
      }
    } else if (token.startsWith("-") && token.length > 1 && !/^-?\d+$/.test(token)) {
      const eq = token.indexOf("=");
      const short = eq === -1 ? token.slice(1) : token.slice(1, eq);
      inlineVal = eq === -1 ? null : token.slice(eq + 1);
      rawName = shortToLong[short] || short;
    }

    if (rawName) {
      if (FORBIDDEN_KEYS.has(rawName)) continue;
      const def = spec[rawName];
      const type = def?.type ?? (inlineVal !== null ? "string" : "boolean");
      if (type === "boolean") {
        flags[rawName] = isNegated ? false : (inlineVal !== null ? inlineVal !== "false" && inlineVal !== "0" : true);
      } else if (type === "number") {
        const valStr = inlineVal ?? tokens[++i];
        const num = Number(valStr);
        flags[rawName] = Number.isFinite(num) ? num : (def?.default ?? 0);
      } else {
        flags[rawName] = (inlineVal ?? tokens[++i]) ?? "";
      }
      continue;
    }

    positionals.push(token);
  }
  return { flags, positionals };
}
