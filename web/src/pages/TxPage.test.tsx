import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../app/ToastProvider";
import { useBootstrap } from "../hooks/useBootstrap";
import type { BootstrapStatus, UseBootstrapResult } from "../hooks/useBootstrap";
import { call } from "../lib/api";
import {
  BOOTSTRAP_CACHE_KEY,
  readBootstrapCache,
  writeBootstrapCache,
} from "../lib/bootstrapCache";
import { todayISO } from "../lib/format";
import type { Bootstrap, Category, Transaction } from "../lib/types";
import { uuid } from "../lib/uuid";
import { makeBoot, makeTransaction } from "../test/fixtures";
import { TxPage } from "./TxPage";

const { goMock } = vi.hoisted(() => ({ goMock: vi.fn() }));

vi.mock("../lib/api", () => ({ call: vi.fn() }));
vi.mock("../hooks/useBootstrap", () => ({ useBootstrap: vi.fn() }));
vi.mock("../lib/uuid", () => ({ uuid: vi.fn(() => "req-uuid-1") }));
vi.mock("../lib/navigation", () => ({
  go: goMock,
  replace: vi.fn(),
  goAfter: (url: string, ms: number) => {
    window.setTimeout(() => goMock(url), ms);
  },
}));

const callMock = vi.mocked(call);
const bootstrapMock = vi.mocked(useBootstrap);
const uuidMock = vi.mocked(uuid);

const categories: Category[] = [
  {
    id: "expense-food",
    family_id: "family-1",
    name: "อาหาร",
    type: "expense",
    icon: "🍜",
    sort_order: 1,
  },
  {
    id: "income-salary",
    family_id: "family-1",
    name: "เงินเดือน",
    type: "income",
    icon: "💼",
    sort_order: 2,
  },
  {
    id: "both-other",
    family_id: "family-1",
    name: "อื่น ๆ",
    type: "both",
    icon: null,
    sort_order: 3,
  },
];

function mockCallImpl(fn: (action: string, payload?: unknown) => Promise<unknown>): void {
  (callMock as unknown as { mockImplementation: (impl: typeof fn) => void }).mockImplementation(fn);
}

function calledWith(action: string): unknown[][] {
  return (callMock.mock.calls as unknown as [string, unknown?][]).filter(([name]) => name === action);
}

function payloadFor(action: string, index = 0): unknown {
  return calledWith(action)[index]?.[1];
}

function setBoot(
  boot: Bootstrap | null,
  options: { status?: BootstrapStatus; error?: string | null } = {}
): void {
  const refresh = vi.fn(async (_options?: { silent?: boolean }): Promise<void> => {});
  const update = vi.fn((_updater: (prev: Bootstrap) => Bootstrap): void => {});
  const value: UseBootstrapResult = {
    boot,
    status: options.status ?? (boot ? "ready" : "loading"),
    error: options.error ?? null,
    isFresh: false,
    refresh,
    update,
    invalidate: vi.fn(),
  };
  bootstrapMock.mockReturnValue(value);
}

function setSearch(search: string): void {
  window.history.replaceState({}, "", `/tx.html${search}`);
}

function renderPage() {
  return render(
    <ToastProvider>
      <TxPage />
    </ToastProvider>
  );
}

function seedCache(): void {
  writeBootstrapCache(makeBoot());
  expect(readBootstrapCache()).not.toBeNull();
}

function expectCacheCleared(): void {
  expect(sessionStorage.getItem(BOOTSTRAP_CACHE_KEY)).toBeNull();
  expect(readBootstrapCache()).toBeNull();
}

