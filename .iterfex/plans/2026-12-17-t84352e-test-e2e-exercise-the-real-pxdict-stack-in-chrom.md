# Task t84352e: test(e2e): exercise the real PXDict stack in Chromium

- Task: `t84352e`
- Base: `main` @ `50c7911d28b1a904246bb7dcbdf54be15d9951a0`
- Created: 2026-12-17T15:06:45.594Z

## Brief

### Goal

iterfex can start the real PXDict app and check it in a browser, on desktop and mobile. Today no test exercises wuDict, the gateway and the built PWA together in a browser: unit tests use a fake wuDict, and the image smoke test uses `curl`. After this task, `npm run app:test` starts a disposable copy of the app, and a small Playwright suite proves that sign-in and a lookup work and that a wrong password is refused.

### Premises

1. Exists already: `scripts/dev.sh:47-99` finds or downloads the wuDict binary, and `scripts/dev.sh:139-170` starts wuDict and the gateway with the required settings (`AUTH=on`, loopback only, `USE_CACHED=1`). It runs the Vite dev server on port 5173 and keeps data in `.cache/dev-data`, so it cannot be used unchanged.
2. Exists already: the gateway serves the built PWA from `PWA_DIR`, answers `/healthz` with 200 only when wuDict and the database are both up (`gateway/src/app.ts:133-149`), and creates a fixed admin from `ADMIN_EMAIL`, `ADMIN_USERNAME` and `ADMIN_PASSWORD` (`gateway/src/auth/bootstrap.ts:41-82`). No product code needs to change.
3. The app needs a dictionary to look anything up. The script writes a tiny DSL dictionary into the temporary directory before wuDict starts, as `gateway/src/wudict/contract.test.ts:24-67` does. No dictionary file is committed (`*.dsl` is gitignored).
4. Sign-in is limited to 5 attempts per minute per client address (`gateway/src/auth/auth.ts:188-189`). Desktop and mobile runs plus retries from one address can exceed that. The test stack sets the existing `CLIENT_IP_HEADER` option and each test sends its own address, so the limiter stays on and unchanged.
5. The test username and password are fixed and committed. They are only valid on a throwaway database that listens on 127.0.0.1. The wuDict token and session secret are random on each run and are not printed.
6. If port 4173 is taken, the script stops with a clear error. Otherwise `/healthz` could be answered by a different running copy.
7. `npm test` already excludes `e2e/`, because it only runs the workspaces' own tests (`package.json:18`). `build/` is already gitignored (`.gitignore:23`); `test-results/` must be added.
8. The implementer cannot edit `.iterfex/project.yaml` (protected), and the engine reads it from `main`. The `app_test:` block is therefore delivered as a proposal and takes effect only after you apply it on `main`.
9. Smallest version that delivers the value: one start script, one Playwright config with two projects, one good-path test and one bad-path test.
10. Done when: with `npm run app:test` running, the desktop and mobile Playwright projects pass, `build/e2e-desktop.xml`, `build/e2e-mobile.xml` and screenshots in `test-results/` exist, and after stopping the script its temporary directory and processes are gone, `.cache/dev-data` is untouched and `git status` is clean.

### Questions

**Q1** (blindspot) Nothing in this task can run the new browser tests before merge. How should they be proven to work?
   - a) You run app:test and both Playwright projects once at the merge gate, using commands given in the summary
   - b) Merge without a browser run, then fix any problems in a follow-up task once app_test is active
   - Default: You run app:test and both Playwright projects once at the merge gate, using commands given in the summary
   - Changes: Whether the task ends with a short list of commands for you to run before approving, or may land with tests that have never run.
   - Found: The implementer has no network, so it cannot install Playwright. test_command (.iterfex/project.yaml:16-21) has no E2E step, and the engine reads that file from main, so the new app_test block is not active for this task.

**Q2** (scope) Who installs the Chromium build that Playwright needs?
   - a) Propose setup_command: "npm ci && npx playwright install chromium", applied together with the app_test block after merge
   - b) iterfex installs it itself for app_test
   - c) You install it by hand on this machine and again after each Playwright update
   - Default: Propose setup_command: "npm ci && npx playwright install chromium", applied together with the app_test block after merge
   - Changes: Whether the project.yaml proposal also changes setup_command, and what the docs tell contributors to run.
   - Found: setup_command is only "npm ci" (.iterfex/project.yaml:10), and installing the npm package does not download a browser. Each Playwright version needs its matching Chromium build.

