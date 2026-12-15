import { describe, expect, it } from "vitest";
import { dateTimeThai } from "../lib/format";
import type { Bootstrap, DebtDetail, DebtEntry, DebtRequest, Member } from "../lib/types";
import { makeBoot, makeDebt, makeDebtDetail, makeMember } from "../test/fixtures";
import {
  debtActions,
  debtContext,
  heroStyle,
  timelineRows,
} from "./debtLogic";

const member1 = makeMember({ id: "member-1", display_name: "นัท", role: "admin" });
const member2 = makeMember({ id: "member-2", display_name: "สมชาย", role: "member" });
const member3 = makeMember({ id: "member-3", display_name: "มาลี", role: "member" });

function bootFor(me: Member): Bootstrap {
  return makeBoot({
    member: me,
    members: [member1, member2, member3],
  });
}

function detailWith(
  overrides: Partial<DebtDetail> = {},
  debtOverrides: Parameters<typeof makeDebt>[0] = {}
): DebtDetail {
  const debt = makeDebt({
    creditor_id: "member-1",
    debtor_id: "member-2",
    ...debtOverrides,
  });
  return makeDebtDetail({
    debt,
    creditor: { id: "member-1", name: "นัท", picture_url: null },
    debtor: { id: "member-2", name: "สมชาย", picture_url: null },
    entries: [],
    requests: [],
    ...overrides,
  });
}

function entry(overrides: Partial<DebtEntry>): DebtEntry {
  return {
    id: "entry-1",
    kind: "charge",
    amount: 100,
    status: "confirmed",
    requested_by: "member-1",
    requested_by_name: "นัท",
    responded_by: null,
    responded_by_name: null,
    note: null,
    reject_reason: null,
    created_at: "2026-12-01T05:00:00.000Z",
    ...overrides,
  };
}

function request(overrides: Partial<DebtRequest>): DebtRequest {
  return {
    id: "req-1",
    kind: "delete",
    status: "pending",
    requested_by: "member-1",
    requested_by_name: "นัท",
    reason: null,
    response_note: null,
    created_at: "2026-12-01T06:00:00.000Z",
    ...overrides,
  };
}

const pendingSettle = entry({
  id: "settle-1",
  kind: "settlement",
  status: "pending",
  amount: 120,
  requested_by: "member-2",
  requested_by_name: "สมชาย",
});

const pendingDelete = request({
  id: "delete-1",
  kind: "delete",
  status: "pending",
  requested_by: "member-1",
  requested_by_name: "นัท",
  reason: "บันทึกผิด",
});

const pendingDispute = request({
  id: "dispute-1",
  kind: "dispute",
  status: "pending",
  requested_by: "member-2",
  requested_by_name: "สมชาย",
  reason: "จำนวนไม่ถูก",
});

describe("debtContext", () => {
  it("identifies receivable direction and pending records from entries and requests", () => {
    const detail = detailWith({
      entries: [
        entry({ id: "charge-1", kind: "charge", status: "confirmed" }),
        entry({ id: "settle-done", kind: "settlement", status: "confirmed" }),
        pendingSettle,
      ],
      requests: [
        request({ id: "delete-old", kind: "delete", status: "approved" }),
        request({ id: "dispute-old", kind: "dispute", status: "rejected" }),
        pendingDelete,
        pendingDispute,
      ],
    });
    const ctx = debtContext(bootFor(member1), detail);

    expect(ctx.receivable).toBe(true);
    expect(ctx.other).toEqual(detail.debtor);
    expect(ctx.isParty).toBe(true);
    expect(ctx.me.id).toBe("member-1");
    expect(ctx.debt).toBe(detail.debt);
    expect(ctx.entries).toBe(detail.entries);
    expect(ctx.requests).toBe(detail.requests);
    expect(ctx.pendingSettle).toBe(pendingSettle);
    expect(ctx.pendingDelete).toBe(pendingDelete);
    expect(ctx.pendingDispute).toBe(pendingDispute);
  });

  it("identifies payable direction for the debtor and treats missing arrays as empty", () => {
    const detail = detailWith({
      entries: undefined as unknown as DebtEntry[],
      requests: undefined as unknown as DebtRequest[],
    });
    const ctx = debtContext(bootFor(member2), detail);

    expect(ctx.receivable).toBe(false);
    expect(ctx.other).toEqual(detail.creditor);
    expect(ctx.isParty).toBe(true);
    expect(ctx.entries).toEqual([]);
    expect(ctx.requests).toEqual([]);
    expect(ctx.pendingSettle).toBeNull();
    expect(ctx.pendingDelete).toBeNull();
    expect(ctx.pendingDispute).toBeNull();
  });

  it("marks a third-party admin as not a party", () => {
    const detail = detailWith();
    const ctx = debtContext(bootFor(member3), detail);

    expect(ctx.isParty).toBe(false);
    expect(ctx.receivable).toBe(false);
    expect(ctx.other).toEqual(detail.creditor);
  });
});

