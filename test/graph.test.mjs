import { test } from "node:test";
import assert from "node:assert/strict";
import { ReferenceGraph } from "../src/graph.mjs";

test("ReferenceGraph: bidirectional resolution between files", () => {
  const entries = [
    {
      file: "docs/spec.md",
      name: "Specification",
      _rawRefs: ["docs/arch.md"],
      references: [],
      referenced_by: [],
    },
    {
      file: "docs/arch.md",
      name: "Architecture",
      _rawRefs: ["spec.md"],
      references: [],
      referenced_by: [],
    },
  ];

  const graph = new ReferenceGraph();
  graph.resolve(entries);

  assert.deepEqual(entries[0].references, ["docs/arch.md"]);
  assert.deepEqual(entries[0].referenced_by, ["docs/arch.md"]);
  assert.deepEqual(entries[1].references, ["docs/spec.md"]);
  assert.deepEqual(entries[1].referenced_by, ["docs/spec.md"]);
});

test("ReferenceGraph: self-referential links and circular dependencies", () => {
  const entries = [
    {
      file: "services/a.ts",
      name: "Service A",
      _rawRefs: ["b.ts", "a.ts"],
      references: [],
      referenced_by: [],
    },
    {
      file: "services/b.ts",
      name: "Service B",
      _rawRefs: ["a.ts"],
      references: [],
      referenced_by: [],
    },
  ];

  const graph = new ReferenceGraph();
  graph.resolve(entries);

  // Self-referential link should resolve safely
  assert.ok(entries[0].references.includes("services/a.ts"));
  assert.ok(entries[0].references.includes("services/b.ts"));
  assert.ok(entries[1].references.includes("services/a.ts"));
});

test("ReferenceGraph: broken references to non-existent files are ignored", () => {
  const entries = [
    {
      file: "docs/guide.md",
      name: "Guide",
      _rawRefs: ["non-existent-file.md", "ghost/phantom.ts"],
      references: [],
      referenced_by: [],
    },
  ];

  const graph = new ReferenceGraph();
  graph.resolve(entries);

  assert.deepEqual(entries[0].references, [], "Missing target files should not pollute references");
  assert.deepEqual(entries[0].referenced_by, []);
});

test("ReferenceGraph: duplicate links in same file are deduplicated", () => {
  const entries = [
    {
      file: "docs/readme.md",
      name: "Readme",
      _rawRefs: ["docs/target.md", "target.md", "./target.md"],
      references: [],
      referenced_by: [],
    },
    {
      file: "docs/target.md",
      name: "Target",
      _rawRefs: [],
      references: [],
      referenced_by: [],
    },
  ];

  const graph = new ReferenceGraph();
  graph.resolve(entries);

  assert.deepEqual(entries[0].references, ["docs/target.md"], "References should be deduplicated to a single resolved target");
  assert.deepEqual(entries[1].referenced_by, ["docs/readme.md"]);
});
