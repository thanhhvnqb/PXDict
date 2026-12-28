import { render } from "preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Favorite, MyDict } from "../api/app";
import { setLocale, sourceLocale } from "../i18n";
import { stubBackend, type FakeBackend } from "../test/backend";
import { Favorites } from "./Favorites";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

let root: HTMLElement;
let backend: FakeBackend;
let entries: Favorite[];
const row = (headword: string, dictId: string, dictTitle: string | null, note: string | null = null): Favorite => ({ headword, dictId, dictTitle, note, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" });
const buttons = () => [...root.querySelectorAll<HTMLButtonElement>(".favorite button.link")];

beforeEach(() => {
  entries = [row("cat", "alpha", "Alpha")];
  backend = stubBackend();
  backend.on("GET", "/app-api/me/favorites", () => Response.json({ favorites: entries }));
  backend.on("GET", "/app-api/me/dicts", () => Response.json({ dicts: [] satisfies MyDict[] }));
  backend.on("POST", "/app-api/me/favorites", async (req) => {
    const body = await req.json() as { headword: string; dictId: string; note: string | null };
    entries = entries.map((e) => e.headword === body.headword && e.dictId === body.dictId ? { ...e, note: body.note } : e);
    return new Response(null, { status: 204 });
  });
  backend.on("DELETE", "/app-api/me/favorites", () => new Response(null, { status: 204 }));
  root = document.createElement("div"); document.body.append(root); render(<Favorites />, root);
});

afterEach(() => { render(null, root); vi.unstubAllGlobals(); document.body.innerHTML = ""; setLocale(sourceLocale); });

describe("saved word button labels", () => {
  it("names a single word and updates the note label after saving", async () => {
    await vi.waitFor(() => { expect(buttons()).toHaveLength(2); });
    expect(buttons().map((b) => b.getAttribute("aria-label"))).toEqual(["Add a note to “cat”", "Remove “cat” from saved words"]);
    expect(buttons().map((b) => b.textContent)).toEqual(["Add a note", "Remove"]);
    const addNote = buttons()[0];
    if (!addNote) throw new Error("Add a note button was not rendered");
    addNote.click();
    await vi.waitFor(() => { expect(root.querySelector("form")).not.toBeNull(); });
    await tick();
    const form = root.querySelector("form");
    const textarea = form?.querySelector<HTMLTextAreaElement>("textarea");
    if (!form || !textarea) throw new Error("Note form was not rendered");
    textarea.value = "pet";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await tick();
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await vi.waitFor(() => { expect(backend.requests.some((r) => r.method === "POST")).toBe(true); });
    // The component updates its list after the save request resolves.
    await vi.waitFor(() => { expect(buttons()[0]?.getAttribute("aria-label")).toBe("Edit note for “cat”"); });
  });
  it("counts case-insensitive duplicates using the full list", async () => {
    entries = [row("Cat", "a", "Alpha"), row("cat", "b", "Beta"), row("dog", "a", "Alpha")]; render(<Favorites />, root);
    await vi.waitFor(() => { expect(root.querySelectorAll(".favorite")).toHaveLength(3); });
    expect([...root.querySelectorAll<HTMLButtonElement>(".favorite button.danger")].map((b) => b.getAttribute("aria-label"))).toEqual(["Remove “Cat” from saved words (Alpha)", "Remove “cat” from saved words (Beta)", "Remove “dog” from saved words"]);
  });
  it("names an unavailable dictionary", async () => {
    entries = [row("cat", "a", "Alpha"), row("cat", "gone", null)]; render(<Favorites />, root);
    await vi.waitFor(() => { expect(root.querySelectorAll(".favorite")).toHaveLength(2); });
    expect(root.querySelectorAll<HTMLButtonElement>(".favorite button.danger")[1]?.getAttribute("aria-label")).toContain("(Dictionary unavailable)");
  });
  it("retains dictionary in labels when filtering a duplicate", async () => {
    entries = [row("cat", "a", "Alpha", "pet"), row("cat", "b", "Beta")]; render(<Favorites />, root);
    await vi.waitFor(() => { expect(root.querySelectorAll(".favorite")).toHaveLength(2); });
    const input = root.querySelector<HTMLInputElement>('input[type="search"]');
    if (!input) throw new Error("Search input was not rendered");
    input.value = "pet"; input.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => { expect(root.querySelectorAll(".favorite")).toHaveLength(1); });
    expect(buttons()[1]?.getAttribute("aria-label")).toBe("Remove “cat” from saved words (Alpha)");
  });
  it("drops dictionary suffix after a duplicate is removed", async () => {
    entries = [row("cat", "a", "Alpha"), row("cat", "b", "Beta")]; render(<Favorites />, root);
    await vi.waitFor(() => { expect(root.querySelectorAll(".favorite")).toHaveLength(2); });
    const remove = root.querySelectorAll<HTMLButtonElement>(".favorite button.danger")[1];
    if (!remove) throw new Error("Beta remove button was not rendered");
    remove.click();
    await vi.waitFor(() => { expect(root.querySelectorAll(".favorite")).toHaveLength(1); });
    expect(buttons().map((b) => b.getAttribute("aria-label"))).toEqual(["Add a note to “cat”", "Remove “cat” from saved words"]);
  });
  it("uses Vietnamese labels containing visible text unbroken", async () => {
    setLocale("vi"); entries = [row("cat", "a", "Alpha"), row("dog", "a", "Alpha", "pet"), row("cat", "b", "Beta")]; render(<Favorites />, root);
    await vi.waitFor(() => { expect(root.querySelectorAll(".favorite")).toHaveLength(3); });
    const all = [...root.querySelectorAll<HTMLButtonElement>(".favorite button")];
    expect(all.map((b) => b.getAttribute("aria-label"))).toEqual(["Thêm ghi chú cho “cat” (Alpha)", "Bỏ lưu “cat” (Alpha)", "Sửa ghi chú cho “dog”", "Bỏ lưu “dog”", "Thêm ghi chú cho “cat” (Beta)", "Bỏ lưu “cat” (Beta)"]);
    for (const button of all) expect(button.getAttribute("aria-label")).toContain(button.textContent);
  });
});
