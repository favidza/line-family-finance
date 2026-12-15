import { configReady, getAppConfig } from "./config";

const BOOTSTRAP_CACHE_KEY = "lff.bootstrap.v1";

let initPromise: Promise<void> | null = null;

export function liffReady(): boolean {
  return typeof window.liff !== "undefined";
}

function ensureLiffInit(): Promise<void> {
  if (!initPromise) {
    const liffId = getAppConfig().LIFF_ID ?? "";
    initPromise = window.liff!.init({ liffId }).catch((error: unknown) => {
      initPromise = null;
      throw error;
    });
  }
  return initPromise;
}

/** Initializes LIFF once per page and requires an authenticated LINE session. */
export async function initLiff(): Promise<void> {
  if (!configReady()) {
    throw new Error("ยังไม่ได้ตั้งค่า liff/js/config.js (LIFF_ID / API_URL)");
  }
  if (!liffReady()) {
    throw new Error("โหลด LIFF SDK ไม่สำเร็จ");
  }
  await ensureLiffInit();
  const liff = window.liff!;
  if (!liff.isLoggedIn()) {
    liff.login({ redirectUri: window.location.href });
    throw new Error("LOGIN_REQUIRED");
  }
}

export async function getProfile(): Promise<LiffProfile | null> {
  const liff = window.liff;
  if (!liff) return null;
  try {
    return await liff.getProfile();
  } catch {
    return null;
  }
}

export function logoutLiff(): void {
  try {
    // Task 4 replaces this with clearBootstrapCache().
    window.sessionStorage.removeItem(BOOTSTRAP_CACHE_KEY);
  } catch {
    // Storage can be unavailable (private mode); logout must still run.
  }
  try {
    window.liff?.logout();
  } finally {
    window.location.href = "index.html";
  }
}