function flushPromises(): Promise<void> {
  return act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

const editTransaction = makeTransaction({
  id: "tx-9",
  type: "income",
  amount: "250.5",
  category_id: "income-salary",
  category_name: "เงินเดือน",
  account: "บัญชีธนาคาร",
  note: "โบนัส",
  tx_date: "2026-11-30",
});

beforeEach(() => {
  bootstrapMock.mockReset();
  callMock.mockReset();
  uuidMock.mockReset();
  uuidMock.mockReturnValue("req-uuid-1");
  goMock.mockReset();
  setSearch("");
  setBoot(makeBoot({ categories }));
  mockCallImpl(async (action) => {
    if (action === "tx.list") return { transactions: [], total: 0 };
    if (action === "tx.get") return { transaction: editTransaction };
    if (action === "tx.create") return { transaction: makeTransaction() };
    if (action === "tx.update") return { transaction: editTransaction };
    if (action === "tx.delete") return { deleted: true };
    return {};
  });
});

describe("TxPage bootstrap states", () => {
  it("renders the 330px skeleton while loading and FatalPage on bootstrap error", () => {
    setBoot(null, { status: "loading" });
    const { unmount } = renderPage();

    const skeleton = document.querySelector(".skeleton") as HTMLElement;
    expect(skeleton.style.height).toBe("330px");
    expect(skeleton.style.marginTop).toBe("12px");
    expect(document.querySelector(".topbar")).toBeNull();
    unmount();

    setBoot(null, { status: "error", error: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ" });
    renderPage();
    expect(screen.getByText("เปิดแอปไม่สำเร็จ")).toBeInTheDocument();
    expect(screen.getByText("เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ")).toBeInTheDocument();
    expect(document.querySelector(".topbar")).toBeNull();
  });
});

describe("TxPage form", () => {
  it("renders the default expense form with the legacy copy, attributes, and categories", () => {
    renderPage();

    expect(document.querySelector(".topbar h1")).toHaveTextContent("บันทึกธุรกรรม");
    expect(screen.queryByRole("button", { name: "ย้อนกลับ" })).toBeNull();
    expect(document.querySelector(".tabbar a.tab.active")).toHaveAttribute(
      "href",
      "tx.html?view=list"
    );

    const expense = screen.getByRole("button", { name: "💸 รายจ่าย" });
    const income = screen.getByRole("button", { name: "💰 รายรับ" });
    expect(expense).toHaveClass("active", "expense");
    expect(income).not.toHaveClass("active");

    const amount = screen.getByLabelText("จำนวนเงิน") as HTMLInputElement;
    expect(amount).toHaveAttribute("type", "number");
    expect(amount).toHaveAttribute("inputmode", "decimal");
    expect(amount).toHaveAttribute("min", "0");
    expect(amount).toHaveAttribute("step", "0.01");
    expect(amount).toHaveAttribute("placeholder", "0.00");
    expect(amount.value).toBe("");
    expect(document.querySelector(".amount-input .baht")).toHaveTextContent("฿");

    const category = screen.getByLabelText("หมวดหมู่") as HTMLSelectElement;
    expect(Array.from(category.options).map((option) => [option.value, option.textContent])).toEqual([
      ["", "ไม่ระบุ"],
      ["expense-food", "🍜 อาหาร"],
      ["both-other", "อื่น ๆ"],
    ]);
    expect(category.value).toBe("");

    const account = screen.getByLabelText("ช่องทาง");
    expect(account).toHaveAttribute("list", "accountList");
    expect(account).toHaveAttribute("placeholder", "เงินสด / พร้อมเพย์");
    const datalistOptions = Array.from(document.querySelectorAll("#accountList option")).map(
      (option) => option.getAttribute("value")
    );
    expect(datalistOptions).toEqual([
      "เงินสด",
      "พร้อมเพย์",
      "บัญชีธนาคาร",
      "บัตรเครดิต",
      "TrueMoney",
    ]);

    const date = screen.getByLabelText("วันที่");
    expect(date).toHaveAttribute("type", "date");
    expect(date).toHaveValue(todayISO());

    const note = screen.getByLabelText("หมายเหตุ");
    expect(note).toHaveAttribute("maxlength", "200");
    expect(note).toHaveAttribute("placeholder", "เช่น กาแฟ, ค่าข้าว, เงินเดือน");

    expect(document.querySelector(".notice.info")).toHaveTextContent(
      "🔒 รายรับ–รายจ่ายของคุณเป็นส่วนตัว สมาชิกคนอื่นจะเห็นเฉพาะยอดสรุปของตัวเอง"
    );
    expect(screen.getByRole("button", { name: "บันทึกทันที" })).toHaveClass(
      "btn",
      "btn-primary",
      "btn-block"
    );
    expect(screen.queryByRole("button", { name: "ลบรายการนี้" })).toBeNull();
  });

  it("uses ?type=income for the initial type and filters categories", () => {
    setSearch("?type=income");
    renderPage();

    expect(screen.getByRole("button", { name: "💰 รายรับ" })).toHaveClass("active", "income");
    expect(screen.getByRole("button", { name: "💸 รายจ่าย" })).not.toHaveClass("active");
    const options = Array.from((screen.getByLabelText("หมวดหมู่") as HTMLSelectElement).options).map(
      (option) => option.textContent
    );
    expect(options).toEqual(["ไม่ระบุ", "💼 เงินเดือน", "อื่น ๆ"]);
  });

  it("resets the selected category when switching type", () => {
    renderPage();

    const category = screen.getByLabelText("หมวดหมู่") as HTMLSelectElement;
    fireEvent.change(category, { target: { value: "expense-food" } });
    expect(category.value).toBe("expense-food");

    fireEvent.click(screen.getByRole("button", { name: "💰 รายรับ" }));
    expect(screen.getByRole("button", { name: "💰 รายรับ" })).toHaveClass("active", "income");
    expect(category.value).toBe("");
    expect(Array.from(category.options).map((option) => option.textContent)).toEqual([
      "ไม่ระบุ",
      "💼 เงินเดือน",
      "อื่น ๆ",
    ]);

    fireEvent.change(category, { target: { value: "both-other" } });
    fireEvent.click(screen.getByRole("button", { name: "💸 รายจ่าย" }));
    expect(category.value).toBe("");
    expect(Array.from(category.options).map((option) => option.textContent)).toEqual([
      "ไม่ระบุ",
      "🍜 อาหาร",
      "อื่น ๆ",
    ]);
  });

  it("focuses the amount input after 250ms", () => {
    vi.useFakeTimers();
    renderPage();

    const amount = screen.getByLabelText("จำนวนเงิน");
    expect(amount).not.toHaveFocus();
    act(() => {
      vi.advanceTimersByTime(249);
    });
    expect(amount).not.toHaveFocus();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(amount).toHaveFocus();
  });

  it("shows the invalid amount toast, focuses amount, and does not call tx.create", () => {
    renderPage();

    const amount = screen.getByLabelText("จำนวนเงิน") as HTMLInputElement;
    fireEvent.change(amount, { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "บันทึกทันที" }));

    const toast = document.querySelector("#appToast");
    expect(toast).toHaveTextContent("กรอกจำนวนเงินให้ถูกต้อง");
    expect(toast).toHaveClass("show", "error");
    expect(amount).toHaveFocus();
    expect(calledWith("tx.create")).toHaveLength(0);
    expect(calledWith("tx.update")).toHaveLength(0);
  });

  it("shows the over-limit toast and does not call tx.create", () => {
    renderPage();

    fireEvent.change(screen.getByLabelText("จำนวนเงิน"), { target: { value: "1000001" } });
    fireEvent.click(screen.getByRole("button", { name: "บันทึกทันที" }));

    expect(document.querySelector("#appToast")).toHaveTextContent("จำนวนเงินเกิน 1,000,000 บาท");
    expect(document.querySelector("#appToast")).toHaveClass("show", "error");
    expect(calledWith("tx.create")).toHaveLength(0);
  });

  it("creates with the exact payload, toasts, clears cache, and navigates after 550ms", async () => {
    vi.useFakeTimers();
    renderPage();
    seedCache();

    let resolveCreate!: (value: unknown) => void;
    const pending = new Promise((resolve) => {
      resolveCreate = resolve;
    });
    mockCallImpl(async (action) => {
      if (action === "tx.create") return pending;
      return {};
    });

    fireEvent.change(screen.getByLabelText("จำนวนเงิน"), { target: { value: "50.5" } });
    fireEvent.change(screen.getByLabelText("หมวดหมู่"), {
      target: { value: "expense-food" },
    });
    fireEvent.change(screen.getByLabelText("ช่องทาง"), { target: { value: "  เงินสด  " } });
    fireEvent.change(screen.getByLabelText("วันที่"), { target: { value: "2026-12-10" } });
    fireEvent.change(screen.getByLabelText("หมายเหตุ"), { target: { value: "  กาแฟ  " } });

    const save = screen.getByRole("button", { name: "บันทึกทันที" });
    await act(async () => {
      fireEvent.click(save);
    });

    expect(save).toBeDisabled();
    expect(save).toHaveTextContent("กำลังบันทึก...");
    expect(calledWith("tx.create")).toHaveLength(1);
    const payload = payloadFor("tx.create");
    expect(payload).toEqual({
      type: "expense",
      amount: 50.5,
      categoryId: "expense-food",
      account: "เงินสด",
      note: "กาแฟ",
      date: "2026-12-10",
      clientRequestId: "req-uuid-1",
    });
    expect(Object.keys(payload as object)).toEqual([
      "type",
      "amount",
      "categoryId",
      "account",
      "note",
      "date",
      "clientRequestId",
    ]);
    expect(uuidMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveCreate({ transaction: makeTransaction() });
      await Promise.resolve();
      await Promise.resolve();
    });

    const toast = document.querySelector("#appToast");
    expect(toast).toHaveTextContent("บันทึกแล้ว ✅");
    expect(toast).toHaveClass("show");
    expect(toast).not.toHaveClass("error");
    expectCacheCleared();
    expect(save).toBeDisabled();
    expect(save).toHaveTextContent("กำลังบันทึก...");

    expect(goMock).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(549);
    });
    expect(goMock).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(goMock).toHaveBeenCalledWith("index.html");
  });

  it("converts empty optional create fields to null", async () => {
    vi.useFakeTimers();
    renderPage();

    mockCallImpl(async (action) => {
      if (action === "tx.create") return { transaction: makeTransaction() };
      return {};
    });

    fireEvent.change(screen.getByLabelText("จำนวนเงิน"), { target: { value: "50" } });
    fireEvent.change(screen.getByLabelText("ช่องทาง"), { target: { value: "   " } });
    fireEvent.change(screen.getByLabelText("หมายเหตุ"), { target: { value: "  " } });
    fireEvent.change(screen.getByLabelText("วันที่"), { target: { value: "" } });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "บันทึกทันที" }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(payloadFor("tx.create")).toEqual({
      type: "expense",
      amount: 50,
      categoryId: null,
      account: null,
      note: null,
      date: todayISO(),
      clientRequestId: "req-uuid-1",
    });
  });

  it("re-enables the save button, toasts, and does not navigate when create fails", async () => {
    renderPage();
    seedCache();

    mockCallImpl(async (action) => {
      if (action === "tx.create") throw new Error("บันทึกไม่สำเร็จ");
      return {};
    });

    fireEvent.change(screen.getByLabelText("จำนวนเงิน"), { target: { value: "50" } });
    const save = screen.getByRole("button", { name: "บันทึกทันที" });
    fireEvent.click(save);

    await waitFor(() => expect(save).not.toBeDisabled());
    expect(save).toHaveTextContent("บันทึกทันที");
    const toast = document.querySelector("#appToast");
    expect(toast).toHaveTextContent("บันทึกไม่สำเร็จ");
    expect(toast).toHaveClass("show", "error");
    expect(sessionStorage.getItem(BOOTSTRAP_CACHE_KEY)).not.toBeNull();
    expect(goMock).not.toHaveBeenCalled();
  });
});

