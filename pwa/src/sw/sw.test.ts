import { expect, it, vi } from "vitest";

vi.mock("workbox-precaching", () => ({
  cleanupOutdatedCaches: vi.fn(),
  createHandlerBoundToURL: vi.fn(),
  precacheAndRoute: vi.fn(),
}));
vi.mock("workbox-routing", () => ({ NavigationRoute: vi.fn(), registerRoute: vi.fn() }));

it("activates the waiting version only when the update prompt asks for it", async () => {
  const skipWaiting = vi.fn(() => Promise.resolve());
  vi.stubGlobal("skipWaiting", skipWaiting);
  await import("./sw");
  const send = (data: unknown) => {
    self.dispatchEvent(Object.assign(new MessageEvent("message", { data }), { waitUntil: vi.fn() }));
  };

  send(null);
  send({ type: "something-else" });
  expect(skipWaiting).not.toHaveBeenCalled();

  send({ type: "SKIP_WAITING" });
  expect(skipWaiting).toHaveBeenCalledOnce();
});
