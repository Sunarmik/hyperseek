# HyperSeek Knowledge Management Implementation Plan

This is the original proposal. The implemented commands live under `hseek domain`. The current contract and example are in the [README](../../../README.md#use-business-rules-in-a-story-or-code-review). The [evaluation](../../../scripts/relevance/AGENT-PILOT.md) covers eight questions, without independent human review. The checklist below records proposed work, including experiments that have not run.

**Goal:** Let a BA, PO, engineer or AI agent look up a business rule, see what supports it, and identify what remains unknown after code or policy changes.

**Architecture:** Keep terms in the existing domain file. Add optional, version-controlled evidence records that refer to stable entity IDs. Resolve them locally on demand through a read-only command. Keep normal search, index format and ranking independent.

**Tech Stack:** Node.js 18+, ES modules, JSON, Markdown, Git review and node:test. No database, hosted service or model required.

---

## First release decision

Pilot one end-to-end question. **What happens to a disputed merchant payment, and what evidence shows when the hold ends?** A useful answer separates four things.

| Audience | What they get | What they can do next |
|---|---|---|
| BA | Approved wording, definition and source paragraph | Spot a missing condition or conflicting requirement |
| PO | Which decisions have supporting evidence, which remain open, who owns them | Decide whether a story needs clarification |
| Engineer | Exact implementation, relevant test and source revision | Read the paths that implement the rule |
| QA | Acceptance criterion, linked assertions and gaps | Add a missing scenario |
| AI agent | The same information as bounded, versioned JSON | Inspect primary sources before claiming behaviour |

Use a synthetic payment fixture. The rule says to withhold the disputed amount. The function returns zero for a disputed payment and the test covers a fully disputed amount. There is no release operation or partial-dispute example. The expected answer explicitly says **release timing and partial disputes are unverified**. A policy describes intent. A symbol proves a location exists. A test file proves neither execution nor deployment.

### Proposed experience

All commands below are proposals for future implementation. A BA or PO can read the resulting Markdown in the existing repository viewer without installing the CLI.

```sh
hseek knowledge show "hold a payment" --scope settlements
hseek knowledge show "hold a payment" --scope settlements --json
hseek knowledge refs src/settlement.ts --symbol reserveFunds
hseek knowledge check --json
```

Example output from the planned fixture:

```text
Payment hold · Settlements · Owner: Payments
Rule       Withhold the disputed amount from the merchant payout.
Policy     docs/rules.md → Settlement Rules
Code       src/settlement.ts → reserveFunds
Test       tests/settlement.test.ts → verifyReserve (execution unknown)
Open       What releases the hold? How are partial disputes treated?
```

Opening the record from either the story or the function must produce the same record ID. If the phrase also means an authorization hold, list both meanings with scope and owner. Never silently resolve ambiguity by file order. If no reviewed mapping exists, say so and offer ordinary search results separately.

## Boundaries and ownership

- Keep `hyperseek-domain.json` or the already supported `.hyperseek/domain.json` as the vocabulary source. Reuse definitions, business terms, jargon and acronyms. Never copy them into another editable glossary.
- Proposed sidecar: one `.hyperseek/knowledge/<entity-id>.json` per entity. No sidecar means existing behaviour. The scanner already skips hidden directories. Read records only from the knowledge command, never during ordinary indexing or search.
- A BA or PO owns the rule and scope. An engineer owns the link to implementation. QA owns test references. Start with normal Git review and a Markdown template. A typed reviewer name is metadata, not proof of approval. Use repository review history for accountability.
- Keep approval, link freshness and test execution independent. Report each link as unchanged, changed, missing, ambiguous or unsupported. Record an explicit unknown when there is no evidence. Never infer that missing evidence means missing functionality.
- Treat imported text as data. Reject traversal, absolute paths, symlink escapes, malformed records, unexpected fields and oversized input. Only allow regular files within the selected root and indexed scope. Never open network links, execute references or send private material to an external service. Generate shareable output only on explicit request, with relative paths and excerpts limited to the authorized audience.
- Initial limits are proposals: reuse the existing 256 KiB file guard per record, restrict IDs to lowercase letters, digits and underscores, and refuse duplicate IDs. Fail visibly for incompatible legacy IDs. No automatic renames.

### Proposed record contract

The filename supplies the ID. Resolve the exact path before the selector so duplicate function names in different modules remain distinct. This is a valid draft. A reviewed record additionally requires a content digest for every referenced file and a recorded review revision. Calculate digests from source bytes at review time, never refresh them automatically during a check.

```json
{
  "version": 1,
  "scope": "settlements",
  "owner": "Payments",
  "status": "draft",
  "claims": [
    {
      "id": "withhold",
      "rule": "Withhold the disputed amount from the merchant payout.",
      "evidence": [
        {"role": "policy", "file": "docs/rules.md", "heading": "Settlement Rules"},
        {"role": "implementation", "file": "src/settlement.ts", "symbol": "reserveFunds"},
        {"role": "test", "file": "tests/settlement.test.ts", "symbol": "verifyReserve"}
      ],
      "open": ["What releases the hold?", "How are partial disputes treated?"]
    }
  ]
}
```

Use whole-file digests first. They cause some extra review after unrelated edits but avoid silent changes behind a stable symbol. A changed digest requests review without asserting a contradiction. Show current line ranges only when reliably resolved. Clojure and other unsupported formats must be labeled as such. Do not claim coverage of Metabase's backend from a TypeScript-only index.

## Delivery sequence

Each numbered section is independently reviewable. Stop after the pilot if it fails to improve over a well-maintained glossary. Later discovery and integrations need a separate decision.

### 0. Protect existing knowledge before adding writers

**Files:** `src/ontology.mjs`, `test/ontology.test.mjs`, `test/cli-domain.test.mjs`.

In a disposable fixture on 2026-12-21, adding an entity removed both enrichments and pipelines. The parser reads them but the save path rebuilds a narrower object. Existing entity updates also replace omitted fields. Avoid using the mutation commands on valuable domain files until this is covered.

- [ ] Add an isolated regression test using the existing test helpers.

```js
test("adding an entity preserves existing explanation data", t => {
  const { dir, cleanup } = createTempWorkspace();
  t.after(cleanup);
  const data = { domain: "payments", entities: {}, enrichments: { worker: { layer: "L2" } },
    pipelines: [{ id: "settlement" }] };
  const file = writeFixtureFile(dir, "hyperseek-domain.json", JSON.stringify(data));
  new DomainOntology(dir).addEntity("refund", { business_terms: ["refund payment"] });
  const saved = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.deepEqual(saved.enrichments, data.enrichments);
  assert.deepEqual(saved.pipelines, data.pipelines);
});
```

- [ ] Run `node --test --test-name-pattern="adding an entity preserves" test/ontology.test.mjs`. Confirm the missing fields before changing the writer.
- [ ] Preserve supported fields through load, reset, mutation and atomic save. For unsupported versions or malformed existing files, refuse the write and leave the original bytes intact. Distinguish omitted CLI options from explicit clears. Keep intentional preset replacement separate.
- [ ] Cover add, partial update, remove, both domain paths and malformed input. Run `node --test test/ontology.test.mjs test/cli-domain.test.mjs`. Require green tests and unchanged unrelated records. Review this fix independently of the pilot.

### 1. Freeze the comparison before building the pilot

**Files:** create `scripts/relevance/knowledge-cases.mjs`, `scripts/relevance/knowledge-score.mjs`, `test/knowledge-score.test.mjs`. Reuse snapshot isolation from `scripts/relevance/snapshot.mjs`.

- [ ] Select questions by reading original policies, declarations, call sites and tests before looking at rankings. Have a domain reviewer confirm the intended rule and an engineer confirm the evidence. Keep expected answers outside the indexed snapshots.
- [ ] Freeze 24 questions as a diagnostic pilot, six per repository. Cover direct lookup, paraphrase, internal jargon, ambiguity, stale references and missing evidence. Use clearly labeled synthetic overlays for invented jargon and controlled edits. Keep the payment example separate for development.
- [ ] Use Keycloak logout versus session teardown, PostHog flag evaluation versus variant allocation, Rocket.Chat deletion versus retention, and Metabase subscriptions versus email setup. Include documentation-only questions. Record acceptable alternate answers, hard negatives, source revisions and exact supporting locations.
- [ ] Test the scorer with an answer that cites a real file but invents a release date. It must fail the claim check. A justified unknown must pass when the answer is absent. Run `node --test test/knowledge-score.test.mjs`.
- [ ] Freeze inputs and scoring rules before tuning. Track any reused cases as development examples thereafter.

### 2. Resolve evidence locally and detect drift

**Files:** create `src/knowledge/records.mjs`, `src/knowledge/resolve.mjs`, `test/knowledge-records.test.mjs`, `test/knowledge-resolve.test.mjs`. Reuse `src/ontology.mjs`, `src/parser.mjs` and `src/languages.mjs`.

- [ ] Start with the draft above. Reject duplicate claim IDs, missing domain entities, invalid selectors, traversal and out-of-root symlinks. Check the real path before reading. Run `node --test test/knowledge-records.test.mjs` against temporary workspaces.
- [ ] Implement a pure selector decision and test its precedence. Never use the highest-ranked search result as proof.

```js
function evidenceState({ exists, supported, count, reviewedDigest, digest }) {
  if (!exists) return "missing";
  if (!supported) return "unsupported";
  if (count === 0) return "missing";
  if (count > 1) return "ambiguous";
  if (!reviewedDigest) return "unreviewed";
  return reviewedDigest === digest ? "unchanged" : "changed";
}
```

- [ ] Resolve selectors from current source. The existing Markdown summary parser may stop after three headings and symbol lists may deduplicate names. Test a late heading, duplicate headings, overloads, stale indexes, renamed files and a surviving symbol with a changed body. Report uncertainty if the parser cannot distinguish occurrences.
- [ ] Build both directions from the same evidence records. Keep ambiguous candidates separate. Withdraw stale claims from the current-evidence view while retaining their history for review. Run `node --test test/knowledge-resolve.test.mjs`.
- [ ] Verify a repository without sidecars still has byte-identical ordered path and score pairs for the existing benchmark. Avoid changes to `src/engine.mjs` in this slice.

### 3. Ship one read-only workflow

**Files:** create `src/cli/commands/knowledge.mjs`, `src/knowledge/render.mjs`, `test/cli-knowledge.test.mjs`. Update `src/cli/index.mjs`, `src/cli/help.mjs`, `src/docs.mjs`, `README.md` and affected CLI goldens.

- [ ] Build one response model for terminal, Markdown and JSON. Include version, status, matching reason, entity ID, scope, owner, claims, evidence states and unanswered questions. Keep file excerpts out by default.
- [ ] Implement `show`, `refs` and `check`. Explicit ID or scope resolves ambiguity. Drafts require an explicit preview option. Check returns a nonzero exit for broken reviewed links. Missing review and unknown behaviour must remain visible.
- [ ] Use the existing term matcher to produce candidate entities. Explain competing meanings instead of selecting the first array entry. An LLM may summarize the response, but every factual claim must refer back to a claim ID and evidence location.
- [ ] Test both directions, scope collisions, absent mappings, no network calls, valid JSON, stable output and unchanged workspace hashes. Run `node --test test/cli-knowledge.test.mjs test/cli-readonly.test.mjs test/cli-docs-drift.test.mjs test/cli-golden.test.mjs`. Review each golden change.
- [ ] Give the rendered payment example to a BA or PO and the same record to an engineer. Ask each what is implemented, what is specified and what remains uncertain. Both must flag release timing and partial disputes.

### 4. Prove incremental value and decide whether to expand

Use fresh sessions, the same model, agent tools, source revisions, budgets and questions. Randomize execution order. Blind reviewers to the group. Run three trials per task per group if budget permits. Record the actual sample size. Never transmit private repositories to a model without authorization.

| Group | Inputs |
|---|---|
| A | LLM, repository, ordinary text search and file reading |
| B | A plus a plain Markdown glossary containing the same aliases, rules, owners, paths and evidence snapshots as D |
| C | A plus HyperSeek lexical retrieval with domain disabled |
| D | A plus HyperSeek with the reviewed records and domain mappings |

- [ ] Make D versus B the primary comparison. Give both groups identical source facts and access to changed files. Test a saved mapping after an implementation changes. Also compare with the current domain-aware CLI if attributing gains specifically to the new knowledge commands.
- [ ] Record correctness, cited evidence, unsupported claims, correct abstentions, time, tokens, files opened, tool calls, mapping setup and review minutes. Report differences per task and repo. Count each task once when summarizing repeated trials. Run separate BA/PO usability sessions. Agent results alone do not establish human usability.
- [ ] Proposed safety gate: zero false claims of verified behaviour in the controlled missing, stale and conflicting cases. No unauthorized reads, unexpected writes or changes to existing rankings. Verify on Node 18, 20, 22 and 24 with `npm run check:static` and `npm test`.
- [ ] Proposed value gate: D must improve evidence-backed accuracy over B, or maintain accuracy with lower total effort including upkeep. Report break-even lookups as review minutes divided by minutes saved per lookup. If savings are nonpositive there is no time break-even. If results are inconclusive, collect fresh tasks before expanding.
- [ ] Rollback is removal or disabling of the optional command and records. Preserve original domain data and reviewed source history. Do not deploy migrations or ranking changes as part of this pilot.

## Subsequent decisions

1. **Assisted discovery.** If authoring dominates cost, extract candidate aliases and evidence from explicitly supplied local requirements, tests and documentation. Compare with manual curation. Require citations, a reject action and human review. No automatic activation.
2. **Impact review.** If maintenance dominates cost, use reverse links and local Git diffs to produce a review queue for affected claims. A changed file indicates possible impact. It cannot establish a business-rule change on its own.
3. **External sources and team access.** Only after local value is demonstrated, design scoped ticket or wiki ingestion, permission inheritance, revocation and deletion. Do not share knowledge across workspaces by default.
4. **Semantic retrieval.** Evaluate only on remaining unmapped paraphrases, with a separate offline comparison and latency, privacy and dependency decisions. Keep this outside the knowledge pilot.
