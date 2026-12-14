import type { Member } from "./types.ts";
import { bangkokToday } from "./util.ts";

export type Parsed =
  | { kind: "command"; command: "summary" | "debts" | "help" | "txs" }
  | {
    kind: "tx";
    txType: "income" | "expense";
    amount: number;
    note: string;
    keyword: string;
    account: string | null;
    date: string;
  }
  | {
    kind: "debt_new";
    direction: "owed_to_me" | "i_owe";
    amount: number;
    otherName: string;
    note: string;
  }
  | { kind: "settle"; role: "receive" | "pay"; amount: number; otherName: string };

const AMOUNT = "([0-9][0-9,]*(?:\\.[0-9]{1,2})?)";

function toAmount(raw: string): number {
  const n = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(n) || n <= 0 || n > 1_000_000) return 0;
  return Math.round(n * 100) / 100;
}

const THAI_DIGITS = "๐๑๒๓๔๕๖๗๘๙";
const DATE_WORDS = /เมื่อวานซืน|เมื่อวาน|วันนี้/;
const INCOME_WORDS = /รับ|ได้|ขาย|เงินเดือน|โบนัส|รายรับ/;
const AMOUNT_TOKEN = /(\d[\d,]*(?:\.\d{1,2})?)/;

function normalizeThaiDigits(value: string): string {
  return value.replace(/[๐-๙]/g, (digit) => String(THAI_DIGITS.indexOf(digit)));
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function utcDate(year: number, month: number, day: number): Date | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

function isoDate(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

function parseBaseDate(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  return utcDate(Number(m[1]), Number(m[2]), Number(m[3]));
}

function shiftDate(base: Date, days: number): string {
  const date = new Date(base.getTime());
  date.setUTCDate(date.getUTCDate() + days);
  return isoDate(date);
}

function extractDate(text: string, today: string): { text: string; date: string } | null {
  const base = parseBaseDate(today) ?? parseBaseDate(bangkokToday());
  if (!base) return null;

  let date = isoDate(base);
  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(text);
  const slash = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(text);
  const word = DATE_WORDS.exec(text);

  if (iso) {
    const parsed = utcDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    if (!parsed) return null;
    date = isoDate(parsed);
  } else if (slash) {
    const parsed = utcDate(Number(slash[3]), Number(slash[2]), Number(slash[1]));
    if (!parsed) return null;
    date = isoDate(parsed);
  } else if (word) {
    const offset = word[0] === "เมื่อวานซืน" ? -2 : word[0] === "เมื่อวาน" ? -1 : 0;
    date = shiftDate(base, offset);
  }

  const cleaned = text
    .replace(/\d{4}-\d{2}-\d{2}/g, " ")
    .replace(/\d{1,2}\/\d{1,2}\/\d{4}/g, " ")
    .replace(/เมื่อวานซืน|เมื่อวาน|วันนี้/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return { text: cleaned, date };
}

function parseTransaction(text: string, today: string): Parsed | null {
  const dated = extractDate(normalizeThaiDigits(text), today);
  if (!dated) return null;

  let rest = dated.text;

  const signed = /^([+-])\s*/.exec(rest);
  const sign = signed?.[1] ?? "";
  if (signed) rest = rest.slice(signed[0].length);

  const income = sign === "+" || INCOME_WORDS.test(rest);

  const found = AMOUNT_TOKEN.exec(rest);
  if (!found) return null;

  const amount = toAmount(found[1]);
  if (!amount) return null;

  rest = rest
    .replace(found[0], " ")
    .replace(/บาท|฿/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  let account: string | null = null;
  if (/บัตร/.test(rest)) account = "บัตรเครดิต";
  else if (/พร้อมเพย์|โอน/.test(rest)) account = "พร้อมเพย์";
  else if (/สด/.test(rest)) account = "เงินสด";
  if (account) rest = rest.replace(/บัตรเครดิต|บัตร|พร้อมเพย์|โอน|เงินสด|สด/g, " ");

  const note = rest
    .replace(/^(?:จ่าย|ใช้|ซื้อ|กิน|เติม|รับ|ได้|ขาย)\s*/, "")
    .replace(/\s+/g, " ")
    .trim();

  return {
    kind: "tx",
    txType: income ? "income" : "expense",
    amount,
    note,
    keyword: note,
    account,
    date: dated.date,
  };
}

function splitNameNote(extra: string): { name: string; note: string } {
  const parts = extra.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { name: "", note: "" };
  return { name: parts[0], note: parts.slice(1).join(" ") };
}

export function parseText(input: string, today?: string): Parsed | null {
  const text = normalizeThaiDigits(String(input ?? "").trim().replace(/\s+/g, " "));
  if (!text) return null;

  const lower = text.toLowerCase();
  if (["สรุป", "summary", "ยอด", "สรุปยอด"].includes(lower)) {
    return { kind: "command", command: "summary" };
  }
  if (["หนี้", "รายการหนี้", "debts", "ใครติด"].includes(lower)) {
    return { kind: "command", command: "debts" };
  }
  if (["รายการ", "รายการล่าสุด", "tx", "txs"].includes(lower)) {
    return { kind: "command", command: "txs" };
  }
  if (["ช่วย", "help", "?", "วิธีใช้", "คำสั่ง"].includes(lower)) {
    return { kind: "command", command: "help" };
  }

  // ให้ยืม 500 นัท   -> เขาติดเรา
  let m = text.match(new RegExp(`^ให้ยืม\\s*${AMOUNT}\\s*(.*)$`));
  if (m) {
    const amount = toAmount(m[1]);
    const { name, note } = splitNameNote(m[2] ?? "");
    if (!amount || !name) return null;
    return { kind: "debt_new", direction: "owed_to_me", amount, otherName: name, note };
  }

  // ยืม 1000 นัท   -> เราติดเขา
  m = text.match(new RegExp(`^ยืม\\s*${AMOUNT}\\s*(.*)$`));
  if (m) {
    const amount = toAmount(m[1]);
    const { name, note } = splitNameNote(m[2] ?? "");
    if (!amount || !name) return null;
    return { kind: "debt_new", direction: "i_owe", amount, otherName: name, note };
  }

  // คืนนัท 500   -> เราจ่ายคืน
  m = text.match(new RegExp(`^คืน\\s*(\\S+)\\s*${AMOUNT}\\s*$`));
  if (m) {
    const amount = toAmount(m[2]);
    if (!amount) return null;
    return { kind: "settle", role: "pay", amount, otherName: m[1] };
  }

  // นัทคืน 500   -> เขาคืนเรา
  m = text.match(new RegExp(`^(.+?)\\s*คืน\\s*${AMOUNT}\\s*$`));
  if (m) {
    const amount = toAmount(m[2]);
    const name = m[1].replace(/^(รับ|ได้)\s*/, "").trim();
    if (!amount || !name) return null;
    return { kind: "settle", role: "receive", amount, otherName: name };
  }

  // 50 กาแฟ / กาแฟ 50 / 50กาแฟ / เมื่อวาน 50 กาแฟ ...
  return parseTransaction(text, today ?? bangkokToday());
}

export function findMemberByName(name: string, members: Member[]): Member | null {
  const q = String(name ?? "").trim().toLowerCase();
  if (!q) return null;

  const exact = members.find((m) => m.display_name.toLowerCase() === q);
  if (exact) return exact;

  const starts = members.find((m) => m.display_name.toLowerCase().startsWith(q));
  if (starts) return starts;

  const contains = members.find(
    (m) => m.display_name.toLowerCase().includes(q) || q.includes(m.display_name.toLowerCase()),
  );
  return contains ?? null;
}
