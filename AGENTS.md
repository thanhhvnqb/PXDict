# AGENTS.md — PXDict

Read before editing. [Contributor reference](docs/contributor-reference.md).

## 0. Language rule (mandatory)

English for all work (replies, code, logs/errors, commits/PRs/issues, docs). Exceptions: UI i18n (en source, vi), verbatim quotes, [Vietnamese archive](docs/design/wudict-pwa.md) (read-only, translate reuse). Restate ambiguous non-English requests in English before acting.

## 1. What this project is

Multi-user TS PWA on unmodified wuDict.

## 2. Architecture (must be followed)

1. Gateway only. Proxy with Bearer `AUTH_TOKEN` (private) and `Host: 127.0.0.1:6888`.
2. Allowlist: `gateway/src/wudict/routes.ts`. Admin-only routes preferably via `/app-api/admin/*`.
3. Gateway owns per-user data. No wuDict `/api/words`, `/api/prefs`, `/api/groups`.
4. Caddy requires an ADR.
5. One image/port/volume, env config.
6. `AUTH=on`, `SERVER_IP=127.0.0.1`.
7. Keep `USE_CACHED=1`, `HOME`/`XDG_*` under `/data/.wudict/`, gateway id + library `uuid`.
8. PXDict accounts via Better Auth only. No custom hashing/sessions/OAuth. Outer login needs ADR.

## 3. Repository layout

One npm workspace/lockfile.

## 4. Common commands

- Install: `npm ci`
- Dev stack: `scripts/dev.sh`
- Typecheck/lint/test: `npm run typecheck && npm run lint && npm test`
- Gateway tests: `npm test -w @pxdict/gateway`
- PWA tests: `npm test -w @pxdict/pwa`
- wuDict types: `npm run gen:api` (`-- --check` in CI)
- Build apps: `npm run build`
- Image: `docker build --build-arg WUDICT_VERSION=v3.7.11 -t pxdict:dev .`
- Smoke test: `scripts/smoke-test.sh pxdict:dev`

From root. Run tests/lint or explain skips.

## 5. Code conventions

- Strict TS/ESLint. Never commit `.env`, tokens, dictionaries or DBs.
- Zod contracts, PWA type imports. Node 26 LTS. Append-only migrations. Audit admin writes.
- API errors `{"error":{"code":"snake_case","message":"..."}}`. Better Auth keeps its own format.
- `/data` files via `safeJoin`. JSON logs.
- PWA fetch via adapters. Keep `build.assetsDir = "app-assets"`. Per-user SW cache, wipe on logout, exclude `/app-api/*`.
- Articles via frame only. Validate message source, origin and shape.

## 6. Security — things that must not go wrong

- `POST/PUT/PATCH/DELETE /app-api/*` (incl. Better Auth) need `Origin` matching `PUBLIC_URL`'s origin or `Sec-Fetch-Site: same-origin` if Origin absent. Only OAuth callback exempt.
- DB auth limits, trusted IP, no account disclosure. Link via verified email. Enforce registration across methods.
- Articles: `sandbox="allow-scripts"` unless admin sets `trusted_render`. Validate/quarantine outside `DICT_DIR`.
- Preview deletions (paths + bytes) before confirming. Secret DB/backups. Never log passwords, tokens, cookies, OAuth codes/secrets or Authorization.

## 6a. Operations and deployment (mandatory)

Dev/deploy/update/rollback/backup without `sudo`. Root only for justified one-time [setup](docs/operations.md).

Dev Compose in developer's home. Host UID for containers reading host files.

Prod dedicated user, SSH, rootless Docker, systemd user jobs. Home secrets 0600 via Compose secrets/`*_FILE` per container. No env, `.env`, images, git, logs or prod secrets on dev.

Both: non-root `user:`, `cap_drop: [ALL]`, `security_opt: [no-new-privileges:true]`, `read_only: true` with needed volumes/tmpfs. No privileged, host net/PID/IPC, Docker socket. Only needed mounts/ports, read-only secrets/config, `mem_limit`, `pids_limit`, default seccomp/AppArmor.

## 7. Unverified wuDict behaviour

Check [wuDict notes](docs/wudict-notes.md). Mark unavoidable assumptions `// ASSUMPTION(wudict): ...` and list under Open questions.

## 8. Working with the plan

Clean tree, fetch main, branch from `origin/main` (Conventional Commit prefix). No commits on main. Rebase/merge before PR. Follow [phase order](docs/PLAN.md), tick done items, one per PR. Deviations need an [ADR](docs/adr/) + update here.
