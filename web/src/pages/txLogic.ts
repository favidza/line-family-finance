import { monthRange, todayISO } from "../lib/format";
import type { Category, TxCreatePayload, TxListPayload, TxType } from "../lib/types";

export const PAGE_SIZE = 30;

export interface TxRoute {
  editId: string | null;
  mode: "form" | "list";
  initialType: TxType;
}

export function parseTxRoute(search: string): TxRoute {
  const params = new URLSearchParams(search);
  return {
    editId: params.get("id"),
    mode: params.get("view") === "list" ? "list" : "form",
    initialType: params.get("type") === "income" ? "income" : "expense",
  };
}

export function categoriesFor(categories: Category[], type: TxType): Category[] {
  return categories.filter((category) => category.type === type || category.type === "both");
}

export function validateAmount(raw: string): string | null {
  const amount = Number(raw);
  if (!Number.isFinite(amount) || amount <= 0) return "กรอกจำนวนเงินให้ถูกต้อง";
  if (amount > 1_000_000) return "จำนวนเงินเกิน 1,000,000 บาท";
  return null;
}

export function buildTxPayload(input: {
  type: TxType;
  amount: string;
  categoryId: string;
  account: string;
  note: string;
  date: string;
  clientRequestId: string;
}): TxCreatePayload {
  return {
    type: input.type,
    amount: Number(input.amount),
    categoryId: input.categoryId || null,
    account: input.account.trim() || null,
    note: input.note.trim() || null,
    date: input.date || todayISO(),
    clientRequestId: input.clientRequestId,
  };
}

export function buildListPayload(input: {
  filterType: "all" | TxType;
  month: string;
  offset: number;
}): Required<Pick<TxListPayload, "limit" | "offset" | "type">> & Pick<TxListPayload, "from" | "to"> {
  return {
    limit: PAGE_SIZE,
    offset: input.offset,
    type: input.filterType,
    ...monthRange(input.month),
  };
}
