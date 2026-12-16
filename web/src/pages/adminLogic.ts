import type { AdminExportData, Bootstrap, Member } from "../lib/types";

export type ExportKind = "debts" | "entries" | "transactions" | "members";

export interface ExportColumn {
  key: string;
  label: string;
  map?: (row: Record<string, unknown>) => unknown;
}

export interface ExportLookups {
  memberNames?: ReadonlyMap<string, string>;
  categoryNames?: ReadonlyMap<string, string>;
}

const FILE_PREFIX: Record<ExportKind, string> = {
  debts: "หนี้สิน",
  entries: "รายการเดินบัญชี",
  transactions: "รายรับรายจ่าย",
  members: "สมาชิก",
};

function rowText(row: Record<string, unknown>, key: string): string {
  const value = row[key];
  return value === null || value === undefined ? "" : String(value);
}

function memberColumn(
  lookups: ExportLookups,
  key: string
): (row: Record<string, unknown>) => unknown {
  return (row) => {
    const id = rowText(row, key);
    return lookups.memberNames?.get(id) ?? id;
  };
}

function categoryColumn(lookups: ExportLookups): (row: Record<string, unknown>) => unknown {
  return (row) => {
    const id = rowText(row, "category_id");
    return lookups.categoryNames?.get(id) ?? "";
  };
}

export function exportColumns(
  kind: ExportKind,
  lookups: ExportLookups = {}
): ExportColumn[] {
  if (kind === "debts") {
    return [
      { key: "id", label: "id" },
      { key: "title", label: "title" },
      { key: "status", label: "status" },
      { key: "creditor_id", label: "creditor", map: memberColumn(lookups, "creditor_id") },
      { key: "debtor_id", label: "debtor", map: memberColumn(lookups, "debtor_id") },
      { key: "balance", label: "balance" },
      { key: "total_charges", label: "total_charges" },
      { key: "total_paid", label: "total_paid" },
      { key: "due_date", label: "due_date" },
      { key: "created_at", label: "created_at" },
    ];
  }

  if (kind === "entries") {
    return [
      { key: "id", label: "id" },
      { key: "debt_id", label: "debt_id" },
      { key: "kind", label: "kind" },
      { key: "amount", label: "amount" },
      { key: "status", label: "status" },
      { key: "requested_by", label: "requested_by", map: memberColumn(lookups, "requested_by") },
      { key: "responded_by", label: "responded_by", map: memberColumn(lookups, "responded_by") },
      { key: "note", label: "note" },
      { key: "reject_reason", label: "reject_reason" },
      { key: "created_at", label: "created_at" },
      { key: "responded_at", label: "responded_at" },
    ];
  }

  if (kind === "transactions") {
    return [
      { key: "id", label: "id" },
      { key: "member_id", label: "member", map: memberColumn(lookups, "member_id") },
      { key: "type", label: "type" },
      { key: "amount", label: "amount" },
      { key: "category_id", label: "category", map: categoryColumn(lookups) },
      { key: "account", label: "account" },
      { key: "note", label: "note" },
      { key: "tx_date", label: "tx_date" },
      { key: "created_at", label: "created_at" },
    ];
  }

  return [
    { key: "id", label: "id" },
    { key: "display_name", label: "display_name" },
    { key: "role", label: "role" },
    { key: "status", label: "status" },
    { key: "created_at", label: "created_at" },
    { key: "last_seen_at", label: "last_seen_at" },
  ];
}

export function exportFilename(kind: ExportKind, today: string): string {
  return `${FILE_PREFIX[kind]}-${today}.csv`;
}

export function buildBackupPayload(
  boot: Bootstrap,
  data: AdminExportData
): Record<string, unknown> {
  const header = {
    generated_at: new Date().toISOString(),
    family: boot.family,
    members: boot.members,
    categories: boot.categories,
  };
  // Legacy spreads admin.export last so its members list replaces the bootstrap copy.
  return { ...header, ...data };
}

export function activeMemberCount(members: Member[]): number {
  return members.filter((member) => member.status === "active").length;
}
