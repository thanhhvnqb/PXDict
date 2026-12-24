import { ErrorBody } from "@pxdict/shared";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { auditLog, dictionaries, searchHistory, session as sessionTable } from "../db/schema";
import { harness, ndjsonLines } from "../test/harness";

const browserHeaders = {
  Cookie: "pxdict.session=user-secret; wudict_session=stolen",
  Authorization: "Bearer from-the-browser",
  "Sec-Fetch-Site": "cross-site",
  "X-Forwarded-For": "1.2.3.4",
};

describe("GET /api/dicts", () => {
  it("drops the howto and every filesystem or global field", async () => {
    const { request } = harness();
    const res = await request("/api/dicts");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/x-ndjson");
    expect(res.headers.get("set-cookie")).toBeNull();
    const lines = await ndjsonLines(res);
    expect(lines[0]).toEqual({ t: "begin" });
    expect(lines.at(-1)).toEqual({ t: "end" });
    const dicts = lines.filter((l) => l.t === "dict").map((l) => l.dict as Record<string, unknown>);
    expect(dicts.map((d) => d.id)).toEqual(["aaaaaaaaaaaa", "bbbbbbbbbbbb"]);
    for (const d of dicts) {
      expect(Object.keys(d).sort()).toEqual(["caps", "dictId", "enabled", "entries", "format", "id", "name", "trustedRender"]);
    }
    expect(JSON.stringify(lines)).not.toContain("/data/");
    expect(dicts.every((d) => d.trustedRender === false)).toBe(true);
  });
});

describe("GET /api/search", () => {
  it("always sends an explicit dictionary list, the token, and nothing from the browser", async () => {
    const { request, upstream } = harness();
    const res = await request("/api/search?q=cat&mode=exact&k=stolen-token&dict=all&evil=1", {
      headers: browserHeaders,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toBeNull();

    const [req] = upstream("/api/search");
    expect(req).toBeDefined();
    expect(Object.fromEntries(req?.url.searchParams ?? [])).toEqual({
      q: "cat",
      mode: "exact",
      dict: "aaaaaaaaaaaa,bbbbbbbbbbbb",
    });
  });

  it("streams hits from the allowed dictionaries", async () => {
    const { request, upstream } = harness();
    const res = await request("/api/search?q=cat", { headers: browserHeaders });
    const lines = await ndjsonLines(res);
    expect(lines[0]).toMatchObject({ t: "begin", slots: [{ dict: "aaaaaaaaaaaa" }, { dict: "bbbbbbbbbbbb" }] });
    expect(lines.filter((l) => l.t === "hit")).toHaveLength(2);
    expect(lines.at(-1)).toEqual({ t: "end" });

    const [req] = upstream("/api/search");
    expect(req?.url.searchParams.get("dict")).toBe("aaaaaaaaaaaa,bbbbbbbbbbbb");
    expect(req?.url.searchParams.has("k")).toBe(false);
    expect(req?.headers.get("authorization")).toMatch(/^Bearer test-token-/);
    expect(req?.headers.get("cookie")).toBeNull();
    expect(req?.headers.get("sec-fetch-site")).toBeNull();
    expect(req?.headers.get("x-forwarded-for")).toBeNull();
  });

  it("keeps only allowed dictionaries from the requested list, in request order", async () => {
    const { request, upstream } = harness();
    await request("/api/search?q=cat&dict=bbbbbbbbbbbb,nothere00000,aaaaaaaaaaaa,bbbbbbbbbbbb");
    expect(upstream("/api/search")[0]?.url.searchParams.get("dict")).toBe("bbbbbbbbbbbb,aaaaaaaaaaaa");
  });

  it.each(["dict=nothere00000", "dict=wudict-howto"])(
    "answers an empty result for %s without asking wuDict",
    async (param) => {
      const { request, upstream } = harness();
      const res = await request(`/api/search?q=cat&${param}`);
      expect(res.status).toBe(200);
      expect(await ndjsonLines(res)).toEqual([{ t: "begin", slots: [] }, { t: "end" }]);
      expect(upstream("/api/search")).toEqual([]);
    },
  );

  it.each([
    "",
    "q=",
    "q=%20%20",
    "q=cat&mode=contains",
    "q=cat&format=clean",
    "q=cat&n=0",
    "q=cat&n=1000",
    "q=cat&dict=../etc",
    `q=${"x".repeat(501)}`,
  ])("rejects ?%s with 400", async (qs) => {
    const { request, upstream } = harness();
    const res = await request(`/api/search?${qs}`);
    expect(res.status).toBe(400);
    expect(ErrorBody.parse(await res.json()).error.code).toBe("bad_request");
    expect(upstream("/api/search")).toEqual([]);
  });

  it("does not forward wuDict's error messages", async () => {
    const { request, fake } = harness({ catalogTtlMs: 60_000 });
    await request("/api/dicts"); // the catalogue now lists both dictionaries
    fake.dicts = []; // …but wuDict no longer knows them and answers 404 with a path in the message
    const res = await request("/api/search?q=cat");
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain("/data/");
  });
});

describe("GET /api/suggest", () => {
  it("returns the words from the allowed dictionaries", async () => {
    const { request, upstream } = harness();
    const res = await request("/api/suggest?q=ca&k=x", { headers: browserHeaders });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ words: ["car", "cat"] });
    const [req] = upstream("/api/suggest");
    expect(Object.fromEntries(req?.url.searchParams ?? [])).toEqual({
      q: "ca",
      dict: "aaaaaaaaaaaa,bbbbbbbbbbbb",
    });
  });

  it("rejects modes wuDict does not support", async () => {
    const { request } = harness();
    expect((await request("/api/suggest?q=ca&mode=exact")).status).toBe(400);
  });
});

