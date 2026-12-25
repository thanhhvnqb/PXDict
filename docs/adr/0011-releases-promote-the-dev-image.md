# 0011. Releases promote the image tested on the dev server

- Status: accepted
- Date: 2026-12-24

## Context

`build-image.yml` moved `:latest` on every push to `main`, and the production update timer pulls
`:latest` daily, so a merge reached production within a day. The owner wants merges to go to the dev
server first, checked by the owner there, and production to change only when the owner asks for a
release. A release built again from its tag would ship an image nobody tested on dev, and the version
string compiled into the image (`PXDICT_VERSION`) changes the build.

## Decision

- A push to `main` publishes `sha-<sha12>` (and the `wudict-*` tags), never `latest`. The dev server
  runs `sha-<sha12>` images.
- A `vX.Y.Z` tag builds nothing: the workflow promotes the tagged commit's `sha-<sha12>` image by
  digest to `X.Y.Z`, `X.Y` and `latest`. The app keeps reporting `sha-<sha12>`; the GitHub release
  maps the version to the commit and carries the notes. The tagged commit no longer needs a
  `## [X.Y.Z]` changelog section.
- The daily wuDict update (owner's standing permission, wuDict versions only) rebuilds the commit of
  the newest release with the newest wuDict and, when every check passes, publishes
  `X.Y.Z-wudict-<tag>` and moves `latest`. Unreleased `main` commits never ship this way.
- Production keeps pulling `latest`; the gradual rollout of iterfex milestone T4 can replace the timer
  later.

## Consequences

- Production changes only by a release or a wuDict update of the released commit.
- What the owner checked on dev is byte for byte what production runs.
- `/healthz` shows a commit, not `X.Y.Z`; finding the release takes the GitHub release page.
- A release must tag a `main` commit that has an image; a commit that changed no image path has none.
- Until the first release, production stays on the `latest` it has.
