/** Optional v1 domain fields. Keep rule summaries separate from review snapshots. */
import fs from "node:fs";
import path from "node:path";

const ID = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,79}$/;
export function id(value) {
  if (
    typeof value !== "string" ||
    !ID.test(value) ||
    ["constructor", "__proto__", "prototype"].includes(value)
  ) {
    throw new Error("Invalid domain or rule identifier");
  }
  return value;
}

export function text(value) {
  if (typeof value !== "string" || !value.trim() || /[\x00-\x1f\x7f-\x9f]/.test(value)) {
    throw new Error("Expected nonempty plain text");
  }
  return value.trim();
}

export function relativeFile(value) {
  const file = text(value);
  if (/[:\\]/.test(file) || file.split("/").some((p) => !p || p.startsWith("."))) {
    throw new Error("Expected a visible workspace-relative path");
  }
  return file;
}

// No following links through the optional hidden directory, even for writes.
export function localPath(root, relative) {
  let current = path.resolve(root);
  for (const part of relative.split("/")) {
    if (!part || part === "." || part === ".." || /[:\\]/.test(part)) throw new Error("Invalid local path");
    current = path.join(current, part);
    const stat = fs.lstatSync(current, { throwIfNoEntry: false });
    if (stat?.isSymbolicLink()) throw new Error("Domain paths must not traverse symlinks");
  }
  return current;
}

function list(values, validate) {
  if (!Array.isArray(values)) throw new Error("Expected an array");
  return [...new Set(values.map(validate))];
}

export function parseReference(value) {
  const parts = text(value).split("#");
  if (parts.length > 2) throw new Error("Expected symbol or file#symbol");
  const target = text(parts.pop());
  const file = parts.length ? relativeFile(parts[0]) : undefined;
  const match = /^([A-Za-z_$][A-Za-z0-9_$]*)(?:@([1-9][0-9]*))?$/.exec(target);
  if (!match) throw new Error("Expected symbol or file#symbol@line");
  const [, symbol, line] = match;
  if (!line) return { file, symbol };
  if (!file || !Number.isSafeInteger(Number(line)))
    throw new Error("A line needs a file and a valid line number");
  return { file, symbol, line: Number(line) };
}

function symbolRef(value) {
  const { file, symbol, line } = parseReference(value);
  return (file ? file + "#" : "") + symbol + (line ? "@" + line : "");
}

function rule(value) {
  const result = { id: id(value.id), description: text(value.description) };
  if (value.source !== undefined) result.source = relativeFile(value.source);
  if (value.heading !== undefined) {
    if (!result.source) throw new Error("A heading requires a source file");
    result.heading = text(value.heading);
  }
  for (const key of ["implementation", "tests", "acceptance", "open"]) {
    if (value[key] !== undefined)
      result[key] = list(value[key], ["acceptance", "open"].includes(key) ? text : symbolRef);
  }
  return result;
}

export function metadata(entity) {
  const data = {};
  for (const key of ["scope", "owner"]) {
    if (entity[key] !== undefined) data[key] = text(entity[key]);
  }
  if (entity.relationships !== undefined) {
    const rel = entity.relationships;
    if (!rel || typeof rel !== "object" || Array.isArray(rel)) throw new Error("Invalid relationships");
    data.relationships = {};
    for (const key of ["depends_on", "affects"]) {
      if (rel[key] !== undefined) data.relationships[key] = list(rel[key], id);
    }
  }
  if (entity.business_rules !== undefined) {
    const rules = list(entity.business_rules, rule);
    if (new Set(rules.map((r) => r.id)).size !== rules.length) throw new Error("Duplicate rule ID");
    data.business_rules = rules;
  }
  return data;
}

export function editMetadata(entity, patch) {
  const { rule: incomingRule, ...fields } = patch;
  const next = { ...entity, ...fields };
  if (patch.relationships) next.relationships = { ...entity.relationships, ...patch.relationships };
  if (incomingRule) {
    const rules = [...(entity.business_rules || [])];
    const i = rules.findIndex((r) => r.id === incomingRule.id);
    if (i < 0) rules.push(incomingRule);
    else rules[i] = { ...rules[i], ...incomingRule };
    next.business_rules = rules;
  }
  metadata(next);
  return next;
}
