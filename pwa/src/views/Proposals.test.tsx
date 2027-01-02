/// <reference types="node" />
// Use the File implementation that the test backend's Node Request can send.
import { File } from "node:buffer";
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminProposal, Me, Proposal } from "../api/app";
import { App } from "../App";
import { me, methods, stubBackend, type FakeBackend } from "../test/backend";

let root: HTMLElement | undefined;
let backend: FakeBackend;

function mount(path: string): HTMLElement {
  history.replaceState(null, "", path);
  const el = document.createElement("div");
  document.body.append(el);
  render(<App />, el);
  root = el;
  return el;
}

const text = () => root?.textContent ?? "";
const shows = (s: string) =>
  vi.waitFor(() => {
    expect(text()).toContain(s);
  });

const proposal = (more: Partial<Proposal> = {}): Proposal => ({
  id: "a".repeat(24),
  title: "Oxford",
  description: "desc",
  sourceUrl: "https://example.com",
  licenseNote: null,
  status: "pending",
  totalBytes: 1500,
  fileCount: 1,
  files: [{ path: "oxford.mdx", bytes: 1500, received: 1500, sha256: "f".repeat(64), kind: "main" }],
  metadata: { format: "mdx", mainFile: "oxford.mdx", title: "Oxford", description: null, version: "2.0", encoding: "UTF-8", entries: 42, languages: null },
  warnings: [{ code: "contains_js", message: "scripts run", path: "x.js" }],
  reviewNote: null,
  reviewedAt: null,
  approvedScope: null,
  dictId: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  submittedAt: "2026-01-01T00:00:00.000Z",
  ...more,
});

const limits = { maxUploadBytes: 3e9, chunkBytes: 32 << 20, maxFiles: 50, maxPendingProposals: 3, extensions: [".mdx", ".mdd", ".zip"] };

function withMe(m: Me) {
  backend.on("GET", "/app-api/me", () => Response.json(m));
  backend.on("GET", "/app-api/auth/methods", () => Response.json(methods));
  backend.on("GET", "/api/dicts", () => new Response("", { headers: { "Content-Type": "application/x-ndjson" } }));
}

