const cfg = window.APP_CONFIG || {};

function configured() {
  return cfg.LIFF_ID && !cfg.LIFF_ID.startsWith("REPLACE") &&
    cfg.API_URL && !cfg.API_URL.includes("REPLACE_PROJECT");
}

export function configReady() {
  return configured();
}

export function liffReady() {
  return typeof window.liff !== "undefined";
}

export async function initLiff() {
  if (!configured()) {
    throw new Error("ยังไม่ได้ตั้งค่า liff/js/config.js (LIFF_ID / API_URL)");
  }
  if (!liffReady()) {
    throw new Error("โหลด LIFF SDK ไม่สำเร็จ");
  }
  await liff.init({ liffId: cfg.LIFF_ID });
  if (!liff.isLoggedIn()) {
    liff.login({ redirectUri: location.href });
    throw new Error("LOGIN_REQUIRED");
  }
}

export async function getProfile() {
  try {
    return await liff.getProfile();
  } catch {
    return null;
  }
}

export async function callRaw(action, payload = {}) {
  const token = liff.getIDToken();
  if (!token) {
    liff.login({ redirectUri: location.href });
    throw new Error("LOGIN_REQUIRED");
  }

  const res = await fetch(cfg.API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ action, payload }),
  });

  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error("เซิร์ฟเวอร์ตอบกลับผิดรูปแบบ");
  }

  if (res.status === 401 && data?.code === "INVALID_TOKEN") {
    liff.login({ redirectUri: location.href });
    throw new Error("LOGIN_REQUIRED");
  }

  return data;
}

export async function call(action, payload = {}) {
  const data = await callRaw(action, payload);
  if (!data?.ok) {
    const err = new Error(data?.message || "ทำรายการไม่สำเร็จ");
    err.code = data?.code || "UNKNOWN";
    throw err;
  }
  return data.data;
}

export async function bootApp() {
  await initLiff();
  const data = await callRaw("bootstrap");
  if (!data?.ok) {
    if (data?.code === "NOT_REGISTERED") {
      location.replace("onboarding.html");
      return null;
    }
    throw new Error(data?.message || "โหลดข้อมูลไม่สำเร็จ");
  }
  return data.data;
}

export function logoutLiff() {
  try {
    liff.logout();
  } finally {
    location.href = "index.html";
  }
}

export function uuid() {
  if (crypto?.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
