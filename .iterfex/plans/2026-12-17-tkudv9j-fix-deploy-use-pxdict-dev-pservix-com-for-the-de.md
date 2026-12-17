# Task tkudv9j: fix(deploy): use pxdict-dev.pservix.com for the dev deployment

- Task: `tkudv9j`
- Base: `main` @ `322b9fd7606c170b2562052e1e498d77a7e24bd5`
- Created: 2026-12-17T14:04:04.986Z

## Plan

## Goal

Size: small. Risk: low. Hostname text, one script default and documentation; no application code changes.
Commit: fix(deploy): use pxdict-dev.pservix.com for the dev deployment

Function docs: no. Only configuration, a script default and documentation change.

A developer who follows the runbook gets a dev deployment at `https://pxdict-dev.pservix.com`, which Cloudflare's free certificate covers and where sign-in works. Today the repository names `pxdict.dev.pservix.com`. That name is two levels below the zone, so the free certificate does not cover it. Keeping it as `PUBLIC_URL` while opening the site at the covered hostname makes the gateway reject every sign-in with `403 origin_mismatch`. The runbook will explain both constraints and the symptom.

## Requirements

### R1: The dev hostname is pxdict-dev.pservix.com

The dev env example, the deploy check (header comment, default URL and error example) and the runbook MUST use `pxdict-dev.pservix.com`, and the old hostname MUST NOT remain outside `CHANGELOG.md`.

#### Scenario: Fresh dev setup
- WHEN a developer copies `deploy/dev/.env.example` unchanged for `PUBLIC_URL`
- THEN `PUBLIC_URL` is `https://pxdict-dev.pservix.com`

#### Scenario: Deploy check without a URL argument
- WHEN `dev-deploy-check.sh` runs in its default mode with no arguments
- THEN it checks project `pxdict-dev` at `https://pxdict-dev.pservix.com`

#### Scenario: Invalid URL argument
- WHEN `scripts/dev-deploy-check.sh pxdict-dev http://example.com` runs
- THEN it exits 1 and the error names `https://pxdict-dev.pservix.com` as the example

### R2: The runbook explains the hostname constraint

The "Development deployment" section of `docs/operations.md` MUST state the certificate limit, the requirement that `PUBLIC_URL` match the opened origin, and the symptom of a mismatch.

#### Scenario: Choosing a hostname
- WHEN a developer reads the section before creating the tunnel hostname
- THEN it says the free certificate covers `pservix.com` and `*.pservix.com`, one subdomain level only, so deeper names fail HTTPS

#### Scenario: Diagnosing failed sign-in
- WHEN every sign-in shows only a generic error on the login screen
- THEN the section identifies `403 origin_mismatch` in the browser's network panel, says the gateway does not log the rejection at the default log level, and gives the fix

### R3: The changelog records the fix

`CHANGELOG.md` MUST have a `### Fixed` section under `[Unreleased]` with an entry for this fix.

#### Scenario: Reading unreleased changes
- WHEN a reader opens `[Unreleased]`
- THEN `### Fixed` follows `### Changed` and names the new hostname and the reason

## Decisions

### D1: Change documentation and configuration only
Instead of: also logging origin rejections or giving the PWA a specific error message.
Because: the task limits the change to four files; gateway behaviour is correct.

### D2: Describe the rejection as absent from the default log level
Instead of: saying the gateway never logs it.
Because: `gateway/src/app.ts:105` writes a debug-level access log with the status; the default level is `info`.

## Files to change

- `deploy/dev/.env.example`: set `PUBLIC_URL` on line 15 to the new hostname. Add a short comment that it must exactly match the origin opened in the browser.
- `scripts/dev-deploy-check.sh`: replace the hostname on lines 6, 38 and 58.
- `docs/operations.md`: replace the hostname on lines 426, 468 and 496, and add the constraint text to "Development deployment".
- `CHANGELOG.md`: add `### Fixed` at the end of `[Unreleased]`, after `### Changed`.
- Do not change: `deploy/dev/compose.yaml` it has no hostname, and its `pxdict-dev` project name is already correct.
- Do not change: `gateway/src/http/origin.ts` the strict origin check is a required security rule.

