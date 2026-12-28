import { render } from "preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Favorite } from "../api/app";
import { setLocale, sourceLocale } from "../i18n";
import { stubBackend } from "../test/backend";
import { Favorites } from "./Favorites";
let root: HTMLElement | undefined;
const entry = (headword: string, dictId: string, dictTitle: string | null, note: string | null = null): Favorite => ({ headword, dictId, dictTitle, note, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" });
function mount(favorites: Favorite[]) {
  const backend = stubBackend();
  backend.on("GET", "/app-api/me/favorites", () => Response.json({ favorites }));
  backend.on("GET", "/app-api/me/dicts", () => Response.json({ dicts: [] }));
  backend.on("POST", "/app-api/me/favorites", () => new Response(null, { status: 204 }));
  backend.on("DELETE", "/app-api/me/favorites", () => new Response(null, { status: 204 }));
  root = document.createElement("div"); document.body.append(root); render(<Favorites />, root);
}
const buttons = () => [...(root?.querySelectorAll<HTMLButtonElement>(".favorite button.link") ?? [])];
afterEach(() => { if (root) render(null, root); root = undefined; vi.unstubAllGlobals(); document.body.innerHTML = ""; setLocale(sourceLocale); });
describe("saved word button labels", () => {
  it("names a single word and updates the note label after saving", async () => {
    mount([entry("cat", "a", "Alpha")]);
    await vi.waitFor(() => { expect(buttons()[0]?.getAttribute("aria-label")).toBe("Add a note to “cat”"); });
    expect(buttons()[1]?.getAttribute("aria-label")).toBe("Remove “cat” from saved words");
    buttons()[0]?.click();
    await vi.waitFor(() => { expect(root?.querySelector("textarea")).not.toBeNull(); });
    const area = root?.querySelector<HTMLTextAreaElement>("textarea");
    if (!area) throw new Error("note form missing");
    area.value = "pet"; area.dispatchEvent(new Event("input", { bubbles: true }));
    const form = root?.querySelector("form");
    if (!form) throw new Error("note form missing");
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await vi.waitFor(() => { expect(buttons()[0]?.getAttribute("aria-label")).toBe("Edit note for “cat”"); });
  });
  it("counts case-insensitive duplicates using the full list", async () => {
    mount([entry("Cat", "a", "Alpha"), entry("cat", "b", "Beta"), entry("dog", "a", "Alpha")]);
    await vi.waitFor(() => { expect(buttons()).toHaveLength(6); });
    expect(buttons().map(b => b.getAttribute("aria-label"))).toEqual(["Add a note to “Cat” (Alpha)", "Remove “Cat” from saved words (Alpha)", "Add a note to “cat” (Beta)", "Remove “cat” from saved words (Beta)", "Add a note to “dog”", "Remove “dog” from saved words"]);
  });
  it("names an unavailable dictionary", async () => {
    mount([entry("cat", "a", "Alpha"), entry("cat", "b", null)]);
    await vi.waitFor(() => { expect(buttons()[3]?.getAttribute("aria-label")).toContain("(Dictionary unavailable)"); });
  });
  it("retains dictionary in labels when filtering a duplicate", async () => {
    mount([entry("cat", "a", "Alpha", "pet"), entry("cat", "b", "Beta")]);
    await vi.waitFor(() => { expect(buttons()).toHaveLength(4); });
    const input = root?.querySelector<HTMLInputElement>('input[type="search"]');
    if (!input) throw new Error("filter missing");
    input.value = "pet"; input.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => { expect(buttons()[1]?.getAttribute("aria-label")).toBe("Remove “cat” from saved words (Alpha)"); });
  });
  it("drops dictionary suffix after a duplicate is removed", async () => {
    mount([entry("cat", "a", "Alpha"), entry("cat", "b", "Beta")]);
    await vi.waitFor(() => { expect(buttons()).toHaveLength(4); });
    buttons()[3]?.click(); await vi.waitFor(() => { expect(buttons()).toHaveLength(2); });
    expect(buttons()[1]?.getAttribute("aria-label")).toBe("Remove “cat” from saved words");
  });
  it("uses Vietnamese labels containing visible text unbroken", async () => {
    setLocale("vi"); mount([entry("cat", "a", "Alpha"), entry("dog", "a", "Alpha", "pet"), entry("cat", "b", "Beta")]);
    await vi.waitFor(() => { expect(buttons()).toHaveLength(6); });
    expect(buttons().map(b => [b.textContent, b.getAttribute("aria-label")])).toEqual([["Thêm ghi chú", "Thêm ghi chú cho “cat” (Alpha)"], ["Bỏ lưu", "Bỏ lưu “cat” (Alpha)"], ["Sửa ghi chú", "Sửa ghi chú cho “dog”"], ["Bỏ lưu", "Bỏ lưu “dog”"], ["Thêm ghi chú", "Thêm ghi chú cho “cat” (Beta)"], ["Bỏ lưu", "Bỏ lưu “cat” (Beta)"]]);
  });
});
