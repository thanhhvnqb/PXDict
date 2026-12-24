#!/usr/bin/env bash
# Check dev container confinement, health and isolation without changing the deployment.
#
#   scripts/dev-deploy-check.sh [project] [url]
#   scripts/dev-deploy-check.sh --local [project]
#   Defaults: pxdict-dev, https://pxdict-dev.pservix.com
#
# Requirements: docker, plus curl for the default mode (which checks the tunnel and public HTTPS).
set -euo pipefail
shopt -s inherit_errexit

usage() {
  printf '%s\n' 'Usage: dev-deploy-check.sh [project] [url]' \
    '       dev-deploy-check.sh --local [project]'
}

local_mode=0
if [[ "${1:-}" == --local ]]; then
  local_mode=1
  shift
fi
if [[ "${1:-}" == -h || "${1:-}" == --help ]]; then
  usage
  exit 0
fi
for arg in "$@"; do
  if [[ "$arg" == -* ]]; then
    usage >&2
    exit 2
  fi
done
if (($# > 2 - local_mode)); then
  usage >&2
  exit 2
fi

project="${1:-pxdict-dev}"
url="${2:-https://pxdict-dev.pservix.com}"
url="${url%/}"
failures=0

log() { printf '[dev-check] %s\n' "$*" >&2; }
pass() { printf '  ok   %s\n' "$*" >&2; }
fail() {
  printf '  FAIL %s\n' "$*" >&2
  failures=$((failures + 1))
}

report_results() {
  if ((failures)); then
    log "$failures check(s) failed"
    exit 1
  fi
  log 'All required checks passed'
}

if [[ ! "$url" =~ ^https://[^/?#@[:space:]]+$ ]]; then
  fail 'URL must be an HTTPS origin, such as https://pxdict-dev.pservix.com'
  exit 1
fi

container_ids() {
  docker ps -a --filter "label=com.docker.compose.project=$1" \
    --filter "label=com.docker.compose.service=$2" -q
}

find_container() {
  local service="$1" ids
  if ! ids="$(container_ids "$project" "$service")"; then
    printf '%s: cannot list containers in %s\n' "$service" "$project"
  elif [[ -z "$ids" ]]; then
    printf '%s: container missing from %s\n' "$service" "$project"
  elif [[ "$ids" == *$'\n'* ]]; then
    printf '%s: multiple containers found in %s\n' "$service" "$project"
  else
    printf '%s\n' "$ids"
    return 0
  fi
  return 1
}

data_mount() {
  docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Source}}{{end}}{{end}}' "$1"
}

check_confined() {
  local service="$1" id="$2" before="$failures" details
  local user caps security read_only privileged network pid ipc memory pids
  # Keep mount paths on separate lines, since either path may contain spaces.
  if ! details="$(docker inspect -f '{{.Config.User}}
{{json .HostConfig.CapDrop}}
{{json .HostConfig.SecurityOpt}}
{{.HostConfig.ReadonlyRootfs}}
{{.HostConfig.Privileged}}
{{.HostConfig.NetworkMode}}
{{.HostConfig.PidMode}}
{{.HostConfig.IpcMode}}
{{.HostConfig.Memory}}
{{if .HostConfig.PidsLimit}}{{.HostConfig.PidsLimit}}{{end}}
{{range .Mounts}}{{println .Source}}{{println .Destination}}{{end}}' "$id")"; then
    fail "$service: cannot inspect confinement"
    return
  fi

  {
    IFS= read -r user
    IFS= read -r caps
    IFS= read -r security
    IFS= read -r read_only
    IFS= read -r privileged
    IFS= read -r network
    IFS= read -r pid
    IFS= read -r ipc
    IFS= read -r memory
    IFS= read -r pids || pids=''
    if grep -E 'docker\.sock$' >/dev/null; then
      fail "$service: has a Docker socket mount"
    fi
  } <<<"$details"

  [[ -n "$user" && "${user%%:*}" != 0 && "${user%%:*}" != root ]] || fail "$service: runs as root"
  [[ "$caps" == *'"ALL"'* ]] || fail "$service: does not drop ALL capabilities"
  [[ "$security" == *'"no-new-privileges:true"'* || "$security" == *'"no-new-privileges"'* ]] ||
    fail "$service: no-new-privileges is disabled"
  [[ "$read_only" == true ]] || fail "$service: root filesystem is writable"
  [[ "$privileged" != true ]] || fail "$service: runs privileged"
  [[ "$network" != host ]] || fail "$service: uses the host network namespace"
  [[ "$pid" != host ]] || fail "$service: uses the host PID namespace"
  [[ "$ipc" != host ]] || fail "$service: uses the host IPC namespace"
  [[ "$memory" != 0 ]] || fail "$service: has no memory limit"
  [[ -n "$pids" && "$pids" != 0 && "$pids" != -1 ]] || fail "$service: has no PID limit"

  if ((failures == before)); then
    pass "$service is confined (non-root, read-only root, no capabilities, isolated namespaces, resource limits)"
  fi
}

check_data() {
  local production dev_source prod_source id
  if [[ -z "$app" ]]; then
    fail 'cannot check /data without the dev app container'
  elif ! dev_source="$(data_mount "$app")" || [[ -z "$dev_source" ]]; then
    fail 'cannot find the dev app /data mount source'
  elif ! production="$(container_ids pxdict app)"; then
    fail 'cannot list production app containers to compare /data'
  elif [[ -z "$production" ]]; then
    if ! production="$(docker ps -a --filter 'label=com.docker.compose.project=pxdict' -q)"; then
      fail 'cannot list production containers to compare /data'
    elif [[ -n "$production" ]]; then
      fail 'production project exists with no app container to compare /data'
    else
      pass 'production project absent; /data comparison skipped'
    fi
  else
    while IFS= read -r id; do
      if ! prod_source="$(data_mount "$id")" || [[ -z "$prod_source" ]]; then
        fail "cannot find the production app /data mount source ($id)"
      elif [[ "$dev_source" == "$prod_source" ]]; then
        fail 'dev and production share the same /data mount source'
      else
        pass 'dev and production /data mount sources differ'
      fi
    done <<<"$production"
  fi
}

check_health_body() {
  local health_body="$1"
  local status_pattern='"status"[[:space:]]*:[[:space:]]*"ok"'
  local version_pattern='"version"[[:space:]]*:[[:space:]]*"([[:alnum:].+_-]+)"'
  if [[ "$health_body" == \{*\} && "$health_body" =~ $status_pattern && "$health_body" =~ $version_pattern ]]; then
    pass "/healthz returned ok (version ${BASH_REMATCH[1]})"
  else
    fail '/healthz did not report status ok and a version'
  fi
}

log "Checking Docker project $project"
if ! app="$(find_container app)"; then
  fail "$app"
  app=''
elif state="$(docker inspect -f '{{.State.Status}}' "$app")" &&
  health="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$app")"; then
  if [[ "$state" == running && "$health" == healthy ]]; then
    pass 'app is running and healthy'
  else
    fail "app state: $state, health: $health"
  fi
else
  fail 'cannot inspect app state and health'
fi

if [[ -z "$app" ]]; then
  fail 'cannot check host ports without the dev app container'
elif ports="$(docker port "$app")" && [[ -z "$ports" ]]; then
  pass 'app publishes no host ports'
else
  fail 'app publishes host ports or port inspection failed'
fi
if [[ -n "$app" ]]; then
  check_confined app "$app"
fi

if ((local_mode)); then
  log 'skip cloudflared (--local)'
elif ! tunnel="$(find_container cloudflared)"; then
  fail "$tunnel"
else
  if state="$(docker inspect -f '{{.State.Status}}' "$tunnel")" && [[ "$state" == running ]]; then
    pass 'cloudflared is running'
  else
    fail "cloudflared state: ${state:-inspection failed}"
  fi
  check_confined cloudflared "$tunnel"

  # Keep environment values inside the pipe, including when the script runs with shell tracing.
  if ! token_settings="$(
    docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$tunnel" |
      awk '/^(TUNNEL_TOKEN|CLOUDFLARE_TUNNEL_TOKEN)=/ { print "inline" }
           $0 == "TUNNEL_TOKEN_FILE=/run/secrets/cloudflare_tunnel_token" { print "file" }'
  )"; then
    fail 'cannot inspect cloudflared environment'
  elif grep -qx inline <<<"$token_settings"; then
    fail 'cloudflared has a token in its environment'
  elif grep -qx file <<<"$token_settings"; then
    pass 'cloudflared uses /run/secrets/cloudflare_tunnel_token with no inline token environment variable'
  else
    fail 'cloudflared is missing the expected token file setting'
  fi

  # Drain the full stream so grep cannot close the pipe early under pipefail.
  if docker logs "$tunnel" 2>&1 | grep -F 'Registered tunnel connection' >/dev/null; then
    pass 'cloudflared logs show a registered tunnel connection'
  else
    fail 'cloudflared logs do not confirm a registered tunnel connection'
  fi
