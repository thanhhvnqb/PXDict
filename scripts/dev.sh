#!/usr/bin/env bash
# Run the PXDict development stack: wuDict (loopback) + pxdict-gateway + the Vite dev server.
#
#   scripts/dev.sh
#
# Open http://127.0.0.1:5173 (Vite). Vite forwards /app-api, /api, /res, /r and /healthz to the gateway.
# Ctrl-C stops everything; if one process exits, the others are stopped too.
#
# Requirements: Node.js 26 LTS (see .nvmrc), npm, curl. Go only for WUDICT_BUILD=source.
#
# Environment (all optional):
#   WUDICT_VERSION   wuDict tag (default: contents of ./WUDICT_VERSION)
#   WUDICT_REPO      GitHub repository with the tags (default wuweidict/wudict)
#   WUDICT_BIN       use this wuDict binary instead of downloading one
#   WUDICT_BUILD     "release" (default): download the official -cgo release binary (fine on glibc
#                    Linux and macOS); "source": build the purego binary from source, as the image does
#                    (needs Go and git)
#   DEV_DATA_DIR     data directory with the /data layout (default .cache/dev-data)
#   GATEWAY_PORT     gateway port (default 8080)
#   WUDICT_PORT      wuDict port (default 6888)
# Every gateway variable (ADMIN_EMAIL, ADMIN_PASSWORD, REGISTRATION, AUTH_*, SMTP_URL, …) is passed
# through. Without ADMIN_PASSWORD, the first start creates the user "admin" and logs its one-time
# password; `DATA_DIR=.cache/dev-data npx tsx gateway/src/main.ts user reset-password admin` prints a
# new one.
# The ( … ) subshells below scope each process's environment on purpose:
# shellcheck disable=SC2030,SC2031
set -euo pipefail
shopt -s inherit_errexit

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$repo_root"

data="${DEV_DATA_DIR:-$repo_root/.cache/dev-data}"
gateway_port="${GATEWAY_PORT:-8080}"
wudict_port="${WUDICT_PORT:-6888}"

log() { printf '\033[1;34m[dev]\033[0m %s\n' "$*" >&2; }
die() { printf '\033[1;31m[dev]\033[0m %s\n' "$*" >&2; exit 1; }

for cmd in node npm curl; do
  command -v "$cmd" >/dev/null || die "$cmd is required (see the header of scripts/dev.sh)"
done

# --- wuDict binary -------------------------------------------------------------------------------
# shellcheck source=scripts/wudict-bin.sh
source scripts/wudict-bin.sh
wudict="$(wudict_bin)"
[[ "$wudict" = /* ]] || wudict="$repo_root/$wudict"
log "wuDict: $wudict"

# --- workspace dependencies (shared/, gateway/, pwa/) --------------------------------------------
if [[ ! -d node_modules || package-lock.json -nt node_modules/.package-lock.json ]]; then
  log "installing dependencies"
  npm ci
fi
bin="$repo_root/node_modules/.bin"

# --- data directory (same layout as /data in the image) ------------------------------------------
mkdir -p "$data"/{dictionaries,db,gateway,proposals,tmp} "$data"/.wudict/{config,data,state,home}

# A fresh token per run: only the gateway and wuDict know it.
auth_token="$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')"
# The session secret must survive restarts (or everyone is signed out); kept in the data dir like the
# image does.
secret_file="$data/gateway/better-auth-secret"
if [[ -z "${BETTER_AUTH_SECRET:-}" ]]; then
  [[ -s "$secret_file" ]] || (umask 077 && od -An -N32 -tx1 /dev/urandom | tr -d ' \n' >"$secret_file")
  BETTER_AUTH_SECRET="$(<"$secret_file")"
fi

pids=()
# shellcheck disable=SC2329 # invoked by the EXIT trap
cleanup() {
  trap - EXIT INT TERM
  if ((${#pids[@]})); then
    log "stopping"
    kill "${pids[@]}" 2>/dev/null || true
    wait "${pids[@]}" 2>/dev/null || true
  fi
}
trap cleanup EXIT
trap 'exit 130' INT TERM

# wuDict: loopback only, AUTH=on, USE_CACHED=1 (AGENTS.md §2). HOME must not be the data dir
# (docs/wudict-notes.md, Q12).
(
  export HOME="$data/.wudict/home" \
    XDG_CONFIG_HOME="$data/.wudict/config" \
    XDG_DATA_HOME="$data/.wudict/data" \
    XDG_STATE_HOME="$data/.wudict/state" \
    DICT_DIR="$data/dictionaries" \
    DB_DIR="$data/db" \
    AUTH=on \
    AUTH_TOKEN="$auth_token" \
    SERVER_IP=127.0.0.1 \
    SERVER_PORT="$wudict_port" \
    USE_CACHED=1 \
    INDEX_WORKERS=1 \
    NO_BROWSER=1
  exec "$wudict" serve
) &
pids+=($!)
log "wuDict on 127.0.0.1:$wudict_port (data: $data)"

# Gateway from source, restarted on change (tsx watch).
(
  cd gateway
  export LISTEN_ADDR="127.0.0.1:$gateway_port" \
    PUBLIC_URL="http://127.0.0.1:5173" \
    DATA_DIR="$data" \
    WUDICT_URL="http://127.0.0.1:$wudict_port" \
    AUTH_TOKEN="$auth_token" \
    BETTER_AUTH_SECRET="$BETTER_AUTH_SECRET" \
    PWA_DIR="$repo_root/pwa/dist" \
    LOG_LEVEL="${LOG_LEVEL:-debug}"
  exec "$bin/tsx" watch src/main.ts
) &
pids+=($!)
log "gateway on 127.0.0.1:$gateway_port"

(
  cd pwa
  export PXDICT_GATEWAY_URL="http://127.0.0.1:$gateway_port"
  exec "$bin/vite"
) &
pids+=($!)
log "PWA on http://127.0.0.1:5173"

# Stop everything as soon as one process exits.
set +e
wait -n "${pids[@]}"
status=$?
log "a process exited (status $status)"
exit "$status"
