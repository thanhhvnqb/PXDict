/// <reference types="node" />
// Use the File implementation that the test backend's Node Request can send.
import { File } from "node:buffer";
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AdminDict, Proposal } from "../api/app";
import { App } from "../App";
import { setLocale, sourceLocale } from "../i18n";
import { me, methods, stubBackend, type FakeBackend } from "../test/backend";

function deferred() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((done) => { resolve = done; });
  return { resolve, promise };
}

const create = "/app-api/proposals";
const proposal = create + "/p1";
const chunk = proposal + "/files/0";
const submit = proposal + "/submit";
const approve = "/app-api/admin/proposals/p1/approve";
const catalogue = "/app-api/admin/dicts";
const limits = { maxUploadBytes: 5, chunkBytes: 5, maxPendingProposals: 3, maxFiles: 50, extensions: [".mdx", ".mdd", ".zip"] };
const warning: Proposal["warnings"][number] = { code: "contains_js", path: "wordnet.js", message: "scripts run" };
const uploadLabel = "Upload a dictionary";
const added = "“WordNet 3.1” was uploaded.";
const taken = "A dictionary with this id already exists.";
const kept = "What arrived is kept for 24 hours.";
const error = (code: string, status: number, message = code) => Response.json({ error: { code, message } }, { status });

let root: HTMLElement;
let backend: FakeBackend;
let dicts: AdminDict[];
let files: Proposal["files"];
let warnings: Proposal["warnings"];

function dictionary(id: string, title: string): AdminDict {
  return {
    id, title, format: "mdx", source: "proposal", visibility: "hidden", owner: null, trustedRender: false,
    available: false, wudictId: null, indexed: false, proposalId: "p1", createdAt: "2027-01-01T00:00:00Z",
    index: { state: "running", done: 1, total: 2, error: null },
  };
}

const requests = (path: string, method = "POST") => backend.requests.filter((r) => r.method === method && new URL(r.url).pathname === path);
const shows = (message: string) => vi.waitFor(() => { expect(root.textContent).toContain(message); });
function required<T>(value: T | null | undefined): T {
  if (value == null) throw new Error("Missing control or request");
  return value;
}

const button = (label: string) => required([...root.querySelectorAll("button")].find((b) => b.textContent === label));
const field = (name: string) => required(root.querySelector<HTMLInputElement>("#f-" + name));
const scope = () => required(root.querySelector<HTMLSelectElement>("form select"));
const checked = () => Response.json({ id: "p1", status: "pending", files, warnings });

function mount(path = "/admin/dicts?upload=1") {
  history.replaceState(null, "", path);
  render(<App />, root);
}

async function openForm() {
  mount();
  await shows("Up to 5 B");
}

async function pick(...names: string[]) {
  const picker = field("files");
  const selected = names.map((name) => new File(["abc"], name));
  Object.defineProperty(picker, "files", { value: selected, configurable: true });
  picker.dispatchEvent(new Event("change"));
  await shows(names.join(", ") + " ·");
}

async function pickSized(files: { name: string; size: number }[]) {
  const picker = field("files");
  const selected = files.map(({ name, size }) => {
    const file = new File(["x"], name);
    Object.defineProperty(file, "size", { value: size });
    return file;
  });
  Object.defineProperty(picker, "files", { value: selected, configurable: true });
  picker.dispatchEvent(new Event("change"));
  await shows(files.map((file) => file.name).join(", ") + " ·");
}

async function edit(name: string, value: string) {
  const input = field(name);
  input.value = value;
  await act(() => { input.dispatchEvent(new Event("input")); });
}

async function choose(value: string) {
  scope().value = value;
  await act(() => { scope().dispatchEvent(new Event("change")); });
}

async function send(name = "WordNet 3.1.mdx") {
  await openForm();
  await pick(name);
  button("Upload and add").click();
}

beforeEach(() => {
  root = document.createElement("div");
  document.body.append(root);
  backend = stubBackend();
  dicts = [];
  warnings = [];
  backend.on("GET", "/app-api/me", () => Response.json({ ...me, user: { ...me.user, role: "admin" } }));
  backend.on("GET", "/app-api/auth/methods", () => Response.json(methods));
  backend.on("GET", "/api/dicts", () => new Response(""));
  backend.on("GET", catalogue, () => Response.json({ dicts }));
  backend.on("GET", create + "/limits", () => Response.json(limits));
  backend.on("POST", create, async (req) => {
    const body = (await req.json()) as { files: { name: string; size: number }[] };
    files = body.files.map(({ name, size }) => ({ path: name, bytes: size, received: 0, kind: "main", sha256: null }));
    return Response.json({ id: "p1", status: "uploading", files }, { status: 201 });
  });
  backend.on("PUT", chunk, () => Response.json({ received: 3, complete: true }));
  backend.on("POST", submit, checked);
  backend.on("GET", proposal, checked);
  backend.on("POST", approve, () => Response.json({ status: "approved" }, { status: 202 }));
  backend.on("DELETE", proposal, () => new Response(null, { status: 204 }));
});

