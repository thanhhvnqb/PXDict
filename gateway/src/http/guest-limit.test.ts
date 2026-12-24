import { describe, expect, it } from "vitest";
import { addressBucket, GuestLimiter } from "./guest-limit";

describe("addressBucket", () => {
  it.each([
    [undefined, "unknown"],
    ["203.0.113.7", "203.0.113.7"],
    ["::ffff:203.0.113.7", "203.0.113.7"],
    ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2"],
    ["2001:DB8:1:2::9", "2001:db8:1:2"],
    ["2001:db8::1", "2001:db8:0:0"],
    ["2001:0db8:0000:0000::1", "2001:db8:0:0"],
    ["::1", "0:0:0:0"],
  ])("%s → %s", (ip, bucket) => {
    expect(addressBucket(ip)).toBe(bucket);
  });
});

describe("GuestLimiter", () => {
  it("limits each address per window", () => {
    let now = 0;
    const l = new GuestLimiter({ max: 2, windowMs: 60_000, now: () => now });
    expect([l.hit("a"), l.hit("a")]).toEqual([0, 0]);
    now = 20_000;
    expect(l.hit("a")).toBe(40);
    expect(l.hit("b")).toBe(0);
    now = 60_000;
    expect(l.hit("a")).toBe(0);
  });

  it("forgets the oldest addresses beyond maxEntries", () => {
    const l = new GuestLimiter({ max: 1, maxEntries: 2, now: () => 0 });
    l.hit("a");
    l.hit("b");
    l.hit("c"); // pushes out "a"
    expect(l.hit("c")).toBeGreaterThan(0);
    expect(l.hit("a")).toBe(0);
  });
});
