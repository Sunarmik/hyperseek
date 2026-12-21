export const fields = [
  "scope",
  "owner",
  "depends-on",
  "affects",
  "rule-id",
  "rule",
  "source",
  "heading",
  "implementation",
  "tests",
  "acceptance",
  "open",
];

export function entityPatch(flags) {
  const patch = {};
  const split = (s) =>
    s
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
  for (const [flag, key] of Object.entries({
    business: "business_terms",
    jargon: "team_jargon",
    anchors: "code_anchors",
    arch: "architectural_concepts",
  })) {
    if (flags[flag] !== undefined) patch[key] = split(flags[flag]);
  }
  for (const key of ["definition", "owner", "scope"]) {
    if (flags[key] !== undefined) patch[key] = flags[key];
  }
  for (const key of ["depends-on", "affects"]) {
    if (flags[key] !== undefined) (patch.relationships ??= {})[key.replace("-", "_")] = split(flags[key]);
  }
  const rule = {};
  for (const key of [
    "rule-id",
    "rule",
    "source",
    "heading",
    "implementation",
    "tests",
    "acceptance",
    "open",
  ]) {
    if (flags[key] === undefined) continue;
    const name = key === "rule" ? "description" : key === "rule-id" ? "id" : key;
    rule[name] = ["implementation", "tests"].includes(key)
      ? split(flags[key])
      : ["acceptance", "open"].includes(key)
        ? flags[key].split(";").filter(Boolean)
        : flags[key];
  }
  if (Object.keys(rule).length) {
    if (!rule.id) throw new Error("Supply --rule-id to edit a rule");
    patch.rule = rule;
  }
  return patch;
}