**Q3** (scope) What are the app_test key names for each platform's test command and JUnit report?
   - a) Draft it with a command and a report path per platform, and you correct the names when applying it
   - b) I will paste the app_test reference or an example in my reply
   - Default: Draft it with a command and a report path per platform, and you correct the names when applying it
   - Changes: Whether the proposed block can be pasted as is or needs your edit, and whether requires_iterfex must also change.
   - Found: No file in the repository describes app_test, and I was not allowed to read the iterfex installation. project.yaml requires iterfex 26.1.1-dev.1 (.iterfex/project.yaml:4), and I could not tell whether that version supports app_test.

**Q4** (taste) Where should app:test get the wuDict binary?
   - a) Same as dev.sh: WUDICT_BIN if set, otherwise .cache/wudict/ in the checkout, downloaded when missing
   - b) A cache in your home directory shared by all worktrees, downloaded once per wuDict version
   - c) Never download: fail with instructions unless WUDICT_BIN is set
   - Default: Same as dev.sh: WUDICT_BIN if set, otherwise .cache/wudict/ in the checkout, downloaded when missing
   - Changes: Whether each iterfex task downloads wuDict again, and whether app:test can start without network access.
   - Found: dev.sh uses WUDICT_BIN, or downloads the pinned release into the checkout's .cache/wudict/ (scripts/dev.sh:47-83). That folder is gitignored, so every new iterfex worktree starts without it and needs network access to GitHub. The download has no checksum check.

**Q5** (taste) Which flows should the first two tests cover?
   - a) Good: sign in, look up "hello", see its article. Bad: a wrong password shows the error and stays on the login screen
   - b) The same two, plus a lookup of an unknown word that shows "No results"
   - c) Good: sign in only. Bad: a wrong password
   - Default: Good: sign in, look up "hello", see its article. Bad: a wrong password shows the error and stays on the login screen
   - Changes: The number of tests and whether wuDict's results are checked in the browser.
   - Found: The wrong-password message is "Wrong email, username or password." and an empty lookup shows "No results for “{q}”." (pwa/src/i18n/en.json:150 and :74). Only a lookup reaches wuDict through the whole stack.

### Approaches

**A1: New scripts/app-test.sh, with the wuDict binary lookup moved to a small script shared with dev.sh** (recommended)
   - Effort: Small to medium: one new script, one extracted helper, a small edit to dev.sh; risk: Low. dev.sh changes only in how it finds the binary, but that path has no automated test.
   - Reuse: dev.sh's binary lookup and process settings, and the DSL dictionary from the smoke and contract tests
   - Trade-off: The wuDict and gateway environment settings are listed in two scripts, in exchange for a disposable stack that cannot touch dev data.

**A2: Add an app-test mode to scripts/dev.sh**
   - Effort: Small: extra branches in one script; risk: Medium. One wrong branch could point test cleanup at .cache/dev-data.
   - Reuse: Nearly all of dev.sh
   - Trade-off: Least duplication, but the daily dev script gains deletion logic and a second purpose.

**A3: Run the built Docker image on port 4173**
   - Effort: Medium: image build, container lifecycle and dictionary setup; risk: Medium. Needs Docker wherever iterfex runs app_test, and a slow first build.
   - Reuse: The Dockerfile and the pattern in scripts/smoke-test.sh
   - Trade-off: Closest to production, but every code change needs an image build before the tests can start.

### Out of scope

- Android, iOS, Firefox and WebKit.
- A CI job for the E2E tests (`.github/workflows/**` is protected).
- Tests for admin, proposals, storage, passkeys, email sign-in, or offline use.
- Visual comparison of screenshots against a baseline.
- Any change to gateway or PWA behaviour, including the sign-in limits.
- `AGENTS.md`, which is protected and at its size budget. The new command goes in `docs/contributor-reference.md` and `scripts/README.md`.

### Decisions

