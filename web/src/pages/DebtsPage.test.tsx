import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../app/ToastProvider";
import { useBootstrap } from "../hooks/useBootstrap";
import type { BootstrapStatus, UseBootstrapResult } from "../hooks/useBootstrap";
import { useVisibilityRefresh } from "../hooks/useVisibilityRefresh";
import { call } from "../lib/api";
import type { Bootstrap, Debt, Member, Summary } from "../lib/types";
import { makeBoot, makeDebt, makeMember, makeSummary } from "../test/fixtures";
import { DebtsPage } from "./DebtsPage";

const { goMock } = vi.hoisted(() => ({ goMock: vi.fn() }));

vi.mock("../lib/api", () => ({ call: vi.fn() }));
vi.mock("../hooks/useBootstrap", () => ({ useBootstrap: vi.fn() }));
vi.mock("../hooks/useVisibilityRefresh", () => ({ useVisibilityRefresh: vi.fn() }));
vi.mock("../lib/navigation", () => ({
  go: goMock,
  replace: vi.fn(),
  goAfter: (url: string, ms: number) => {
    window.setTimeout(() => goMock(url), ms);
  },
}));

const callMock = vi.mocked(call);
const bootstrapMock = vi.mocked(useBootstrap);
const visibilityMock = vi.mocked(useVisibilityRefresh);

function mockCallImpl(fn: (action: string, payload?: unknown) => Promise<unknown>): void {
  (callMock as unknown as { mockImplementation: (impl: typeof fn) => void }).mockImplementation(fn);
}

function calledWith(action: string): unknown[][] {
  return (callMock.mock.calls as unknown as [string, unknown?][]).filter(([name]) => name === action);
}

function payloadFor(action: string, index = 0): unknown {
  return calledWith(action)[index]?.[1];
}

function setBootstrap(
  options: { boot?: Bootstrap | null; status?: BootstrapStatus; error?: string | null } = {}
) {
  const boot = options.boot ?? null;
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
  return value;
}

function setBoot(boot: Bootstrap, status: BootstrapStatus = "ready"): void {
  setBootstrap({ boot, status });
}

function setSearch(search: string): void {
  window.history.replaceState({}, "", `/debts.html${search}`);
}

function renderPage() {
  return render(
    <ToastProvider>
      <DebtsPage />
    </ToastProvider>
  );
}

function membersBoot() {
  const self = makeMember({ id: "member-1", display_name: "นัท", status: "active" });
  const other = makeMember({ id: "member-2", display_name: "สมชาย", status: "active" });
  const suspended = makeMember({ id: "member-3", display_name: "มาลี", status: "suspended" });
  return makeBoot({
    member: self,
    members: [self, other, suspended],
    summary: { pending_confirmations: 2, open_debts: 4 },
  });
}

function openCreateSheet(trigger: "fab" | "topbar" = "fab"): HTMLElement {
  if (trigger === "topbar") {
    fireEvent.click(document.querySelector(".topbar .topbar-action") as HTMLButtonElement);
  } else {
    fireEvent.click(document.querySelector("#btnNewDebt") as HTMLButtonElement);
  }
  return screen.getByRole("dialog");
}

function defaultCreateResult() {
  return {
    debt: {
      debt_id: "debt-new",
      balance: 0,
      creditor_id: "member-1",
      debtor_id: "member-2",
      direction_for_actor: "receivable",
    },
  };
}

beforeEach(() => {
  bootstrapMock.mockReset();
  visibilityMock.mockReset();
  callMock.mockReset();
  goMock.mockReset();
  setSearch("");
  mockCallImpl(async (action) => {
    if (action === "debt.list") return { debts: [] };
    if (action === "summary.get") return makeSummary();
    if (action === "debt.create") return defaultCreateResult();
    return {};
  });
});

