import { env } from "./env.ts";
import type { LineProfile } from "./types.ts";

const encoder = new TextEncoder();
const LINE_API = "https://api.line.me/v2/bot/message";
const profileCache = new Map<string, { profile: LineProfile; expires: number }>();

/** Constant-time string comparison (length differences still short-circuit). */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Verify x-line-signature over the raw request body. */
export async function verifySignature(rawBody: string, signature: string | null): Promise<boolean> {
  if (!signature) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(env.lineChannelSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(rawBody));
  const expected = btoa(String.fromCharCode(...new Uint8Array(mac)));
  return safeEqual(expected, signature);
}

/** Reply to an event. Returns true on 2xx, false otherwise (body still logged). */
export async function replyMessage(replyToken: string, messages: unknown[]): Promise<boolean> {
  if (!messages.length) return false;
  const res = await fetch(`${LINE_API}/reply`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.lineAccessToken}`,
    },
    body: JSON.stringify({ replyToken, messages: messages.slice(0, 5) }),
  });
  if (!res.ok) {
    console.error("[line] reply failed", res.status, await res.text());
    return false;
  }
  return true;
}

export async function pushMessage(to: string, messages: unknown[]): Promise<boolean> {
  if (!to || !messages.length) return false;
  const res = await fetch(`${LINE_API}/push`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.lineAccessToken}`,
    },
    body: JSON.stringify({ to, messages: messages.slice(0, 5) }),
  });
  if (!res.ok) {
    console.error("[line] push failed", res.status, await res.text());
    return false;
  }
  return true;
}

/**
 * Verify a LIFF ID token with LINE and return the profile.
 * Cached for 5 minutes per token to protect the LINE API quota.
 */
export async function verifyIdToken(idToken: string): Promise<LineProfile | null> {
  if (!idToken) return null;

  const cached = profileCache.get(idToken);
  if (cached && cached.expires > Date.now()) return cached.profile;

  const body = new URLSearchParams();
  body.set("id_token", idToken);
  body.set("client_id", env.liffChannelId);

  const res = await fetch("https://api.line.me/oauth2/v2.1/verify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  if (!res.ok) {
    console.error("[line] id token verify failed", res.status);
    return null;
  }

  const data = await res.json() as {
    sub?: string;
    name?: string;
    picture?: string;
    email?: string;
  };
  if (!data.sub) return null;

  const profile: LineProfile = {
    userId: data.sub,
    displayName: data.name ?? "LINE User",
    pictureUrl: data.picture ?? null,
    email: data.email ?? null,
  };

  profileCache.set(idToken, { profile, expires: Date.now() + 5 * 60 * 1000 });
  if (profileCache.size > 300) {
    const now = Date.now();
    for (const [key, value] of profileCache) {
      if (value.expires < now) profileCache.delete(key);
    }
  }
  return profile;
}

export function textMessage(text: string): unknown {
  return { type: "text", text: text.slice(0, 4900) };
}
