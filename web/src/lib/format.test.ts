import { describe, expect, it, vi } from "vitest";
import {
  dateThai,
  dateTimeShort,
  dateTimeThai,
  initials,
  money,
  monthRange,
  signedMoney,
  todayISO,
} from "./format";

describe("money", () => {
  it("formats numbers with two decimals and a baht sign", () => {
    expect(money(50)).toBe("฿50.00");
    expect(money("1234.5")).toBe("฿1,234.50");
    expect(money(null)).toBe("฿0.00");
  });
});

describe("signedMoney", () => {
  it("prefixes income with +, expense with U+2212, and leaves zero unsigned", () => {
    expect(signedMoney(1200)).toBe("+฿1,200.00");
    expect(signedMoney(-300)).toBe("−฿300.00");
    expect(signedMoney(0)).toBe("฿0.00");
  });
});

describe("dateThai", () => {
  it("formats date-only strings without a timezone shift", () => {
    expect(dateThai("2026-12-05")).toBe("5 ธ.ค. 2569");
    expect(dateThai(null)).toBe("ไม่ระบุ");
  });

  it("formats timestamps in Bangkok time", () => {
    expect(dateThai("2026-12-04T17:30:00Z")).toBe("5 ธ.ค. 2569");
  });
});

describe("dateTimeThai", () => {
  it("formats a timestamp in Bangkok time", () => {
    expect(dateTimeThai("2026-12-05T07:05:00Z")).toBe("5 ธ.ค. 2569 · 14:05");
  });
});

describe("dateTimeShort", () => {
  it("formats a timestamp in Bangkok time with a short English month", () => {
    expect(dateTimeShort("2026-12-05T07:05:00Z")).toBe("05 Dec 14:05");
  });
});

describe("todayISO", () => {
  it("returns the Bangkok calendar date", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-31T17:30:00Z"));
    expect(todayISO()).toBe("2027-01-01");
  });
});

describe("initials", () => {
  it("slices Thai names without uppercasing", () => {
    expect(initials("นัท")).toBe("น");
    expect(initials("")).toBe("?");
  });
});

describe("monthRange", () => {
  it("returns the first and last ISO day of the month", () => {
    expect(monthRange("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(monthRange("")).toEqual({});
  });
});
