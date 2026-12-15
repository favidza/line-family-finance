import { describe, expect, it } from "vitest";
import type { Summary } from "../lib/types";
import { makeSummary } from "../test/fixtures";
import {
  DEBT_TABS,
  buildDebtCreatePayload,
  emptyCopy,
  initialDebtTab,
  tabCount,
} from "./debtsLogic";
import { validateAmount } from "./txLogic";

describe("DEBT_TABS", () => {
  it("lists the five tabs in legacy order with exact labels", () => {
    expect(DEBT_TABS).toEqual([
      { key: "all", label: "ทั้งหมด" },
      { key: "owed_to_me", label: "เขาติดเรา" },
      { key: "i_owe", label: "เราติดเขา" },
      { key: "pending", label: "รอยืนยัน" },
      { key: "settled", label: "ปิดแล้ว" },
    ]);
  });
});

describe("initialDebtTab", () => {
  it("defaults to all when no valid tab query is present", () => {
    expect(initialDebtTab("")).toBe("all");
    expect(initialDebtTab("?tab=bogus")).toBe("all");
    expect(initialDebtTab("?tab=")).toBe("all");
  });

  it("parses every valid tab value", () => {
    expect(initialDebtTab("?tab=all")).toBe("all");
    expect(initialDebtTab("?tab=owed_to_me")).toBe("owed_to_me");
    expect(initialDebtTab("?tab=i_owe")).toBe("i_owe");
    expect(initialDebtTab("?tab=pending")).toBe("pending");
    expect(initialDebtTab("?tab=settled")).toBe("settled");
    expect(initialDebtTab("?foo=1&tab=pending")).toBe("pending");
  });
});

describe("tabCount", () => {
  it("maps pending to pending_confirmations and all to open_debts using Number()", () => {
    const summary = makeSummary({
      pending_confirmations: "4",
      open_debts: "7",
    });
    expect(tabCount(summary, "pending")).toBe(4);
    expect(tabCount(summary, "all")).toBe(7);
  });

  it("returns 0 for the other tabs and missing values", () => {
    const summary = makeSummary();
    expect(tabCount(summary, "owed_to_me")).toBe(0);
    expect(tabCount(summary, "i_owe")).toBe(0);
    expect(tabCount(summary, "settled")).toBe(0);

    const empty = {} as Partial<Summary>;
    expect(tabCount(empty, "pending")).toBe(0);
    expect(tabCount(empty, "all")).toBe(0);
  });
});

describe("emptyCopy", () => {
  it("returns the exact legacy icon, title, and sub for every tab", () => {
    expect(emptyCopy("all")).toEqual({
      icon: "🤝",
      title: "ยังไม่มีรายการหนี้",
      sub: "สร้างรายการแรกเพื่อเริ่มติดตาม",
    });
    expect(emptyCopy("owed_to_me")).toEqual({
      icon: "🫱",
      title: "ยังไม่มีใครติดเรา",
      sub: "เมื่อมีคนยืมเงิน เราจะแสดงที่นี่",
    });
    expect(emptyCopy("i_owe")).toEqual({
      icon: "💳",
      title: "เราไม่ติดใครอยู่",
      sub: "ดีมาก! ไม่มีหนี้ค้างในฝั่งนี้",
    });
    expect(emptyCopy("pending")).toEqual({
      icon: "✅",
      title: "ไม่มีรายการรอยืนยัน",
      sub: "เมื่อมีคำขอชำระหรือคำขอลบ จะแสดงที่นี่",
    });
    expect(emptyCopy("settled")).toEqual({
      icon: "🎉",
      title: "ยังไม่มีรายการที่ปิดแล้ว",
      sub: "รายการที่ชำระครบจะย้ายมาอยู่ที่นี่",
    });
  });
});

describe("validateAmount reuse", () => {
  it("keeps the exact validation copy shared with txLogic", () => {
    for (const raw of ["0", "-1", "abc", "", "Infinity"]) {
      expect(validateAmount(raw)).toBe("กรอกจำนวนเงินให้ถูกต้อง");
    }
    expect(validateAmount("12.5")).toBeNull();
  });
});

describe("buildDebtCreatePayload", () => {
  it("builds the exact payload with trimmed optional strings", () => {
    const payload = buildDebtCreatePayload({
      otherMemberId: "member-2",
      direction: "owed_to_me",
      amount: "250.5",
      title: "  ค่าข้าว  ",
      note: "  รายละเอียด  ",
      dueDate: "2026-12-31",
    });

    expect(payload).toEqual({
      otherMemberId: "member-2",
      direction: "owed_to_me",
      amount: 250.5,
      title: "ค่าข้าว",
      note: "รายละเอียด",
      dueDate: "2026-12-31",
    });
    expect(Object.keys(payload)).toEqual([
      "otherMemberId",
      "direction",
      "amount",
      "title",
      "note",
      "dueDate",
    ]);
  });

  it("converts empty and whitespace-only optionals to null", () => {
    expect(
      buildDebtCreatePayload({
        otherMemberId: "member-2",
        direction: "i_owe",
        amount: "100",
        title: "   ",
        note: "",
        dueDate: "",
      })
    ).toEqual({
      otherMemberId: "member-2",
      direction: "i_owe",
      amount: 100,
      title: null,
      note: null,
      dueDate: null,
    });
  });

  it("passes the direction through unchanged", () => {
    const payload = buildDebtCreatePayload({
      otherMemberId: "member-3",
      direction: "i_owe",
      amount: "0.01",
      title: "",
      note: "",
      dueDate: "2026-01-01",
    });
    expect(payload.direction).toBe("i_owe");
    expect(payload.amount).toBe(0.01);
  });
});