afterEach(() => {
  render(null, root);
  root.remove();
  vi.unstubAllGlobals();
  setLocale(sourceLocale);
  localStorage.clear();
});

it("opens from Admin, cancels without sending and restores focus", async () => {
  mount("/admin/dicts");
  await shows(uploadLabel);
  button(uploadLabel).click();
  await shows("Up to 5 B");
  expect(location.search).toBe("?upload=1");
  expect(button(uploadLabel).getAttribute("aria-expanded")).toBe("true");
  await pick("a.mdx");
  button("Cancel").click();
  await vi.waitFor(() => { expect(document.activeElement).toBe(button(uploadLabel)); });
  expect(location.search).toBe("");
  expect(requests(create)).toHaveLength(0);
  expect(requests(catalogue, "GET")).toHaveLength(2);
});

it("uploads both files, checks, approves for everyone and follows indexing", async () => {
  const pending = deferred();
  backend.on("PUT", chunk, () => pending.promise);
  backend.on("PUT", proposal + "/files/1", () => Response.json({ received: 2, complete: true }));
  backend.on("POST", approve, () => {
    dicts = [dictionary("wordnet-3-1", "WordNet 3.1")];
    return Response.json({ status: "approved" });
  });
  await openForm();
  const picker = field("files");
  Object.defineProperty(picker, "files", { value: [new File(["abc"], "WordNet 3.1.mdx"), new File(["ab"], "WordNet 3.1.mdd")] });
  picker.dispatchEvent(new Event("change"));
  await shows("WordNet 3.1.mdd · 5 B");
  expect(field("title").value).toBe("WordNet 3.1");
  expect(field("dictId").value).toBe("wordnet-3-1");
  expect(scope().value).toBe("global");
  button("Upload and add").click();
  await shows("Uploading WordNet 3.1.mdx: 0 B of 5 B");
  expect(root.querySelector("progress")?.max).toBe(5);
  expect(button("Cancel").disabled).toBe(true);
  expect(button(uploadLabel).disabled).toBe(true);
  expect(picker.disabled).toBe(true);
  expect(field("title").matches(":disabled")).toBe(true);
  pending.resolve(Response.json({ received: 3, complete: true }));
  await shows("Indexing 1/2");
  expect(root.querySelector('[role="status"]')?.textContent).toContain(added);
  expect(location.search).toBe("");
  expect(document.activeElement).toBe(button(uploadLabel));
  expect(await required(requests(approve)[0]).json()).toEqual({ title: "WordNet 3.1", dictId: "wordnet-3-1", scope: "global", trustedRender: false });
  expect(requests(submit)).toHaveLength(1);
  expect(requests(proposal + "/files/1", "PUT")).toHaveLength(1);
  required(dicts[0]).index.state = "done";
  await vi.waitFor(() => { expect(root.textContent).toContain("Indexed and ready."); }, { timeout: 3500 });
});

it("updates the suggested title but keeps an edited id, and keeps a manually edited title", async () => {
  await openForm();
  await pick("first.mdx");
  await edit("dictId", "mine");
  await pick("Second.zip");
  expect(field("title").value).toBe("Second");
  expect(field("dictId").value).toBe("mine");
  await edit("title", "Personal");
  await pick("third.mdx");
  expect(field("title").value).toBe("Personal");
});

it("blocks unsupported files, excess size and a listed id before creation", async () => {
  dicts = [dictionary("existing", "Existing")];
  required(dicts[0]).index.state = "done";
  await openForm();
  await pick("bad.exe");
  expect(root.textContent).toContain("Not accepted: bad.exe");
  expect(button("Upload and add").disabled).toBe(true);
  await pick("a.mdx", "a.mdd");
  expect(root.textContent).toContain("These files are larger than 5 B.");
  expect(button("Upload and add").disabled).toBe(true);
  await pick("existing.mdx");
  await shows(taken);
  expect(button("Upload and add").disabled).toBe(true);
  expect(requests(create)).toHaveLength(0);
});

it("allows 2.4 GB and blocks a selection over 3 GB", async () => {
  backend.on("GET", create + "/limits", () => Response.json({ ...limits, maxUploadBytes: 3e9 }));
  mount();
  await shows("Up to 3 GB");
  await pickSized([{ name: "a.mdx", size: 2_000_000_000 }, { name: "a.mdd", size: 400_000_000 }]);
  await shows("2.4 GB");
  expect(button("Upload and add").disabled).toBe(false);
  await pickSized([{ name: "a.mdx", size: 2_000_000_000 }, { name: "a.mdd", size: 1_000_000_001 }]);
  await shows("These files are larger than 3 GB.");
  expect(button("Upload and add").disabled).toBe(true);
  expect(requests(create)).toHaveLength(0);
});

