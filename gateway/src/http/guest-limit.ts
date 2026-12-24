// Limits lookups by visitors without an account, per client address, in memory (ADR 0011). Signed-in
// users are not limited here; sign-in endpoints have Better Auth's own database-backed limiter.

interface Window {
  start: number;
  count: number;
}

/**
 * The bucket of an address: IPv4 as is, IPv6 by its /64 (one customer usually holds a whole /64). An
 * unknown address shares one bucket.
 */
export function addressBucket(ip: string | undefined): string {
  if (!ip) return "unknown";
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped?.[1]) return mapped[1];
  if (!ip.includes(":")) return ip;
  const [head = "", tail] = ip.toLowerCase().split("::");
  const groups = head ? head.split(":") : [];
  if (tail !== undefined) {
    const after = tail ? tail.split(":") : [];
    while (groups.length + after.length < 8) groups.push("0");
    groups.push(...after);
  }
  return groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ""))
    .join(":");
}

export class GuestLimiter {
  readonly #windows = new Map<string, Window>();
  readonly #max: number;
  readonly #windowMs: number;
  readonly #maxEntries: number;
  readonly #now: () => number;

  /** The default leaves room for suggestions while typing, and for a few people behind one address. */
  constructor(opts: { max?: number; windowMs?: number; maxEntries?: number; now?: () => number } = {}) {
    this.#max = opts.max ?? 240;
    this.#windowMs = opts.windowMs ?? 60_000;
    this.#maxEntries = opts.maxEntries ?? 10_000;
    this.#now = opts.now ?? Date.now;
  }

  /** Counts one request; answers 0 when it is allowed, else the seconds to wait. */
  hit(ip: string | undefined): number {
    const now = this.#now();
    const key = addressBucket(ip);
    let w = this.#windows.get(key);
    if (!w || now - w.start >= this.#windowMs) {
      // Re-inserted, so the map stays ordered by window start and the oldest entries come first.
      this.#windows.delete(key);
      this.#prune(now);
      w = { start: now, count: 0 };
      this.#windows.set(key, w);
    }
    w.count++;
    return w.count <= this.#max ? 0 : Math.max(1, Math.ceil((w.start + this.#windowMs - now) / 1000));
  }

  /** Drops finished windows, and the oldest ones when there are too many addresses. */
  #prune(now: number): void {
    for (const [key, w] of this.#windows) {
      if (now - w.start < this.#windowMs && this.#windows.size < this.#maxEntries) return;
      this.#windows.delete(key);
    }
  }
}