describe("GET /res/{dict}/{path}", () => {
  it("serves resources of allowed dictionaries with safe headers", async () => {
    const { request, upstream } = harness();
    const res = await request("/res/aaaaaaaaaaaa/img/cat.png", {
      headers: { ...browserHeaders, Range: "bytes=0-2" },
    });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("PNG-cat");
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe("private, max-age=86400");
    expect(res.headers.get("content-security-policy")).toMatch(/^sandbox;/);
    expect(res.headers.get("cross-origin-resource-policy")).toBe("cross-origin");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("x-wudict-internal")).toBeNull();

    const [req] = upstream("/res/aaaaaaaaaaaa/img/cat.png");
    expect(req?.headers.get("range")).toBe("bytes=0-2");
    expect(req?.headers.get("cookie")).toBeNull();
  });

  it.each([
    "/res/wudict-howto/x.png",
    "/res/nothere00000/img/cat.png",
    "/res/aaaaaaaaaaaa/missing.png",
    "/res/aaaaaaaaaaaa/",
    "/res/aaaaaaaaaaaa",
    "/res/aaaaaaaaaaaa/img/%2e%2e/%2e%2e/api/config",
    "/res/aaaaaaaaaaaa/img%2f..%2fcat.png",
    "/res/aaaaaaaaaaaa/img//cat.png",
    "/res/aaaaaaaaaaaa/img/%00.png",
  ])("answers 404 for %s", async (url) => {
    const { request, fake } = harness();
    const res = await request(url);
    expect(res.status).toBe(404);
    const reached = fake.requests.map((r) => r.url.pathname).filter((p) => p !== "/api/dicts");
    expect(reached.filter((p) => p !== "/res/aaaaaaaaaaaa/missing.png")).toEqual([]);
  });
});

describe("upstream failures", () => {
  it("maps a refused token to 502 and logs it", async () => {
    const { request, fake, lines } = harness();
    await request("/api/dicts");
    fake.forceStatus = 401;
    const res = await request("/api/suggest?q=ca");
    expect(res.status).toBe(502);
    expect(ErrorBody.parse(await res.json()).error.code).toBe("wudict_unavailable");
    expect(lines.some((l) => l.includes("check AUTH_TOKEN"))).toBe(true);
  });

  it("maps a down wuDict to 502", async () => {
    const { request, fake } = harness();
    fake.down = true;
    const res = await request("/api/search?q=cat");
    expect(res.status).toBe(502);
    expect(ErrorBody.parse(await res.json()).error.code).toBe("wudict_unavailable");
  });

  it("maps a slow wuDict to 504", async () => {
    // Every request hangs until it is aborted.
    const hang: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("aborted", "AbortError"));
        });
      });
    const { request } = harness({ fetch: hang, headersTimeoutMs: 20 });
    const res = await request("/api/search?q=cat");
    expect(res.status).toBe(504);
    expect(ErrorBody.parse(await res.json()).error.code).toBe("wudict_timeout");
  });
});

