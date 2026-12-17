---
about: AGENTS.md is a compressed summary with a budget of about 3.9 kB, and docs/contributor-reference.md
  holds the full rules under the same section numbers.
files:
- AGENTS.md
- CLAUDE.md
- docs/contributor-reference.md
---

## Fact / Constraint

AGENTS.md and the CLAUDE.md import are limited to 8,000 loaded bytes together. AGENTS.md counts twice (once directly, once through `@AGENTS.md`), so its own budget is about 3,894 bytes, with 200 bytes reserved for loader overhead. At 3,894 bytes it has no spare room. docs/contributor-reference.md holds the full text of each rule under the same section numbers, so a rule change belongs in both files. Code comments, ADRs, docs/operations.md and docs/security-review.md cite AGENTS.md by section heading and by §2 rule number, so those headings and numbers are fixed. Pitfall: shortening a rule to save bytes can change its meaning. Two earlier cut-downs did this: 'Admin-only routes preferably via ...' lost the rule that wuDict admin routes must be admin-only, and 'tick done items, one per PR' turned a one-phase limit into a one-item limit.

## Cause

Compressing the rules to fit the budget changed the meaning of two mandatory rules in an earlier round. The doubled byte count and the two-file split are not stated in either file, so a later editor would have to work them out again.