describe("debtActions", () => {
  it("returns the not-party info notice with no actions", () => {
    const ctx = debtContext(bootFor(member3), detailWith());
    expect(debtActions(ctx)).toEqual({
      notice: "👀 คุณไม่ได้เป็นคู่กรณีของรายการนี้ จึงดูได้อย่างเดียว",
      buttons: [],
    });
  });

  it("returns the cancelled notice with no actions", () => {
    const ctx = debtContext(bootFor(member1), detailWith({}, { status: "cancelled" }));
    expect(debtActions(ctx)).toEqual({
      notice: "รายการนี้ถูกยกเลิกแล้ว ไม่มีผลกับยอดรวม",
      buttons: [],
    });
  });

  it("gives admins the dispute resolution notice and buttons on a pending dispute", () => {
    const detail = detailWith(
      { requests: [pendingDispute] },
      { status: "disputed" }
    );
    const ctx = debtContext(bootFor(member1), detail);
    expect(debtActions(ctx)).toEqual({
      notice: "ในฐานะหัวหน้าครอบครัว คุณต้องตัดสินข้อโต้แย้งนี้",
      buttons: ["resolve-keep", "resolve-cancel"],
    });
  });

  it("gives non-admin parties no buttons on a pending dispute", () => {
    const detail = detailWith(
      { requests: [pendingDispute] },
      { status: "disputed" }
    );
    const ctx = debtContext(bootFor(member2), detail);
    expect(debtActions(ctx)).toEqual({ notice: null, buttons: [] });
  });

  it("gives the other party reject/approve buttons for a pending delete", () => {
    const detail = detailWith(
      { requests: [pendingDelete] },
      { status: "pending_delete" }
    );
    const otherCtx = debtContext(bootFor(member2), detail);
    expect(debtActions(otherCtx)).toEqual({
      notice: null,
      buttons: ["delete-reject", "delete-approve"],
    });

    const requesterCtx = debtContext(bootFor(member1), detail);
    expect(debtActions(requesterCtx)).toEqual({ notice: null, buttons: [] });
  });

  it("gives the requester cancel and the other party reject/approve for a pending settlement", () => {
    const detail = detailWith({ entries: [pendingSettle] });

    const requesterCtx = debtContext(bootFor(member2), detail);
    expect(debtActions(requesterCtx)).toEqual({
      notice: null,
      buttons: ["settle-cancel"],
    });

    const otherCtx = debtContext(bootFor(member1), detail);
    expect(debtActions(otherCtx)).toEqual({
      notice: null,
      buttons: ["settle-reject", "settle-approve"],
    });
  });

  it("shows all active actions for the active state with balance", () => {
    const activeCtx = debtContext(bootFor(member1), detailWith());
    expect(debtActions(activeCtx)).toEqual({
      notice: null,
      buttons: ["settle", "charge", "dispute", "delete"],
    });
  });

  it("shows only delete for active debts with zero balance", () => {
    const ctx = debtContext(
      bootFor(member1),
      detailWith({}, { status: "active", balance: 0 })
    );
    expect(debtActions(ctx)).toEqual({ notice: null, buttons: ["delete"] });
  });

  it("shows the settled notice and delete for settled debts", () => {
    const ctx = debtContext(
      bootFor(member1),
      detailWith({}, { status: "settled", balance: 0 })
    );
    expect(debtActions(ctx)).toEqual({
      notice: "🎉 รายการนี้ชำระครบแล้ว ยอดคงเหลือเป็นศูนย์",
      buttons: ["delete"],
    });
  });

  it("prioritises pending dispute, then pending delete, then pending settlement over debt status", () => {
    const disputeWins = debtContext(
      bootFor(member1),
      detailWith(
        { requests: [pendingDispute], entries: [pendingSettle] },
        { status: "pending_delete" }
      )
    );
    expect(debtActions(disputeWins).buttons).toEqual(["resolve-keep", "resolve-cancel"]);

    const deleteWins = debtContext(
      bootFor(member2),
      detailWith({ requests: [pendingDelete], entries: [pendingSettle] }, { status: "pending_delete" })
    );
    expect(debtActions(deleteWins).buttons).toEqual(["delete-reject", "delete-approve"]);
  });
});