it("waits for an explicit decision on warnings and approves the edited values", async () => {
  warnings = [warning];
  await send();
  await shows("Read the warnings first.");
  expect(root.textContent).toContain("wordnet.js scripts run");
  expect(document.activeElement).toBe(root.querySelector("h3"));
  expect(root.querySelector("button[aria-expanded]")).toBeNull();
  expect(requests(approve)).toHaveLength(0);
  await edit("title", "New title");
  await edit("dictId", "new-id");
  await choose("private");
  button("Add anyway").click();
  await shows("“New title” was uploaded.");
  expect(await required(requests(approve)[0]).json()).toEqual({ title: "New title", dictId: "new-id", scope: "private", trustedRender: false });
});

it("confirms discard, stays in review on failure and closes after deletion", async () => {
  warnings = [warning];
  const confirm = vi.fn(() => false);
  vi.stubGlobal("confirm", confirm);
  backend.on("DELETE", proposal, () => error("busy", 409));
  await send();
  await shows("Discard the files");
  button("Discard the files").click();
  expect(requests(proposal, "DELETE")).toHaveLength(0);
  confirm.mockReturnValue(true);
  button("Discard the files").click();
  await vi.waitFor(() => { expect(root.querySelector('[role="alert"]')).toBeTruthy(); });
  backend.on("DELETE", proposal, () => new Response(null, { status: 204 }));
  button("Discard the files").click();
  await vi.waitFor(() => { expect(location.search).toBe(""); });
  expect(requests(proposal, "DELETE")).toHaveLength(2);
  expect(requests(approve)).toHaveLength(0);
});

it("leaves a warned upload pending when navigating away", async () => {
  warnings = [warning];
  await send();
  await shows("Add anyway");
  required(root.querySelector<HTMLAnchorElement>('main a[href="/admin/proposals"]')).click();
  await vi.waitFor(() => { expect(root.querySelector("form")).toBeNull(); });
  expect(requests(approve)).toHaveLength(0);
  expect(requests(proposal, "DELETE")).toHaveLength(0);
});

it("corrects a server-only id conflict without sending files again", async () => {
  backend.on("POST", approve, () => error("dict_id_taken", 409));
  await send();
  await shows(taken);
  expect(requests(proposal, "GET")).toHaveLength(1);
  await edit("dictId", "new-id");
  backend.on("POST", approve, () => Response.json({ status: "approved" }));
  button("Add the dictionary").click();
  await shows(added);
  expect(await required(requests(approve)[1]).json()).toMatchObject({ dictId: "new-id" });
  expect(requests(create)).toHaveLength(1);
  expect(requests(chunk, "PUT")).toHaveLength(1);
});

it("reports success when the approval response is lost but the server approved", async () => {
  backend.on("POST", approve, () => Promise.reject(new TypeError("connection lost")));
  backend.on("GET", proposal, () => Response.json({ status: "approved" }));
  backend.on("GET", catalogue, () => requests(approve).length ? error("busy", 503) : Response.json({ dicts: [] }));
  await send();
  await shows(added);
  await vi.waitFor(() => { expect(root.querySelector('[role="alert"]')).toBeTruthy(); });
  expect(root.textContent).toContain(added);
  expect(requests(approve)).toHaveLength(1);
});

it("keeps the checked files in review when the approval status cannot be read", async () => {
  backend.on("POST", approve, () => error("busy", 409));
  backend.on("GET", proposal, () => error("busy", 503));
  await send();
  await shows("Add the dictionary");
  expect(root.querySelector('[role="alert"]')).toBeTruthy();
  expect(root.querySelector("#f-files")).toBeNull();
});

it.each(["rejected", "withdrawn", "uploading"])("starts a fresh upload after a failed approval now marked %s", async (status) => {
  backend.on("POST", approve, () => error("busy", 409));
  backend.on("GET", proposal, () => Response.json({ status }));
  await openForm();
  await pick("a.mdx");
  await edit("title", "My dictionary");
  await edit("dictId", "my-id");
  await choose("hidden");
  button("Upload and add").click();
  await vi.waitFor(() => { expect(root.querySelector('[role="alert"]')).toBeTruthy(); });
  expect(field("title").value).toBe("My dictionary");
  expect(field("dictId").value).toBe("my-id");
  expect(scope().value).toBe("hidden");
  expect(root.textContent).not.toContain(kept);
  backend.on("POST", approve, () => Response.json({ status: "approved" }));
  button("Upload and add").click();
  await shows("“My dictionary” was uploaded.");
  expect(requests(create)).toHaveLength(2);
  expect(requests(chunk, "PUT")).toHaveLength(2);
});