describe("DebtsPage", () => {
  it("renders only the legacy skeleton while boot is null and status is loading", () => {
    setBootstrap({ boot: null, status: "loading" });
    renderPage();

    expect(document.querySelector(".topbar")).toBeNull();
    expect(document.querySelector(".tabbar")).toBeNull();
    expect(document.querySelector("main.page")).toBeInTheDocument();
    const skeletons = Array.from(document.querySelectorAll(".skeleton")) as HTMLElement[];
    expect(skeletons.map((element) => element.style.height)).toEqual(["90px", "74px", "74px"]);
    expect(skeletons[0].style.marginTop).toBe("12px");
    expect(skeletons[0].style.marginBottom).toBe("12px");
    expect(skeletons[1].style.marginBottom).toBe("10px");
    expect(calledWith("debt.list")).toHaveLength(0);
  });

  it("renders FatalPage when the initial boot fails", () => {
    setBootstrap({ boot: null, status: "error", error: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ" });
    renderPage();

    expect(screen.getByText("เปิดแอปไม่สำเร็จ")).toBeInTheDocument();
    expect(screen.getByText("เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ")).toBeInTheDocument();
    expect(document.querySelector(".topbar")).toBeNull();
    expect(calledWith("debt.list")).toHaveLength(0);
  });

  it("renders hero, tabs with pending count, and loads debt.list for all on mount", async () => {
    setBoot(
      makeBoot({
        summary: {
          receivable: "1234.5",
          payable: 200,
          net: 1034.5,
          open_debts: "5",
          pending_confirmations: "2",
        },
      })
    );
    renderPage();

    expect(document.querySelector(".topbar h1")).toHaveTextContent("หนี้สิน");
    expect(document.querySelector(".tabbar a.tab.active")).toHaveAttribute("href", "debts.html");
    expect(document.querySelector(".topbar .topbar-action")).toHaveTextContent("＋ สร้าง");

    expect(document.querySelector("#heroWrap .hero-label")).toHaveTextContent(
      "ยอดสุทธิ (เขาติดเรา − เราติดเขา)"
    );
    expect(document.querySelector("#heroWrap .hero-amount")).toHaveTextContent("+฿1,034.50");
    expect(document.querySelector("#heroWrap .hero-meta")?.textContent).toMatch(
      /^อัปเดต \d+ \S+ \d{4}$/
    );
    const minis = Array.from(document.querySelectorAll("#heroWrap .hero-mini")).map((mini) => ({
      k: mini.querySelector(".k")?.textContent,
      v: mini.querySelector(".v")?.textContent,
    }));
    expect(minis).toEqual([
      { k: "เขาติดเรา", v: "฿1,234.50" },
      { k: "เราติดเขา", v: "฿200.00" },
    ]);

    const tabs = Array.from(document.querySelectorAll("#debtTabs button"));
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "ทั้งหมด",
      "เขาติดเรา",
      "เราติดเขา",
      "รอยืนยัน (2)",
      "ปิดแล้ว",
    ]);
    expect(tabs[0]).toHaveClass("active");
    expect(tabs[0]).toHaveAttribute("data-tab", "all");

    await waitFor(() => expect(calledWith("debt.list")).toHaveLength(1));
    expect(payloadFor("debt.list")).toEqual({ tab: "all" });
    await waitFor(() => expect(calledWith("summary.get")).toHaveLength(1));
  });

  it("hides the pending suffix when the count is zero and never counts other tabs", () => {
    setBoot(makeBoot({ summary: { open_debts: 9, pending_confirmations: 0 } }));
    renderPage();

    const tabs = Array.from(document.querySelectorAll("#debtTabs button"));
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "ทั้งหมด",
      "เขาติดเรา",
      "เราติดเขา",
      "รอยืนยัน",
      "ปิดแล้ว",
    ]);
  });

  it("starts on the valid tab from the query string and falls back to all", async () => {
    setBoot(makeBoot());
    setSearch("?tab=pending");
    const first = renderPage();

    const pending = document.querySelector('#debtTabs button[data-tab="pending"]');
    expect(pending).toHaveClass("active");
    expect(document.querySelector('#debtTabs button[data-tab="all"]')).not.toHaveClass("active");
    await waitFor(() => expect(calledWith("debt.list")).toHaveLength(1));
    expect(payloadFor("debt.list")).toEqual({ tab: "pending" });
    first.unmount();

    callMock.mockClear();
    setSearch("?tab=nope");
    renderPage();
    expect(document.querySelector('#debtTabs button[data-tab="all"]')).toHaveClass("active");
    await waitFor(() => expect(calledWith("debt.list")).toHaveLength(1));
    expect(payloadFor("debt.list")).toEqual({ tab: "all" });
  });

  it("switches tabs, replaces the URL, and reloads debt.list; re-clicking active is a no-op", async () => {
    setBoot(makeBoot());
    renderPage();
    await waitFor(() => expect(calledWith("debt.list")).toHaveLength(1));

    const replaceSpy = vi.spyOn(window.history, "replaceState");
    fireEvent.click(document.querySelector('#debtTabs button[data-tab="pending"]') as HTMLButtonElement);

    expect(document.querySelector('#debtTabs button[data-tab="pending"]')).toHaveClass("active");
    expect(document.querySelector('#debtTabs button[data-tab="all"]')).not.toHaveClass("active");
    expect(replaceSpy).toHaveBeenCalledWith(null, "", "debts.html?tab=pending");
    await waitFor(() => expect(calledWith("debt.list")).toHaveLength(2));
    expect(payloadFor("debt.list", 1)).toEqual({ tab: "pending" });

    fireEvent.click(document.querySelector('#debtTabs button[data-tab="pending"]') as HTMLButtonElement);
    expect(calledWith("debt.list")).toHaveLength(2);

    fireEvent.click(document.querySelector('#debtTabs button[data-tab="all"]') as HTMLButtonElement);
    expect(replaceSpy).toHaveBeenLastCalledWith(null, "", "debts.html");
    await waitFor(() => expect(calledWith("debt.list")).toHaveLength(3));
    expect(payloadFor("debt.list", 2)).toEqual({ tab: "all" });
    replaceSpy.mockRestore();
  });

  it("renders debt items with links, icons, copy, status chips, due date, and amount colors", async () => {
    const debts: Debt[] = [
      makeDebt({
        id: "debt-1",
        direction: "receivable",
        counterparty_name: "สมชาย",
        title: "ค่าอาหาร",
        balance: "500",
        due_date: "2026-12-20",
        status: "active",
        pending_amount: "100",
      }),
      makeDebt({
        id: "debt-2",
        direction: "payable",
        counterparty_name: "",
        title: null,
        balance: 250,
        due_date: null,
        status: "disputed",
        pending_amount: 0,
      }),
      makeDebt({
        id: "debt-3",
        direction: "payable",
        counterparty_name: "มาลี",
        title: "เงินยืม",
        balance: 120,
        due_date: null,
        status: "pending_delete",
        pending_amount: 0,
      }),
      makeDebt({
        id: "debt-4",
        direction: "receivable",
        counterparty_name: "สมชาย",
        title: "ค่าเดินทาง",
        balance: 0,
        due_date: null,
        status: "settled",
        pending_amount: 0,
      }),
    ];
    setBoot(makeBoot());
    mockCallImpl(async (action) => {
      if (action === "debt.list") return { debts };
      if (action === "summary.get") return makeSummary();
      return {};
    });
    renderPage();

    await screen.findByText(/ค่าอาหาร/);
    const items = Array.from(document.querySelectorAll("#debtList .list .item")) as HTMLElement[];
    expect(items).toHaveLength(4);

    const first = items[0];
    expect(first.tagName).toBe("A");
    expect(first).toHaveAttribute("href", "debt.html?id=debt-1");
    expect(first.querySelector(".item-icon.receivable")).toHaveTextContent("🤝");
    expect(first.querySelector(".item-title")).toHaveTextContent("สมชาย");
    expect(first.querySelector(".item-main .item-sub")).toHaveTextContent(
      "ค่าอาหาร · ครบกำหนด 20 ธ.ค. 2569"
    );
    const firstPills = first.querySelector(".pill-row") as HTMLElement;
    expect(firstPills.style.marginTop).toBe("5px");
    expect(firstPills.querySelector(".chip.warning")).toHaveTextContent("รอยืนยัน ฿100.00");
    expect(first.querySelector(".amount.receivable")).toHaveTextContent("฿500.00");
    expect(first.querySelector(".item-right .item-sub")).toHaveTextContent("เขาติดเรา");

    const second = items[1];
    expect(second).toHaveAttribute("href", "debt.html?id=debt-2");
    expect(second.querySelector(".item-icon.payable")).toHaveTextContent("💳");
    expect(second.querySelector(".item-title")).toHaveTextContent("ไม่ทราบชื่อ");
    expect(second.querySelector(".item-main .item-sub")).toHaveTextContent("ไม่ระบุ");
    expect(second.querySelector(".chip.expense")).toHaveTextContent("โต้แย้ง");
    expect(second.querySelector(".amount.payable")).toHaveTextContent("฿250.00");
    expect(second.querySelector(".item-right .item-sub")).toHaveTextContent("เราติดเขา");

    const third = items[2];
    expect(third.querySelector(".chip.expense")).toHaveTextContent("ขอลบ");
    expect(third.querySelector(".amount.payable")).toHaveTextContent("฿120.00");

    const fourth = items[3];
    expect(fourth.querySelector(".chip")).toHaveTextContent("ปิดยอด");
    expect(fourth.querySelector(".chip")).not.toHaveClass("expense", "warning");
    const settledAmount = fourth.querySelector(".amount") as HTMLElement;
    expect(settledAmount).toHaveTextContent("฿0.00");
    expect(settledAmount).not.toHaveClass("receivable", "payable");
  });

  it("shows the exact empty state for every tab and only offers create on all", async () => {
    setBoot(makeBoot());
    const expected = {
      all: ["🤝", "ยังไม่มีรายการหนี้", "สร้างรายการแรกเพื่อเริ่มติดตาม"],
      owed_to_me: ["🫱", "ยังไม่มีใครติดเรา", "เมื่อมีคนยืมเงิน เราจะแสดงที่นี่"],
      i_owe: ["💳", "เราไม่ติดใครอยู่", "ดีมาก! ไม่มีหนี้ค้างในฝั่งนี้"],
      pending: ["✅", "ไม่มีรายการรอยืนยัน", "เมื่อมีคำขอชำระหรือคำขอลบ จะแสดงที่นี่"],
      settled: ["🎉", "ยังไม่มีรายการที่ปิดแล้ว", "รายการที่ชำระครบจะย้ายมาอยู่ที่นี่"],
    } as const;

    for (const tab of ["all", "owed_to_me", "i_owe", "pending", "settled"] as const) {
      setSearch(tab === "all" ? "" : `?tab=${tab}`);
      const view = renderPage();
      await waitFor(() => expect(document.querySelector("#debtList .empty")).toBeInTheDocument());

      const empty = document.querySelector("#debtList .empty") as HTMLElement;
      const [icon, title, sub] = expected[tab];
      expect(empty.querySelector(".ico")).toHaveTextContent(icon);
      expect(empty.querySelectorAll("p")[0]).toHaveTextContent(title);
      expect(empty.querySelectorAll("p")[1]).toHaveTextContent(sub);

      const action = within(empty).queryByRole("button", { name: "สร้างรายการหนี้" });
      if (tab === "all") {
        expect(action).toBeInTheDocument();
        expect(action).toHaveClass("btn", "btn-primary", "mt");
        expect(action).toHaveAttribute("data-new-debt", "1");
      } else {
        expect(action).toBeNull();
      }
      view.unmount();
    }
  });

  it("opens the create sheet from the FAB, topbar action, and all-empty button", async () => {
    setBoot(membersBoot());
    renderPage();

    const fab = document.querySelector("#btnNewDebt") as HTMLButtonElement;
    expect(fab).toHaveAttribute("aria-label", "สร้างรายการหนี้");
    expect(fab).toHaveClass("fab");
    expect(fab).toHaveTextContent("＋");

    const topbar = document.querySelector(".topbar .topbar-action") as HTMLButtonElement;
    fireEvent.click(topbar);
    let dialog = screen.getByRole("dialog");
    expect(dialog.querySelector(".sheet-title")).toHaveTextContent("สร้างรายการหนี้");
    fireEvent.click(dialog.querySelector(".sheet-close") as HTMLButtonElement);
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(fab);
    dialog = screen.getByRole("dialog");
    expect(dialog.querySelector(".sheet-title")).toHaveTextContent("สร้างรายการหนี้");
    fireEvent.click(dialog.querySelector(".sheet-close") as HTMLButtonElement);
    expect(screen.queryByRole("dialog")).toBeNull();

    await waitFor(() =>
      expect(document.querySelector("#debtList .empty button")).toBeInTheDocument()
    );
    fireEvent.click(document.querySelector("#debtList .empty button") as HTMLButtonElement);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("shows the exact no-other-active-members warning and blocks creation", async () => {
    setBoot(
      makeBoot({
        members: [
          makeMember({ id: "member-1", status: "active" }),
          makeMember({ id: "member-2", display_name: "มาลี", status: "suspended" }),
        ],
      })
    );
    renderPage();
    const dialog = openCreateSheet();

    const warning = dialog.querySelector(".notice.warning") as HTMLElement;
    expect(warning).toBeInTheDocument();
    expect(warning.textContent).toContain("ยังไม่มีสมาชิกคนอื่นในครอบครัว");
    expect(warning.textContent).toContain(
      "ให้สมาชิกคนอื่นผูกบัญชีด้วยรหัสเชิญก่อน แล้วจึงสร้างรายการหนี้ได้"
    );
    expect(dialog.querySelector("#ndOther")).toBeNull();
    expect(dialog.querySelector("#ndSave")).toBeNull();
    expect(within(dialog).queryByRole("button", { name: "สร้างรายการหนี้" })).toBeNull();
    expect(calledWith("debt.create")).toHaveLength(0);
    await act(async () => {});
  });

  it("renders the create form with active other members and swaps the direction hint", () => {
    setBoot(membersBoot());
    renderPage();
    const dialog = openCreateSheet("topbar");

    const dirButtons = Array.from(dialog.querySelectorAll("#ndDir button"));
    expect(dirButtons.map((button) => button.textContent)).toEqual([
      "เขามาติดเรา",
      "เราไปติดเขา",
    ]);
    expect(dirButtons[0]).toHaveClass("active", "receivable");
    expect(dirButtons[1]).toHaveAttribute("data-dir", "i_owe");
    expect(dirButtons[1].className).toBe("");

    const hint = dialog.querySelector("#ndHint") as HTMLElement;
    expect(hint).toHaveClass("notice", "info");
    expect(hint.style.marginTop).toBe("12px");
    expect(hint).toHaveTextContent("อีกฝ่ายจะเป็นหนี้คุณ — คุณคือฝ่ายที่ต้องได้รับเงิน");

    const select = screen.getByLabelText("คู่กรณี") as HTMLSelectElement;
    expect(
      Array.from(select.options).map((option) => [option.value, option.textContent])
    ).toEqual([["member-2", "สมชาย"]]);
    expect(select.value).toBe("member-2");

    expect(screen.getByLabelText("จำนวนเงิน")).toHaveAttribute("placeholder", "0.00");
    expect(screen.getByLabelText("จำนวนเงิน")).toHaveAttribute("type", "number");
    expect(screen.getByLabelText("รายการ")).toHaveAttribute(
      "placeholder",
      "เช่น ค่าข้าว, เงินยืม, ค่าเดินทาง"
    );
    expect(screen.getByLabelText("รายการ")).toHaveAttribute("maxlength", "200");
    expect(screen.getByLabelText("ครบกำหนด (ไม่บังคับ)")).toHaveAttribute("type", "date");
    expect(screen.getByLabelText("หมายเหตุ")).toHaveAttribute("placeholder", "รายละเอียดเพิ่มเติม");
    expect(screen.getByLabelText("หมายเหตุ")).toHaveAttribute("maxlength", "500");

    const warning = dialog.querySelector(".notice.warning.mb") as HTMLElement;
    expect(warning.textContent?.trim()).toBe(
      "⚡ รายการมีผลทันที และคู่กรณีจะได้รับการแจ้งเตือนทางแชท หากข้อมูลไม่ถูกต้องอีกฝ่ายสามารถกด “โต้แย้ง” ได้"
    );
    expect(dialog.querySelector("#ndSave")).toHaveTextContent("สร้างรายการหนี้");

    fireEvent.click(dirButtons[1]);
    expect(dirButtons[0].className).toBe("");
    expect(dirButtons[1]).toHaveClass("active", "payable");
    expect(hint).toHaveTextContent("คุณจะเป็นหนี้อีกฝ่าย — คุณคือฝ่ายที่ต้องจ่ายคืน");

    fireEvent.click(dirButtons[0]);
    expect(dirButtons[0]).toHaveClass("active", "receivable");
    expect(dirButtons[1].className).toBe("");
    expect(hint).toHaveTextContent("อีกฝ่ายจะเป็นหนี้คุณ — คุณคือฝ่ายที่ต้องได้รับเงิน");
  });

  it("blocks invalid amounts with the exact toast and focuses the amount input", async () => {
    setBoot(membersBoot());
    renderPage();
    openCreateSheet();
    const save = document.querySelector("#ndSave") as HTMLButtonElement;
    const amount = screen.getByLabelText("จำนวนเงิน") as HTMLInputElement;

    fireEvent.click(save);
    const toast = document.querySelector("#appToast") as HTMLElement;
    expect(toast).toHaveTextContent("กรอกจำนวนเงินให้ถูกต้อง");
    expect(toast).toHaveClass("show", "error");
    expect(amount).toHaveFocus();
    expect(calledWith("debt.create")).toHaveLength(0);

    fireEvent.change(amount, { target: { value: "0" } });
    fireEvent.click(save);
    expect(document.querySelector("#appToast")).toHaveTextContent("กรอกจำนวนเงินให้ถูกต้อง");
    expect(calledWith("debt.create")).toHaveLength(0);

    fireEvent.change(amount, { target: { value: "1000001" } });
    fireEvent.click(save);
    expect(document.querySelector("#appToast")).toHaveTextContent("จำนวนเงินเกิน 1,000,000 บาท");
    expect(calledWith("debt.create")).toHaveLength(0);
    await act(async () => {});
  });

  it("creates with the exact payload, closes, toasts, and navigates after 400ms", async () => {
    vi.useFakeTimers();
    setBoot(membersBoot());

    let resolveCreate!: (value: unknown) => void;
    const pending = new Promise((resolve) => {
      resolveCreate = resolve;
    });
    mockCallImpl(async (action) => {
      if (action === "debt.list") return { debts: [] };
      if (action === "summary.get") return makeSummary();
      if (action === "debt.create") return pending;
      return {};
    });
    renderPage();
    openCreateSheet();

    fireEvent.click(document.querySelector('#ndDir button[data-dir="i_owe"]') as HTMLButtonElement);
    fireEvent.change(screen.getByLabelText("คู่กรณี"), { target: { value: "member-2" } });
    fireEvent.change(screen.getByLabelText("จำนวนเงิน"), { target: { value: "123.5" } });
    fireEvent.change(screen.getByLabelText("รายการ"), { target: { value: "  ค่าข้าว  " } });
    fireEvent.change(screen.getByLabelText("หมายเหตุ"), { target: { value: "  หมายเหตุ  " } });
    fireEvent.change(screen.getByLabelText("ครบกำหนด (ไม่บังคับ)"), {
      target: { value: "2026-12-31" },
    });

    const save = document.querySelector("#ndSave") as HTMLButtonElement;
    await act(async () => {
      fireEvent.click(save);
    });

    expect(save).toBeDisabled();
    expect(save).toHaveTextContent("กำลังสร้าง...");
    expect(calledWith("debt.create")).toHaveLength(1);
    const payload = payloadFor("debt.create");
    expect(payload).toEqual({
      otherMemberId: "member-2",
      direction: "i_owe",
      amount: 123.5,
      title: "ค่าข้าว",
      note: "หมายเหตุ",
      dueDate: "2026-12-31",
    });
    expect(Object.keys(payload as object)).toEqual([
      "otherMemberId",
      "direction",
      "amount",
      "title",
      "note",
      "dueDate",
    ]);

    await act(async () => {
      resolveCreate(defaultCreateResult());
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.queryByRole("dialog")).toBeNull();
    const toast = document.querySelector("#appToast") as HTMLElement;
    expect(toast).toHaveTextContent("สร้างรายการแล้ว ✅");
    expect(toast).toHaveClass("show");
    expect(toast).not.toHaveClass("error");

    expect(goMock).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(399);
    });
    expect(goMock).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(goMock).toHaveBeenCalledWith("debt.html?id=debt-new");
  });

  it("converts empty optional fields to null and falls back to debts.html when no id returned", async () => {
    vi.useFakeTimers();
    setBoot(membersBoot());
    mockCallImpl(async (action) => {
      if (action === "debt.list") return { debts: [] };
      if (action === "summary.get") return makeSummary();
      if (action === "debt.create") return {};
      return {};
    });
    renderPage();
    openCreateSheet();

    fireEvent.change(screen.getByLabelText("จำนวนเงิน"), { target: { value: "50" } });
    fireEvent.change(screen.getByLabelText("รายการ"), { target: { value: "   " } });
    fireEvent.change(screen.getByLabelText("หมายเหตุ"), { target: { value: "  " } });
    fireEvent.change(screen.getByLabelText("ครบกำหนด (ไม่บังคับ)"), { target: { value: "" } });

    await act(async () => {
      fireEvent.click(document.querySelector("#ndSave") as HTMLButtonElement);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(payloadFor("debt.create")).toEqual({
      otherMemberId: "member-2",
      direction: "owed_to_me",
      amount: 50,
      title: null,
      note: null,
      dueDate: null,
    });

    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(goMock).toHaveBeenCalledWith("debts.html");
  });

  it("re-enables the save button, toasts, and does not navigate when create fails", async () => {
    setBoot(membersBoot());
    mockCallImpl(async (action) => {
      if (action === "debt.list") return { debts: [] };
      if (action === "summary.get") return makeSummary();
      if (action === "debt.create") throw new Error("สร้างรายการไม่สำเร็จ");
      return {};
    });
    renderPage();
    openCreateSheet();

    fireEvent.change(screen.getByLabelText("จำนวนเงิน"), { target: { value: "50" } });
    const save = document.querySelector("#ndSave") as HTMLButtonElement;
    fireEvent.click(save);

    await waitFor(() => expect(save).not.toBeDisabled());
    expect(save).toHaveTextContent("สร้างรายการหนี้");
    const toast = document.querySelector("#appToast") as HTMLElement;
    expect(toast).toHaveTextContent("สร้างรายการไม่สำเร็จ");
    expect(toast).toHaveClass("show", "error");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(goMock).not.toHaveBeenCalled();
  });

  it("refreshes the hero from summary.get and failure is silently ignored", async () => {
    setBoot(makeBoot({ summary: { receivable: 0, payable: 0, net: 0 } }));
    const updated = makeSummary({
      receivable: "500",
      payable: "100",
      net: 400,
      pending_confirmations: 2,
      open_debts: 3,
    });
    mockCallImpl(async (action) => {
      if (action === "debt.list") return { debts: [] };
      if (action === "summary.get") return updated;
      return {};
    });
    const success = renderPage();

    await waitFor(() =>
      expect(document.querySelector("#heroWrap .hero-amount")).toHaveTextContent("+฿400.00")
    );
    const minis = Array.from(document.querySelectorAll("#heroWrap .hero-mini")).map((mini) => ({
      k: mini.querySelector(".k")?.textContent,
      v: mini.querySelector(".v")?.textContent,
    }));
    expect(minis).toEqual([
      { k: "เขาติดเรา", v: "฿500.00" },
      { k: "เราติดเขา", v: "฿100.00" },
    ]);
    expect(screen.getByText("รอยืนยัน (2)")).toBeInTheDocument();
    success.unmount();

    callMock.mockClear();
    setBoot(makeBoot({ summary: { receivable: 10, payable: 0, net: 10 } }));
    mockCallImpl(async (action) => {
      if (action === "debt.list") return { debts: [] };
      if (action === "summary.get") throw new Error("summary down");
      return {};
    });
    renderPage();
    await waitFor(() => expect(calledWith("summary.get")).toHaveLength(1));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(document.querySelector("#heroWrap .hero-amount")).toHaveTextContent("+฿10.00");
    const toast = document.querySelector("#appToast") as HTMLElement;
    expect(toast).not.toHaveClass("show");
    expect(toast.textContent).not.toContain("summary down");
  });

  it("shows a toast and empty list when the initial debt.list fails", async () => {
    setBoot(makeBoot());
    mockCallImpl(async (action) => {
      if (action === "debt.list") throw new Error("โหลดหนี้ไม่สำเร็จ");
      if (action === "summary.get") return makeSummary();
      return {};
    });
    renderPage();

    await waitFor(() => {
      const toast = document.querySelector("#appToast") as HTMLElement;
      expect(toast).toHaveTextContent("โหลดหนี้ไม่สำเร็จ");
      expect(toast).toHaveClass("show", "error");
    });
    const empty = document.querySelector("#debtList .empty") as HTMLElement;
    expect(empty).toBeInTheDocument();
    expect(empty.querySelector(".ico")).toHaveTextContent("🤝");
    expect(empty.querySelector("p.bold")).toHaveTextContent("ยังไม่มีรายการหนี้");
    expect(screen.queryByText("เปิดแอปไม่สำเร็จ")).toBeNull();
    expect(document.querySelector(".topbar h1")).toHaveTextContent("หนี้สิน");
  });

  it("registers a 20-second visibility refresh that reloads the current tab and summary", async () => {
    setBoot(makeBoot());
    renderPage();
    await waitFor(() => expect(calledWith("debt.list")).toHaveLength(1));
    await waitFor(() => expect(calledWith("summary.get")).toHaveLength(1));

    expect(visibilityMock).toHaveBeenCalledTimes(1);
    const [callback, interval] = visibilityMock.mock.calls[0] as [
      () => Promise<void> | void,
      number,
    ];
    expect(interval).toBe(20_000);

    await act(async () => {
      await callback();
    });
    expect(calledWith("debt.list")).toHaveLength(2);
    expect(payloadFor("debt.list", 1)).toEqual({ tab: "all" });
    expect(calledWith("summary.get")).toHaveLength(2);

    fireEvent.click(document.querySelector('#debtTabs button[data-tab="pending"]') as HTMLButtonElement);
    await waitFor(() => expect(calledWith("debt.list")).toHaveLength(3));

    await act(async () => {
      await callback();
    });
    expect(calledWith("debt.list")).toHaveLength(4);
    expect(payloadFor("debt.list", 3)).toEqual({ tab: "pending" });
    expect(calledWith("summary.get")).toHaveLength(3);
  });
});
