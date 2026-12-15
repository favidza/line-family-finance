import { describe, expect, it } from "vitest";
import type { Category } from "../lib/types";
import {
  buildListPayload,
  buildTxPayload,
  categoriesFor,
  parseTxRoute,
  validateAmount,
} from "./txLogic";

function makeCategory(overrides: Partial<Category> & Pick<Category, "id" | "name" | "type">): Category {
  return {
    family_id: "family-1",
    icon: null,
    sort_order: 0,
    ...overrides,
  };
}

const categories: Category[] = [
  makeCategory({ id: "expense-food", name: "อาหาร", type: "expense", icon: "🍜", sort_order: 1 }),
  makeCategory({ id: "income-salary", name: "เงินเดือน", type: "income", icon: "💼", sort_order: 2 }),
  makeCategory({ id: "both-other", name: "อื่น ๆ", type: "both", icon: null, sort_order: 3 }),
  makeCategory({ id: "expense-travel", name: "เดินทาง", type: "expense", icon: "🚗", sort_order: 4 }),
  makeCategory({ id: "income-bonus", name: "โบนัส", type: "income", icon: "🎁", sort_order: 5 }),
];

describe("parseTxRoute", () => {
  it("defaults to the expense form", () => {
    expect(parseTxRoute("")).toEqual({
      editId: null,
      mode: "form",
      initialType: "expense",
    });
  });

  it("parses an edit id into the form mode", () => {
    expect(parseTxRoute("?id=abc")).toEqual({
      editId: "abc",
      mode: "form",
      initialType: "expense",
    });
  });

  it("parses list mode with an income initial type", () => {
    expect(parseTxRoute("?view=list&type=income")).toEqual({
      editId: null,
      mode: "list",
      initialType: "income",
    });
  });

  it("falls back to expense for an unknown type and lets list mode win", () => {
    expect(parseTxRoute("?type=transfer")).toEqual({
      editId: null,
      mode: "form",
      initialType: "expense",
    });
    expect(parseTxRoute("?id=abc&view=list&type=income")).toEqual({
      editId: "abc",
      mode: "list",
      initialType: "income",
    });
  });
});

describe("categoriesFor", () => {
  it("filters categories by type and both while preserving order", () => {
    expect(categoriesFor(categories, "expense").map((category) => category.id)).toEqual([
      "expense-food",
      "both-other",
      "expense-travel",
    ]);
    expect(categoriesFor(categories, "income").map((category) => category.id)).toEqual([
      "income-salary",
      "both-other",
      "income-bonus",
    ]);
  });

  it("returns an empty list when nothing matches", () => {
    expect(categoriesFor([], "income")).toEqual([]);
  });
});

describe("validateAmount", () => {
  it("accepts positive finite amounts up to 1,000,000", () => {
    expect(validateAmount("50")).toBeNull();
    expect(validateAmount("0.01")).toBeNull();
    expect(validateAmount("1000000")).toBeNull();
  });

  it("rejects non-positive and non-finite amounts with the exact copy", () => {
    for (const raw of ["0", "-1", "abc", "", "Infinity"]) {
      expect(validateAmount(raw)).toBe("กรอกจำนวนเงินให้ถูกต้อง");
    }
  });

  it("rejects amounts over 1,000,000 with the exact copy", () => {
    expect(validateAmount("1000001")).toBe("จำนวนเงินเกิน 1,000,000 บาท");
    expect(validateAmount("1000000.01")).toBe("จำนวนเงินเกิน 1,000,000 บาท");
  });
});

describe("buildTxPayload", () => {
  it("builds the exact create payload and trims optional strings", () => {
    const payload = buildTxPayload({
      type: "expense",
      amount: "50.50",
      categoryId: "expense-food",
      account: "  เงินสด  ",
      note: "  กาแฟ  ",
      date: "2026-12-10",
      clientRequestId: "req-1",
    });

    expect(payload).toEqual({
      type: "expense",
      amount: 50.5,
      categoryId: "expense-food",
      account: "เงินสด",
      note: "กาแฟ",
      date: "2026-12-10",
      clientRequestId: "req-1",
    });
    expect(Object.keys(payload)).toEqual([
      "type",
      "amount",
      "categoryId",
      "account",
      "note",
      "date",
      "clientRequestId",
    ]);
  });

  it("converts empty strings to null", () => {
    expect(
      buildTxPayload({
        type: "income",
        amount: "1200",
        categoryId: "",
        account: "   ",
        note: "",
        date: "2026-12-11",
        clientRequestId: "req-2",
      })
    ).toEqual({
      type: "income",
      amount: 1200,
      categoryId: null,
      account: null,
      note: null,
      date: "2026-12-11",
      clientRequestId: "req-2",
    });
  });

  it("does not validate or reject amount values itself", () => {
    expect(
      buildTxPayload({
        type: "expense",
        amount: "1000001",
        categoryId: "",
        account: "",
        note: "",
        date: "2026-12-11",
        clientRequestId: "req-3",
      }).amount
    ).toBe(1000001);
  });
});

describe("buildListPayload", () => {
  it("builds the all-types month payload with PAGE_SIZE 30", () => {
    expect(buildListPayload({ filterType: "all", month: "2026-02", offset: 30 })).toEqual({
      limit: 30,
      offset: 30,
      type: "all",
      from: "2026-02-01",
      to: "2026-02-28",
    });
  });

  it("handles leap years and December month ends", () => {
    expect(buildListPayload({ filterType: "income", month: "2024-02", offset: 0 })).toEqual({
      limit: 30,
      offset: 0,
      type: "income",
      from: "2024-02-01",
      to: "2024-02-29",
    });
    expect(buildListPayload({ filterType: "expense", month: "2026-12", offset: 0 })).toEqual({
      limit: 30,
      offset: 0,
      type: "expense",
      from: "2026-12-01",
      to: "2026-12-31",
    });
  });

  it("omits from and to when month is empty", () => {
    const payload = buildListPayload({ filterType: "all", month: "", offset: 0 });
    expect(payload).toEqual({
      limit: 30,
      offset: 0,
      type: "all",
    });
    expect(Object.keys(payload)).toEqual(["limit", "offset", "type"]);
  });
});
