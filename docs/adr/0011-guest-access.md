# 0011. Guest access to dictionaries an admin opens

- Status: accepted
- Date: 2026-12-24

## Context

Until now every lookup needed an account. Looking a word up should work without one, but only in the
dictionaries an administrator agreed to open (licences differ per dictionary). All others still need
sign-in, and people who have signed in should not be asked again without a reason.

## Decision

- **A flag per dictionary:** `dictionaries.guest_access`, off by default, so an upgrade opens nothing. An
  admin sets it under *Admin → Dictionaries* (`PATCH /app-api/admin/dicts/{id}`, audited). It needs
  visibility `global`; any other visibility clears it, and publishing again does not bring it back. It
  is a flag, not a fourth visibility, because what signed-in users see does not change.
- **Guests are "no session" in the proxy.** `/api/dicts`, `/api/search`, `/api/suggest` and `/res/*` accept
  requests without a session and use only the open dictionaries; other ids behave like unknown ones. With
  no open dictionary these routes answer 401 as before. Everything under `/app-api/me`, `/proposals` and
  `/admin` still needs an account. Better Auth's anonymous plugin was not used: it would create a user row
  per visitor.
- **Signed resource URLs** (`/r/*`) carry a guest marker instead of a user id. Access is checked on every
  request, so closing a dictionary takes effect at once.
- **Rate limit:** 240 guest API requests a minute per address (IPv6: per /64), in memory. It guards CPU,
  not accounts, so it need not survive a restart. Guest lookups are not recorded.
- **An ended session answers 401 once** and its cookie is cleared, so the app can ask the user to sign in
  instead of quietly showing fewer results. After that the browser is a guest.
- **PWA:** without a session, `/` is the search page when a dictionary is open, else the login screen. Other
  pages lead to the login screen, which offers to continue without signing in. The service worker caches
  nothing for guests, and the previous user's caches are deleted before a guest searches.
- **Staying signed in:** the policy stays at 30 days, renewed by use (ADR 0005). Renewed cookies now also
  reach the browser from the proxy routes, where they used to be dropped. Only a 401 ends the
  session in the app: when the server fails (5xx) a known user stays in, like offline.

## Consequences

- An instance with an open dictionary serves its content to anyone who can reach it. The admin screen says
  to check the licence.
- Guests have no offline lookups.
- Behind a proxy `CLIENT_IP_HEADER` must be set, or all guests share one limit (as for sign-in limits).
