// Lookups without an account (ADR 0011). "Smoke" is never opened to guests; each project opens and closes
// its own "Guest <project>" dictionary, so the projects can run at the same time.
import { randomBytes } from "node:crypto";
import { expect, test, type Browser } from "@playwright/test";

/** A separate browser profile with its own rate-limit bucket. */
async function visitor(browser: Browser, locale = "en") {
  const { viewport, userAgent, isMobile, hasTouch, deviceScaleFactor, baseURL } = test.info().project.use;
  const address = randomBytes(14).toString("hex").match(/.{4}/g) ?? [];
  const context = await browser.newContext({
    ...(baseURL ? { baseURL } : {}),
    ...(viewport !== undefined ? { viewport } : {}),
    ...(userAgent ? { userAgent } : {}),
    isMobile: isMobile ?? false,
    hasTouch: hasTouch ?? false,
    deviceScaleFactor: deviceScaleFactor ?? 1,
    locale,
    extraHTTPHeaders: { "x-pxdict-test-ip": ["fd00", ...address].join(":") },
  });
  return context.newPage();
}

test("A guest uses only the dictionary an admin opened, until it is closed", async ({ browser }) => {
  const project = test.info().project.name;
  const own = `Guest ${project}`;

  const admin = await visitor(browser);
  await admin.goto("/login");
  await admin.getByLabel("Email or username").fill("e2eadmin");
  await admin.getByLabel("Password", { exact: true }).fill("PXDict-e2e-only-4173");
  await admin.getByRole("button", { name: "Sign in", exact: true }).click();
  await admin.getByRole("combobox", { name: "Word to look up" }).waitFor();
  await admin.goto("/admin/dicts");
  const card = (name: string) => admin.getByRole("listitem").filter({ hasText: name });
  const open = card(own).getByLabel("Usable without signing in");
  const saved = () => admin.waitForResponse((r) => r.request().method() === "PATCH" && r.ok());
  await Promise.all([saved(), open.check()]);
  const membersOnly = (await card("Smoke").getByRole("link", { name: "Try it" }).getAttribute("href")) ?? "";
  expect(membersOnly).toMatch(/^\/\?dict=./);

  // The same word is in "Smoke", which stays invisible.
  const guest = await visitor(browser);
  await guest.goto("/");
  const search = guest.getByRole("combobox", { name: "Word to look up" });
  await search.fill("welcome");
  await search.press("Enter");
  await expect(guest.frameLocator(`iframe[title*="${own}"]`).getByText(`for ${project} visitors`)).toBeVisible();
  await expect(guest.getByText("Smoke")).toHaveCount(0);
  // No sideways scrolling (a string: this project's types have no DOM).
  expect(await guest.evaluate<number>("document.documentElement.scrollWidth - innerWidth")).toBeLessThanOrEqual(0);

  // A link to the members' dictionary asks to sign in and comes back to it.
  await guest.goto(`${membersOnly}&q=welcome`);
  await expect(guest.getByText("This dictionary is not available without signing in.")).toBeVisible();
  await expect(guest.locator("iframe")).toHaveCount(0);
  await guest.getByRole("main").or(guest.locator("#content")).getByRole("link", { name: "Sign in" }).click();
  await expect(guest).toHaveURL(/\/login\?next=.*dict/);

  const vietnamese = await visitor(browser, "vi");
  await vietnamese.goto("/?q=welcome");
  await expect(vietnamese.getByRole("link", { name: "Đăng nhập" })).toBeVisible();
  await expect(vietnamese.getByText("Bạn đang tra các từ điển công khai.")).toBeVisible();

  // Closed while the visitor has the page open: the next lookup no longer finds it.
  await Promise.all([saved(), open.uncheck()]);
  await vietnamese.goto("/?q=welcome&mode=prefix");
  await expect(vietnamese.getByRole("link", { name: "Đăng nhập" }).or(vietnamese.getByRole("button", { name: "Đăng nhập", exact: true }))).toBeVisible();
  await expect(vietnamese.getByText(own)).toHaveCount(0);
});
