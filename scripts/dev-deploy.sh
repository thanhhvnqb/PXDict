#!/usr/bin/env bash
# Deploy one commit of main to the dev stack (docs/operations.md#automatic-dev-deploy).
#
#   scripts/dev-deploy.sh [commit]      commit defaults to $ITERFEX_COMMIT
#
# Run it from a checkout that has the commit; iterfex runs it in a worktree at the merge commit.
#   1. A commit that changed no path that builds an image (`on.push.paths` of build-image.yml at
#      that commit, compared with its first parent) has no image: nothing to deploy, exit 0.
#   2. Wait for ghcr.io/<owner>/pxdict:sha-<sha12>, which build-image.yml publishes only after
#      every check passed.
#   3. Pull it by digest, set PXDICT_IMAGE=<image>:sha-<sha12>@<digest> in <dev dir>/.env, run
#      `docker compose up -d --wait` there.
#   4. Run <dev dir>/dev-deploy-check.sh, retried while a recreated tunnel reconnects.
# A failure leaves the previous PXDICT_IMAGE in the log; there is no automatic rollback.
#
# Settings (environment, all optional):
#   PXDICT_DEV_DIR        dev Compose directory (default ~/pxdict-dev)
#   PXDICT_IMAGE_REPO     image repository (default ghcr.io/<owner of origin>/pxdict)
#   DEV_DEPLOY_WAIT       seconds to wait for the image (default 1500)
#   DEV_DEPLOY_POLL       seconds between registry checks (default 30)
#   DEV_DEPLOY_CHECKS     attempts of dev-deploy-check.sh (default 3)
#   DEV_DEPLOY_CHECK_GAP  seconds between those attempts (default 20)
#
# Requirements: bash, git, docker with the buildx and compose plugins, jq, flock (util-linux).
# No sudo; it changes only the dev directory's .env and the pxdict-dev Compose project.
set -euo pipefail
shopt -s inherit_errexit

log() { printf '[dev-deploy] %s\n' "$*" >&2; }
die() {
  log "ERROR: $*"
  exit 1
}

if [[ "${1:-}" == -h || "${1:-}" == --help ]]; then
  sed -n '2,/^set -euo/{/^set -euo/d;s/^# \{0,1\}//;p}' "$0"
  exit 0