describe("signed resource URLs (/r/)", () => {
  async function signedCatUrl(request: (p: string) => Promise<Response>): Promise<string> {
    const lines = await ndjsonLines(await request("/api/search?q=cat&dict=aaaaaaaaaaaa"));
    const hit = lines.find((l) => l.t === "hit") as { results: { Body: string }[] } | undefined;
    const body = hit?.results[0]?.Body ?? "";
    expect(body).not.toContain("/res/aaaaaaaaaaaa/");
    const m = /src="(\/r\/[^/"]+\/aaaaaaaaaaaa\/img\/cat\.png)"/.exec(body);
    expect(m, body).not.toBeNull();
    return m?.[1] ?? "";
  }

  it("rewrites article references and serves them without a session", async () => {
    const h = harness();
    const url = await signedCatUrl(h.request);
    // A cookie-less request, as from an opaque-origin iframe.
    const res = await h.app.request(url);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("PNG-cat");
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("cross-origin-resource-policy")).toBe("cross-origin");
    expect(res.headers.get("content-security-policy")).toMatch(/^sandbox/);
    expect(res.headers.get("set-cookie")).toBeNull();
    // Relative references from a CSS file stay under the signed prefix.
    const css = await h.app.request(url.replace("img/cat.png", "style.css"));
    expect(css.status).toBe(200);
  });

  it("is the same token for repeated searches (cache-friendly)", async () => {
    const h = harness();
    expect(await signedCatUrl(h.request)).toBe(await signedCatUrl(h.request));
  });

  it("refuses a token for another dictionary, a forged one, or a bad path", async () => {
    const h = harness();
    const url = await signedCatUrl(h.request);
    const token = url.split("/")[2] ?? "";
    const forged = `${token.slice(0, -2)}${token.endsWith("AA") ? "BB" : "AA"}`;
    for (const bad of [
      url.replace("/aaaaaaaaaaaa/", "/bbbbbbbbbbbb/"),
      url.replace(token, forged),
      url.replace(token, "nope"),
      `/r/${token}/aaaaaaaaaaaa/img/%2e%2e/cat.png`,
      "/r/x/aaaaaaaaaaaa/img/cat.png",
    ]) {
      const res = await h.app.request(bad);
      expect(res.status, bad).toBe(404);
    }
  });
});