- D1 [owner_default] (Nothing in this task can run the new browser tests before merge. How should they be proven to work?): You run app:test and both Playwright projects once at the merge gate, using commands given in the summary
- D2 [owner_default] (Who installs the Chromium build that Playwright needs?): Propose setup_command: "npm ci && npx playwright install chromium", applied together with the app_test block after merge
- D3 [owner_default] (What are the app_test key names for each platform's test command and JUnit report?): Draft it with a command and a report path per platform, and you correct the names when applying it
- D4 [owner_default] (Where should app:test get the wuDict binary?): Same as dev.sh: WUDICT_BIN if set, otherwise .cache/wudict/ in the checkout, downloaded when missing
- D5 [owner_default] (Which flows should the first two tests cover?): Good: sign in, look up "hello", see its article. Bad: a wrong password shows the error and stays on the login screen
- D6 [owner_pick] (Approach): A1: New scripts/app-test.sh, with the wuDict binary lookup moved to a small script shared with dev.sh

### Left to the planner

- The exact `@playwright/test` version range. The implementer cannot look it up, and the engine's `npm install` updates the lock file.
- Type checking and linting of `playwright.config.ts` and `e2e/`. ESLint needs a tsconfig that covers them (`eslint.config.js:12-17`), and `npm run typecheck` only covers workspaces today. Generated `build/` and `test-results/` should be ignored by ESLint.
- Writing one JUnit file per project. A single Playwright run with both projects normally writes one file, so each platform likely needs its own run or output path.
- Always building the PWA in `app:test`, so a stale `pwa/dist` is never tested, with a ready timeout that allows for it.
- A free loopback port for wuDict, so a running dev stack on 6888 does not clash.
- Clean shutdown when npm or iterfex sends SIGTERM or SIGINT: wait for both processes, then delete the temporary directory.
- Ignoring the caller's `SMTP_URL`, `AUTH_*` and similar variables, so runs are repeatable. `PUBLIC_URL` must be `http://127.0.0.1:4173`, or the origin check refuses sign-in.
- Hiding wuDict's startup banner, which prints its access key (`docs/wudict-notes.md`, Phase 2 additions).
- Shell scripts must pass the existing `shellcheck scripts/*.sh` CI step.
- Reading the article text inside its sandboxed iframe (`pwa/src/views/ArticleFrame.tsx:63-72`).

## Plan

## Goal

Size: medium. Risk: medium. The launcher owns a temporary database and child processes, and the binary resolver also serves daily development.
Commit: test(e2e): exercise the real PXDict stack in Chromium

Function docs: yes. The npm launcher and shared Bash resolver have caller-visible contracts.

Contributors and iterfex can start a disposable PXDict and exercise sign-in, lookup and password rejection through its built PWA. Assumption: each platform runs Playwright separately against the foreground launcher.

## Requirements

### R1: Start an isolated real stack

`npm run app:test` SHALL rebuild current sources and serve the PWA through the real gateway at `http://127.0.0.1:4173`, using real wuDict and Better Auth.

#### Scenario: A development stack already exists

- WHEN port 6888 is occupied and inherited data, authentication and mail settings refer to another installation
- THEN the test app uses fresh private storage and a separate loopback wuDict port, the I1 login works, and the existing listener and data retain their original state.

### R2: Own startup, failure and teardown

The launcher MUST clean up every process and temporary application directory it creates.

#### Scenario: Occupied gateway port

- WHEN binding 127.0.0.1:4173 fails at preflight or actual gateway startup
- THEN the launcher exits nonzero with a diagnostic naming 4173 and the existing listener continues serving.

#### Scenario: Interrupted launch

- WHEN SIGINT or SIGTERM reaches the npm entry point during the build, after wuDict starts, or after both services become ready
- THEN owned builds, descendants and services terminate, owned children are reaped, the allocated application directory disappears, and a subsequent launch can reuse 4173.

#### Scenario: Unexpected service exit

- WHEN either service exits independently, including with status zero
- THEN the launcher exits nonzero after cleaning up the surviving service and temporary directory.

### R3: Exercise both authentication outcomes

Each project SHALL run both UI scenarios with a fresh browser context and a distinct valid client address per attempt.

#### Scenario: Real lookup

- WHEN the user signs in with the I1 login and submits `hello`
- THEN the sandboxed article iframe visibly contains `a greeting`.

#### Scenario: Wrong password

- WHEN the user submits the same username with an incorrect password
- THEN `Wrong email, username or password.` appears and the sign-in form remains visible.

### R4: Retain independent reports and checks

Each platform SHALL produce its own JUnit XML and screenshots. Root lint and typecheck SHALL cover the new TypeScript sources, with workspace unit tests running independently.

#### Scenario: Run desktop followed by mobile

- WHEN both platform commands pass
- THEN `build/e2e-desktop.xml` and `build/e2e-mobile.xml` each record two passing cases, all four executions retain screenshots under `test-results/`, and generated files add nothing to git status.

#### Scenario: Run workspace checks

- WHEN `npm test` runs without a listening app
- THEN workspace tests complete without collecting `e2e/` or starting Playwright.

### R5: Make acceptance reproducible

The change SHALL document the merge-gate commands and supply the protected configuration as a proposal.

#### Scenario: First acceptance

- WHEN the owner follows the procedure on the committed candidate before enabling T2
- THEN they can establish readiness, inspect both reports and the four screenshots, and verify shutdown and data isolation.

## Decisions

### D7: Start the built gateway directly
Instead of: a watch process or a separate PWA preview server.
Because: the workspace build packages the gateway, migrations and PWA, and the launcher can supervise the serving process directly.

### D8: Give each project a report and artifact directory
Instead of: splitting a combined JUnit report after execution.
Because: each platform needs its own exit status, and the mobile invocation must preserve desktop screenshots.

### D9: Use a narrow root TypeScript project
Instead of: adding an E2E npm workspace.
Because: ESLint uses nearest-tsconfig discovery, and workspace membership already defines unit-test discovery.

## Interfaces

### I1: New `package.json:app:test`
Signature: `npm run app:test`
Inputs: Installed workspace dependencies, free gateway port 4173 and the four optional I2 resolver settings. The launcher supplies application settings independently of inherited data paths, ports, `ADMIN_*`, `AUTH_*`, mail, OAuth and secret-file settings.
Returns: A foreground process. Begin browser work when its `/healthz` returns HTTP 200 at `http://127.0.0.1:4173` while the launcher is alive.
Behaviour: The `app:test` entry in the root `package.json` scripts object builds current sources, creates private application storage outside the checkout, chooses a loopback wuDict port and seeds `hello` with definition `a greeting`. The test admin is `e2eadmin`, email `e2eadmin@example.test`, password `PXDict-e2e-only-4173`. Browser callers send a distinct valid IP per attempt in `x-pxdict-test-ip`, the configured `CLIENT_IP_HEADER`.
Errors: Resolver, build, bind and service failures yield a nonzero exit. Bind diagnostics identify 4173. An unexpected service exit fails the launcher even if that service exits zero. Diagnostics exclude credentials, tokens, session secrets and the wuDict access-key banner.
Side effects: Application writes stay inside the private directory. Ignored build products and the optional I2 cache can persist. On failure, SIGINT or SIGTERM through npm, cleanup terminates owned processes including build descendants, reaps children and removes the private directory.

I1 rendering metadata for the engine: module title `package.json`, Source `package.json`, symbol heading `app:test`. The first colon in `package.json:app:test` delimits the source path. The second belongs to the npm script key.

### I2: New `scripts/wudict-bin.sh:wudict_bin`
Signature: `wudict_bin` from a Bash caller at repository root, including `wudict="$(wudict_bin)"`.
Inputs: Optional `WUDICT_BIN`, `WUDICT_VERSION`, `WUDICT_REPO`, `WUDICT_BUILD`, repository version pin, host OS and architecture. The default repository is `wuweidict/wudict`.
Returns: Success writes exactly one newline-terminated executable path to stdout. A valid executable override wins and preserves its supplied spelling, including relative paths and spaces. A cache hit returns the executable under `.cache/wudict/<version>-<mode>/` at the repository root.
Behaviour: Both launchers resolve an override first, then a matching cached executable. On a miss the default `release` mode downloads for the supported host. Explicit `source` mode builds the selected tag with Go.
Errors: An invalid nonempty override, unsupported host, unsupported mode on a cache miss, missing prerequisite or failed download/build returns nonzero with diagnostics on stderr and no path on stdout, including inside command substitution. A failed release download does not trigger a source build.
Side effects: Cache misses can fetch or build under `.cache/wudict/`. Resolving the executable starts no service and creates no application data.

## Files to change

- `scripts/wudict-bin.sh`, `scripts/dev.sh`, `scripts/app-test.sh` — extract the existing resolver and add the disposable launcher.
- `package.json`, `package-lock.json` — add the dependency, launcher and root typecheck. The engine generates the lockfile change.
- `playwright.config.ts`, `e2e/smoke.spec.ts` — define two Chromium projects and two shared browser cases.
- `tsconfig.json`, `eslint.config.js`, `.gitignore` — cover the test sources and ignore generated artifacts.
- `docs/contributor-reference.md`, `scripts/README.md`, `CHANGELOG.md` — document the command, acceptance procedure and Unreleased addition.
- Reuse: `gateway/src/wudict/contract.test.ts` supplies the dictionary subdirectory, DSL syntax, loopback port allocation and isolated wuDict settings.
- Reuse: `gateway/scripts/build.mjs` packages the gateway and migrations. `pwa/src/views/Login.tsx`, `pwa/src/views/ArticleFrame.tsx` and the English translations define the visible browser contract.

## Tasks

### T1: Extract and check binary resolution

Exercise override, cache-hit and failure paths while extracting I2 from `scripts/dev.sh`. Keep dev dependency installation and dev data handling in their current caller. Resolve from repository root, quote the executable at both call sites, and use a ShellCheck-resolvable source directive.

Verify: Use separate Bash invocations and disposable fixtures for an executable relative override containing a space, a missing override, a cached executable and a failing local curl stand-in. Check exact stdout, stderr and exit status under command substitution. Run `bash -n` separately on each changed script and `shellcheck scripts/*.sh` where installed.
Requirements: R1
Interfaces: I2

### T2: Implement foreground stack ownership

Wire I1 to `scripts/app-test.sh`. Probe 4173 before expensive work and handle a later bind failure. Establish cleanup before fallible startup and supervise active resolver/build descendants as well as both services. Run `npm run build` each time. Create private storage outside the checkout and seed the DSL before starting wuDict. Use private HOME/XDG, dictionary and DB paths, `AUTH=on`, a random token, loopback binding, a dynamically allocated port, `USE_CACHED=1`, `INDEX_WORKERS=1`, `NO_BROWSER=1` and `TRAY=0`. Suppress the upstream banner. Start `node gateway/dist/pxdict-gateway.mjs` with the matching upstream URL/token, fresh session secret, absolute `PWA_DIR`, fixed listen address and `PUBLIC_URL`, and I1’s login and header settings. Use explicit service environments. Print the private path for teardown verification. Reap children before removing that directory.

Verify: Offline, inspect service environments and cleanup targets, check script syntax and exercise the existing workspace build. At the gate, exercise R1 and all R2 scenarios. Signal the npm PID during build, partial startup and ready state. Check recorded PIDs and the private path after exit, verify a second launcher fails without disturbing the first, and compare dev-data presence and content before and after.
Requirements: R1, R2
Interfaces: I1

### T3: Add browser scenarios and runner configuration

Pin root devDependency `@playwright/test` to `1.58.2`. Configure `testDir: './e2e'`, the I1 base URL, English locale, JUnit reporting and `screenshot: 'on'`. Use `desktop` with Desktop Chrome and `mobile` with Pixel 7 Chromium emulation. Assign project output directories `test-results/desktop` and `test-results/mobile`. Use the report filename from each T4 invocation. Iterfex owns startup. Write both R3 cases once using visible form locators, retrying assertions and a frame locator for the definition. Set the test IP header before navigation and vary addresses across projects, tests, retries and repeated invocations. Extend `tsconfig.base.json` in a root config covering only the Playwright config and E2E sources, with Node types. Append `tsc --noEmit -p .` to root typecheck. Ignore `build/` and `test-results/` in ESLint and add `test-results/` to `.gitignore`. Preserve workspace-only unit discovery.

Verify: `git check-ignore build/e2e-desktop.xml test-results/mobile/example.png` lists both paths. After the engine installs the dependency, its existing typecheck, lint, test and build checks pass. Confirm report contents and screenshot retention at the merge gate.
Requirements: R3, R4

### T4: Document and check merge-gate acceptance

Add the command to contributor-reference section 4, the full procedure and fixture values to `scripts/README.md`, and an Unreleased/Added changelog entry. Document resolver precedence, cold-cache prerequisites, readiness and shutdown. Include the following instructions in the implementation summary for the owner, starting from the clean engine-committed candidate with npm dependencies installed.

1. Run `npx playwright install chromium`, then `npm run app:test` in a foreground terminal. Record the temporary data path.
2. In another terminal poll `curl -fsS http://127.0.0.1:4173/healthz` for up to 180 seconds. Proceed on HTTP 200 while the original launcher remains alive.
3. Run `PLAYWRIGHT_JUNIT_OUTPUT_NAME=build/e2e-desktop.xml npx playwright test --project=desktop`.
4. Run `PLAYWRIGHT_JUNIT_OUTPUT_NAME=build/e2e-mobile.xml npx playwright test --project=mobile`.
5. Check each XML for both named passing cases and the corresponding screenshot for each case under its platform directory. Stop the launcher, check that its temporary directory and processes are gone, and confirm `git status --porcelain` is empty.

Deliver the configuration proposal for application on main after merge. Record browser acceptance separately from engine checks.

Verify: Cross-check commands and fixture values across launcher, specs, proposal and docs. Run `git diff --check` and inspect changed paths. At the documentation gate inspect the engine-regenerated I1 module: its title and Source must both be `package.json` and its symbol heading must be `app:test`. Leave generation of protected documentation to the engine.
Requirements: R2, R4, R5

## Plan changes

DP6 adds the exact module title, Source and symbol heading to I1 and checks each independently in T4. The invocation stays `npm run app:test`.

## Review focus

- A failed release download in command substitution yields a nonzero status and no path (T1).
- Inherited data, secret-file, SMTP and OAuth settings cannot redirect writes or activate external integrations (T2).
- A signal delivered only to npm during a build or partial startup leaves no surviving owned child or private directory (T2).
- Mobile execution retains desktop evidence, and repeated wrong-password attempts still reach credential validation (T3).

## Risks

Preflight cannot reserve 4173 through the build. The gate must observe both launcher liveness and health. The published login and test client-IP header belong only to this isolated loopback stack. The owner applies `.iterfex/project.yaml` on main, and the engine generates `.iterfex/docs/`. Recent image-smoke, dependency and contributor-reference changes are the baseline.

## Uncertainties

- Deferred: The engine installs the dependency and updates the lockfile. Chromium installation and live browser acceptance require the merge-gate host. An offline cold checkout needs an executable wuDict override or a matching cache.
- Assumption: `@playwright/test@1.58.2` supplies the named device presets, JUnit filename override and project output behavior. Confirm through engine typecheck and both gate invocations.
- Assumption: The draft `platforms`, `command`, `report` and `ready_timeout` fields express the installed iterfex schema or can be corrected under D3. Validate the timeout units and minimum engine version before activation.
- Deferred: No rendered module exists in this worktree. DP6’s three-field check follows engine regeneration.

## Agents

| role | profile(s) | model | effort | source | reason |
|---|---|---|---|---|---|
| consistency_checker | claude-sub > codex-sub | strong | default | default/default |  |
| doc_reviewer | claude-sub > codex-sub | strong | default | default/default |  |
| implementer | codex-sub > claude-sub | strong | medium | planner/owner | Process ownership across npm, Bash and child services needs careful implementation during partial startup and shutdown. |
| planner | claude-sub > codex-sub | strong | default | default/default |  |
| reviewer | claude-sub > codex-sub | strong | medium | planner/owner | Review must trace data isolation and signal handling in both launchers and verify that the second browser run preserves the first run’s evidence. |
| shaper | claude-sub > codex-sub | strong | default | default/default |  |
