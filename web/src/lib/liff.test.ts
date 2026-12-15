import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installMockLiff, uninstallMockLiff } from "../test/mockLiff";

const API_URL = "https://api.example.test/functions/v1/api";
const LIFF_ID = "2012833506-TESTLIFF";

type LiffModule = typeof import("./liff");

async function loadLiff(): Promise<LiffModule> {
  vi.resetModules();
  return import("./liff");
}

beforeEach(() => {
  window.APP_CONFIG = { LIFF_ID, API_URL };
});

afterEach(() => {
  uninstallMockLiff();
  delete window.APP_CONFIG;
  vi.unstubAllGlobals();
});

describe("initLiff", () => {
  it("rejects when the LIFF SDK did not load", async () => {
    const { initLiff } = await loadLiff();

    await expect(initLiff()).rejects.toThrow("โหลด LIFF SDK ไม่สำเร็จ");
  });

  it("rejects when the public config is not ready", async () => {
    window.APP_CONFIG = { LIFF_ID: "REPLACE_WITH_LIFF_ID", API_URL };
    installMockLiff();
    const { initLiff } = await loadLiff();

    await expect(initLiff()).rejects.toThrow("ยังไม่ได้ตั้งค่า liff/js/config.js (LIFF_ID / API_URL)");
  });

  it("opens LIFF login and rejects with LOGIN_REQUIRED when not logged in", async () => {
    const liff = installMockLiff({ isLoggedIn: false });
    const { initLiff } = await loadLiff();

    const error = await initLiff().catch((err: unknown) => err);

    expect(liff.init).toHaveBeenCalledWith({ liffId: LIFF_ID });
    expect(liff.login).toHaveBeenCalledWith({ redirectUri: window.location.href });
    expect(error).toMatchObject({ message: "LOGIN_REQUIRED" });
  });

  it("runs liff.init only once per page", async () => {
    const liff = installMockLiff();
    const { initLiff } = await loadLiff();

    await initLiff();
    await initLiff();
    await initLiff();

    expect(liff.init).toHaveBeenCalledTimes(1);
  });

  it("resolves when the user is logged in", async () => {
    const liff = installMockLiff();
    const { initLiff } = await loadLiff();

    await expect(initLiff()).resolves.toBeUndefined();
    expect(liff.login).not.toHaveBeenCalled();
  });
});

describe("getProfile", () => {
  it("returns the LIFF profile", async () => {
    installMockLiff({ profile: { userId: "U123", displayName: "นัท" } });
    const { getProfile } = await loadLiff();

    await expect(getProfile()).resolves.toEqual({ userId: "U123", displayName: "นัท" });
  });

  it("returns null when the profile cannot be read", async () => {
    installMockLiff();
    const { getProfile } = await loadLiff();

    await expect(getProfile()).resolves.toBeNull();
  });

  it("returns null when the LIFF SDK is absent", async () => {
    const { getProfile } = await loadLiff();

    await expect(getProfile()).resolves.toBeNull();
  });
});

describe("logoutLiff", () => {
  it("clears the bootstrap cache, logs out, and returns to index.html", async () => {
    const liff = installMockLiff();
    sessionStorage.setItem("lff.bootstrap.v1", "{}");
    const location = { href: "https://example.test/settings.html", assign: vi.fn(), replace: vi.fn() };
    vi.stubGlobal("location", location);
    const { logoutLiff } = await loadLiff();

    logoutLiff();

    expect(sessionStorage.getItem("lff.bootstrap.v1")).toBeNull();
    expect(liff.logout).toHaveBeenCalledTimes(1);
    expect(location.href).toBe("index.html");
    vi.unstubAllGlobals();
  });
});