describe("guests (no session)", () => {
  const A = "aaaaaaaaaaaa";
  const B = "bbbbbbbbbbbb";

  /** A harness whose dictionary A was opened to guests by an admin, through the API. */
  async function withPublicDict() {
    const h = harness();
    const { client: admin } = await h.signedIn({ email: "root@example.com", role: "admin" });
    await admin.request("/app-api/admin/dicts"); // syncs the catalogue
    const idOf = (wudictId: string) =>
      h.db.select().from(dictionaries).where(eq(dictionaries.wudictId, wudictId)).get()?.id ?? "";
    const patch = (id: string, change: unknown) =>
      admin.request(`/app-api/admin/dicts/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(change),
      });
    const opened = await patch(idOf(A), { guestAccess: true });
    expect(opened.status).toBe(200);
    expect(await opened.json()).toMatchObject({ guestAccess: true, visibility: "global" });
    h.fake.requests.length = 0;
    return { ...h, idOf, patch, guest: h.client("203.0.113.7") };
  }

  it("see and search only the dictionaries opened to them", async () => {
    const { guest, upstream, db } = await withPublicDict();
    const listed = (await ndjsonLines(await guest.request("/api/dicts"))).filter((l) => l.t === "dict");
    expect(listed.map((l) => (l.dict as { id: string }).id)).toEqual([A]);

    const res = await guest.request("/api/search?q=cat");
    expect(res.status).toBe(200);
    expect((await ndjsonLines(res)).filter((l) => l.t === "hit").map((l) => l.dict)).toEqual([A]);
    await guest.request(`/api/search?q=cat&dict=${B},${A}`);
    expect((await guest.request("/api/suggest?q=ca")).status).toBe(200);
    for (const path of ["/api/search", "/api/suggest"]) {
      for (const r of upstream(path)) expect(r.url.searchParams.get("dict")).toBe(A);
    }
    expect(upstream("/api/search")).toHaveLength(2);

    // Naming only a private one asks wuDict nothing.
    expect(await ndjsonLines(await guest.request(`/api/search?q=cat&dict=${B}`))).toEqual([{ t: "begin", slots: [] }, { t: "end" }]);
    expect(upstream("/api/search")).toHaveLength(2);
    expect((await guest.request(`/res/${A}/img/cat.png`)).status).toBe(200);
    expect((await guest.request(`/res/${B}/img/cat.png`)).status).toBe(404);
    expect(db.select().from(searchHistory).all()).toEqual([]);
  });

  it("get no access to personal or admin routes", async () => {
    const { guest } = await withPublicDict();
    for (const url of ["/app-api/me", "/app-api/me/history", "/app-api/me/favorites", "/app-api/me/dicts", "/app-api/proposals/limits", "/app-api/admin/dicts"]) {
      expect((await guest.request(url)).status, url).toBe(401);
    }
  });

  it("lose access at once, signed resources included, when the admin closes the dictionary", async () => {
    const { app, guest, patch, idOf } = await withPublicDict();
    const body = await (await guest.request("/api/search?q=cat")).text();
    const url = /\/r\/[^/"\\]+\/aaaaaaaaaaaa\/img\/cat\.png/.exec(body)?.[0] ?? "";
    expect((await app.request(url)).status).toBe(200);
    await patch(idOf(A), { guestAccess: false });
    expect((await app.request(url)).status).toBe(404);
    expect((await guest.request("/api/search?q=cat")).status).toBe(401);
  });

  it("need a global dictionary; hiding it withdraws guest access for good", async () => {
    const { guest, patch, idOf, db } = await withPublicDict();
    expect((await patch(idOf(B), { visibility: "hidden", guestAccess: true })).status).toBe(400);
    expect(await (await patch(idOf(A), { visibility: "hidden" })).json()).toMatchObject({ guestAccess: false });
    expect((await guest.request("/api/dicts")).status).toBe(401);
    expect(await (await patch(idOf(A), { visibility: "global" })).json()).toMatchObject({ guestAccess: false });
    expect((await guest.request("/api/dicts")).status).toBe(401);
    const audited = db.select().from(auditLog).where(eq(auditLog.action, "dict.update")).all();
    expect(audited[0]?.detailsJson).toMatchObject({ before: { guestAccess: false }, change: { guestAccess: true } });
  });

  it("are rate limited per address; signed-in users are not", async () => {
    const { guest, client, request } = await withPublicDict();
    for (let i = 0; i < 240; i++) expect((await guest.request(`/api/search?q=cat&dict=${B}`)).status).toBe(200);
    const limited = await guest.request("/api/search?q=cat");
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await client("198.51.100.1").request("/api/search?q=cat")).status).toBe(200);
    expect((await request("/api/search?q=cat")).status).toBe(200);
  });

  it("an ended session answers 401 once, then the browser is a guest", async () => {
    const h = await withPublicDict();
    const { user, client } = await h.signedIn({ email: "ann@example.com" });
    expect((await ndjsonLines(await client.request("/api/dicts"))).filter((l) => l.t === "dict")).toHaveLength(2);
    h.db.delete(sessionTable).where(eq(sessionTable.userId, user.id)).run();
    client.cookies.delete("pxdict.session_data");
    expect((await client.request("/api/dicts")).status).toBe(401);
    expect((await ndjsonLines(await client.request("/api/dicts"))).filter((l) => l.t === "dict")).toHaveLength(1);
  });

  it("a cookie signed with another secret is a guest, not an endless 401", async () => {
    const { guest } = await withPublicDict();
    guest.cookies.set("pxdict.session_token", "abc.forged");
    expect((await guest.request("/api/dicts")).status).toBe(200);
  });
});