describe("heroStyle", () => {
  it("returns the exact gradient for cancelled, settled, and disputed/pending_delete states", () => {
    expect(heroStyle(makeDebt({ status: "cancelled" }), true)).toBe(
      "linear-gradient(135deg,#9ca3af,#4b5563)"
    );
    expect(heroStyle(makeDebt({ status: "settled" }), false)).toBe(
      "linear-gradient(135deg,#34d399,#047857)"
    );
    expect(heroStyle(makeDebt({ status: "disputed" }), true)).toBe(
      "linear-gradient(135deg,#f87171,#b91c1c)"
    );
    expect(heroStyle(makeDebt({ status: "pending_delete" }), false)).toBe(
      "linear-gradient(135deg,#f87171,#b91c1c)"
    );
  });

  it("returns the receivable and payable gradients for active debts", () => {
    expect(heroStyle(makeDebt({ status: "active" }), true)).toBe(
      "linear-gradient(135deg,#3b82f6 0%,#2563eb 48%,#1e40af 100%)"
    );
    expect(heroStyle(makeDebt({ status: "active" }), false)).toBe(
      "linear-gradient(135deg,#fb923c 0%,#ea580c 48%,#9a3412 100%)"
    );
  });
});

describe("timelineRows", () => {
  const members = [member1, member2, member3];

  it("builds entry rows with exact titles, dots, signed amounts, notes, and rejection reasons", () => {
    const detail = detailWith({
      entries: [
        entry({
          id: "charge-1",
          kind: "charge",
          amount: 500,
          requested_by: "member-2",
          requested_by_name: undefined,
          note: "ค่าข้าวเพิ่ม",
          created_at: "2026-12-01T01:00:00.000Z",
        }),
        entry({
          id: "settle-pending",
          kind: "settlement",
          status: "pending",
          amount: 100,
          created_at: "2026-12-01T02:00:00.000Z",
        }),
        entry({
          id: "settle-confirmed",
          kind: "settlement",
          status: "confirmed",
          amount: 200,
          responded_by_name: "นัท",
          created_at: "2026-12-01T03:00:00.000Z",
        }),
        entry({
          id: "settle-rejected",
          kind: "settlement",
          status: "rejected",
          amount: 300,
          reject_reason: "ยังไม่ได้รับเงิน",
          created_at: "2026-12-01T04:00:00.000Z",
        }),
        entry({
          id: "settle-cancelled",
          kind: "settlement",
          status: "cancelled",
          amount: 400,
          created_at: "2026-12-01T05:00:00.000Z",
        }),
      ],
    });

    const rows = timelineRows(detail, members);
    const byTitle = (title: string) => rows.find((row) => row.title === title);

    expect(rows).toHaveLength(5);
    expect(rows.map((row) => row.title)).toEqual([
      "คำขอชำระถูกยกเลิก",
      "คำขอชำระถูกปฏิเสธ",
      "ชำระแล้ว · ยืนยันโดยอีกฝ่าย",
      "แจ้งชำระ · รอยืนยัน",
      "เพิ่มยอดหนี้",
    ]);

    const charge = byTitle("เพิ่มยอดหนี้");
    expect(charge).toMatchObject({
      kind: "expense",
      amount: "+฿500.00",
      extra: "หมายเหตุ: ค่าข้าวเพิ่ม",
      at: "2026-12-01T01:00:00.000Z",
    });
    expect(charge?.meta).toBe(`สมชาย · ${dateTimeThai("2026-12-01T01:00:00.000Z")}`);

    expect(byTitle("แจ้งชำระ · รอยืนยัน")).toMatchObject({
      kind: "pending",
      amount: "−฿100.00",
    });

    expect(byTitle("ชำระแล้ว · ยืนยันโดยอีกฝ่าย")).toMatchObject({
      kind: "income",
      amount: "−฿200.00",
    });
    expect(byTitle("ชำระแล้ว · ยืนยันโดยอีกฝ่าย")?.meta).toBe(
      `นัท · ${dateTimeThai("2026-12-01T03:00:00.000Z")} · ยืนยันโดย นัท`
    );

    expect(byTitle("คำขอชำระถูกปฏิเสธ")).toMatchObject({
      kind: "rejected",
      amount: "−฿300.00",
      extra: "เหตุผล: ยังไม่ได้รับเงิน",
    });

    expect(byTitle("คำขอชำระถูกยกเลิก")).toMatchObject({
      kind: "muted",
      amount: "−฿400.00",
    });
  });

  it("builds request rows with exact suffixes, dots, reasons, and response notes", () => {
    const detail = detailWith({
      requests: [
        request({
          id: "d-pending",
          kind: "delete",
          status: "pending",
          reason: "บันทึกผิด",
          created_at: "2026-12-01T01:00:00.000Z",
        }),
        request({
          id: "d-approved",
          kind: "delete",
          status: "approved",
          created_at: "2026-12-01T02:00:00.000Z",
        }),
        request({
          id: "d-rejected",
          kind: "delete",
          status: "rejected",
          reason: "ขอ",
          response_note: "รายการนี้ถูกต้อง",
          created_at: "2026-12-01T03:00:00.000Z",
        }),
        request({
          id: "x-pending",
          kind: "dispute",
          status: "pending",
          created_at: "2026-12-01T04:00:00.000Z",
        }),
        request({
          id: "x-approved",
          kind: "dispute",
          status: "approved",
          reason: "ไม่ถูกต้อง",
          response_note: "คงรายการไว้",
          created_at: "2026-12-01T05:00:00.000Z",
        }),
        request({
          id: "x-rejected",
          kind: "dispute",
          status: "rejected",
          created_at: "2026-12-01T06:00:00.000Z",
        }),
      ],
    });

    const rows = timelineRows(detail, members);
    expect(rows.map((row) => [row.title, row.kind])).toEqual([
      ["ข้อโต้แย้ง · ไม่อนุมัติ", "rejected"],
      ["ข้อโต้แย้ง · ตรวจสอบแล้ว", "income"],
      ["ข้อโต้แย้ง · รอดำเนินการ", "pending"],
      ["คำขอลบรายการ · ไม่อนุมัติ", "rejected"],
      ["คำขอลบรายการ · อนุมัติแล้ว", "muted"],
      ["คำขอลบรายการ · รอดำเนินการ", "pending"],
    ]);

    expect(rows[0]).toMatchObject({
      meta: `นัท · ${dateTimeThai("2026-12-01T06:00:00.000Z")}`,
    });
    expect(rows[1].extra).toBe("เหตุผล: ไม่ถูกต้อง\nผล: คงรายการไว้");
    expect(rows[2]).not.toHaveProperty("amount");
    expect(rows[3].extra).toBe("เหตุผล: ขอ\nผล: รายการนี้ถูกต้อง");
    expect(rows[5].extra).toBe("เหตุผล: บันทึกผิด");
  });

  it("sorts newest first and caps output at 40 rows", () => {
    const entries: DebtEntry[] = Array.from({ length: 45 }, (_, index) =>
      entry({
        id: `entry-${index}`,
        kind: "charge",
        amount: index + 1,
        created_at: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
      })
    );
    const rows = timelineRows(detailWith({ entries }), members);
    expect(rows).toHaveLength(40);
    expect(rows[0].at).toBe("2026-01-01T00:44:00.000Z");
    expect(rows[39].at).toBe("2026-01-01T00:05:00.000Z");
    expect(rows[0].amount).toBe("+฿45.00");
  });

  it("returns an empty list when there are no entries or requests", () => {
    expect(timelineRows(detailWith(), members)).toEqual([]);
  });
});
