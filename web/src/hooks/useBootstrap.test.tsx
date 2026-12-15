import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchBootstrap } from "../lib/api";
import { initLiff } from "../lib/liff";
import {
  BOOTSTRAP_CACHE_KEY,
  clearBootstrapCache,
  readBootstrapCache,
  writeBootstrapCache,
} from "../lib/bootstrapCache";
import type { Bootstrap, Member, Summary } from "../lib/types";
import { useBootstrap } from "./useBootstrap";

vi.mock("../lib/api", () => ({
  fetchBootstrap: vi.fn(),
}));

vi.mock("../lib/liff", () => ({
  initLiff: vi.fn(),
}));

function makeMember(overrides: Partial<Member> = {}): Member {
  return {
    id: "member-1",
    family_id: "family-1",
    display_name: "นัท",
    picture_url: null,
    role: "admin",
    status: "active",
    created_at: "2026-01-01T00:00:00.000Z",
    last_seen_at: null,
    ...overrides,
  };
}

function makeSummary(overrides: Partial<Summary> = {}): Summary {
  return {
    member_id: "member-1",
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
    ...overrides,
  };
}

function makeBootstrap(overrides: Partial<Bootstrap> = {}): Bootstrap {
  const member = makeMember();
  return {
    member,
    family: { id: "family-1", name: "ครอบครัว" },
    members: [member],
    categories: [],
    summary: makeSummary(),
    unread: 0,
    notifications: [],
    today: "2026-12-15",
    ...overrides,
  };
}

function loginRequiredError(): Error & { code: string } {
  return Object.assign(new Error("LOGIN_REQUIRED"), { code: "LOGIN_REQUIRED" });
}

const fetchMock = vi.mocked(fetchBootstrap);
const initMock = vi.mocked(initLiff);

beforeEach(() => {
  fetchMock.mockReset();
  initMock.mockReset();
  initMock.mockResolvedValue(undefined);
  clearBootstrapCache();
});