describe("TxPage edit", () => {
  it("loads tx.get on mount and prefills every field with edit controls", async () => {
    setSearch("?id=tx-9");
    setBoot(makeBoot({ categories }));
    renderPage();

    await waitFor(() => expect(calledWith("tx.get")).toHaveLength(1));
    expect(payloadFor("tx.get")).toEqual({ id: "tx-9" });

    expect(document.querySelector(".topbar h1")).toHaveTextContent("แก้ไขรายการ");
    expect(screen.getByRole("button", { name: "ย้อนกลับ" })).toHaveClass("back-btn");
    const amount = screen.getByLabelText("จำนวนเงิน") as HTMLInputElement;
    await waitFor(() => expect(amount.value).toBe("250.5"));
    expect(screen.getByRole("button", { name: "💰 รายรับ" })).toHaveClass("active", "income");
    expect(screen.getByLabelText("หมวดหมู่")).toHaveValue("income-salary");
    expect(screen.getByLabelText("ช่องทาง")).toHaveValue("บัญชีธนาคาร");
    expect(screen.getByLabelText("วันที่")).toHaveValue("2026-11-30");
    expect(screen.getByLabelText("หมายเหตุ")).toHaveValue("โบนัส");
    expect(screen.getByRole("button", { name: "บันทึกการแก้ไข" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ลบรายการนี้" })).toHaveClass(
      "btn",
      "btn-danger",
      "btn-block",
      "mt"
    );
  });

  it("renders the not-found empty state when tx.get fails", async () => {
    setSearch("?id=missing");
    setBoot(makeBoot({ categories }));
    mockCallImpl(async (action) => {
      if (action === "tx.get") throw new Error("ไม่พบข้อมูล");
      return {};
    });
    renderPage();

    expect(await screen.findByText("ไม่พบรายการ")).toBeInTheDocument();
    expect(document.querySelector(".empty .ico")).toHaveTextContent("⚠️");
    expect(screen.getByText("ไม่พบข้อมูล")).toBeInTheDocument();
    const back = screen.getByRole("link", { name: "กลับไปหน้ารายการ" });
    expect(back).toHaveAttribute("href", "tx.html?view=list");
    expect(back).toHaveClass("btn", "btn-primary", "mt");
    expect(screen.queryByRole("button", { name: "บันทึกการแก้ไข" })).toBeNull();
  });

  it("updates with id and no clientRequestId, toasts, clears cache, and navigates after 550ms", async () => {
    vi.useFakeTimers();
    setSearch("?id=tx-9");
    setBoot(makeBoot({ categories }));
    let resolveUpdate!: (value: unknown) => void;
    const pending = new Promise((resolve) => {
      resolveUpdate = resolve;
    });
    mockCallImpl(async (action) => {
      if (action === "tx.get") return { transaction: editTransaction };
      if (action === "tx.update") return pending;
      return {};
    });

    renderPage();
    await flushPromises();
    seedCache();

    const amount = screen.getByLabelText("จำนวนเงิน") as HTMLInputElement;
    expect(amount.value).toBe("250.5");
    fireEvent.change(amount, { target: { value: "300.25" } });
    fireEvent.change(screen.getByLabelText("ช่องทาง"), { target: { value: "  พร้อมเพย์  " } });
    fireEvent.change(screen.getByLabelText("หมวดหมู่"), {
      target: { value: "both-other" },
    });
    fireEvent.change(screen.getByLabelText("วันที่"), { target: { value: "2026-12-01" } });
    fireEvent.change(screen.getByLabelText("หมายเหตุ"), { target: { value: "  แก้ไข  " } });

    const save = screen.getByRole("button", { name: "บันทึกการแก้ไข" });
    await act(async () => {
      fireEvent.click(save);
    });

    expect(save).toBeDisabled();
    expect(save).toHaveTextContent("กำลังบันทึก...");
    expect(calledWith("tx.update")).toHaveLength(1);
    const payload = payloadFor("tx.update") as Record<string, unknown>;
    expect(payload).toEqual({
      id: "tx-9",
      type: "income",
      amount: 300.25,
      categoryId: "both-other",
      account: "พร้อมเพย์",
      note: "แก้ไข",
      date: "2026-12-01",
    });
    expect(payload).not.toHaveProperty("clientRequestId");
    expect(Object.keys(payload)).toEqual([
      "id",
      "type",
      "amount",
      "categoryId",
      "account",
      "note",
      "date",
    ]);
    expect(uuidMock).not.toHaveBeenCalled();

    await act(async () => {
      resolveUpdate({ transaction: editTransaction });
      await Promise.resolve();
      await Promise.resolve();
    });

    const toast = document.querySelector("#appToast");
    expect(toast).toHaveTextContent("บันทึกแล้ว ✅");
    expect(toast).toHaveClass("show");
    expectCacheCleared();

    expect(goMock).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(549);
    });
    expect(goMock).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(goMock).toHaveBeenCalledWith("tx.html?view=list");
  });

  it("deletes after confirmation with busy state, toast, cache clear, and 450ms navigation", async () => {
    vi.useFakeTimers();
    setSearch("?id=tx-9");
    setBoot(makeBoot({ categories }));
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    let resolveDelete!: (value: unknown) => void;
    const pending = new Promise((resolve) => {
      resolveDelete = resolve;
    });
    mockCallImpl(async (action) => {
      if (action === "tx.get") return { transaction: editTransaction };
      if (action === "tx.delete") return pending;
      return {};
    });

    renderPage();
    await flushPromises();
    seedCache();

    const del = screen.getByRole("button", { name: "ลบรายการนี้" });
    await act(async () => {
      fireEvent.click(del);
    });

    expect(confirmSpy).toHaveBeenCalledWith("ลบรายการนี้ใช่ไหม? การลบไม่สามารถย้อนกลับได้");
    expect(del).toBeDisabled();
    expect(del).toHaveTextContent("กำลังลบ...");
    expect(calledWith("tx.delete")).toHaveLength(1);
    expect(payloadFor("tx.delete")).toEqual({ id: "tx-9" });

    await act(async () => {
      resolveDelete({ deleted: true });
      await Promise.resolve();
      await Promise.resolve();
    });

    const toast = document.querySelector("#appToast");
    expect(toast).toHaveTextContent("ลบรายการแล้ว");
    expect(toast).toHaveClass("show");
    expectCacheCleared();

    expect(goMock).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(449);
    });
    expect(goMock).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(goMock).toHaveBeenCalledWith("tx.html?view=list");
  });

  it("does not delete when confirmation is cancelled", async () => {
    setSearch("?id=tx-9");
    setBoot(makeBoot({ categories }));
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderPage();

    const del = await screen.findByRole("button", { name: "ลบรายการนี้" });
    fireEvent.click(del);

    expect(confirmSpy).toHaveBeenCalledWith("ลบรายการนี้ใช่ไหม? การลบไม่สามารถย้อนกลับได้");
    expect(calledWith("tx.delete")).toHaveLength(0);
    expect(del).not.toBeDisabled();
    expect(del).toHaveTextContent("ลบรายการนี้");
  });

  it("re-enables delete and toasts when tx.delete fails", async () => {
    setSearch("?id=tx-9");
    setBoot(makeBoot({ categories }));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    mockCallImpl(async (action) => {
      if (action === "tx.get") return { transaction: editTransaction };
      if (action === "tx.delete") throw new Error("ลบไม่สำเร็จ");
      return {};
    });
    renderPage();

    const del = await screen.findByRole("button", { name: "ลบรายการนี้" });
    fireEvent.click(del);

    await waitFor(() => expect(del).not.toBeDisabled());
    expect(del).toHaveTextContent("ลบรายการนี้");
    expect(document.querySelector("#appToast")).toHaveTextContent("ลบไม่สำเร็จ");
    expect(document.querySelector("#appToast")).toHaveClass("show", "error");
    expect(goMock).not.toHaveBeenCalled();
  });
});

