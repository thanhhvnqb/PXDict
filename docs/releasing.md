# Images and releases

PXDict publishes one multi-arch image (`linux/amd64`, `linux/arm64`) to
`ghcr.io/<owner>/pxdict`, built by [`.github/workflows/build-image.yml`](../.github/workflows/build-image.yml).

## Image tags

| Tag | Published when | wuDict | Use it for |
|---|---|---|---|
| `latest` | a release (`vX.Y.Z` tag), or the daily wuDict update of the newest release | the release's | production auto-update |
| `X.Y.Z`, `X.Y` | a release | the release's | pinning a PXDict release |
| `X.Y.Z-wudict-<tag>` | a release, or the daily wuDict update of that release | that tag | one exact production build, for rollbacks |
| `sha-<sha12>` | push to `main`, daily schedule, manual run on `main` | newest stable tag | the dev server; the image a release promotes |
| `wudict-<tag>`, `wudict-<tag>-<sha>` | same as `sha-<sha12>`, any wuDict | that tag | pinning a wuDict version, one exact build |

A merge to `main` never moves `latest`, so it never reaches production
([ADR 0011](adr/0011-releases-promote-the-dev-image.md)). `sha-<sha12>` is only published with the
**newest** stable wuDict tag; a manual run with an older tag publishes only the `wudict-*` tags.

Every image has the OCI labels `org.opencontainers.image.{source,revision,version,licenses}`
(`GPL-3.0-or-later`) and `io.github.wudict.{version,source}`, which point to the exact wuDict source
that is bundled (GPL §6).

## Automatic wuDict updates

Every day the workflow runs [`scripts/latest-wudict.sh`](../scripts/latest-wudict.sh), which prints the
newest `vX.Y.Z` tag of `wuweidict/wudict` and ignores `-alpha`, `-beta` and `-rc` tags. It then builds
up to two images:

- **`main` for the dev server:** skipped when `wudict-<tag>-<sha>` already exists for the current
  `main` commit; otherwise published as `sha-<sha12>` and `wudict-*`.
- **The newest release for production:** skipped when `X.Y.Z-wudict-<tag>` already exists; otherwise
  the release's commit is rebuilt with the new wuDict and published as `X.Y.Z-wudict-<tag>` and
  `latest`. Only the wuDict changes: unreleased `main` commits never ship this way. Before the first
  release nothing happens here.

Each build runs these checks in order and stops at the first failure:

1. **API check:** it generates `shared/src/wudict.schema.d.ts` from the new tag's `openapi.yaml`, then
   runs `npm run typecheck`.
2. **Contract tests:** it builds the purego wuDict binary at the new tag
   ([`.github/actions/build-wudict`](../.github/actions/build-wudict/action.yml)) and runs
   `gateway/src/wudict/contract.test.ts` against it.
3. **Smoke test:** it builds the amd64 image and runs [`scripts/smoke-test.sh`](../scripts/smoke-test.sh)
   against it. The script signs in as the bootstrap admin, checks that `/api/search` answers 401
   without a session and 200 with one, that a regular user gets 403 on `/app-api/admin/*`, that
   `/setup` and `/api/prefs` answer 404, and more.
4. **Publish:** only after the checks above pass, it builds both architectures and pushes them.

If any check fails, nothing is pushed, `latest` stays on the previous image, and the failed run shows
in the Actions tab. Then fix PXDict for the new wuDict (usually in `gateway/src/wudict/`), and pin
the new tag: update `WUDICT_VERSION` and the `ARG WUDICT_VERSION=` defaults in the `Dockerfile`
(CI checks that they match), run `npm run gen:api`, and commit everything together. The fix reaches
production with the next release.

The scheduled build does **not** change `WUDICT_VERSION`. The pin is what the PR CI and
`scripts/dev.sh` use. Raise it through a normal PR.

Manual run: **Actions → Build image → Run workflow**. You can choose a wuDict tag (including a
pre-release, which never becomes `sha-<sha12>` or `latest`) and tick *force* to rebuild an existing
image. Runs on branches other than `main` build and test but never push.

## Releasing PXDict

PXDict uses semantic versioning, separately from wuDict. A release ships the exact image that was
checked on the dev server: nothing is rebuilt
([ADR 0011](adr/0011-releases-promote-the-dev-image.md)).

1. Check the dev server. Note the commit it runs: `/healthz` reports `sha-<sha12>`.
2. Tag that commit and push the tag. It must be a `main` commit with a published `sha-<sha12>` image
   (a commit that changed no image path has none; tag the one the dev server runs):

   ```bash
   git fetch origin main
   git tag -a vX.Y.Z <sha12> -m "PXDict vX.Y.Z"
   git push origin vX.Y.Z
   ```

3. The workflow promotes `sha-<sha12>` by digest to `:X.Y.Z`, `:X.Y` and `:latest` (and
   `:X.Y.Z-wudict-<tag>` when it carries the newest wuDict). Production pulls `:latest` with its
   daily timer. The app keeps reporting `sha-<sha12>` as its version: the version is compiled into
   the image.
4. Write the release notes in a GitHub release for the tag, from the `Unreleased` entries of
   `CHANGELOG.md`, then move those entries under `## [X.Y.Z] - YYYY-MM-DD` in a normal PR (the
   changelog is no image path, so this builds nothing).

## One-time repository setup

- **GHCR visibility:** after the first push, go to GitHub → *Packages* → `pxdict` → *Package settings*
  → *Change visibility* → **Public**. PikaPods and `docker pull` without `docker login` need a public
  image. In the same page, under *Manage Actions access*, check that this repository has write access.
- **Actions permissions:** *Settings → Actions → General → Workflow permissions* can stay
  "Read repository contents". The workflow requests `packages: write` itself.
- **Dependabot** ([`.github/dependabot.yml`](../.github/dependabot.yml)) opens monthly PRs for npm,
  GitHub Actions and the `Dockerfile` base images. Better Auth (`better-auth`, `@better-auth/*`) always
  gets its own PR. Read its changelog before you merge, because it owns sessions, accounts and OAuth
  tokens. Then run `node gateway/scripts/gen-auth-schema.mjs` and, if the schema changed,
  `npm run db:generate -w @pxdict/gateway`. Node.js major updates are ignored: moving to a new LTS line
  is a deliberate change.
