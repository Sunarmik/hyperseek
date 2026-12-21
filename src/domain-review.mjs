/** The domain file stays v1. Version 2 review records bind names to evidence. */
import { createHash } from "node:crypto";
import { matchesExpansion } from "./ontology.mjs";

export const REVIEW_VERSION = 2;
export const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

// Sort object keys recursively. Preserve sequence order except for vocabulary,
// which is a set. The input is normalized JSON from the v1 domain schema.
function hash(value) {
  return digest(
    JSON.stringify(value, (_, item) =>
      item && typeof item === "object" && !Array.isArray(item)
        ? Object.fromEntries(
            Object.keys(item)
              .sort()
              .map((key) => [key, item[key]]),
          )
        : item,
    ),
  );
}

export function meaningDigest(key, entity, acronyms) {
  const terms = [...entity.business_terms].sort();
  const aliases = Object.fromEntries(
    Object.entries(acronyms).filter(([, expansion]) =>
      terms.some((term) => matchesExpansion(term.toLowerCase(), expansion)),
    ),
  );
  return hash({
    key,
    scope: entity.scope,
    definition: entity.definition,
    terms,
    aliases,
    jargon: [...entity.team_jargon].sort(),
    anchors: [...entity.code_anchors].sort(),
  });
}

export const components = ["meaning", "rule", "policy", "implementation", "test"];

const roles = ["policy", "implementation", "test"];

export function fingerprint(meaning, rule, evidence) {
  const { source, heading, implementation, tests, ...content } = rule;
  const parts = { meaning, rule: hash(content) };
  // Each resolved reference includes both its requested selector and its hits.
  for (const role of roles) {
    parts[role] = hash(evidence.filter((ref) => ref.role === role));
  }
  return { parts, digest: hash([REVIEW_VERSION, parts]) };
}

export function compareReview(review, saved, current) {
  if (!saved) return [];
  // Old snapshots did not bind the terminology. Never silently upgrade trust.
  if (review.version !== REVIEW_VERSION) return ["legacy"];
  return components.filter((key) => current.parts[key] !== saved.parts[key]);
}

export function validFingerprint(record) {
  return (
    components.every((key) => /^[a-f0-9]{64}$/.test(record.parts?.[key])) &&
    Array.isArray(record.evidence) &&
    record.evidence.every(
      (ref) => roles.includes(ref?.role) && ref.state === "found" && ref.hits?.length === 1,
    ) &&
    roles.every((role) => hash(record.evidence.filter((ref) => ref.role === role)) === record.parts[role]) &&
    hash([REVIEW_VERSION, record.parts]) === record.digest
  );
}
