import type { ReactNode } from "react";
import { dateTimeThai, money } from "../lib/format";
import type { Bootstrap, Debt, DebtDetail, DebtEntry, DebtRequest, Member } from "../lib/types";

export interface DebtContext {
  boot: Bootstrap;
  detail: DebtDetail;
  debt: Debt;
  me: Member;
  receivable: boolean;
  other: { id: string; name: string; picture_url?: string | null };
  isParty: boolean;
  entries: DebtEntry[];
  requests: DebtRequest[];
  pendingSettle: DebtEntry | null;
  pendingDelete: DebtRequest | null;
  pendingDispute: DebtRequest | null;
}

export function debtContext(boot: Bootstrap, detail: DebtDetail): DebtContext {
  const debt = detail.debt;
  const me = boot.member;
  const receivable = debt.creditor_id === me.id;
  const other = receivable ? detail.debtor : detail.creditor;
  const isParty = me.id === debt.creditor_id || me.id === debt.debtor_id;
  const entries = detail.entries || [];
  const requests = detail.requests || [];
  const pendingSettle =
    entries.find((entry) => entry.kind === "settlement" && entry.status === "pending") || null;
  const pendingDelete =
    requests.find((request) => request.kind === "delete" && request.status === "pending") || null;
  const pendingDispute =
    requests.find((request) => request.kind === "dispute" && request.status === "pending") || null;
  return {
    boot,
    detail,
    debt,
    me,
    receivable,
    other,
    isParty,
    entries,
    requests,
    pendingSettle,
    pendingDelete,
    pendingDispute,
  };
}

export type DebtActionKey =
  | "settle"
  | "charge"
  | "delete"
  | "dispute"
  | "settle-approve"
  | "settle-reject"
  | "settle-cancel"
  | "delete-approve"
  | "delete-reject"
  | "resolve-keep"
  | "resolve-cancel";

export interface DebtActionModel {
  notice: ReactNode | null;
  buttons: DebtActionKey[];
}

export function debtActions(ctx: DebtContext): DebtActionModel {
  const { debt, me, isParty, pendingSettle, pendingDelete, pendingDispute } = ctx;

  if (!isParty) {
    return {
      notice: "👀 คุณไม่ได้เป็นคู่กรณีของรายการนี้ จึงดูได้อย่างเดียว",
      buttons: [],
    };
  }
  if (debt.status === "cancelled") {
    return {
      notice: "รายการนี้ถูกยกเลิกแล้ว ไม่มีผลกับยอดรวม",
      buttons: [],
    };
  }

  if (pendingDispute) {
    if (me.role === "admin") {
      return {
        notice: "ในฐานะหัวหน้าครอบครัว คุณต้องตัดสินข้อโต้แย้งนี้",
        buttons: ["resolve-keep", "resolve-cancel"],
      };
    }
    return { notice: null, buttons: [] };
  }

  if (debt.status === "pending_delete") {
    if (pendingDelete && pendingDelete.requested_by !== me.id) {
      return { notice: null, buttons: ["delete-reject", "delete-approve"] };
    }
    return { notice: null, buttons: [] };
  }

  if (pendingSettle) {
    if (pendingSettle.requested_by === me.id) {
      return { notice: null, buttons: ["settle-cancel"] };
    }
    return { notice: null, buttons: ["settle-reject", "settle-approve"] };
  }

  const buttons: DebtActionKey[] = [];
  if (debt.status === "active" && Number(debt.balance) > 0) {
    buttons.push("settle", "charge", "dispute");
  }

  let notice: ReactNode = null;
  if (debt.status === "settled") {
    notice = "🎉 รายการนี้ชำระครบแล้ว ยอดคงเหลือเป็นศูนย์";
  }

  buttons.push("delete");
  return { notice, buttons };
}

