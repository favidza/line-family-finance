import { describe, expect, it } from "vitest";
import type { AdminExportData } from "../lib/types";
import { makeBoot, makeMember } from "../test/fixtures";
import {
  activeMemberCount,
  buildBackupPayload,
  exportColumns,
  exportFilename,
} from "./adminLogic";
import type { ExportColumn, ExportKind } from "./adminLogic";

function entries(columns: ExportColumn[]): Array<[string, string]> {
  return columns.map((column) => [column.key, column.label]);
}

function mapper(columns: ExportColumn[], key: string): (row: Record<string, unknown>) => unknown {
  const column = columns.find((candidate) => candidate.key === key);
  if (!column?.map) throw new Error(`missing map for ${key}`);
  return column.map;
}

const lookup = {
  memberNames: new Map([
    ["m1", "นัท"],
    ["m2", "สมชาย"],
  ]),
  categoryNames: new Map([["cat-1", "อาหาร"]]),
};

const data: AdminExportData = {
  debts: [],
  entries: [],
  transactions: [],
  members: [{ id: "m1", display_name: "นัท" }],
};

describe("exportColumns", () => {
  it("returns the exact legacy debt columns", () => {
    expect(entries(exportColumns("debts")).map(([key]) => key)).toEqual([
      "id",
      "title",
      "status",
      "creditor_id",
      "debtor_id",
      "balance",
      "total_charges",
      "total_paid",
      "due_date",
      "created_at",
    ]);
    expect(entries(exportColumns("debts")).map(([, label]) => label)).toEqual([
      "id",
      "title",
      "status",
      "creditor",
      "debtor",
      "balance",
      "total_charges",
      "total_paid",
      "due_date",
      "created_at",
    ]);
  });

  it("returns the exact legacy entry columns", () => {
    expect(entries(exportColumns("entries")).map(([key]) => key)).toEqual([
      "id",
      "debt_id",
      "kind",
      "amount",
      "status",
      "requested_by",
      "responded_by",
      "note",
      "reject_reason",
      "created_at",
      "responded_at",
    ]);
    expect(entries(exportColumns("entries")).map(([, label]) => label)).toEqual([
      "id",
      "debt_id",
      "kind",
      "amount",
      "status",
      "requested_by",
      "responded_by",
      "note",
      "reject_reason",
      "created_at",
      "responded_at",
    ]);
  });

  it("returns the exact legacy transaction columns", () => {
    expect(entries(exportColumns("transactions")).map(([key]) => key)).toEqual([
      "id",
      "member_id",
      "type",
      "amount",
      "category_id",
      "account",
      "note",
      "tx_date",
      "created_at",
    ]);
    expect(entries(exportColumns("transactions")).map(([, label]) => label)).toEqual([
      "id",
      "member",
      "type",
      "amount",
      "category",
      "account",
      "note",
      "tx_date",
      "created_at",
    ]);
  });

  it("returns the exact legacy member columns", () => {
    expect(entries(exportColumns("members")).map(([key]) => key)).toEqual([
      "id",
      "display_name",
      "role",
      "status",
      "created_at",
      "last_seen_at",
    ]);
  });

  it("maps member ids to display names and falls back to the raw id", () => {
    const columns = exportColumns("debts", lookup);
    const creditor = mapper(columns, "creditor_id");
    const debtor = mapper(columns, "debtor_id");
    expect(creditor({ creditor_id: "m1" })).toBe("นัท");
    expect(debtor({ debtor_id: "m2" })).toBe("สมชาย");
    expect(creditor({ creditor_id: "unknown" })).toBe("unknown");
    expect(debtor({})).toBe("");
  });

  it("maps entry requesters/responders and leaves missing responders empty", () => {
    const columns = exportColumns("entries", lookup);
    expect(mapper(columns, "requested_by")({ requested_by: "m1" })).toBe("นัท");
    expect(mapper(columns, "responded_by")({ responded_by: "m2" })).toBe("สมชาย");
    expect(mapper(columns, "responded_by")({ responded_by: null })).toBe("");
  });

  it("maps transaction members and categories, empty for unknown categories", () => {
    const columns = exportColumns("transactions", lookup);
    expect(mapper(columns, "member_id")({ member_id: "m2" })).toBe("สมชาย");
    expect(mapper(columns, "category_id")({ category_id: "cat-1" })).toBe("อาหาร");
    expect(mapper(columns, "category_id")({ category_id: "cat-unknown" })).toBe("");
    expect(mapper(columns, "category_id")({ category_id: null })).toBe("");
  });

  it("falls back to raw ids when no lookups are supplied", () => {
    const columns = exportColumns("debts");
    expect(mapper(columns, "creditor_id")({ creditor_id: "m1" })).toBe("m1");
    const transactions = exportColumns("transactions");
    expect(mapper(transactions, "category_id")({ category_id: "cat-1" })).toBe("");
  });
});

describe("exportFilename", () => {
  it("uses the legacy Thai prefix and date suffix for every kind", () => {
    const cases: Array<[ExportKind, string]> = [
      ["debts", "หนี้สิน-2026-12-16.csv"],
      ["entries", "รายการเดินบัญชี-2026-12-16.csv"],
      ["transactions", "รายรับรายจ่าย-2026-12-16.csv"],
      ["members", "สมาชิก-2026-12-16.csv"],
    ];
    for (const [kind, filename] of cases) {
      expect(exportFilename(kind, "2026-12-16")).toBe(filename);
    }
  });
});

describe("buildBackupPayload", () => {
  it("builds generated_at, family, members, categories, then spreads export data", () => {
    const member = makeMember({ id: "m1", display_name: "นัท" });
    const boot = makeBoot({
      member: { id: "m1", display_name: "นัท" },
      family: { id: "family-1", name: "บ้านสุขใจ", invite_code: "FAM-1234" },
      members: [member],
      categories: [
        {
          id: "cat-1",
          family_id: "family-1",
          name: "อาหาร",
          type: "expense",
          icon: null,
          sort_order: 1,
        },
      ],
    });

    const payload = buildBackupPayload(boot, data);

    expect(Object.keys(payload)).toEqual([
      "generated_at",
      "family",
      "members",
      "categories",
      "debts",
      "entries",
      "transactions",
    ]);
    expect(payload.generated_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(payload.family).toEqual(boot.family);
    expect(payload.categories).toEqual(boot.categories);
    expect(payload.members).toEqual(data.members);
    expect(payload.debts).toEqual(data.debts);
    expect(payload.entries).toEqual(data.entries);
    expect(payload.transactions).toEqual(data.transactions);
  });
});

describe("activeMemberCount", () => {
  it("counts only active members", () => {
    expect(
      activeMemberCount([
        makeMember({ id: "m1", status: "active" }),
        makeMember({ id: "m2", status: "active" }),
        makeMember({ id: "m3", status: "suspended" }),
      ])
    ).toBe(2);
    expect(activeMemberCount([])).toBe(0);
  });
});