fi

check_data

if ((local_mode)); then
  if [[ -z "$app" ]]; then
    fail 'cannot check /healthz without the dev app container'
  elif ! health_body="$(docker exec "$app" wget -q -O - http://127.0.0.1:8080/healthz)"; then
    fail 'cannot read /healthz from inside the dev app container'
  else
    check_health_body "$health_body"
  fi
  log 'skip public routes (--local)'
  report_results
  exit 0
fi

work="$(mktemp -d)"
body="$work/body"
headers="$work/headers"
curl_errors="$work/curl-errors"
trap 'rm -f -- "$body" "$headers" "$curl_errors"; rmdir -- "$work"' EXIT

# Disable .curlrc so local defaults cannot disable TLS verification or follow redirects.
status() {
  curl -q -sS --max-time 15 -o "$body" -D "$headers" -w '%{http_code}' "$1" 2>"$curl_errors"
}

expect_status() {
  local path="$1" expected="$2" got
  if ! got="$(status "$url$path")"; then
    fail "$path: $(<"$curl_errors")"
    return 1
  elif [[ "$got" != "$expected" ]]; then
    fail "$path returned HTTP $got (expected $expected)"
    return 1
  fi
}

log "Checking public routes at $url"
if expect_status /healthz 200; then
  check_health_body "$(<"$body")"
fi

if expect_status / 200; then
  if grep -Eiq '^content-type:[[:blank:]]*text/html([[:space:]]|;|$)' "$headers"; then
    pass '/ returned HTTP 200 with text/html'
  else
    fail '/ did not return text/html'
  fi
fi

for path in /setup /api/library; do
  if expect_status "$path" 404; then
    pass "$path returned HTTP 404"
  fi
done

if redirect="$(status "http://${url#https://}/")" && [[ "$redirect" == 3[0-9][0-9] ]] &&
  grep -Eiq '^location:[[:blank:]]*https://[^[:space:]]+' "$headers"; then
  pass 'HTTP redirects to HTTPS'
else
  log "WARN HTTP did not redirect to HTTPS (result: $redirect)"
fi

if expect_status /app-api/auth/methods 200; then
  if grep -Eiq '^cf-cache-status:[[:blank:]]*HIT[[:space:]]*$' "$headers"; then
    fail '/app-api/auth/methods returned cf-cache-status: HIT'
  else
    pass '/app-api/auth/methods was not a Cloudflare cache hit'
  fi
fi

report_results