export function heroStyle(debt: Debt, receivable: boolean): string {
  if (debt.status === "cancelled") return "linear-gradient(135deg,#9ca3af,#4b5563)";
  if (debt.status === "settled") return "linear-gradient(135deg,#34d399,#047857)";
  if (debt.status === "disputed" || debt.status === "pending_delete") {
    return "linear-gradient(135deg,#f87171,#b91c1c)";
  }
  return receivable
    ? "linear-gradient(135deg,#3b82f6 0%,#2563eb 48%,#1e40af 100%)"
    : "linear-gradient(135deg,#fb923c 0%,#ea580c 48%,#9a3412 100%)";
}

export interface TimelineRow {
  at: string;
  kind: string;
  title: string;
  meta: string;
  amount?: string;
  extra?: string;
}

export function timelineRows(detail: DebtDetail, members: Member[]): TimelineRow[] {
  const names = new Map((members || []).map((member) => [member.id, member.display_name]));
  const rows: TimelineRow[] = [];

  for (const entry of detail.entries || []) {
    let title = "";
    let kind = "muted";
    let amount: string | undefined;
    let meta = `${entry.requested_by_name || names.get(entry.requested_by) || "ไม่ทราบ"} · ${dateTimeThai(entry.created_at)}`;
    let rejection: string | undefined;

    if (entry.kind === "charge") {
      title = "เพิ่มยอดหนี้";
      kind = "expense";
      amount = `+${money(entry.amount)}`;
    } else if (entry.kind === "settlement") {
      if (entry.status === "pending") {
        title = "แจ้งชำระ · รอยืนยัน";
        kind = "pending";
        amount = `−${money(entry.amount)}`;
      } else if (entry.status === "confirmed") {
        title = "ชำระแล้ว · ยืนยันโดยอีกฝ่าย";
        kind = "income";
        amount = `−${money(entry.amount)}`;
      } else if (entry.status === "rejected") {
        title = "คำขอชำระถูกปฏิเสธ";
        kind = "rejected";
        amount = `−${money(entry.amount)}`;
        if (entry.reject_reason) rejection = `เหตุผล: ${entry.reject_reason}`;
      } else {
        title = "คำขอชำระถูกยกเลิก";
        kind = "muted";
        amount = `−${money(entry.amount)}`;
      }
      if (entry.responded_by_name) {
        meta += ` · ยืนยันโดย ${entry.responded_by_name}`;
      }
    }

    const extraLines: string[] = [];
    if (entry.note) extraLines.push(`หมายเหตุ: ${entry.note}`);
    if (rejection) extraLines.push(rejection);

    const row: TimelineRow = {
      at: entry.created_at,
      kind,
      title,
      meta,
    };
    if (amount !== undefined) row.amount = amount;
    if (extraLines.length) row.extra = extraLines.join("\n");
    rows.push(row);
  }

  for (const request of detail.requests || []) {
    const isDelete = request.kind === "delete";
    let title = isDelete ? "คำขอลบรายการ" : "ข้อโต้แย้ง";
    if (request.status === "approved") {
      title += isDelete ? " · อนุมัติแล้ว" : " · ตรวจสอบแล้ว";
    }
    if (request.status === "rejected") title += " · ไม่อนุมัติ";
    if (request.status === "pending") title += " · รอดำเนินการ";

    const kind =
      request.status === "approved"
        ? isDelete
          ? "muted"
          : "income"
        : request.status === "rejected"
          ? "rejected"
          : "pending";
    const meta = `${request.requested_by_name || "ไม่ทราบ"} · ${dateTimeThai(request.created_at)}`;
    const extraLines: string[] = [];
    if (request.reason) extraLines.push(`เหตุผล: ${request.reason}`);
    if (request.response_note) extraLines.push(`ผล: ${request.response_note}`);

    const row: TimelineRow = {
      at: request.created_at,
      kind,
      title,
      meta,
    };
    if (extraLines.length) row.extra = extraLines.join("\n");
    rows.push(row);
  }

  rows.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  return rows.slice(0, 40);
}
