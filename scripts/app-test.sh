#!/usr/bin/env bash
# The npm script execs this shell so npm forwards signals directly to it.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
# shellcheck source=scripts/wudict-bin.sh
source scripts/wudict-bin.sh

# Give each background job its own process group, including npm's build tools.
set -m
data=
groups=()
# shellcheck disable=SC2329  # Called by the EXIT trap below.
cleanup() {
  trap '' INT TERM
  local pid i
  # A signal can arrive between starting a job and recording $!.
  while read -r pid; do
    [[ -z "$pid" || " ${groups[*]} " == *" $pid "* ]] || groups+=("$pid")
  done < <(jobs -p)
  for pid in "${groups[@]}"; do
    kill -TERM -- "-$pid" 2>/dev/null || true
  done
  for pid in "${groups[@]}"; do
    for ((i=0; i<30; i++)); do
      kill -0 -- "-$pid" 2>/dev/null || break
      sleep 0.1
    done
    kill -KILL -- "-$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
  done
  if [[ -n "$data" ]]; then rm -rf -- "$data"; fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

probe() {
  node -e 'const s = require("node:net").createServer();
    s.listen(Number(process.argv[1]), "127.0.0.1", () => {console.log(s.address().port); s.close()})' "$1"
}
# Both dist trees belong to this checkout. Hold its directory lock until EXIT
# cleanup has stopped the services reading them, even before 4173 is bound.
exec 9<.
command -v flock >/dev/null || { echo "app:test requires flock" >&2; exit 1; }
flock -n 9 || { echo "Cannot start on 4173: another app:test launcher owns this checkout" >&2; exit 1; }
probe 4173 >/dev/null || { echo "Cannot bind 127.0.0.1:4173" >&2; exit 1; }
umask 077
data="$(mktemp -d /tmp/pxdict-e2e.XXXXXXXX)"
echo "Temporary application directory: $data"
mkdir -p "$data"/{dictionaries/smoke,db,gateway,proposals,tmp,.wudict/{home,config,data,state}}
printf '%s\n' '#NAME "Smoke"' '#INDEX_LANGUAGE "English"' '#CONTENTS_LANGUAGE "English"' '' hello \
  $'\t[m1]a greeting[/m]' welcome $'\t[m1]for members[/m]' > "$data/dictionaries/smoke/smoke.dsl"
# One dictionary per Playwright project for e2e/guest.spec.ts to open and close: projects run in parallel.
for project in desktop mobile; do
  mkdir "$data/dictionaries/guest-$project"
  printf '%s\n' "#NAME \"Guest $project\"" '#INDEX_LANGUAGE "English"' '#CONTENTS_LANGUAGE "English"' '' welcome \
    $'\t[m1]for '"$project visitors[/m]" > "$data/dictionaries/guest-$project/guest-$project.dsl"
done

(set +m; wudict_bin) 9<&- > "$data/binary" &
groups=("$!")
wait "${groups[0]}"
groups=()
read -r wudict < "$data/binary"
# An override may be a bare filename relative to the repository.
[[ "$wudict" = /* ]] || wudict="$PWD/$wudict"

env -i PATH="$PATH" HOME="$data/.wudict/home" TMPDIR="$data/tmp" npm run build 9<&- &
groups=("$!")
wait "${groups[0]}"
groups=()

port="$(probe 0)"
token="$(node -p 'require("node:crypto").randomBytes(32).toString("hex")')"
secret="$(node -p 'require("node:crypto").randomBytes(32).toString("hex")')"
private=(env -i PATH="$PATH" HOME="$data/.wudict/home" TMPDIR="$data/tmp"
  XDG_CONFIG_HOME="$data/.wudict/config" XDG_STATE_HOME="$data/.wudict/state" XDG_DATA_HOME="$data/.wudict/data")
"${private[@]}" DICT_DIR="$data/dictionaries" DB_DIR="$data/db" AUTH=on AUTH_TOKEN="$token" \
  SERVER_IP=127.0.0.1 SERVER_PORT="$port" USE_CACHED=1 INDEX_WORKERS=1 NO_BROWSER=1 TRAY=0 \
  "$wudict" serve 9<&- >/dev/null 2>&1 &
groups=("$!")
# Wait for wuDict to listen before the gateway starts serving browser requests.
for ((i=0; i<180; i++)); do
  kill -0 "${groups[0]}" 2>/dev/null || { echo "wuDict exited during startup" >&2; exit 1; }
  if curl -qsSf --noproxy '*' --max-time 1 "http://127.0.0.1:$port/api/dicts" >/dev/null 2>&1; then
    break
  fi
  sleep 0.25
done
if ((i == 180)); then echo "wuDict did not become ready" >&2; exit 1; fi
"${private[@]}" LISTEN_ADDR=127.0.0.1:4173 PUBLIC_URL=http://127.0.0.1:4173 DATA_DIR="$data" \
  WUDICT_URL="http://127.0.0.1:$port" AUTH_TOKEN="$token" BETTER_AUTH_SECRET="$secret" PWA_DIR="$PWD/pwa/dist" \
  ADMIN_USERNAME=e2eadmin ADMIN_EMAIL=e2eadmin@example.test ADMIN_PASSWORD=PXDict-e2e-only-4173 \
  CLIENT_IP_HEADER=x-pxdict-test-ip node gateway/dist/pxdict-gateway.mjs 9<&- >/dev/null 2>&1 &
groups+=("$!")
# Check each PID separately so an exit before supervision begins is observed too.
while kill -0 "${groups[0]}" 2>/dev/null && kill -0 "${groups[1]}" 2>/dev/null; do
  sleep 0.25
done
echo "A service exited while serving the test app on 127.0.0.1:4173" >&2
exit 1
