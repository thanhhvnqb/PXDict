# scripts

| Script | Phase | Purpose |
|---|---|---|
| `dev.sh` | 1 | Run wuDict + gateway (`tsx watch`) + Vite locally (see its header for options) |
| `smoke-test.sh` | 2 | Smoke-test a built image: PWA, `/healthz`, 404 for non-allowlisted wuDict routes, loopback-only wuDict, a lookup through the gateway |
| `dev-deploy-check.sh` | 9 | Check dev container health, confinement, isolation, tunnel registration and public HTTPS. Use `--local` for app-only checks without tunnel credentials. |
| `dev-deploy.sh` | 9 | Deploy a `main` commit's GHCR image (`sha-<sha12>`, pinned by digest) to `~/pxdict-dev`, then run the dev check; iterfex runs it after a merge ([operations.md](../docs/operations.md#automatic-dev-deploy)) |
| `latest-wudict.sh` | 8 | Print the newest stable wuDict tag (`vX.Y.Z`, pre-releases ignored; used by `build-image.yml`) |
| `setup-swap.sh` | 9 | Enable a swap file and swap-friendly sysctls on the host (root) |
| `server-update.sh` | 9 | Pull the image, back up if asked, recreate and wait until healthy (self-hosted, systemd timer) |
| `backup.sh` | 9 | Encrypted archive of the gateway database, secret, wuDict config, `compose.yaml` and `.env` |
| `load-test.mjs` | 10 | N virtual users look words up; throughput and p50/p95/p99 of `/api/search` through the gateway or directly against wuDict ([operations.md](../docs/operations.md#load-testing)) |
| `restore.sh` | 9 | Restore a `backup.sh` archive (moves the replaced files aside) |
| `spike/run-wudict.sh` | 0 | Run a wuDict binary with PXDict's `/data` layout and settings |
| `spike/make-test-dicts.py` | 0 | Generate small MDX/MDD test dictionaries (CSS, JS, images, audio) |
| `spike/make-big-dict.py` | 0 | Generate a 1M-headword MDX for RAM measurements |

## Real-stack browser tests

From the repository root, use the project Node version and installed workspace dependencies.
Both launchers use an executable `WUDICT_BIN` first, then
`.cache/wudict/<version>-<mode>/wudict`. The tag defaults to the pin in `WUDICT_VERSION`.
On a cache miss, release mode needs curl and network access to the official CGO release
for glibc Linux or macOS (amd64 or arm64). Set `WUDICT_BUILD=source` to clone the tag and build
with git and the Go version required by wuDict. `WUDICT_REPO` defaults to `wuweidict/wudict`.
Every browser-test launch requires util-linux-compatible `flock` for checkout ownership
and `curl` to poll wuDict for readiness, including offline runs.
An offline launch requires the override or the cached executable.

1. Start with a clean, committed candidate. Record whether `.cache/dev-data` exists and
   checksum its files if present. Run `npx playwright install chromium`, then `npm run app:test`
   in a foreground terminal. Record the printed private directory. The launcher builds current
   sources, starts wuDict on a separate loopback port, and serves the built PWA through the gateway.
2. In a second terminal run
   `curl -fsS --retry 180 --retry-delay 1 --retry-connrefused --retry-max-time 180 --max-time 2 http://127.0.0.1:4173/healthz`.
   Continue only on HTTP 200 with the original launcher still running.
3. Run both commands in order:

   ```sh
   PLAYWRIGHT_JUNIT_OUTPUT_NAME=build/e2e-desktop.xml npx playwright test --project=desktop
   PLAYWRIGHT_JUNIT_OUTPUT_NAME=build/e2e-mobile.xml npx playwright test --project=mobile
   ```

4. Inspect both XML files. In each report, verify that every case in `e2e/smoke.spec.ts` and
   `e2e/admin-upload.spec.ts` passed. The smoke cases cover the hello article and a wrong
   password. The upload cases cover opening the form, refusing an unsupported file, suggesting
   a title and id, reviewing and discarding a warned upload, detecting a duplicate id and using
   the Vietnamese interface. Check for a screenshot of each case under both
   `test-results/desktop` and `test-results/mobile`.
5. Stop the foreground launcher with Ctrl-C. Verify the recorded directory disappeared,
   its child processes exited, the dev-data checksums or absence match, and
   `git status --porcelain` is empty.

The temporary admin login is `e2eadmin` (`e2eadmin@example.test`) with password
`PXDict-e2e-only-4173`. The dictionary defines `hello` as “a greeting”. Each test
sets a fresh client address in `x-pxdict-test-ip` before navigation.

To check rate limits on the same running stack, run
`npx playwright test --project=mobile --grep "Wrong password" --repeat-each=6 --workers=1 --reporter=line --output=test-results/repeated`.
Each attempt should reach the password error. Compare the desktop reports and screenshots
before and after the mobile runs.

Two launcher checks run offline without a running stack. Run `bash scripts/tests/wudict-bin.sh`
for resolver output, cache collisions and download failures. Run `bash scripts/tests/app-test-contention.sh`
for concurrent startup and lock release.

For launcher acceptance, repeat with a listener on 6888 and inherited `DATA_DIR`,
`ADMIN_PASSWORD_FILE`, `SMTP_URL_FILE` and OAuth secret-file settings pointing at
disposable sentinels. Verify both tests pass and the sentinels and listener survive.
Start a second `npm run app:test` from the same checkout as soon as the first prints
its private directory, while the gateway port is still free. Verify it exits nonzero
with “another app:test launcher owns this checkout” before printing a directory or
starting a build. Repeat once the first launcher is ready and confirm it still serves
the article. After stopping it, verify a new launch can build and serve normally.
For the late-bind case, occupy 4173 after the build starts. Verify the launcher starts
wuDict, exits nonzero with a diagnostic naming 4173, stops its wuDict process and removes
its private directory. Confirm the listener you started still serves requests.
Inspect the process tree with `ps -eo pid,ppid,pgid,comm`.
On separate launches send `kill -TERM <npm-pid>` or `kill -INT <npm-pid>` during build,
after wuDict starts, and after readiness. Verify the recorded child PIDs and private
directory disappear and the port is reusable. Separately stop each service and verify the
launcher exits nonzero and removes its sibling and directory. Also run
`WUDICT_BIN=/bin/true npm run app:test` and check that an immediate successful upstream exit
fails the launcher and removes its printed directory. Record browser and lifecycle
acceptance separately from workspace checks.

When reviewing the regenerated function reference, check that the launcher module title
and Source both read `package.json` and that its symbol heading reads `app:test`.
