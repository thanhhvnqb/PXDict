import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// Sizes are declared with sparse files: the browser reads the size from the file system and
// nothing near that many bytes is ever read or sent. Only the form's checks run; no upload starts.
const GB = 1_000_000_000;

async function signIn(page: Page) {
  // Give each browser attempt a separate rate-limit bucket, including on reruns.
  const address = randomBytes(14).toString("hex").match(/.{4}/g) ?? [];
  await page.setExtraHTTPHeaders({ "x-pxdict-test-ip": ["fd00", ...address].join(":") });
  await page.goto("/");
  await page.getByLabel("Email or username").fill("e2eadmin");
  await page.getByLabel("Password", { exact: true }).fill("PXDict-e2e-only-4173");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("link", { name: "e2eadmin", exact: true })).toBeVisible();
}

let sizeDir = "";
test.beforeEach(() => {
  sizeDir = fs.mkdtempSync(path.join(os.tmpdir(), "pxdict-e2e-size-"));
});
test.afterEach(() => {
  fs.rmSync(sizeDir, { recursive: true, force: true });
});

function sparse(name: string, size: number): string {
  const file = path.join(sizeDir, name);
  const fd = fs.openSync(file, "w");
  try {
    fs.ftruncateSync(fd, size);
  } finally {
    fs.closeSync(fd);
  }
  return file;
}

async function openPropose(page: Page) {
  await signIn(page);
  await page.goto("/proposals");
  await expect(page.getByRole("heading", { name: "Propose a dictionary", exact: true })).toBeVisible();
  await expect(page.getByText("Up to 3 GB in total.")).toBeVisible();
}

async function openAdminUpload(page: Page) {
  await signIn(page);
  await page.goto("/admin/dicts");
  await page.getByRole("button", { name: "Upload a dictionary", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Upload a dictionary", exact: true })).toBeVisible();
  await expect(page.getByText("Up to 3 GB in total.")).toBeVisible();
}

const origin = () => new URL(test.info().project.use.baseURL ?? "http://127.0.0.1:4173").origin;

test("Propose page shows the 3 GB default limit", async ({ page }) => {
  await openPropose(page);
  await expect(page.getByText("Up to 3 GB in total.")).toBeVisible();
  await expect(page.getByText("Up to 500 MB")).toHaveCount(0);
});

test("Propose page accepts 2.4 GB of files and enables submit", async ({ page }) => {
  await openPropose(page);
  await page.getByLabel("Title", { exact: true }).fill("Large dictionary");
  await page.locator("#f-files").setInputFiles([
    sparse("Large.mdx", 2 * GB),
    sparse("Large.mdd", 400_000_000),
  ]);
  await expect(page.getByText("2.4 GB")).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload and submit", exact: true })).toBeEnabled();
  await expect(page.getByText("These files are larger than 3 GB.")).toHaveCount(0);
});

test("Propose page accepts exactly 3 GB of files", async ({ page }) => {
  await openPropose(page);
  await page.getByLabel("Title", { exact: true }).fill("Exact limit");
  await page.locator("#f-files").setInputFiles([
    sparse("Exact.mdx", 2 * GB),
    sparse("Exact.mdd", GB),
  ]);
  await expect(page.getByText("· 3 GB")).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload and submit", exact: true })).toBeEnabled();
  await expect(page.getByText("These files are larger than 3 GB.")).toHaveCount(0);
});

test("Propose page refuses one byte over 3 GB and keeps submit disabled", async ({ page }) => {
  await openPropose(page);
  await page.getByLabel("Title", { exact: true }).fill("Too large");
  await page.locator("#f-files").setInputFiles([
    sparse("Over.mdx", 2 * GB),
    sparse("Over.mdd", GB + 1),
  ]);
  await expect(page.getByRole("alert")).toHaveText("These files are larger than 3 GB.");
  await expect(page.getByRole("button", { name: "Upload and submit", exact: true })).toBeDisabled();
});

test("Propose page keeps the 3 GB hint readable without horizontal scrolling", async ({ page }) => {
  await openPropose(page);
  // A string keeps DOM globals out of the Node type check; the page runs it.
  const overflows = await page.evaluate("document.documentElement.scrollWidth > window.innerWidth");
  expect(overflows).toBe(false);
});

test("Admin upload form accepts 2.4 GB and enables Upload and add", async ({ page }) => {
  await openAdminUpload(page);
  await page.getByLabel("Files").setInputFiles([
    sparse("Large Dict.mdx", 2 * GB),
    sparse("Large Dict.mdd", 400_000_000),
  ]);
  await expect(page.getByText("2.4 GB")).toBeVisible();
  await expect(page.getByLabel("Title shown to users")).toHaveValue("Large Dict");
  await expect(page.getByRole("button", { name: "Upload and add", exact: true })).toBeEnabled();
});

test("Admin upload form accepts exactly 3 GB", async ({ page }) => {
  await openAdminUpload(page);
  await page.getByLabel("Files").setInputFiles([
    sparse("Exact Dict.mdx", 2 * GB),
    sparse("Exact Dict.mdd", GB),
  ]);
  await expect(page.getByLabel("Title shown to users")).toHaveValue("Exact Dict");
  await expect(page.getByRole("button", { name: "Upload and add", exact: true })).toBeEnabled();
  await expect(page.getByText("These files are larger than 3 GB.")).toHaveCount(0);
});

test("Admin upload form refuses one byte over 3 GB and blocks Upload and add", async ({ page }) => {
  await openAdminUpload(page);
  await page.getByLabel("Files").setInputFiles([
    sparse("Over Dict.mdx", 2 * GB),
    sparse("Over Dict.mdd", GB + 1),
  ]);
  await expect(page.getByRole("alert")).toHaveText("These files are larger than 3 GB.");
  await expect(page.getByRole("button", { name: "Upload and add", exact: true })).toBeDisabled();
});

test("Propose shows an error when a 3 GB proposal is already waiting", async ({ page }) => {
  await openPropose(page);
  // The waiting proposal is declared through the public API only; it is deleted at the end.
  const waiting = await page.request.post("/app-api/proposals", {
    data: { title: "Waiting 3 GB", files: [{ name: "Waiting.mdx", size: 3 * GB }] },
    headers: { origin: origin() },
  });
  expect(waiting.status()).toBe(201);
  const { id } = (await waiting.json()) as { id: string };
  try {
    await page.reload();
    await expect(page.getByText("Up to 3 GB in total.")).toBeVisible();
    await page.getByLabel("Title", { exact: true }).fill("Second 3 GB");
    await page.locator("#f-files").setInputFiles(sparse("Second.mdx", 3 * GB));
    await page.getByRole("button", { name: "Upload and submit", exact: true }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page.getByText("Uploading")).toHaveCount(0);
  } finally {
    await page.request.delete(`/app-api/proposals/${id}`, { headers: { origin: origin() } });
  }
});
