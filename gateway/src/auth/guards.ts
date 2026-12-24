// Session guards for PXDict's routes and the wuDict proxy. The session comes from Better Auth (its
// signed cookie); refreshed session cookies it returns are passed on to the response.
import type { Context, MiddlewareHandler } from "hono";
import { jsonError } from "../http/errors";
import { hasAdminRole, type Auth, type SessionInfo } from "./auth";

export interface AuthVariables {
  session: SessionInfo;
}
export interface AuthEnv {
  Variables: AuthVariables;
}

/** Routes that also serve visitors without an account: no `session` means a guest. */
export interface OptionalAuthEnv {
  Variables: Partial<AuthVariables>;
}

export interface Guards {
  /**
   * A signed-in user, or a guest (no `session`). A session that just ended answers 401 once (its cookie
   * is cleared), so the app can say so instead of quietly showing fewer dictionaries.
   */
  optionalUser: MiddlewareHandler<OptionalAuthEnv>;
  /** Any signed-in user who is not banned. */
  requireUser: MiddlewareHandler<AuthEnv>;
  /** An admin, checked against the database (never the cookie cache), with 2FA if required. */
  requireAdmin: MiddlewareHandler<AuthEnv>;
}

/** Better Auth cleared the session cookie: the browser presented a session that is no longer valid. */
const clearsSession = (cookies: readonly string[]) => cookies.some((c) => /session_token=;.*max-age=0/i.test(c));

interface Loaded {
  session: SessionInfo | null;
  /** The browser presented a session that is no longer valid. */
  ended: boolean;
  /** Cookies renewed (sliding expiry, cookie cache) or cleared by Better Auth; they must reach the browser. */
  cookies: string[];
}

/**
 * Runs `handle`, then adds the cookies to whatever response came out. Set beforehand with c.header() they
 * would be lost when a route returns its own Response (the wuDict proxy), and an active user's cookie
 * would expire although the session was renewed.
 */
async function withCookies(c: Context, cookies: readonly string[], handle: () => Promise<Response | undefined>): Promise<void> {
  const res = await handle();
  if (res) c.res = res;
  for (const cookie of cookies) c.header("Set-Cookie", cookie, { append: true });
}

export function createGuards(auth: Auth, opts: { requireAdmin2fa: boolean }): Guards {
  const load = async (c: Context, fresh: boolean): Promise<Loaded> => {
    const { headers, response } = await auth.api.getSession({
      headers: c.req.raw.headers,
      query: fresh ? { disableCookieCache: true } : {},
      returnHeaders: true,
    });
    const cookies = headers.getSetCookie();
    return { session: response, ended: !response && clearsSession(cookies), cookies };
  };

  const optionalUser: MiddlewareHandler<OptionalAuthEnv> = async (c, next) => {
    const { session: s, ended, cookies } = await load(c, false);
    await withCookies(c, cookies, async () => {
      if (ended) return jsonError(c, 401, "unauthenticated", "your session has ended");
      if (s?.user.banned) return jsonError(c, 403, "banned", "this account is suspended");
      if (s) c.set("session", s);
      await next();
      return undefined;
    });
  };

  const requireUser: MiddlewareHandler<AuthEnv> = async (c, next) => {
    const { session: s, cookies } = await load(c, false);
    await withCookies(c, cookies, async () => {
      if (!s) return jsonError(c, 401, "unauthenticated", "sign in first");
      if (s.user.banned) return jsonError(c, 403, "banned", "this account is suspended");
      c.set("session", s);
      await next();
      return undefined;
    });
  };

  const requireAdmin: MiddlewareHandler<AuthEnv> = async (c, next) => {
    const { session: s, cookies } = await load(c, true);
    await withCookies(c, cookies, async () => {
      if (!s) return jsonError(c, 401, "unauthenticated", "sign in first");
      if (s.user.banned) return jsonError(c, 403, "banned", "this account is suspended");
      if (!hasAdminRole(s.user.role)) return jsonError(c, 403, "forbidden", "administrators only");
      if (opts.requireAdmin2fa && !s.user.twoFactorEnabled) {
        return jsonError(c, 403, "two_factor_required", "enable two-factor authentication to use admin features");
      }
      c.set("session", s);
      await next();
      return undefined;
    });
  };

  return { optionalUser, requireUser, requireAdmin };
}
