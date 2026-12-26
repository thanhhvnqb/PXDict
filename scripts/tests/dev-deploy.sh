#!/usr/bin/env bash
# Exercise scripts/dev-deploy.sh offline: a fixture repository, a stub docker, a stub dev check.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
deploy="$PWD/scripts/dev-deploy.sh"
workflow="$PWD/.github/workflows/build-image.yml"
fixture="$(mktemp -d)"
trap 'rm -rf -- "$fixture"' EXIT
cd "$fixture"

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

# Stub docker: an image appears after $APPEAR_AFTER registry checks; every call is logged.
mkdir tools
cat >tools/docker <<'DOCKER'
#!/usr/bin/env bash
echo "docker $*" >>"$STUB_LOG"
case "$1 ${2:-}" in
  "buildx imagetools")
    n=$(($(cat "$STUB_DIR/polls" 2>/dev/null || echo 0) + 1))
    echo "$n" >"$STUB_DIR/polls"
    ((n > APPEAR_AFTER)) || { echo "ERROR: $4: not found" >&2; exit 1; }
    printf '{\n  "mediaType": "x",\n  "digest": "sha256:%064d"\n}\n' 7 ;;
  "pull "* | "compose "*) ;;
  *) echo "unexpected docker $*" >&2; exit 1 ;;
esac
DOCKER
chmod +x tools/docker
export PATH="$fixture/tools:$PATH" STUB_DIR="$fixture" STUB_LOG="$fixture/docker.log"
export DEV_DEPLOY_POLL=0 DEV_DEPLOY_CHECK_GAP=0 PXDICT_DEV_DIR="$fixture/dev"
unset ITERFEX_COMMIT PXDICT_IMAGE_REPO

mkdir dev
printf 'name: pxdict-dev\n' >dev/compose.yaml
printf '# dev\nPXDICT_IMAGE=pxdict:dev-old\nPXDICT_UID=1000\n' >dev/.env
chmod 0600 dev/.env
cat >dev/dev-deploy-check.sh <<'CHECK'
#!/usr/bin/env bash
n=$(($(cat "$STUB_DIR/checks" 2>/dev/null || echo 0) + 1))
echo "$n" >"$STUB_DIR/checks"
((n > CHECK_FAILS))
CHECK
chmod +x dev/dev-deploy-check.sh

git init -q repo
cd repo
git config user.email test@example.test
git config user.name test
git remote add origin https://github.com/Some-Owner/PXDict.git
mkdir -p .github/workflows gateway docs
cp "$workflow" .github/workflows/
echo a >gateway/a.ts
echo a >docs/a.md
git add -A
git commit -qm base

reset() {
  rm -f "$STUB_LOG" "$fixture/polls" "$fixture/checks"
  printf '# dev\nPXDICT_IMAGE=pxdict:dev-old\nPXDICT_UID=1000\n' >"$fixture/dev/.env"
}
image_line() { grep '^PXDICT_IMAGE=' "$fixture/dev/.env"; }

# A docs-only commit has no image: nothing runs, .env is unchanged.
echo b >docs/a.md
git commit -qam docs
reset
ITERFEX_COMMIT="$(git rev-parse HEAD)" APPEAR_AFTER=0 CHECK_FAILS=0 "$deploy" 2>err ||
  fail "docs-only commit: $(cat err)"
grep -q 'changed no image path' err || fail 'docs-only commit: no message'
[[ ! -e "$STUB_LOG" ]] || fail 'docs-only commit called docker'
[[ "$(image_line)" == PXDICT_IMAGE=pxdict:dev-old ]] || fail 'docs-only commit changed .env'

# A gateway commit: wait for the image, pin it by digest in .env, recreate, check (one retry).
echo b >gateway/a.ts
git commit -qam gateway
sha="$(git rev-parse HEAD)"
digest="sha256:$(printf '%064d' 7)"
want="PXDICT_IMAGE=ghcr.io/some-owner/pxdict:sha-${sha:0:12}@$digest"
reset
APPEAR_AFTER=2 CHECK_FAILS=1 "$deploy" "$sha" 2>err || fail "gateway commit: $(cat err)"
[[ "$(image_line)" == "$want" ]] || fail "gateway commit: .env has $(image_line)"
[[ "$(grep -c . "$fixture/dev/.env")" == 3 ]] || fail 'gateway commit: .env lost or gained lines'
[[ "$(stat -c %a "$fixture/dev/.env")" == 600 ]] || fail 'gateway commit: .env is not 0600'
grep -q "^docker pull --quiet ghcr.io/some-owner/pxdict@$digest$" "$STUB_LOG" || fail 'no pull by digest'
grep -q '^docker compose up -d --wait' "$STUB_LOG" || fail 'no compose up'
[[ "$(cat "$fixture/polls")" == 3 && "$(cat "$fixture/checks")" == 2 ]] || fail 'polls or checks'
grep -q 'previous PXDICT_IMAGE: pxdict:dev-old' err || fail 'previous image not logged'
[[ -z "$(find "$fixture/dev" -name '.env.*')" ]] || fail 'temporary .env left behind'

# The image never appears: exit 1, .env unchanged.
reset
if DEV_DEPLOY_WAIT=0 APPEAR_AFTER=99 CHECK_FAILS=0 "$deploy" "$sha" 2>err; then
  fail 'missing image succeeded'
fi
grep -q 'did not appear' err || fail "missing image: $(cat err)"
[[ "$(image_line)" == PXDICT_IMAGE=pxdict:dev-old ]] || fail 'missing image changed .env'

# The check keeps failing: exit 1 after DEV_DEPLOY_CHECKS attempts.
reset
if DEV_DEPLOY_CHECKS=2 APPEAR_AFTER=0 CHECK_FAILS=9 "$deploy" "$sha" 2>err; then
  fail 'failing check succeeded'
fi
grep -q 'failed 2 time' err || fail "failing check: $(cat err)"

# No commit, an unknown commit.
if "$deploy" 2>err; then fail 'no commit succeeded'; fi
if "$deploy" 0123456789abcdef0123456789abcdef01234567 2>err; then fail 'unknown commit succeeded'; fi
grep -q 'commit not found' err || fail "unknown commit: $(cat err)"

echo 'dev-deploy.sh: all cases passed'
