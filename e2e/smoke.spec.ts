import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  // Give each browser attempt a separate rate-limit bucket, including on reruns.
  const address = randomBytes(14).toString("hex").match(/.{4}/g) ?? [];
  await page.setExtraHTTPHeaders({ "x-pxdict-test-ip": ["fd00", ...address].join(":") });
  // Not "/": that is the guest search while guest.spec.ts has a dictionary open.
  await page.goto("/login");
  await page.getByLabel("Email or username").fill("e2eadmin");
});

test("Signed-in lookup shows the hello article", async ({ page }) => {
  await page.getByLabel("Password", { exact: true }).fill("PXDict-e2e-only-4173");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const search = page.getByRole("combobox", { name: "Word to look up" });
  await search.fill("hello");
  await search.press("Enter");
  await expect(page.frameLocator("iframe[sandbox]").getByText("a greeting")).toBeVisible();
});

test("Wrong password keeps the sign-in form visible", async ({ page }) => {
  await page.getByLabel("Password", { exact: true }).fill("incorrect-password");
  const submit = page.getByRole("button", { name: "Sign in", exact: true });
  await submit.click();
  await expect(page.getByText("Wrong email, username or password.", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Email or username")).toBeVisible();
  await expect(submit).toBeVisible();
});