it.each(["PUT", "POST"])("links to Propose after an interrupted %s and prevents a second upload", async (method) => {
  backend.on(method, method === "PUT" ? chunk : submit, () => error("too_large", 413));
  await send();
  await shows(kept);
  expect(root.querySelector('[role="alert"]')).toBeTruthy();
  expect(root.querySelector("main a[href='/proposals']")?.textContent).toBe("Open the Propose page");
  expect(root.querySelector("#f-files")).toBeNull();
  expect(root.querySelector("form button[type=submit]")).toBeNull();
  expect(requests(approve)).toHaveLength(0);
  button("Cancel").click();
  await vi.waitFor(() => { expect(location.search).toBe(""); });
});

it("shows the refused zip reason without claiming the deleted files were kept", async () => {
  backend.on("POST", submit, () => error("invalid_upload", 422, "Unsafe zip entry"));
  await send("bad.zip");
  await shows("Unsafe zip entry");
  expect(root.textContent).not.toContain(kept);
  expect(root.querySelector("main a[href='/proposals']")).toBeNull();
  expect(button("Upload and add").disabled).toBe(false);
  expect(field("title").value).toBe("bad");
  expect(requests(approve)).toHaveLength(0);
});

it("keeps inputs on creation failure without claiming any files arrived", async () => {
  backend.on("POST", create, () => error("bad_request", 400));
  await send();
  await shows("Something went wrong.");
  expect(root.textContent).not.toContain(kept);
  expect(button("Upload and add").disabled).toBe(false);
  expect(field("title").value).toBe("WordNet 3.1");
});

it("shows no picker when uploads are off", async () => {
  backend.on("GET", create + "/limits", () => Response.json({ ...limits, maxPendingProposals: 0 }));
  mount();
  await shows("Uploads are turned off");
  expect(root.querySelector("#f-files")).toBeNull();
});

it("disables submission when limits fail to load", async () => {
  backend.on("GET", create + "/limits", () => error("busy", 503));
  mount();
  await vi.waitFor(() => { expect(root.querySelector('[role="alert"]')).toBeTruthy(); });
  expect(button("Upload and add").disabled).toBe(true);
});

it.each([
  ["creation", "POST", create],
  ["last chunk", "PUT", chunk],
  ["check", "POST", submit],
  ["approval", "POST", approve],
  ["failed approval", "POST", approve],
] as const)("ignores a late response after Back during %s", async (step, method, path) => {
  const pending = deferred();
  backend.on(method, path, () => pending.promise);
  mount("/admin/dicts");
  await shows(uploadLabel);
  button(uploadLabel).click();
  await shows("Up to 5 B");
  await pick("WordNet 3.1.mdx");
  button("Upload and add").click();
  await vi.waitFor(() => { expect(requests(path, method)).toHaveLength(1); });
  history.back();
  await vi.waitFor(() => {
    expect(location.search).toBe("");
    expect(root.querySelector("form")).toBeNull();
    expect(button(uploadLabel).disabled).toBe(false);
    expect(requests(catalogue, "GET")).toHaveLength(2);
  });
  const sent = required(requests(path, method)[0]);
  if (step === "last chunk") expect(sent.signal.aborted).toBe(true);
  if (path === approve) expect(sent.signal.aborted).toBe(false);
  await act(async () => {
    if (step === "creation") pending.resolve(Response.json({ id: "p1", files: [{ path: "WordNet 3.1.mdx", bytes: 3, received: 0 }] }));
    else if (step === "last chunk") pending.resolve(Response.json({ received: 3, complete: true }));
    else if (step === "failed approval") pending.resolve(error("busy", 409));
    else pending.resolve(checked());
    await pending.promise;
  });
  expect(requests(approve)).toHaveLength(path === approve ? 1 : 0);
  expect(requests(proposal, "GET")).toHaveLength(0);
  expect(root.textContent).not.toContain(added);
  expect(requests(catalogue, "GET")).toHaveLength(2);
  button(uploadLabel).click();
  await shows("Up to 5 B");
});

it("renders the upload action, fields and hint in Vietnamese", async () => {
  backend.on("GET", "/app-api/me", () => Response.json({ ...me, user: { ...me.user, role: "admin" }, settings: { ...me.settings, uiLang: "vi" } }));
  backend.on("GET", "/app-api/me/dicts", () => Response.json({ dicts: [] }));
  mount("/dictionaries");
  await shows("Tải từ điển lên");
  required(root.querySelector<HTMLAnchorElement>("main a.btn")).click();
  await shows("Tải lên và thêm");
  expect(root.textContent).toContain("Tên hiển thị cho người dùng");
  expect(root.textContent).toContain("Ai được dùng");
  expect(root.textContent).toContain("Từ điển được ẩn cho đến khi lập chỉ mục xong.");
});