describe("useBootstrap", () => {
  it("paints the cached boot synchronously on first render and replaces it after a fresh fetch", async () => {
    const cached = makeBootstrap({ unread: 1 });
    const fetched = makeBootstrap({ unread: 5 });
    writeBootstrapCache(cached);
    fetchMock.mockResolvedValue(fetched);

    const { result } = renderHook(() => useBootstrap());

    expect(result.current.boot).toEqual(cached);
    expect(result.current.status).toBe("ready");
    expect(result.current.isFresh).toBe(true);

    await waitFor(() => expect(result.current.boot).toEqual(fetched));
    expect(initMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe("ready");
    expect(result.current.error).toBeNull();
    expect(result.current.isFresh).toBe(true);
  });

  it("starts loading without a cache and becomes ready after fetch", async () => {
    const data = makeBootstrap({ unread: 2 });
    fetchMock.mockResolvedValue(data);

    const { result } = renderHook(() => useBootstrap());

    expect(result.current.status).toBe("loading");
    expect(result.current.boot).toBeNull();

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.boot).toEqual(data);
    expect(result.current.error).toBeNull();
    expect(readBootstrapCache()?.data).toEqual(data);
  });

  it("sets status error and the message when fetch rejects with no cache", async () => {
    fetchMock.mockRejectedValue(new Error("เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ"));

    const { result } = renderHook(() => useBootstrap());

    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.error).toBe("เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ");
    expect(result.current.boot).toBeNull();
  });

  it("keeps cached boot and status ready when a refresh fails", async () => {
    const cached = makeBootstrap({ unread: 3 });
    writeBootstrapCache(cached);
    fetchMock.mockRejectedValue(new Error("connection lost"));

    const { result } = renderHook(() => useBootstrap());

    await waitFor(() => expect(result.current.error).toBe("connection lost"));
    expect(result.current.boot).toEqual(cached);
    expect(result.current.status).toBe("ready");
  });

  it("clears cache and redirects on LOGIN_REQUIRED", async () => {
    writeBootstrapCache(makeBootstrap());
    initMock.mockRejectedValue(loginRequiredError());

    const { result } = renderHook(() => useBootstrap());

    await waitFor(() => expect(result.current.status).toBe("redirecting"));
    expect(result.current.error).toBeNull();
    expect(sessionStorage.getItem(BOOTSTRAP_CACHE_KEY)).toBeNull();
    expect(readBootstrapCache()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("clears cache and redirects when the bootstrap fetch reports LOGIN_REQUIRED", async () => {
    writeBootstrapCache(makeBootstrap());
    fetchMock.mockRejectedValue(loginRequiredError());

    const { result } = renderHook(() => useBootstrap());

    await waitFor(() => expect(result.current.status).toBe("redirecting"));
    expect(result.current.error).toBeNull();
    expect(sessionStorage.getItem(BOOTSTRAP_CACHE_KEY)).toBeNull();
  });

  it("stays redirecting when fetchBootstrap returns null for NOT_REGISTERED", async () => {
    fetchMock.mockResolvedValue(null);

    const { result } = renderHook(() => useBootstrap());

    await waitFor(() => expect(result.current.status).toBe("redirecting"));
    expect(result.current.error).toBeNull();
    expect(result.current.boot).toBeNull();
  });

  it("update changes state and persists the new boot to sessionStorage", async () => {
    const data = makeBootstrap({ unread: 1 });
    fetchMock.mockResolvedValue(data);

    const { result } = renderHook(() => useBootstrap());
    await waitFor(() => expect(result.current.status).toBe("ready"));

    act(() => {
      result.current.update((prev) => ({ ...prev, unread: 9 }));
    });

    expect(result.current.boot?.unread).toBe(9);
    const stored = JSON.parse(sessionStorage.getItem(BOOTSTRAP_CACHE_KEY) ?? "null") as {
      at: number;
      data: Bootstrap;
    };
    expect(stored.data.unread).toBe(9);
    expect(readBootstrapCache()?.data.unread).toBe(9);
  });

  it("invalidate clears storage and triggers a silent refetch", async () => {
    const first = makeBootstrap({ unread: 1 });
    const second = makeBootstrap({ unread: 4 });
    let resolveSecond: ((value: Bootstrap | null) => void) | undefined;
    fetchMock
      .mockResolvedValueOnce(first)
      .mockImplementationOnce(
        () =>
          new Promise<Bootstrap | null>((resolve) => {
            resolveSecond = resolve;
          })
      );

    const { result } = renderHook(() => useBootstrap());
    await waitFor(() => expect(result.current.status).toBe("ready"));

    act(() => {
      result.current.invalidate();
    });

    expect(sessionStorage.getItem(BOOTSTRAP_CACHE_KEY)).toBeNull();
    expect(result.current.boot).toEqual(first);
    expect(result.current.status).toBe("ready");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(initMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveSecond?.(second);
    });

    await waitFor(() => expect(result.current.boot).toEqual(second));
    expect(readBootstrapCache()?.data).toEqual(second);
  });

  it("dedupes overlapping refresh calls into one fetchBootstrap invocation", async () => {
    const first = makeBootstrap({ unread: 1 });
    const second = makeBootstrap({ unread: 2 });
    let resolveRefresh: ((value: Bootstrap | null) => void) | undefined;
    fetchMock
      .mockResolvedValueOnce(first)
      .mockImplementationOnce(
        () =>
          new Promise<Bootstrap | null>((resolve) => {
            resolveRefresh = resolve;
          })
      );

    const { result } = renderHook(() => useBootstrap());
    await waitFor(() => expect(result.current.status).toBe("ready"));

    let p1: Promise<void> | undefined;
    let p2: Promise<void> | undefined;
    act(() => {
      p1 = result.current.refresh();
      p2 = result.current.refresh();
    });

    expect(p1).toBe(p2);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveRefresh?.(second);
      await Promise.all([p1, p2]);
    });

    expect(result.current.boot).toEqual(second);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
