import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, call, callRaw, fetchBootstrap } from "./api";
import { installMockLiff, uninstallMockLiff } from "../test/mockLiff";

const API_URL = "https://api.example.test/functions/v1/api";
const LIFF_ID = "2012833506-TESTLIFF";

interface LocationStub {
  href: string;
  assign: ReturnType<typeof vi.fn>;
  replace: ReturnType<typeof vi.fn>;
}

function configure(): void {
  window.APP_CONFIG = { LIFF_ID, API_URL };
}

function stubLocation(href = "https://example.test/index.html"): LocationStub {
  const location: LocationStub = { href, assign: vi.fn(), replace: vi.fn() };
  vi.stubGlobal("location", location);
  return location;
}

function jsonResponse(body: unknown, status = 200): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  } as unknown as Response;
}

function brokenJsonResponse(): Response {
  return {
    status: 200,
    ok: true,
    json: async () => {
      throw new SyntaxError("Unexpected token < in JSON");
    },
  } as unknown as Response;
}

beforeEach(() => {
  configure();
  installMockLiff({ idToken: "id-token" });
});

afterEach(() => {
  uninstallMockLiff();
  delete window.APP_CONFIG;
  vi.unstubAllGlobals();
});

describe("callRaw", () => {
  it("posts the action envelope with JSON headers and the LIFF ID token", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ ok: true, data: { transactions: [], total: 0 } }));
    vi.stubGlobal("fetch", fetchMock);
    stubLocation();

    await callRaw("tx.list", { limit: 5 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(API_URL);
    expect(init.method).toBe("POST");
    const headers = new Headers(init.headers);
    expect(headers.get("content-type")).toBe("application/json");
    expect(headers.get("authorization")).toBe("Bearer id-token");
    expect(JSON.parse(init.body as string)).toEqual({ action: "tx.list", payload: { limit: 5 } });
  });

  it("sends an empty payload by default", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ ok: true, data: {} }));
    vi.stubGlobal("fetch", fetchMock);
    stubLocation();

    await callRaw("summary.get");

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({ action: "summary.get", payload: {} });
  });

  it("returns the raw envelope", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ ok: true, data: { transactions: [], total: 3 } })));
    stubLocation();

    await expect(callRaw("tx.list")).resolves.toEqual({ ok: true, data: { transactions: [], total: 3 } });
  });

  it("rejects with LOGIN_REQUIRED and opens LIFF login when the token is missing", async () => {
    const liff = installMockLiff({ idToken: null });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const location = stubLocation();

    const error = await callRaw("summary.get").catch((err: unknown) => err);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: "LOGIN_REQUIRED", message: "LOGIN_REQUIRED" });
    expect(liff.login).toHaveBeenCalledWith({ redirectUri: location.href });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects with LOGIN_REQUIRED and opens LIFF login on HTTP 401 INVALID_TOKEN", async () => {
    const liff = installMockLiff();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ ok: false, code: "INVALID_TOKEN", message: "token หมดอายุ" }, 401))
    );
    const location = stubLocation();

    const error = await callRaw("summary.get").catch((err: unknown) => err);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: "LOGIN_REQUIRED", message: "LOGIN_REQUIRED" });
    expect(liff.login).toHaveBeenCalledWith({ redirectUri: location.href });
  });

  it("rejects when the response body is not JSON", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => brokenJsonResponse()));
    stubLocation();

    await expect(callRaw("summary.get")).rejects.toThrow("เซิร์ฟเวอร์ตอบกลับผิดรูปแบบ");
  });

  it("wraps network failures in ApiError NETWORK", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      })
    );
    stubLocation();

    const error = await callRaw("summary.get").catch((err: unknown) => err);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: "NETWORK", message: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ" });
  });

  it("aborts after 20 seconds with ApiError TIMEOUT and clears the timer", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init.signal?.addEventListener("abort", () => {
              reject(new DOMException("The operation was aborted.", "AbortError"));
            });
          })
      )
    );
    stubLocation();

    const pending = callRaw("summary.get");
    const assertion = expect(pending).rejects.toMatchObject({
      code: "TIMEOUT",
      message: "การเชื่อมต่อใช้เวลานานเกินไป",
    });
    await vi.advanceTimersByTimeAsync(19_999);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    await assertion;
    expect(vi.getTimerCount()).toBe(0);
  });

  it("clears the timeout timer after a successful response", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ ok: true, data: {} })));
    stubLocation();

    await callRaw("summary.get");

    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("call", () => {
  it("returns the envelope data", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ ok: true, data: { transactions: [], total: 0 } })));
    stubLocation();

    await expect(call("tx.list", { limit: 5 })).resolves.toEqual({ transactions: [], total: 0 });
  });

  it("throws ApiError with the server code and message when ok is false", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ ok: false, code: "INVALID_AMOUNT", message: "จำนวนเงินไม่ถูกต้อง" }))
    );
    stubLocation();

    const error = await call("tx.list").catch((err: unknown) => err);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: "INVALID_AMOUNT", message: "จำนวนเงินไม่ถูกต้อง" });
  });

  it("falls back to UNKNOWN and the generic Thai message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ ok: false })));
    stubLocation();

    const error = await call("tx.list").catch((err: unknown) => err);

    expect(error).toMatchObject({ code: "UNKNOWN", message: "ทำรายการไม่สำเร็จ" });
  });
});

describe("fetchBootstrap", () => {
  it("returns the bootstrap data", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ ok: true, data: { today: "2026-12-15", unread: 0 } }))
    );
    stubLocation();

    await expect(fetchBootstrap()).resolves.toEqual({ today: "2026-12-15", unread: 0 });
  });

  it("replaces the location with onboarding.html and resolves null on NOT_REGISTERED", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({ ok: false, code: "NOT_REGISTERED", message: "ยังไม่ได้ผูกบัญชี" })
      )
    );
    const location = stubLocation();

    await expect(fetchBootstrap()).resolves.toBeNull();
    expect(location.replace).toHaveBeenCalledWith("onboarding.html");
    expect(location.assign).not.toHaveBeenCalled();
  });

  it("throws ApiError for other bootstrap failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ ok: false, code: "SUSPENDED", message: "บัญชีถูกระงับ" }))
    );
    stubLocation();

    const error = await fetchBootstrap().catch((err: unknown) => err);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: "SUSPENDED", message: "บัญชีถูกระงับ" });
  });

  it("throws INVALID_RESPONSE when an ok bootstrap envelope has no data", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ ok: true })));
    stubLocation();

    const error = await fetchBootstrap().catch((err: unknown) => err);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: "INVALID_RESPONSE", message: "โหลดข้อมูลไม่สำเร็จ" });
  });
});
