import type { DebtCreatePayload, Summary } from "../lib/types";

export type DebtsTab = "all" | "owed_to_me" | "i_owe" | "pending" | "settled";

export const DEBT_TABS: readonly { key: DebtsTab; label: string }[] = [
  { key: "all", label: "ทั้งหมด" },
  { key: "owed_to_me", label: "เขาติดเรา" },
  { key: "i_owe", label: "เราติดเขา" },
  { key: "pending", label: "รอยืนยัน" },
  { key: "settled", label: "ปิดแล้ว" },
];

export { validateAmount } from "./txLogic";

export function initialDebtTab(search: string): DebtsTab {
  const requested = new URLSearchParams(search).get("tab");
  return DEBT_TABS.some((tab) => tab.key === requested) ? (requested as DebtsTab) : "all";
}

export function tabCount(summary: Partial<Summary>, key: DebtsTab): number {
  if (key === "pending") return Number(summary.pending_confirmations ?? 0);
  if (key === "all") return Number(summary.open_debts ?? 0);
  return 0;
}

export function emptyCopy(tab: DebtsTab): { icon: string; title: string; sub: string } {
  const copy: Record<DebtsTab, { icon: string; title: string; sub: string }> = {
    all: { icon: "🤝", title: "ยังไม่มีรายการหนี้", sub: "สร้างรายการแรกเพื่อเริ่มติดตาม" },
    owed_to_me: { icon: "🫱", title: "ยังไม่มีใครติดเรา", sub: "เมื่อมีคนยืมเงิน เราจะแสดงที่นี่" },
    i_owe: { icon: "💳", title: "เราไม่ติดใครอยู่", sub: "ดีมาก! ไม่มีหนี้ค้างในฝั่งนี้" },
    pending: {
      icon: "✅",
      title: "ไม่มีรายการรอยืนยัน",
      sub: "เมื่อมีคำขอชำระหรือคำขอลบ จะแสดงที่นี่",
    },
    settled: {
      icon: "🎉",
      title: "ยังไม่มีรายการที่ปิดแล้ว",
      sub: "รายการที่ชำระครบจะย้ายมาอยู่ที่นี่",
    },
  };
  return copy[tab] ?? copy.all;
}

export function buildDebtCreatePayload(input: {
  otherMemberId: string;
  direction: "owed_to_me" | "i_owe";
  amount: string;
  title: string;
  note: string;
  dueDate: string;
}): DebtCreatePayload {
  return {
    otherMemberId: input.otherMemberId,
    direction: input.direction,
    amount: Number(input.amount),
    title: input.title.trim() || null,
    note: input.note.trim() || null,
    dueDate: input.dueDate || null,
  };
}
