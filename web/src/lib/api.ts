import { getAppConfig } from "./config";
import { replace } from "./navigation";
import type { ApiActions, Bootstrap } from "./types";

const TIMEOUT_MS = 20_000;
const LOGIN_REQUIRED = "LOGIN_REQUIRED";

export class ApiError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.code = code;
  }
}

export interface Envelope<T> {
  ok: boolean;
  data?: T;
  code?: string;
  message?: string;
  profile?: { name?: string; picture?: string };
}

function loginRequired(): ApiError {
  window.liff?.login({ redirectUri: window.location.href });
  return new ApiError(LOGIN_REQUIRED, LOGIN_REQUIRED);
}

function requireToken(): string {
  const token = window.liff?.getIDToken() ?? null;
  if (!token) throw loginRequired();
  return token;
}

export async function callRaw<T = unknown>(action: string, payload: unknown = {}): Promise<Envelope<T>> {
  const token = requireToken();
  const apiUrl = getAppConfig().API_URL ?? "";
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action, payload }),
      signal: controller.signal,
    });
  } catch {
    if (controller.signal.aborted) {
      throw new ApiError("TIMEOUT", "การเชื่อมต่อใช้เวลานานเกินไป");
    }
    throw new ApiError("NETWORK", "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ");
  } finally {
    window.clearTimeout(timer);
  }

  let envelope: Envelope<T>;
  try {
    envelope = (await response.json()) as Envelope<T>;
  } catch {
    throw new ApiError("INVALID_RESPONSE", "เซิร์ฟเวอร์ตอบกลับผิดรูปแบบ");
  }

  if (response.status === 401 && envelope?.code === "INVALID_TOKEN") {
    throw loginRequired();
  }

  return envelope;
}

export async function call<A extends keyof ApiActions>(
  action: A,
  payload?: ApiActions[A]["payload"]
): Promise<ApiActions[A]["result"]> {
  const envelope = await callRaw<ApiActions[A]["result"]>(action, payload ?? {});
  if (!envelope?.ok) {
    throw new ApiError(envelope?.code ?? "UNKNOWN", envelope?.message ?? "ทำรายการไม่สำเร็จ");
  }
  return envelope.data as ApiActions[A]["result"];
}

export async function fetchBootstrap(): Promise<Bootstrap | null> {
  const envelope = await callRaw<Bootstrap>("bootstrap");
  if (!envelope?.ok) {
    if (envelope?.code === "NOT_REGISTERED") {
      replace("onboarding.html");
      return null;
    }
    throw new ApiError(envelope?.code ?? "UNKNOWN", envelope?.message ?? "โหลดข้อมูลไม่สำเร็จ");
  }
  if (envelope.data === undefined || envelope.data === null) {
    throw new ApiError("INVALID_RESPONSE", "โหลดข้อมูลไม่สำเร็จ");
  }
  return envelope.data;
}
