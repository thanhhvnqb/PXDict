#!/usr/bin/env bash
# Exercise command substitution in an isolated resolver cache.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
resolver="$PWD/scripts/wudict-bin.sh"
fixture="$(mktemp -d "$PWD/.wudict-test.XXXXXXXX")"
trap 'rm -rf -- "$fixture"' EXIT
cd "$fixture"
mkdir tools
export PATH="$PWD/tools:$PATH" WUDICT_VERSION=fixture
unset WUDICT_BIN WUDICT_BUILD
resolve() { bash -c 'source "$1"; path="$(wudict_bin)" || exit $?; printf "%s\n" "$path"' _ "$resolver"; }
reject() {
  if resolve >out 2>err; then echo "unexpected resolver success" >&2; return 1; fi
  [[ ! -s out && -s err ]]
}
touch 'binary override'
chmod +x 'binary override'
WUDICT_BIN='binary override' resolve >out 2>err
[[ ! -s err ]]
diff -u <(echo 'binary override') out
WUDICT_BIN=missing reject
printf '#!/bin/sh\nexit 1\n' >tools/curl
chmod +x tools/curl
reject
cache=".cache/wudict/fixture-release/wudict"
cp 'binary override' "$cache"
resolve >out 2>err
[[ ! -s err ]]
diff -u <(echo "$PWD/$cache") out
rm "$cache"

# Supply a local download to exercise installation without contacting a host.
cat >tools/curl <<'CURL'
#!/usr/bin/env bash
while [[ "$1" != -o ]]; do shift; done
echo downloaded > "$2"
CURL
# A source cache collision must also be diagnosed before any network operation.
printf '#!/bin/sh\nexit 1\n' >tools/git
chmod +x tools/git
for mode in release source; do
  cache=".cache/wudict/fixture-$mode/wudict"
  mkdir -p "$cache"
  echo original > "$cache/wudict"
  WUDICT_BUILD="$mode" reject
  grep -F 'is a directory' err >/dev/null
  diff -u <(echo original) "$cache/wudict"
done

cache=".cache/wudict/fixture-release/wudict"
rm -r "$cache"
resolve >out 2>err
diff -u <(echo "$PWD/$cache") out
[[ -f "$cache" && -x "$cache" ]]
diff -u <(echo downloaded) "$cache"
