# Task t7smstc: docs(agents): shorten project instructions and link detailed guidance

- Task: `t7smstc`
- Base: `main` @ `a1e2d7d1a205e2d0c23a3d39dcb1ce9ab4408f3e`
- Created: 2026-12-17T14:11:20.714Z

## Plan

## Goal

Size: small. Risk: medium. The edits are documentation-only, but future contributors rely on the security and deployment rules.
Commit: docs(agents): shorten project instructions and link detailed guidance

Function docs: no. Only contributor documentation changes.

Give contributors a compact AGENTS.md with the rules and commands they need on every task. Keep the full detail one ordinary Markdown link away. Treat 8,000 bytes as an inclusive limit on loaded instructions, including the CLAUDE.md import.

## Requirements

### R1: Fit the loaded instruction budget

AGENTS.md plus CLAUDE.md with imports SHALL fit within 8,000 bytes. CLAUDE.md SHALL continue to contain only `@AGENTS.md` and its trailing newline.

#### Scenario: A tool loads both entry points

- WHEN a tool reads AGENTS.md directly and follows the CLAUDE.md import
- THEN the combined instructions fit the budget and linked reference documents are loaded only when opened.

### R2: Keep mandatory guidance visible

AGENTS.md MUST retain the mandatory English rule with its scope, exceptions and ambiguity instruction, the eight numbered architecture rules, common commands, and actionable code, security, operations, wuDict verification and contribution rules.

#### Scenario: A contributor reads only the root instructions

- WHEN preparing a gateway, PWA or deployment change
- THEN the contributor can identify the applicable hard limits, find the exact common commands, and follow a named link for the detailed conventions or rationale. In particular, §6a still states the normal-user and rootless deployment rules, secret handling, and concrete container confinement requirements for dev and production.

### R3: Preserve facts and references

Every rule, fact, qualification and example in the base AGENTS.md SHALL remain available in the root file or in documentation it links. Existing numbered references and Markdown anchors SHALL still identify the same guidance.

#### Scenario: A reviewer follows an existing reference

- WHEN following the §2 link in docs/operations.md, the §6 link in docs/security-review.md, or the §2 rule 8 citation in gateway/src/auth/auth.ts
- THEN each resolves to its original subject, including the Better Auth rule at position eight.

#### Scenario: A contributor investigates unverified wuDict behaviour

- WHEN following §7 for an unconfirmed assumption
- THEN the contributor finds the exact `// ASSUMPTION(wudict): ...` convention, the requirement to record it under Open questions, and the explanation of the generated-type and real-binary checks.

## Decisions

### D1: Use a contributor reference under docs/

Instead of: distributing the extracted tree, diagram, examples and explanations among several runbooks or protected knowledge files.
Because: one reference makes the move easy to audit and works for human contributors as well as agents. Link existing ADRs, the phased plan, operations guide and wuDict notes where they already own the detail.

### D2: Preserve the root section headings and architecture rule numbers

Instead of: reorganizing the root file by topic and editing every numbered citation.
Because: README files, code comments, the PR template and two documentation fragment links already use these identifiers. Most of the byte savings come from moving the tree, diagram and explanatory prose.

## Files to change

- `AGENTS.md` — compact §§0–8, including §6a, with direct links to the relevant detail.
- `docs/contributor-reference.md` — house the relocated material, retaining diagram labels, tree annotations, examples, qualifications and source links.
- `docs/README.md` — add the reference to the existing document index.
- `CHANGELOG.md` — add one entry under Unreleased / Changed.
- Reuse: `docs/wudict-notes.md`, `docs/operations.md`, `docs/PLAN.md` and `docs/adr/` as existing reference destinations.

## Tasks

### T1: Account for the source material before shortening it

Use `git show a1e2d7d1a205e2d0c23a3d39dcb1ce9ab4408f3e:AGENTS.md` as the comparison copy. Map each section's individual rules and facts to the root summary, the new reference, or a specific passage in an existing linked document. Copy the annotated tree and diagram intact. Preserve details such as upstream source versus fork, licensing, data paths, command examples and the reasons behind exceptions. Adjust relative links for their new directory.

Verify: Read the comparison copy alongside the mapped passages. Every source item has an identifiable destination with the same meaning, and every moved relative link resolves from docs/.
Requirements: R3

### T2: Condense the root instructions and measure them

Keep the existing section titles. Use compact numbered statements in §2 and retain every §4 command and its purpose. Keep directly actionable constraints in §§5–8, including auth and origin exceptions, file safety, article rendering, logout cache handling, the one-time root exception, secret file modes and confinement settings. Link ordinary Markdown references from the sections where readers need them. Preserve the recent §6a requirements from commit `7999b7c` and the existing branch, phase, verification and ADR rules.

Verify: From the root run `test "$(wc -c < CLAUDE.md)" -eq 11 && test "$(cat CLAUDE.md)" = '@AGENTS.md' && ! rg -q '^\s*@' AGENTS.md && test "$((2 * $(wc -c < AGENTS.md) + $(wc -c < CLAUDE.md) + 200))" -le 8000`. This conservative check counts the root twice and allows 200 bytes of loader overhead. Compare the root text to R2 and the source inventory from T1 independently of the byte check.
Requirements: R1, R2, R3

### T3: Verify navigation and record the change

Index the new reference and add the Unreleased changelog entry. Search for inbound references with `rg --hidden -g '!.git' -g '!.iterfex/plans/**' 'AGENTS\.md'`. Follow the two existing fragment links, check the meaning of numbered citations, and inspect the root-to-reference links and the reference's outgoing paths.

Verify: Both existing fragment links land on their original headings, §2 rule 8 still covers PXDict accounts, and a reader can locate the tree, diagram and wuDict assumption guidance from AGENTS.md. `git diff --check` passes and the changelog entry is under Unreleased / Changed.
Requirements: R2, R3

## Review focus

- English exceptions cover localized UI, verbatim quotation and the read-only Vietnamese archive. Ambiguous non-English requests still require an English restatement (T2).
- The source distinguishes the OAuth callback exception, the fallback for missing Origin, and Better Auth's own error format. Each qualification survives compression (T1, T2).
- The development host-UID rule and production per-container secret rules remain distinguishable, with the full confinement settings discoverable at the root (T2).
- Links moved down one directory still resolve, and numbered citations still point at the right rule even where a caller uses plain text (T1, T3).

## Risks

AGENTS.md is protected and explicitly requested. Its edit goes through human review. A passing size check alone cannot detect a weakened rule or lost exception, so review the base-to-final content mapping as well.

## Uncertainties

- Assumption: A conservative local byte bound is sufficient for offline verification. The doctor executable is unavailable in the planner shell. The base files contain 19,471 and 11 bytes respectively, while the supplied doctor result is 19,627 bytes. T2 accounts for duplicate loading and reserves more than the observed 145-byte difference.

## Agents

| role | profile(s) | model | effort | source | reason |
|---|---|---|---|---|---|
| consistency_checker | claude-sub > codex-sub | strong | default | default/default |  |
| doc_reviewer | claude-sub > codex-sub | strong | default | default/default |  |
| implementer | codex-sub > claude-sub | standard | medium | planner/planner | The work is a bounded documentation move with a measurable size limit and an existing source for every rule. |
| planner | claude-sub > codex-sub | strong | default | default/default |  |
| reviewer | claude-sub > codex-sub | strong | high | planner/planner | The main review challenge is detecting lost security or deployment qualifications that byte counts and link checks cannot catch. |
