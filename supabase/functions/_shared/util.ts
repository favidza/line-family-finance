// Shared helpers for all Edge Functions.

export const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-mirror-secret, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });
}

export function ok<T>(data: T): Response {
  return jsonResponse({ ok: true, data });
}

export function fail(code: string, message: string, status = 400, extra: Record<string, unknown> = {}): Response {
  return jsonResponse({ ok: false, code, message, ...extra }, status);
}

export function handleOptions(req: Request): Response | null {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  return null;
}

// ------------------------------------------------------------
// money / dates (Asia/Bangkok)
// ------------------------------------------------------------
const THAI_MONTHS = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
];

export function money(value: number | string | null | undefined): string {
  const n = Number(value ?? 0);
  return "฿" + n.toLocaleString("th-TH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function signedMoney(value: number | string | null | undefined): string {
  const n = Number(value ?? 0);
  const sign = n > 0 ? "+" : n < 0 ? "−" : "";
  return sign + money(Math.abs(n));
}

export function bkkParts(value?: string | Date | null): Record<string, string> {
  const d = value ? new Date(value) : new Date();
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const out: Record<string, string> = {};
  for (const p of fmt.formatToParts(d)) out[p.type] = p.value;
  return out;
}

export function formatThaiDate(value?: string | Date | null, withTime = false): string {
  if (!value) return "ไม่ระบุ";
  const p = bkkParts(value);
  const year = Number(p.year) + 543;
  let s = `${Number(p.day)} ${THAI_MONTHS[Number(p.month) - 1]} ${year}`;
  if (withTime) s += ` · ${p.hour}:${p.minute}`;
  return s;
}

export function bangkokToday(): string {
  const p = bkkParts();
  return `${p.year}-${p.month}-${p.day}`;
}

export function isoNow(): string {
  return new Date().toISOString();
}

export function asNumber(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function parsePostback(data: string | undefined | null): Record<string, string> {
  if (!data) return {};
  return Object.fromEntries(new URLSearchParams(data).entries());
}

export function truncated(value: string, max: number): string {
  const s = String(value ?? "");
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

// Undo window for chat transactions saved directly (5 minutes).
export const UNDO_WINDOW_MS = 5 * 60 * 1000;

export function canUndo(createdAt: string, now = Date.now()): boolean {
  const created = new Date(createdAt).getTime();
  return Number.isFinite(created) && now - created < UNDO_WINDOW_MS;
}

export function log(scope: string, error: unknown): void {
  console.error(`[${scope}]`, error instanceof Error ? error.message : error);
}

export async function readJson<T>(req: Request): Promise<T> {
  const text = await req.text();
  if (!text) return {} as T;
  return JSON.parse(text) as T;
}