describe("TxPage list", () => {
  it("loads the all-types first page with exact payload and renders rows and footer", async () => {
    setSearch("?view=list");
    setBoot(makeBoot({ categories }));
    const rows: Transaction[] = [
      makeTransaction({
        id: "t1",
        type: "expense",
        amount: 120,
        note: "ข้าวมันไก่",
        category_name: "อาหาร",
        account: "เงินสด",
        tx_date: "2026-12-05",
      }),
      makeTransaction({
        id: "t2",
        type: "income",
        amount: 500,
        note: null,
        category_name: null,
        account: null,
        tx_date: "2026-12-06",
      }),
    ];
    mockCallImpl(async (action) => {
      if (action === "tx.list") return { transactions: rows, total: 2 };
      return {};
    });

    renderPage();
    await waitFor(() => expect(calledWith("tx.list")).toHaveLength(1));
    expect(payloadFor("tx.list")).toEqual({ limit: 30, offset: 0, type: "all" });
    expect(Object.keys(payloadFor("tx.list") as object)).toEqual(["limit", "offset", "type"]);

    expect(document.querySelector(".topbar h1")).toHaveTextContent("รายการทั้งหมด");
    expect(screen.queryByRole("button", { name: "ย้อนกลับ" })).toBeNull();
    const tabs = Array.from(document.querySelectorAll("#typeTabs button"));
    expect(tabs.map((tab) => tab.textContent)).toEqual(["ทั้งหมด", "รายรับ", "รายจ่าย"]);
    expect(tabs[0]).toHaveClass("active");
    expect(screen.getByText("กรองตามเดือน")).toHaveClass("small", "muted");
    const monthInput = document.querySelector("#fMonth") as HTMLInputElement;
    expect(monthInput).toHaveValue("");
    expect(monthInput).toHaveAttribute("type", "month");
    expect(document.querySelector("#clearMonth")).toHaveTextContent("ทั้งหมด");

    await waitFor(() => expect(document.querySelectorAll("#txList a.item")).toHaveLength(2));
    const items = Array.from(document.querySelectorAll("#txList a.item"));
    expect(items[0]).toHaveAttribute("href", "tx.html?id=t1");
    expect(items[0].querySelector(".item-icon.expense")).toHaveTextContent("💸");
    expect(items[0].querySelector(".item-title")).toHaveTextContent("ข้าวมันไก่");
    expect(items[0].querySelector(".item-main .item-sub")).toHaveTextContent(
      "5 ธ.ค. 2569 · อาหาร · เงินสด"
    );
    expect(items[0].querySelector(".amount.expense")).toHaveTextContent("−฿120.00");
    expect(items[0].querySelector(".item-right .item-sub")).toHaveTextContent("อาหาร");

    expect(items[1]).toHaveAttribute("href", "tx.html?id=t2");
    expect(items[1].querySelector(".item-icon.income")).toHaveTextContent("💰");
    expect(items[1].querySelector(".item-title")).toHaveTextContent("รายรับ");
    expect(items[1].querySelector(".item-main .item-sub")).toHaveTextContent("6 ธ.ค. 2569");
    expect(items[1].querySelector(".amount.income")).toHaveTextContent("+฿500.00");

    expect(document.querySelector("#listFoot .muted.tiny")).toHaveTextContent(
      "แสดงครบ 2 รายการแล้ว"
    );
    expect(screen.queryByRole("button", { name: /โหลดเพิ่ม/ })).toBeNull();
  });

  it("reloads on tab, month, and clear filters with exact payloads", async () => {
    setSearch("?view=list");
    setBoot(makeBoot({ categories }));
    renderPage();
    await waitFor(() => expect(calledWith("tx.list")).toHaveLength(1));

    fireEvent.click(screen.getByRole("button", { name: "รายรับ" }));
    await waitFor(() => expect(calledWith("tx.list")).toHaveLength(2));
    expect(payloadFor("tx.list", 1)).toEqual({ limit: 30, offset: 0, type: "income" });
    expect(screen.getByRole("button", { name: "รายรับ" })).toHaveClass("active");
    expect(document.querySelectorAll("#typeTabs button.active")).toHaveLength(1);

    const month = document.querySelector("#fMonth") as HTMLInputElement;
    fireEvent.change(month, { target: { value: "2026-02" } });
    await waitFor(() => expect(calledWith("tx.list")).toHaveLength(3));
    expect(payloadFor("tx.list", 2)).toEqual({
      limit: 30,
      offset: 0,
      type: "income",
      from: "2026-02-01",
      to: "2026-02-28",
    });
    expect(month).toHaveValue("2026-02");

    fireEvent.click(document.querySelector("#clearMonth") as HTMLButtonElement);
    await waitFor(() => expect(calledWith("tx.list")).toHaveLength(4));
    const cleared = payloadFor("tx.list", 3);
    expect(cleared).toEqual({ limit: 30, offset: 0, type: "income" });
    expect(Object.keys(cleared as object)).toEqual(["limit", "offset", "type"]);
    expect(month).toHaveValue("");
  });

  it("loads more with offset from the current list length and appends rows", async () => {
    setSearch("?view=list");
    setBoot(makeBoot({ categories }));
    const firstPage = Array.from({ length: 30 }, (_, index) =>
      makeTransaction({
        id: `t-${index}`,
        note: `รายการ ${index}`,
        tx_date: "2026-12-01",
      })
    );
    mockCallImpl(async (action, payload) => {
      if (action === "tx.list") {
        const offset = (payload as { offset: number }).offset;
        if (offset === 0) return { transactions: firstPage, total: 31 };
        return {
          transactions: [
            makeTransaction({ id: "t-30", note: "รายการสุดท้าย", tx_date: "2026-12-02" }),
          ],
          total: 31,
        };
      }
      return {};
    });

    renderPage();
    await waitFor(() => expect(document.querySelectorAll("#txList a.item")).toHaveLength(30));
    const loadMore = screen.getByRole("button", { name: "โหลดเพิ่ม (30/31)" });
    expect(loadMore).toHaveClass("btn", "btn-ghost", "btn-block");

    fireEvent.click(loadMore);
    await waitFor(() => expect(document.querySelectorAll("#txList a.item")).toHaveLength(31));
    expect(calledWith("tx.list")).toHaveLength(2);
    expect(payloadFor("tx.list", 1)).toEqual({ limit: 30, offset: 30, type: "all" });
    expect(screen.getByText("รายการสุดท้าย")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /โหลดเพิ่ม/ })).toBeNull();
    expect(document.querySelector("#listFoot")).toHaveTextContent("แสดงครบ 31 รายการแล้ว");
  });

  it("shows the exact default and filtered empty states", async () => {
    setSearch("?view=list");
    setBoot(makeBoot({ categories }));
    renderPage();
    await waitFor(() => expect(document.querySelector("#txList .empty")).toBeInTheDocument());

    expect(document.querySelector("#txList .empty .ico")).toHaveTextContent("🧾");
    expect(screen.getByText("ยังไม่มีรายการ")).toBeInTheDocument();
    expect(screen.getByText("เริ่มบันทึกรายการแรกได้เลย")).toBeInTheDocument();
    const action = screen.getByRole("link", { name: "บันทึกรายการ" });
    expect(action).toHaveAttribute("href", "tx.html");
    expect(action).toHaveClass("btn", "btn-primary", "mt");
    expect(document.querySelector("#listFoot")).toBeEmptyDOMElement();

    fireEvent.click(screen.getByRole("button", { name: "รายรับ" }));
    await waitFor(() => expect(calledWith("tx.list")).toHaveLength(2));
    await waitFor(() =>
      expect(screen.getByText("ลองล้างตัวกรองหรือเปลี่ยนเดือน")).toBeInTheDocument()
    );
    expect(document.querySelector("#listFoot")).toBeEmptyDOMElement();
  });

  it("renders the error empty state and error toast when loading the list fails", async () => {
    setSearch("?view=list");
    setBoot(makeBoot({ categories }));
    mockCallImpl(async (action) => {
      if (action === "tx.list") throw new Error("เซิร์ฟเวอร์ล่ม");
      return {};
    });
    renderPage();

    await waitFor(() => expect(document.querySelector("#txList .empty")).toBeInTheDocument());
    const empty = document.querySelector("#txList .empty") as HTMLElement;
    expect(empty.querySelector(".ico")).toHaveTextContent("⚠️");
    expect(empty.querySelector("p.bold")).toHaveTextContent("โหลดรายการไม่สำเร็จ");
    expect(empty).toHaveTextContent("เซิร์ฟเวอร์ล่ม");
    const toast = document.querySelector("#appToast");
    expect(toast).toHaveTextContent("เซิร์ฟเวอร์ล่ม");
    expect(toast).toHaveClass("show", "error");
    expect(document.querySelector("#listFoot")).toBeEmptyDOMElement();
  });
});
