export const THAI_MONTHS: readonly string[] = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
];

export function money(value: unknown): string {
  const n = Number(value ?? 0);
  return "฿" + n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function signedMoney(value: unknown): string {
  const n = Number(value ?? 0);
  const sign = n > 0 ? "+" : n < 0 ? "−" : "";
  return sign + money(Math.abs(n));
}

export function bkkParts(value?: string | Date): Record<string, string> {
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

export function dateThai(value?: string | null): string {
  if (!value) return "ไม่ระบุ";
  const s = String(value);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${Number(m[3])} ${THAI_MONTHS[Number(m[2]) - 1]} ${Number(m[1]) + 543}`;
  const p = bkkParts(s);
  return `${Number(p.day)} ${THAI_MONTHS[Number(p.month) - 1]} ${Number(p.year) + 543}`;
}

export function dateTimeThai(value?: string | null): string {
  if (!value) return "ไม่ระบุ";
  const p = bkkParts(value);
  return `${Number(p.day)} ${THAI_MONTHS[Number(p.month) - 1]} ${Number(p.year) + 543} · ${p.hour}:${p.minute}`;
}

export function dateTimeShort(value: string): string {
  const p = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(new Date(value));
  const o: Record<string, string> = {};
  for (const x of p) o[x.type] = x.value;
  return `${o.day} ${o.month} ${o.hour}:${o.minute}`;
}

export function todayISO(): string {
  const p = bkkParts();
  return `${p.year}-${p.month}-${p.day}`;
}

export function initials(name?: string | null): string {
  const s = String(name ?? "").trim();
  return s ? s.slice(0, 1).toUpperCase() : "?";
}

export function monthRange(month: string): { from?: string; to?: string } {
  if (!month) return {};
  const [y, m] = month.split("-").map(Number);
  const from = `${month}-01`;
  const last = new Date(y, m, 0).getDate();
  return { from, to: `${month}-${String(last).padStart(2, "0")}` };
}
