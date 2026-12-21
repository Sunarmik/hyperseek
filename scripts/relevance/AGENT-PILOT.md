# What the agent actually used

The [latest controlled rerun](#one-structured-record-in-both-arms) gave both arms identical structured records. Each reached the supporting line on all eight questions. One injected answer cited the wrong line.

In the original optional-lookup run on eight questions, giving the agent a two-entry glossary in its prompt worked best. The agent with access to the same facts through a domain lookup never called that lookup. This run gives no basis for saying HyperSeek makes agents faster, cheaper or more accurate. It suggests trying a short, relevant glossary alongside a story.

The [required-lookup follow-up](#required-lookup-versus-prompt-injection) scored 7/8 with supporting reads against 5/8 for injection. Both differences involved invalid file arguments.

## Results on 21 December 2026

Each row totals eight independent conversations. The original score required a matching answer pattern and the exact expected path. The separate audit accepts an equivalent phrase and requires a read covering the answer line. The unknown column counts explicit abstentions. Other misses include invalid responses, a wrong path or an answer outside the pattern.

| Structured run | Original | Audited | Unknown | Tool turns | Input tokens | Output tokens | Seconds |
|---|---:|---:|---:|---:|---:|---:|---:|
| A · files, rg, read | 0/8 | 1/8 | 6 | 32 | 12,984 | 1,210 | 78.855 |
| B · A plus glossary in prompt | 7/8 | 6/8 | 1 | 26 | 18,191 | 1,241 | 97.608 |
| C · A plus lexical HyperSeek | 2/8 | 0/8 | 5 | 32 | 15,159 | 1,899 | 113.597 |
| D · A plus configured HyperSeek and callable glossary | 2/8 | 2/8 | 5 | 32 | 18,102 | 964 | 96.718 |

| Task | Source fact | Original successes | Audited successes |
|---|---|---|---|
| 0 Keycloak · Birch Lantern | UsernamePasswordForm.java 57, cancelLogin | B | B |
| 1 PostHog · Violet Mile | annotation.py 17, 400 | B D | B D |
| 2 Rocket.Chat · Silver Harbor | archiveRoom.ts 20, afterRoomArchived | B | B |
| 3 Metabase · Orchid Bridge | email.md 68, SMTP for self-hosting | B C D | B |
| 4 Keycloak · OTP | OTPCredentialProvider.java 92, false | B C | none |
| 5 PostHog · organization feature | organization.py 187, available_features | B | B |
| 6 Rocket.Chat · pin message | pinMessage.ts 56, Message_AllowPinning | none | none |
| 7 Metabase · caching | caching.md 20, one hour | B | A B D |

Tasks 0–3 use fictional aliases. On task 7, the frozen expression missed “the next hour” in A and D. On task 4, B repeatedly passed a path with a line suffix to the file reader and C stopped before the null check. On task 3, C and D saw SMTP in the Cloud section. The audited counts are a post-run sensitivity check. A read window is only a proxy for using evidence.

The initial free-form JSON run scored 0/8 in every group. A, B, C and D respectively used 8, 8, 8 and 20 tool turns, 5,385/552, 5,170/850, 4,681/676 and 7,590/2,022 input/output tokens and 33.171, 42.451, 35.656 and 84.570 seconds. The model often stopped immediately or used invalid tools. The second run reused the questions, constrained the response format and required a first tool action. Comparisons across runs are exploratory.

## Method and limitations

- Eight new questions, paths, aliases and expected answer patterns were authored together from source before running the model. The frozen [cases](agent-cases.mjs) have SHA-256 `c2be29009939d7bc201583e1505d9cfef2fa99b170c701717190ba6202023d05`. These are diagnostic cases. The questions share wording with the mappings. No independent reviewer supplied unseen stories.
- One local Ollama model, muse-fast:latest, digest `8707cdce98f9fbef84cc161d76740127914171042af8b605e22fda74c6137e05`, temperature 0, up to four tool turns, 120 generated tokens per response. Group order rotated by question. Input and output sum model-reported counts over turns. Tool turns include malformed requests. Time includes model and tool calls, excludes index setup and mapping work. Local energy, money, maintenance time and human usability were unmeasured.
- B received two term, identifier, path and line tuples per repo. D could retrieve them through the production matcher with an in-memory mapping. D requested search 20 times, read 8 times and rg 4 times. A attempted read 31 times and rg once. This is weak evidence about a skilled agent using rg. The comparison did not exercise the new review CLI, include user studies or measure the cost of maintaining mappings.
- [Source replay](knowledge-replay.mjs) tested the new CLI separately on isolated copies of the eight target files. Five initial selectors resolved. Two Java names also matched constructors. The TypeScript parser missed an async function assignment. After inspecting the failures, I supplied explicit identifier occurrences at lines 41, 41 and 8 respectively. All eight then resolved and detected edits and renames. These three corrections are tuned examples. See [link results](results/links.jsonl).
- A [second replay with review format v2](results/links-v2.jsonl) resolved four initial selectors. Rocket.Chat’s `pinMessage.ts` has an exported function at line 47 and a delegating method at line 201. The replay checks that the bare selector is ambiguous and review fails. It then pins the implementation with `pinMessage@47`. All eight cases pass after four explicit corrections. For each rename, the replay checks that impact retains the reviewed file and the agent receives no stale reads. These are regression checks on known examples. No model was rerun for this check.
- The full snapshot replay compared the build immediately before the knowledge extension with the extension on identical indexes. All 27 ordered path and score lists matched, covering 48,681 configured results and 48,655 lexical results. The four Markdown targets remained first. This checks for ranking regressions only.

## Reproduction

Run `node scripts/relevance/agent-summary.mjs` to audit both recorded traces offline. To repeat the local experiment use disposable scanner snapshots prepared by the [retrieval evaluation](README.md) with .after-index and the evaluation domain files. Use fresh output paths as the harness resumes existing files. The optional experiment uses local Ollama, curl and rg. HyperSeek itself requires none of them.

```sh
s=scripts/relevance
out=$(mktemp -d)
node "$s/agent-pilot.mjs" "$d/srcs" "$out/first.jsonl"
node "$s/agent-pilot.mjs" "$d/srcs" "$out/structured.jsonl" --structured
node "$s/knowledge-replay.mjs" "$d/srcs"
```

For the no-regression replay, set `before` to a source copy from immediately before the knowledge extension (engine SHA-256 in the retrieval report, ontology SHA-256 `8a200e062c2cd08eda5cf77aaf731847fadc24985d4c274aa8060513b1c8f90f`). Pass the same index twice to require full configured equality too.

```sh
before=$(mktemp -d)
git archive 5a3c231 | tar -x -C "$before"
node scripts/relevance/evaluate.mjs "$d/srcs" "$before" "$PWD" .after-index .after-index
node scripts/relevance/documents.mjs "$d/srcs" "$before" "$PWD"
```

## Required lookup versus prompt injection

This follow-up reuses the eight questions above and the same local model digest. It is a diagnostic rerun. The glossary has two hand-authored records per repository, each with a term, identifier or heading, path and starting line. The four aliases remain fictional. Neither arm gets the expected answer.

- **L, required lookup.** The first model response has only one allowed action, domain. The tool passes the complete original question to the local `hseek domain show --json` CLI. There is no alias hint or retry. The adapter formats matching records in the same way as the injected glossary. It uses two copied files per workspace and stores the starting line as authored metadata. It tests selection and delivery, without evaluating automatic line extraction, freshness or semantic correctness of the mapping.
- **I, injected glossary.** Both entries appear in the initial system prompt. The model needs no lookup turn.
- Both arms have four further source actions using read, filename lookup or rg. The lookup is charged separately in the totals. Neither arm has a search-ranking tool. Arm order alternates within each four-question set. The earlier optional-lookup experiment allowed HyperSeek search, so differences across experiments cannot be attributed solely to requiring the first call.
- The original metric uses the frozen answer pattern and exact source path. The audit also accepts “next hour” for the Metabase duration and requires the complete evidence line to have been delivered in a read, after the 1,500-character cutoff. The two metrics were fixed before this rerun. An answer can be correct by guessing. Receiving a line does not prove the model understood it.
- Calls count tool turns including failed attempts. Tokens sum model-reported counts over all responses. Time includes the first model turn and CLI lookup in L, excludes preparing snapshots and records in both arms, and includes any model warm-up. One observation per question and arm cannot establish a latency advantage.

| Delivery | Correct answer and path | With supporting read | Source turns | All tool turns | Input tokens | Output tokens | Seconds |
|---|---:|---:|---:|---:|---:|---:|---:|
| Required lookup | 8/8 | 7/8 | 24 | 32 | 20,638 | 1,192 | 112.779 |
| Injected glossary | 6/8 | 5/8 | 29 | 29 | 19,400 | 1,298 | 99.159 |

All eight required calls ran and each returned exactly the intended entry. The evidence-backed counts were 4/4 versus 3/4 for fictional terms and 3/4 versus 2/4 for ordinary terms. The two differences share a failure mode.

- For Metabase email, the injected agent repeatedly opened a filename ending in `.md:64` and abstained. The lookup agent read line 68 and answered SMTP.
- For Rocket.Chat pinning, the injected agent repeatedly tried `.ts:47`, then answered Message_Pinned_Allowed. The lookup agent read Message_AllowPinning at line 56.
- Both answered false for Keycloak OTP without seeing the null check. The lookup agent stopped at line 79. The injected agent passed `.java:84` as a filename. Both lose one point in the audit. Neither needed the “next hour” allowance this time.

The reader expected separate file and line arguments. Both arms received path:line strings. The observed gap could come from argument formatting, filtering to one record, where the facts appeared in the conversation, or run variation. This is evidence that the required path delivered the intended facts on these cases. It cannot establish that lookup is generally better than injection. The follow-up below used the same single record with separate file and line fields in both arms and new questions.

The [paired traces](results/paired.jsonl) include failures. Run the following from the project root. Only the final two lines require snapshots and only the last one invokes the model.

```sh
shasum -a 256 -c scripts/relevance/results/delivery.sha256
node scripts/relevance/delivery-summary.mjs
node scripts/relevance/delivery-summary.mjs "$d/srcs"
node scripts/relevance/agent-pilot.mjs "$d/srcs" "$(mktemp -d)/paired.jsonl" --delivery
```

Existing Shorts demonstrate search only. This experiment exercised an adapter around domain show. The separate CLI regression tests and source replay cover link handling. No video or BA/PO usability study validated the new commands.

## One structured record in both arms

All 16 first reads reached the answer line. Neither arm passed a line suffix as part of a filename. The injected arm cited the Metabase email section heading at 64 for an answer at 75. It read line 75 and answered Configure correctly. This distinction matters when a reader wants to verify a claim.

| Delivery | Answer and file | Supporting read | Exact citation | Bad paths | Total tool calls | Input tokens | Output tokens | Seconds |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Required lookup | 8/8 | 8/8 | 8/8 | 0 | 29 | 18,605 | 1,130 | 111.573 |
| Injected record | 8/8 | 8/8 | 7/8 | 0 | 18 | 13,199 | 748 | 75.048 |

The host can run one lookup per story and supply its JSON directly when building the prompt. This removes the need for the model to choose a lookup tool. A mandatory tool turn is an alternative when the host controls the tool sequence. Generated agent instructions alone cannot enforce either workflow.

### What changed

- Eight [new questions](handoff-cases.mjs) used the same files and terminology as earlier rounds in Keycloak, PostHog, Rocket.Chat and Metabase. Four aliases are fictional. Each temporary workspace held two copied files and two authored mappings. The harness created review snapshots for testing. No human verified these mappings.
- Both arms used the same single record from `domain show --agent`. The harness checked byte equality. The CLI supplied a path and a separate numeric start line from an explicit identifier occurrence or a Markdown heading. No expected answers or supporting line numbers were supplied as labels. The summaries compare the exact answer, full relative path, visible evidence after truncation and the line cited by the model.
- The model, output limit and context size stayed the same. The harness required a first read and allowed up to four reads. It offered no search tools. The required arm also had a forced initial lookup. The injected arm got the same record in its initial prompt. Tool totals include the eight required lookup actions. Recorded time and tokens exclude fixture preparation and precomputing prompt records. The required arm includes executing its CLI call. The first trial took 30 seconds and may include model warm-up.
- A separate deterministic check on the three earlier problem cases verified that the returned file and line arguments open windows containing the answers at Metabase 68, Keycloak 92 and Rocket.Chat 56. That check did not involve a model.
- This tests the handoff given a mapping. It cannot establish general accuracy, speed, autonomous adoption, or performance with missing mappings. The earlier experiments used different questions, reader instructions and tool choices. The difference across experiments cannot be attributed solely to the JSON format.

[Recorded trials](results/handoff.jsonl) include every tool attempt. The first two commands check the frozen runner and recompute metrics. The third independently verifies the read windows against the scanner snapshots. The last reruns the model locally.

```sh
shasum -a 256 -c scripts/relevance/results/handoff.sha256
node scripts/relevance/handoff-summary.mjs
node scripts/relevance/handoff-summary.mjs "$d/srcs"
node scripts/relevance/handoff-pilot.mjs "$d/srcs" "$(mktemp -d)/handoff.jsonl"
```
