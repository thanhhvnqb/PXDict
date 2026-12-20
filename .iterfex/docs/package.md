# Function docs: `package.json:app`

<!-- Managed by iterfex. Do not edit directly in implementation tasks. -->

## `app:test`

- **Source:** `package.json`
- **Signature:** npm run app:test
- **Inputs:** Installed workspace dependencies, `curl` and util-linux-compatible `flock` on PATH, an available checkout lock, and free loopback port 4173. Every launch requires `curl`, including offline runs using `WUDICT_BIN` or a cached executable. Optional resolver settings are `WUDICT_BIN`, `WUDICT_VERSION`, `WUDICT_REPO` and `WUDICT_BUILD`. The launcher supplies its own data paths, ports, authentication, mail, OAuth and secret-file settings.
- **Returns:** Runs in the foreground. Begin browser tests when `http://127.0.0.1:4173/healthz` returns HTTP 200 while the launcher is still running.
- **Behaviour:** Runs `scripts/app-test.sh`, which takes an exclusive checkout lock without waiting, probes port 4173, creates private storage outside the checkout and builds current sources. It seeds `hello` with the definition `a greeting`, starts wuDict on a separate loopback port and polls `/api/dicts` with `curl` before starting the gateway serving the built PWA. The test admin is `e2eadmin`, email `e2eadmin@example.test`, password `PXDict-e2e-only-4173`. Browser tests send a distinct valid client address per attempt in `x-pxdict-test-ip`, the configured `CLIENT_IP_HEADER`.
- **Errors:** Missing `flock` or checkout lock contention causes a nonzero exit before temporary storage or build. Contention reports `another app:test launcher owns this checkout`, even when 4173 is free. If `curl` is missing and wuDict stays running, the readiness loop expires with `wuDict did not become ready`. Resolver, build, bind and unexpected service exits also fail the launcher, including a service exiting zero. Gateway bind diagnostics identify 4173. Diagnostics exclude credentials, tokens, session secrets and the wuDict access-key banner.
- **Side effects:** Application data stays in the private directory. Ignored build products and the optional `.cache/wudict/` binary cache can persist. On failure or SIGINT or SIGTERM through npm, cleanup terminates owned processes including build descendants, reaps owned children and removes the private directory. The checkout lock is held through cleanup and released on exit.
- **Example:** npm run app:test
