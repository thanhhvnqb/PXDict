import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

// The browser locale is en in the test config; the account keeps no language, so the app follows it.
// Tests never write the shared account's language, because smoke.spec.ts signs in to the same account.
async function signIn(page: Page, lang: "en" | "vi" = "en") {
  const labels = lang === "vi"
    ? { user: "Email hoặc tên đăng nhập", password: "Mật khẩu", submit: "Đăng nhập" }
    : { user: "Email or username", password: "Password", submit: "Sign in" };
  // Give each browser attempt a separate rate-limit bucket, including on reruns.
  const address = randomBytes(14).toString("hex").match(/.{4}/g) ?? [];
  await page.setExtraHTTPHeaders({ "x-pxdict-test-ip": ["fd00", ...address].join(":") });
  await page.goto("/");
  await page.getByLabel(labels.user).fill("e2eadmin");
  await page.getByLabel(labels.password, { exact: true }).fill("PXDict-e2e-only-4173");
  await page.getByRole("button", { name: labels.submit, exact: true }).click();
  await expect(page.getByRole("link", { name: "e2eadmin", exact: true })).toBeVisible();
}

async function openUploadForm(page: Page) {
  await page.goto("/admin/dicts");
  await page.getByRole("button", { name: "Upload a dictionary", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Upload a dictionary", exact: true })).toBeVisible();
  await expect(page.getByLabel("Files")).toBeVisible();
}

test("Admin's Dictionaries page opens the upload form", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: "Dictionaries", exact: true }).click();
  await page.getByRole("link", { name: "Upload a dictionary", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/dicts\?upload=1$/);
  await expect(page.getByLabel("Files")).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload and add", exact: true })).toBeDisabled();
  await page.screenshot({ path: test.info().outputPath("upload-form.png"), fullPage: true });
});

test("Unsupported file type is refused and blocks Upload and add", async ({ page }) => {
  await signIn(page);
  await openUploadForm(page);
  await page.getByLabel("Files").setInputFiles({ name: "bad.exe", mimeType: "application/octet-stream", buffer: Buffer.from("abc") });
  await expect(page.getByText("Not accepted: bad.exe")).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload and add", exact: true })).toBeDisabled();
});

test("Suggested title and id follow the picked main file", async ({ page }) => {
  await signIn(page);
  await openUploadForm(page);
  await page.getByLabel("Files").setInputFiles({ name: "WordNet 3.1.mdx", mimeType: "application/octet-stream", buffer: Buffer.from("abc") });
  await expect(page.getByLabel("Title shown to users")).toHaveValue("WordNet 3.1");
  await expect(page.getByLabel("Dictionary id")).toHaveValue("wordnet-3-1");
});

test("Warned upload waits for a decision before it is added", async ({ page }) => {
  await signIn(page);
  await openUploadForm(page);
  await page.getByLabel("Files").setInputFiles([
    { name: "WordNet 3.1.mdx", mimeType: "application/octet-stream", buffer: Buffer.from("abc") },
    { name: "wordnet.js", mimeType: "text/javascript", buffer: Buffer.from("alert(1)") },
  ]);
  await page.getByRole("button", { name: "Upload and add", exact: true }).click();
  await expect(page.getByText("Read the warnings first.")).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole("button", { name: "Add anyway", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Discard the files", exact: true })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("warned.png"), fullPage: true });
  // Discard deletes the uploaded files, so the proposal does not stay pending and count towards the quota.
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Discard the files", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/dicts$/);
  await expect(page.getByText("Read the warnings first.")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Upload a dictionary", exact: true })).toBeEnabled();
});

test("Id of a listed dictionary is flagged before any upload", async ({ page }) => {
  await signIn(page);
  const listed = (await (await page.request.get("/app-api/admin/dicts")).json()) as { dicts: { id: string }[] };
  const id = listed.dicts[0]?.id;
  test.skip(!id, "the test data has no dictionary to reuse an id from");
  await openUploadForm(page);
  await page.getByLabel("Dictionary id").fill(id ?? "");
  await expect(page.getByText("A dictionary with this id already exists.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload and add", exact: true })).toBeDisabled();
  await page.screenshot({ path: test.info().outputPath("taken-id.png"), fullPage: true });
});

test.describe("Vietnamese interface", () => {
  // The browser asks for Vietnamese; with no saved account language the app follows it.
  test.use({ locale: "vi-VN" });
  test("Dictionaries page and upload form are in Vietnamese", async ({ page }) => {
    await signIn(page, "vi");
    await page.goto("/dictionaries");
    await expect(page.getByRole("link", { name: "Tải từ điển lên", exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Tải từ điển lên", exact: true }).click();
    await expect(page.getByRole("button", { name: "Tải lên và thêm", exact: true })).toBeVisible();
    await expect(page.getByText("Từ điển được ẩn cho đến khi lập chỉ mục xong.")).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("upload-form-vi.png"), fullPage: true });
  });
});
