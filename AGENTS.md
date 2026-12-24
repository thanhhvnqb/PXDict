# AGENTS.md — PXDict

Read [reference](docs/contributor-reference.md).

## 0. Language rule (mandatory)

English for all work (replies, code, logs/errors, commits/PRs/issues/docs). Except UI i18n (en source, vi), verbatim quotes and the read-only Vietnamese archive (translate reuse). Restate ambiguous non-English requests in English before acting.

## 1. What this project is

Multi-user TS PWA. [Pinned wuDict](docs/contributor-reference.md#1-what-this-project-is).

## 2. Architecture (must be followed)

1. Gateway only. Proxy: secret Bearer `AUTH_TOKEN`, `Host: 127.0.0.1:6888`.
2. Allowlist `gateway/src/wudict/routes.ts`. wuDict admin routes are admin-only, preferably via `/app-api/admin/*`.
3. User data in gateway. No wuDict `/api/words`, `/api/prefs`, `/api/groups`.
4. Caddy requires an ADR.
5. One image/port/volume, env config.
6. Keep `AUTH=on`, `SERVER_IP=127.0.0.1`.
7. Keep `USE_CACHED=1`, `HOME`/`XDG_*` in `/data/.wudict/`. Key by gateway id + library `uuid`.
8. PXDict accounts via Better Auth only. No custom hashing/sessions/OAuth. Outer login: ADR.

## 3. Repository layout

One npm workspace/lockfile.

## 4. Common commands

- Install `npm ci`
- Dev `scripts/dev.sh`
- Typecheck/lint/test `npm run typecheck && npm run lint && npm test`
- Gateway tests `npm test -w @pxdict/gateway`
- PWA tests `npm test -w @pxdict/pwa`
- wuDict types `npm run gen:api` (`-- --check` in CI)
- Build `npm run build`
- Image `docker build --build-arg WUDICT_VERSION=v3.7.11 -t pxdict:dev .`
- Smoke test `scripts/smoke-test.sh pxdict:dev`

From root. Test/lint or explain skips.

## 5. Code conventions

- [Details](docs/contributor-reference.md#5-code-conventions). Strict TS/ESLint. Never commit `.env`, tokens, dictionaries or DBs.
- Zod contracts, PWA type imports. Node 26 LTS. Append-only migrations. Audit admin writes.
- `{"error":{"code":"snake_case","message":"..."}}` except Better Auth’s own format.
- `/data` via `safeJoin`. JSON logs.
- PWA fetch via adapters. `build.assetsDir = "app-assets"`. SW cache per user, wipe on logout, omit `/app-api/*`.
- Frame-only articles. Check source, origin, shape.

## 6. Security — things that must not go wrong

- `POST/PUT/PATCH/DELETE /app-api/*` incl. Better Auth: `Origin` = `PUBLIC_URL` origin or `Sec-Fetch-Site: same-origin` if Origin absent. Only OAuth callback exempt.
- DB auth limits, trusted IP, no account disclosure. Link by verified email. Enforce registration across methods.
- Article `sandbox="allow-scripts"` unless admin sets `trusted_render`. Check/quarantine outside `DICT_DIR`.
- Preview paths + bytes before delete. Secret DB/backups. Never log passwords, tokens, cookies, OAuth codes/secrets or Authorization.

## 6a. Operations and deployment (mandatory)

Dev/deploy/update/rollback/backup without `sudo`. Root only for justified one-time [setup](docs/operations.md).

Dev Compose in developer's home, host UID for host files.

`main` → dev (`sha-<sha12>`); only a release or the released commit's wuDict update moves prod's `latest` ([ADR 0011](docs/adr/0011-releases-promote-the-dev-image.md)).

Prod dedicated SSH user, rootless Docker, systemd user jobs. Home secrets 0600 via Compose secrets/`*_FILE` (own per container). No env, `.env`, images, git, logs. No prod secrets on dev.

Both: non-root `user:`, `cap_drop: [ALL]`, `security_opt: [no-new-privileges:true]`, `read_only: true` with writable volumes/tmpfs. No privileged, host net/PID/IPC, Docker socket. Needed mounts/ports only, read-only secrets/config, `mem_limit`, `pids_limit`, default seccomp/AppArmor.

## 7. Unverified wuDict behaviour

[wuDict notes](docs/wudict-notes.md). Tag assumptions `// ASSUMPTION(wudict): ...`. List under Open questions. [Checks](docs/contributor-reference.md#7-unverified-wudict-behaviour).

## 8. Working with the plan

Clean tree. Fetch main, branch from `origin/main` (Conventional Commit prefix). No main commits. Rebase/merge before PR. One [plan](docs/PLAN.md) phase per PR, in order. Tick done items in same PR. Deviations need [ADR](docs/adr/) + AGENTS.md update.
