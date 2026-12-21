# Function docs: `scripts/wudict-bin.sh`

<!-- Managed by iterfex. Do not edit directly in implementation tasks. -->

## `wudict_bin`

- **Source:** `scripts/wudict-bin.sh`
- **Signature:** `wudict_bin` from a Bash caller at repository root, including `wudict="$(wudict_bin)"`.
- **Inputs:** Optional `WUDICT_BIN`, `WUDICT_VERSION`, `WUDICT_REPO`, `WUDICT_BUILD`, repository version pin, host OS and architecture. The default repository is `wuweidict/wudict`.
- **Returns:** Success writes exactly one newline-terminated executable path to stdout. A valid executable override wins and preserves its supplied spelling, including relative paths and spaces. A cache hit returns the executable under `.cache/wudict/<version>-<mode>/` at the repository root.
- **Behaviour:** Both launchers resolve an override first, then a matching cached executable. On a miss the default `release` mode downloads for the supported host. Explicit `source` mode builds the selected tag with Go.
- **Errors:** An invalid nonempty override, unsupported host, unsupported mode on a cache miss, missing prerequisite or failed download/build returns nonzero with diagnostics on stderr and no path on stdout, including inside command substitution. A failed release download does not trigger a source build.
- **Side effects:** Cache misses can fetch or build under `.cache/wudict/`. Resolving the executable starts no service and creates no application data.