beforeEach(() => {
  backend = stubBackend();
});
afterEach(() => {
  if (root) render(null, root);
  root?.remove();
  root = undefined;
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("proposals", () => {
  it("allows exactly 3 GB and blocks one byte more", async () => {
    withMe(me);
    backend.on("GET", "/app-api/proposals/limits", () => Response.json(limits));
    backend.on("GET", "/app-api/me/proposals", () => Response.json({ proposals: [] }));
    const el = mount("/proposals");
    await shows("Up to 3 GB in total.");
    const picker = el.querySelector<HTMLInputElement>("#f-files");
    const button = el.querySelector<HTMLButtonElement>('button[type="submit"]');
    const title = el.querySelector<HTMLInputElement>("#f-title");
    if (!picker || !button || !title) throw new Error("Missing proposal form control");
    await act(() => { title.value = "Large"; title.dispatchEvent(new Event("input")); });
    const selected = (sizes: number[]) => sizes.map((size, i) => {
      const file = new File(["x"], i === 0 ? "a.mdx" : "a.mdd");
      Object.defineProperty(file, "size", { value: size });
      return file;
    });
    Object.defineProperty(picker, "files", { configurable: true, value: selected([2e9, 1e9]) });
    picker.dispatchEvent(new Event("change"));
    await vi.waitFor(() => { expect(button.disabled).toBe(false); });
    Object.defineProperty(picker, "files", { configurable: true, value: selected([2e9, 1_000_000_001]) });
    picker.dispatchEvent(new Event("change"));
    await shows("These files are larger than 3 GB.");
    expect(button.disabled).toBe(true);
  });

  it("shows both file notices and disables submission until the selection is valid", async () => {
    withMe(me);
    backend.on("GET", "/app-api/proposals/limits", () => Response.json({ ...limits, maxUploadBytes: 2 }));
    backend.on("GET", "/app-api/me/proposals", () => Response.json({ proposals: [] }));
    const el = mount("/proposals");
    await shows("Up to 2 B");
    const picker = el.querySelector<HTMLInputElement>("#f-files");
    const button = el.querySelector<HTMLButtonElement>("button[type=submit]");
    if (!picker || !button) throw new Error("Missing picker or submit button");
    const pick = (name: string, content: string) => {
      Object.defineProperty(picker, "files", { configurable: true, value: [new File([content], name)] });
      picker.dispatchEvent(new Event("change"));
    };
    pick("bad.exe", "abc");
    await shows("Not accepted: bad.exe");
    expect(text()).toContain("These files are larger than 2 B.");
    expect(button.disabled).toBe(true);
    pick("good.MDX", "ab");
    await shows("good.MDX · 2 B");
    expect(button.disabled).toBe(true);
    const title = el.querySelector<HTMLInputElement>("#f-title");
    if (!title) throw new Error("Missing title");
    title.value = "Good";
    title.dispatchEvent(new Event("input"));
    await vi.waitFor(() => { expect(button.disabled).toBe(false); });
  });

  it("resumes a matching selection at the stored offset and can withdraw a pending proposal", async () => {
    withMe(me);
    const p = proposal({ status: "uploading" });
    p.files = p.files.map((file) => ({ ...file, received: 500 }));
    const path = `/app-api/proposals/${p.id}`;
    backend.on("GET", "/app-api/proposals/limits", () => Response.json(limits));
    backend.on("GET", "/app-api/me/proposals", () => Response.json({ proposals: [p] }));
    backend.on("PUT", path + "/files/0", () => Response.json({ received: 1500, complete: true }));
    backend.on("POST", path + "/submit", () => {
      p.status = "pending";
      return Response.json(p);
    });
    backend.on("DELETE", path, () => {
      p.status = "withdrawn";
      return new Response(null, { status: 204 });
    });
    const el = mount("/proposals");
    await shows("Continue the upload");
    const picker = el.querySelector("li input[type=file]");
    if (!picker) throw new Error("Missing resume picker");
    Object.defineProperty(picker, "files", { value: [new File([new Uint8Array(1500)], "oxford.mdx")] });
    picker.dispatchEvent(new Event("change"));
    await shows("waiting for review");
    expect(backend.requests.find((r) => r.method === "PUT")?.headers.get("Upload-Offset")).toBe("500");
    vi.stubGlobal("confirm", () => true);
    const withdraw = el.querySelector<HTMLButtonElement>("li button");
    if (!withdraw) throw new Error("Missing withdraw button");
    withdraw.click();
    await shows("withdrawn");
  });

  it("lists the user's proposals and acknowledges decisions", async () => {
    withMe({ ...me, proposalUpdates: [{ id: "b".repeat(24), title: "Rejected one", status: "rejected" }] });
    backend.on("GET", "/app-api/proposals/limits", () => Response.json(limits));
    backend.on("GET", "/app-api/me/proposals", () =>
      Response.json({ proposals: [proposal(), proposal({ id: "b".repeat(24), title: "Rejected one", status: "rejected", reviewNote: "no license" })] }),
    );
    backend.on("POST", "/app-api/me/proposals/seen", () => new Response(null, { status: 204 }));
    mount("/proposals");
    await shows("waiting for review");
    expect(text()).toContain("Propose a dictionary");
    expect(text()).toContain("Reason: no license");
    expect(text()).not.toContain("was rejected");
    expect(backend.requests.some((r) => r.method === "POST" && r.url.endsWith("/app-api/me/proposals/seen"))).toBe(true);
  });

  it("announces a decision on other pages", async () => {
    withMe({ ...me, proposalUpdates: [{ id: "b".repeat(24), title: "Oxford", status: "approved" }] });
    backend.on("GET", "/app-api/me/dicts", () => Response.json({ dicts: [] }));
    mount("/dictionaries");
    await shows("Your proposal “Oxford” was approved.");
  });
});

describe("admin pages", () => {
  it("are not offered to regular users", async () => {
    withMe(me);
    mount("/admin/proposals");
    await shows("This page does not exist.");
    expect(text()).not.toContain("Admin");
  });

  it("show pending proposals with their checks to admins", async () => {
    withMe({ ...me, user: { ...me.user, role: "admin" } });
    const p: AdminProposal = { ...proposal(), proposer: { id: "u1", name: "Una", email: "una@example.com" }, reviewedBy: null };
    backend.on("GET", "/app-api/admin/proposals", () => Response.json({ proposals: [p] }));
    mount("/admin/proposals");
    await shows("Proposed by Una (una@example.com)");
    const review = [...(root?.querySelectorAll("button") ?? [])].find((b) => b.textContent === "Review");
    review?.click();
    await shows("Headwords");
    expect(text()).toContain("42");
    expect(text()).toContain("scripts run");
    const idInput = root?.querySelector<HTMLInputElement>(`#f-dictId-${p.id}`);
    expect(idInput?.value).toBe("oxford");
  });
});
