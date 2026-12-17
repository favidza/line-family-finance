import type { Member } from "./types.ts";

export type Parsed =
  | { kind: "command"; command: "summary" | "debts" | "help" | "txs" }
  | { kind: "tx"; txType: "income" | "expense"; amount: number; note: string; keyword: string }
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

function splitNameNote(extra: string): { name: string; note: string } {
  const parts = extra.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { name: "", note: "" };
  return { name: parts[0], note: parts.slice(1).join(" ") };
}

export function parseText(input: string): Parsed | null {
  const text = String(input ?? "").trim().replace(/\s+/g, " ");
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

  // จ่าย 120 ค่ารถ
  m = text.match(new RegExp(`^(จ่าย|ใช้|ซื้อ|กิน|เติม)\\s*${AMOUNT}\\s*(.*)$`));
  if (m) {
    const amount = toAmount(m[2]);
    if (!amount) return null;
    const note = (m[3] ?? "").trim();
    return { kind: "tx", txType: "expense", amount, note, keyword: note };
  }

  // รับ 5000 เงินเดือน / ขาย 300
  m = text.match(new RegExp(`^(รับ|ได้|ขาย)\\s*${AMOUNT}\\s*(.*)$`));
  if (m) {
    const amount = toAmount(m[2]);
    if (!amount) return null;
    const note = (m[3] ?? "").trim();
    return { kind: "tx", txType: "income", amount, note, keyword: note };
  }

  // +5000 เงินเดือน / -50 กาแฟ
  m = text.match(new RegExp(`^([+-])\\s*${AMOUNT}\\s*(.*)$`));
  if (m) {
    const amount = toAmount(m[2]);
    if (!amount) return null;
    const note = (m[3] ?? "").trim();
    return {
      kind: "tx",
      txType: m[1] === "+" ? "income" : "expense",
      amount,
      note,
      keyword: note,
    };
  }

  // 50 กาแฟ
  m = text.match(new RegExp(`^${AMOUNT}\\s+(.+)$`));
  if (m) {
    const amount = toAmount(m[1]);
    if (!amount) return null;
    const note = (m[2] ?? "").trim();
    return { kind: "tx", txType: "expense", amount, note, keyword: note };
  }

  return null;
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