## Tasks

### T1: Replace the hostname in configuration and the deploy check

Replace every `pxdict.dev.pservix.com` in `deploy/dev/.env.example` and `scripts/dev-deploy-check.sh`, and add the `PUBLIC_URL` comment. Leave the script logic and file mode unchanged.

Verify: `bash -n scripts/dev-deploy-check.sh` passes; `scripts/dev-deploy-check.sh pxdict-dev http://example.com` exits 1 and prints the new hostname (it exits before using Docker); `grep -n '^PUBLIC_URL=https://pxdict-dev.pservix.com$' deploy/dev/.env.example` finds one line.
Requirements: R1

### T2: Update the runbook and document the constraint

Replace the three hostnames. After the section's introductory paragraph, add a short paragraph or two in the existing style covering:

- Cloudflare's free (Universal SSL) certificate covers `pservix.com` and `*.pservix.com`, one subdomain level only. Use a hyphenated name such as `pxdict-dev`, not a deeper name such as `name.dev.pservix.com`.
- `PUBLIC_URL` must exactly match the origin opened in the browser. Otherwise the gateway rejects every sign-in with `403 origin_mismatch`, the login screen shows a generic error, and nothing is logged at the default log level. The response is visible in the browser's network panel.
- To fix an existing deployment, correct `PUBLIC_URL` in `~/pxdict-dev/.env`, run `docker compose up -d` from `~/pxdict-dev` to recreate the app, and copy the updated `dev-deploy-check.sh` there.

Verify: `grep -rnF 'pxdict.dev.pservix.com' deploy scripts docs` prints nothing; `grep -n 'origin_mismatch' docs/operations.md` finds the new text inside "Development deployment".
Requirements: R1, R2

### T3: Add the changelog entry

Add `### Fixed` after the `### Changed` list under `[Unreleased]`. The entry says the dev deployment now uses `pxdict-dev.pservix.com` instead of `pxdict.dev.pservix.com`, because the free certificate covers one subdomain level and the old `PUBLIC_URL` made the origin check reject every sign-in with `403 origin_mismatch`. Mention that the runbook documents the constraint.

Verify: `grep -n '^### ' CHANGELOG.md` shows `Added`, `Changed`, `Fixed` in that order, each once.
Requirements: R3

## Review focus

- Passing an explicit URL as the second argument still overrides the new default (T1).
- The `deploy/dev/.env.example` comment sits on its own line, so the `PUBLIC_URL` value is unaffected (T1).
- The new text attributes the sign-in failure to a `PUBLIC_URL` mismatch, not to the certificate itself (T2).

## Risks

- Merging does not update a running dev deployment: its `.env` and copied check script need the manual steps from T2.
- Passkeys registered under another hostname will not work on the new one; the runbook already says passkeys are tied to the dev hostname.

## Out of scope

Gateway logging, the PWA login error message, Cloudflare settings and the live dev deployment.

## Uncertainties

- Assumption: the tunnel's public hostname in Cloudflare is already, or will be, `pxdict-dev.pservix.com`; it cannot be checked here.
- Deferred: logging origin rejections and showing a specific login error, which would make this mistake easier to diagnose.

## Agents

| role | profile(s) | model | effort | source | reason |
|---|---|---|---|---|---|
| consistency_checker | claude-sub > codex-sub | strong | default | default/default |  |
| doc_reviewer | claude-sub > codex-sub | strong | default | default/default |  |
| implementer | codex-sub > claude-sub | standard | low | planner/planner | Mechanical hostname replacement plus two short pieces of documentation, all specified. |
| planner | claude-sub > codex-sub | strong | default | default/default |  |
| reviewer | claude-sub > codex-sub | standard | medium | planner/planner | Low-risk diff; the review mainly checks completeness and the accuracy of the runbook text. |
