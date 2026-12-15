import { describe, expect, it } from "vitest";
import { directionLabel, statusChip, statusLabel, typeLabel } from "./labels";

describe("typeLabel", () => {
  it("maps transaction types to Thai labels", () => {
    expect(typeLabel("income")).toBe("รายรับ");
    expect(typeLabel("expense")).toBe("รายจ่าย");
  });
});

describe("directionLabel", () => {
  it("maps debt directions to Thai labels", () => {
    expect(directionLabel("receivable")).toBe("เขาติดเรา");
    expect(directionLabel("payable")).toBe("เราติดเขา");
  });
});

describe("statusLabel", () => {
  it("maps known statuses and falls back to the raw status", () => {
    expect(statusLabel("pending_delete")).toBe("ขอลบ");
    expect(statusLabel("unknown_status")).toBe("unknown_status");
  });
});

describe("statusChip", () => {
  it("maps known statuses to label and tone", () => {
    expect(statusChip("active")).toEqual({ label: "ใช้งาน", tone: "primary" });
    expect(statusChip("pending")).toEqual({ label: "รอยืนยัน", tone: "warning" });
    expect(statusChip("unknown_status")).toEqual({ label: "unknown_status", tone: "" });
  });
});
