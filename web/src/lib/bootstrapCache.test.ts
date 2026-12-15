import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  BOOTSTRAP_CACHE_KEY,
  BOOTSTRAP_MAX_STALE_MS,
  BOOTSTRAP_TTL_MS,
  clearBootstrapCache,
  isFresh,
  readBootstrapCache,
  writeBootstrapCache,
} from "./bootstrapCache";
import type { Bootstrap } from "./types";

function makeBootstrap(overrides: Partial<Bootstrap> = {}): Bootstrap {
  const member = {
    id: "member-1",
    family_id: "family-1",
    display_name: "นัท",
    picture_url: null,
    role: "admin" as const,
    status: "active" as const,
    created_at: "2026-01-01T00:00:00.000Z",
    last_seen_at: null,
  };
  return {
    member,
    family: { id: "family-1", name: "ครอบครัว" },
    members: [member],
    categories: [],
    summary: {
      member_id: member.id,
      receivable: 0,
      payable: 0,
      net: 0,
      month: { start: "2026-12-01", income: 0, expense: 0, balance: 0 },
      top_debtors: [],
      top_creditors: [],
      expense_by_category: [],
      monthly: [],
      pending_confirmations: 0,
      open_debts: 0,
    },
    unread: 0,
    notifications: [],
    today: "2026-12-15",
    ...overrides,
  };
}

beforeEach(() => {
  clearBootstrapCache();
});

describe("bootstrapCache", () => {
  it("uses the exact cache key", () => {
    expect(BOOTSTRAP_CACHE_KEY).toBe("lff.bootstrap.v1");
  });

  it("writes and reads an entry with its timestamp", () => {
    const data = makeBootstrap();

    writeBootstrapCache(data, 1000);

    expect(readBootstrapCache(1000)).toEqual({ at: 1000, data });
  });

  it("reads stale data within the max stale window but reports it as not fresh", () => {
    const data = makeBootstrap();
    writeBootstrapCache(data, 1000);

    const entry = readBootstrapCache(1000 + BOOTSTRAP_TTL_MS);
    expect(entry).toEqual({ at: 1000, data });
    expect(entry).not.toBeNull();
    expect(isFresh(entry!, 1000 + BOOTSTRAP_TTL_MS)).toBe(true);
    expect(isFresh(entry!, 1000 + BOOTSTRAP_TTL_MS + 1)).toBe(false);
  });

  it("expires entries older than the max stale window", () => {
    writeBootstrapCache(makeBootstrap(), 1000);

    expect(readBootstrapCache(1000 + BOOTSTRAP_MAX_STALE_MS)).not.toBeNull();
    expect(readBootstrapCache(1000 + BOOTSTRAP_MAX_STALE_MS + 1)).toBeNull();
  });

  it("returns null for corrupted JSON without throwing", () => {
    sessionStorage.setItem(BOOTSTRAP_CACHE_KEY, "{not valid json");

    expect(() => readBootstrapCache()).not.toThrow();
    expect(readBootstrapCache()).toBeNull();
  });

  it("returns null for wrong shapes such as an empty object, missing member, or missing summary", () => {
    const now = Date.now();
    sessionStorage.setItem(BOOTSTRAP_CACHE_KEY, JSON.stringify({ at: now, data: {} }));
    expect(readBootstrapCache(now)).toBeNull();

    sessionStorage.setItem(BOOTSTRAP_CACHE_KEY, JSON.stringify({ at: now, data: { summary: {} } }));
    expect(readBootstrapCache(now)).toBeNull();

    sessionStorage.setItem(
      BOOTSTRAP_CACHE_KEY,
      JSON.stringify({ at: now, data: { member: { id: "m1" } } })
    );
    expect(readBootstrapCache(now)).toBeNull();
  });

  it("falls back to memory when sessionStorage.setItem throws and clears both on clear", () => {
    const data = makeBootstrap();
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });

    expect(() => writeBootstrapCache(data, 1000)).not.toThrow();
    expect(readBootstrapCache(1000)).toEqual({ at: 1000, data });

    setItem.mockRestore();
    clearBootstrapCache();

    expect(readBootstrapCache(1000)).toBeNull();
    expect(sessionStorage.getItem(BOOTSTRAP_CACHE_KEY)).toBeNull();
  });

  it("does not throw when sessionStorage.getItem throws and can read the memory fallback", () => {
    const data = makeBootstrap();
    writeBootstrapCache(data, 1000);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });

    expect(() => readBootstrapCache(1000)).not.toThrow();
    expect(readBootstrapCache(1000)).toEqual({ at: 1000, data });
  });

  it("clear removes the stored entry", () => {
    writeBootstrapCache(makeBootstrap(), 1000);

    clearBootstrapCache();

    expect(sessionStorage.getItem(BOOTSTRAP_CACHE_KEY)).toBeNull();
    expect(readBootstrapCache(1000)).toBeNull();
  });
});