fi
(($# <= 1)) || die 'usage: dev-deploy.sh [commit]'

dir="${PXDICT_DEV_DIR:-$HOME/pxdict-dev}"
wait_s="${DEV_DEPLOY_WAIT:-1500}"
poll_s="${DEV_DEPLOY_POLL:-30}"
checks="${DEV_DEPLOY_CHECKS:-3}"
check_gap="${DEV_DEPLOY_CHECK_GAP:-20}"
for n in "$wait_s" "$poll_s" "$checks" "$check_gap"; do
  [[ "$n" =~ ^[0-9]+$ ]] || die "not a whole number of seconds or attempts: $n"
done
((checks >= 1)) || die 'DEV_DEPLOY_CHECKS must be at least 1'

ref="${1:-${ITERFEX_COMMIT:-}}"
[[ -n "$ref" ]] || die 'no commit: pass one or set ITERFEX_COMMIT'
commit="$(git rev-parse --verify --quiet "${ref}^{commit}")" || die "commit not found: $ref"
short="${commit:0:12}"

# 1. Did the commit change a path that builds an image?
workflow=.github/workflows/build-image.yml
image_paths() {
  git show "$commit:$workflow" | awk '
    /^  push:[[:space:]]*$/ { push = 1; next }
    push && /^    paths:[[:space:]]*$/ { paths = 1; next }
    paths && match($0, /^      - "[^"]+"[[:space:]]*$/) {
      line = $0; sub(/^      - "/, "", line); sub(/"[[:space:]]*$/, "", line); print line; next
    }
    paths { exit }
    push && /^  [^ ]/ { exit }'
}
builds_image() {
  local patterns=() files=() f p
  mapfile -t patterns < <(image_paths || true)
  if ((${#patterns[@]} == 0)); then
    log "WARN no push paths found in $workflow at $short; assuming the commit has an image"
    return 0
  fi
  if ! git rev-parse --verify --quiet "${commit}^1" >/dev/null; then
    return 0 # a root commit builds everything
  fi
  mapfile -t files < <(git diff --name-only "${commit}^1" "$commit")
  for f in "${files[@]}"; do
    for p in "${patterns[@]}"; do
      # shellcheck disable=SC2053 # the workflow's path filter is a glob; ** matches across /
      [[ "$f" == $p ]] && return 0
    done
  done
  return 1
}
if ! builds_image; then
  log "commit $short changed no image path: no image to deploy, dev keeps its current image"
  exit 0
fi

[[ -d "$dir" && -f "$dir/compose.yaml" && -f "$dir/.env" ]] ||
  die "$dir needs compose.yaml and .env (docs/operations.md#development-deployment)"
[[ -x "$dir/dev-deploy-check.sh" ]] || die "$dir/dev-deploy-check.sh is missing or not executable"

if [[ -n "${PXDICT_IMAGE_REPO:-}" ]]; then
  repo="$PXDICT_IMAGE_REPO"
else
  origin="$(git remote get-url origin)" || die 'no origin remote: set PXDICT_IMAGE_REPO'
  owner="$(sed -nE 's#^(https://|ssh://git@|git@)github\.com[:/]([^/]+)/.*#\2#p' <<<"$origin")"
  [[ -n "$owner" ]] || die "origin is not on github.com ($origin): set PXDICT_IMAGE_REPO"
  repo="ghcr.io/${owner,,}/pxdict"
fi
tag="$repo:sha-$short"

# One deploy at a time: a second one waits here for the first.
exec 9>>"$dir/.dev-deploy.lock"
flock -w "$((wait_s + 900))" 9 || die "another dev deploy holds $dir/.dev-deploy.lock"

# 2. Wait for the image.
digest_of() {
  docker buildx imagetools inspect "$1" --format '{{json .Manifest}}' 2>/dev/null |
    jq -er '.digest | select(test("^sha256:[0-9a-f]{64}$"))'
}
log "waiting up to ${wait_s}s for $tag"
deadline=$((SECONDS + wait_s))
until digest="$(digest_of "$tag")"; do
  ((SECONDS < deadline)) ||
    die "$tag did not appear within ${wait_s}s: check the Build image run of $short on GitHub"
  sleep "$poll_s"
done
image="$tag@$digest"
log "found $image"

# 3. Pull, switch the dev .env, recreate.
docker pull --quiet "$repo@$digest" >/dev/null
previous="$(sed -n 's/^PXDICT_IMAGE=//p' "$dir/.env" | tail -n 1)"
log "previous PXDICT_IMAGE: ${previous:-(none)}"
if [[ "$previous" != "$image" ]]; then
  new_env="$(mktemp "$dir/.env.XXXXXXXX")" # mode 0600, like .env
  trap 'rm -f -- "$new_env"' EXIT
  awk -v line="PXDICT_IMAGE=$image" '
    /^PXDICT_IMAGE=/ { if (!done) print line; done = 1; next }
    { print }
    END { if (!done) print line }' "$dir/.env" >"$new_env"
  mv -f -- "$new_env" "$dir/.env"
  trap - EXIT
  log "set PXDICT_IMAGE=$image (to roll back, set it to the previous value and run docker compose up -d in $dir)"
fi
(cd "$dir" && docker compose up -d --wait --wait-timeout 300) || die 'docker compose up did not become healthy'

# 4. Check the running stack.
attempt=1
until "$dir/dev-deploy-check.sh"; do
  ((attempt < checks)) || die "dev-deploy-check.sh failed $checks time(s) on $image"
  log "check attempt $attempt failed; again in ${check_gap}s"
  attempt=$((attempt + 1))
  sleep "$check_gap"
done
log "deployed $short to dev ($image)"
