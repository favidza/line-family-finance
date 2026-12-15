import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../app/ToastProvider";
import { useBootstrap } from "../hooks/useBootstrap";
import type { BootstrapStatus, UseBootstrapResult } from "../hooks/useBootstrap";
import { useVisibilityRefresh } from "../hooks/useVisibilityRefresh";
import { call } from "../lib/api";
import type { Bootstrap, Notification } from "../lib/types";
import { makeBoot, makeNotification, makeTransaction } from "../test/fixtures";
import { DashboardPage, NOTI_TEXT, notiText } from "./DashboardPage";

vi.mock("../lib/api", () => ({ call: vi.fn() }));
vi.mock("../hooks/useBootstrap", () => ({ useBootstrap: vi.fn() }));
vi.mock("../hooks/useVisibilityRefresh", () => ({ useVisibilityRefresh: vi.fn() }));

const callMock = vi.mocked(call);
const bootstrapMock = vi.mocked(useBootstrap);
const visibilityMock = vi.mocked(useVisibilityRefresh);

function mockCallImpl(fn: (action: string, payload?: unknown) => Promise<unknown>): void {
  (callMock as unknown as { mockImplementation: (impl: typeof fn) => void }).mockImplementation(fn);
}

function calledWith(action: string): unknown[][] {
  return (callMock.mock.calls as unknown as [string, unknown?][]).filter(([name]) => name === action);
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
  return { value, refresh, update };
}

function renderPage() {
  return render(
    <ToastProvider>
      <DashboardPage />
    </ToastProvider>
  );
}

function sectionByTitle(title: string): HTMLElement | undefined {
  return Array.from(document.querySelectorAll(".section")).find(
    (section) => section.querySelector(".section-title")?.textContent === title
  ) as HTMLElement | undefined;
}

function statValue(label: string): string | null {
  const stat = Array.from(document.querySelectorAll(".stat")).find(
    (element) => element.querySelector(".k")?.textContent === label
  );
  return stat?.querySelector(".v")?.textContent ?? null;
}

beforeEach(() => {
  bootstrapMock.mockReset();
  visibilityMock.mockReset();
  callMock.mockReset();
  mockCallImpl(async (action) => {
    if (action === "tx.list") return { transactions: [], total: 0 };
    if (action === "notif.read") return { read: true };
    return {};
  });
});

describe("DashboardPage", () => {
  it("renders only the legacy skeleton while boot is null and status is loading", () => {
    setBootstrap({ boot: null, status: "loading" });
    renderPage();

    expect(document.querySelector(".topbar")).toBeNull();
    expect(document.querySelector(".tabbar")).toBeNull();
    expect(document.querySelector("main.page")).toBeInTheDocument();
    const skeletons = Array.from(document.querySelectorAll(".skeleton")) as HTMLElement[];
    expect(skeletons.map((element) => element.style.height)).toEqual(["190px", "90px", "220px"]);
    expect(skeletons[0].style.borderRadius).toBe("26px");
  });

  it("renders greeting, net, receivable, payable, month totals, and quick links", () => {
    setBootstrap({
      boot: makeBoot({
        member: { display_name: "นัท", picture_url: null },
        summary: {
          receivable: "1234.5",
          payable: 200,
          net: 1034.5,
          month: { start: "2026-12-01", income: "30000", expense: "12500.5", balance: "17499.5" },
        },
      }),
    });
    renderPage();

    expect(document.querySelector(".topbar h1")).toHaveTextContent("สมุดบัญชีครอบครัว");
    expect(document.querySelector(".tabbar a.tab.active")).toHaveAttribute("href", "index.html");
    expect(screen.getByText("สวัสดี")).toBeInTheDocument();
    expect(screen.getByText("นัท 👋")).toBeInTheDocument();
    expect(document.querySelector(".avatar")).toHaveStyle({ width: "42px", height: "42px" });

    expect(screen.getByText("ยอดสุทธิ (เขาติดเรา − เราติดเขา)")).toBeInTheDocument();
    expect(screen.getByText("+฿1,034.50")).toBeInTheDocument();
    expect(document.querySelector(".hero-meta")?.textContent).toMatch(/^อัปเดต \d+ \S+ \d{4}$/);

    const minis = Array.from(document.querySelectorAll(".hero-mini")).map((mini) => ({
      k: mini.querySelector(".k")?.textContent,
      v: mini.querySelector(".v")?.textContent,
    }));
    expect(minis).toEqual([
      { k: "เขาติดเรา", v: "฿1,234.50" },
      { k: "เราติดเขา", v: "฿200.00" },
    ]);

    expect(statValue("รายรับเดือนนี้")).toBe("฿30,000.00");
    expect(statValue("รายจ่ายเดือนนี้")).toBe("฿12,500.50");

    const expenseLink = screen.getByText("บันทึกรายจ่าย").closest("a");
    expect(expenseLink).toHaveAttribute("href", "tx.html");
    expect(expenseLink).toHaveTextContent("💸 เร็ว ๆ");
    const incomeLink = screen.getByText("บันทึกรายรับ").closest("a");
    expect(incomeLink).toHaveAttribute("href", "tx.html?type=income");
    expect(incomeLink).toHaveTextContent("💰 เร็ว ๆ");
  });

  it("shows the pending notice only when pending confirmations are positive", () => {
    setBootstrap({ boot: makeBoot({ summary: { pending_confirmations: "2" } }) });
    const { unmount } = renderPage();

    const link = screen.getByRole("link", { name: /มี 2 คำขอชำระที่รอคุณยืนยัน/ });
    expect(link).toHaveAttribute("href", "debts.html?tab=pending");
    expect(link).toHaveClass("notice", "info");
    expect(link.querySelector("b")).toHaveTextContent("2");
    expect(link.textContent?.trim()).toBe("🔔 มี 2 คำขอชำระที่รอคุณยืนยัน — แตะเพื่อตรวจสอบ");
    unmount();

    setBootstrap({ boot: makeBoot({ summary: { pending_confirmations: 0 } }) });
    renderPage();
    expect(screen.queryByText(/คำขอชำระที่รอคุณยืนยัน/)).toBeNull();
  });

  it("uses boot.recent_transactions without calling tx.list when the key is present", async () => {
    const boot = makeBoot({
      recent_transactions: [
        makeTransaction({
          id: "t1",
          type: "expense",
          amount: 120,
          note: "ข้าวมันไก่",
          category_name: "อาหาร",
          tx_date: "2026-12-05",
        }),
      ],
    });
    setBootstrap({ boot });
    renderPage();

    const item = screen.getByText("ข้าวมันไก่").closest("a");
    expect(item).toHaveAttribute("href", "tx.html?id=t1");
    expect(item?.querySelector(".item-icon.expense")).toHaveTextContent("💸");
    expect(item?.textContent).toContain("5 ธ.ค. 2569 · อาหาร");
    expect(item?.querySelector(".amount.expense")?.textContent).toBe("−฿120.00");
    expect(item?.querySelector(".item-title")).toHaveTextContent("ข้าวมันไก่");

    const recentSection = sectionByTitle("รายการล่าสุด");
    const viewAll = recentSection?.querySelector(".section-head a.section-link");
    expect(viewAll).toHaveAttribute("href", "tx.html?view=list");
    expect(viewAll).toHaveTextContent("ดูทั้งหมด");

    await act(async () => {});
    expect(calledWith("tx.list")).toHaveLength(0);
  });

  it("uses an empty recent_transactions array and links the empty state to tx.html", async () => {
    setBootstrap({ boot: makeBoot({ recent_transactions: [] }) });
    renderPage();

    expect(screen.getByText("ยังไม่มีรายการ")).toBeInTheDocument();
    expect(document.querySelector("#recentList .empty .ico")).toHaveTextContent("📋");
    const action = screen.getByRole("link", { name: "บันทึกรายการแรก" });
    expect(action).toHaveAttribute("href", "tx.html");
    expect(action).toHaveClass("btn", "btn-primary", "mt");

    await act(async () => {});
    expect(calledWith("tx.list")).toHaveLength(0);
  });

  it("calls tx.list once with limit 5 when recent_transactions is absent", async () => {
    const boot = makeBoot();
    delete boot.recent_transactions;
    setBootstrap({ boot });
    mockCallImpl(async (action, payload) => {
      if (action === "tx.list") {
        expect(payload).toEqual({ limit: 5 });
        return {
          transactions: [
            makeTransaction({
              id: "t-fallback",
              type: "income",
              amount: 500,
              note: "เงินคืน",
              category_name: null,
              tx_date: "2026-12-06",
            }),
          ],
          total: 1,
        };
      }
      if (action === "notif.read") return { read: true };
      return {};
    });
    renderPage();

    const item = await screen.findByText("เงินคืน").then((el) => el.closest("a"));
    expect(item).toHaveAttribute("href", "tx.html?id=t-fallback");
    expect(item?.querySelector(".item-icon.income")).toHaveTextContent("💰");
    expect(item?.textContent).toContain("6 ธ.ค. 2569 · ไม่ระบุ");
    expect(item?.querySelector(".amount.income")?.textContent).toBe("+฿500.00");
    expect(calledWith("tx.list")).toHaveLength(1);

    fireEvent.click(document.querySelector(".topbar .topbar-action") as HTMLButtonElement);
    await waitFor(() => expect(calledWith("notif.read")).toHaveLength(1));
    await act(async () => {});
    expect(calledWith("tx.list")).toHaveLength(1);
  });

  it("renders top debtors with due date, amount, and detail links", () => {
    setBootstrap({
      boot: makeBoot({
        summary: {
          top_debtors: [
            { debt_id: "debt-1", name: "สมชาย", amount: "500", due_date: "2026-12-20" },
            { debt_id: "debt-2", name: "มาลี", amount: 1200.5, due_date: null },
          ],
        },
      }),
    });
    renderPage();

    const first = screen.getByRole("link", { name: /สมชาย/ });
    expect(first).toHaveAttribute("href", "debt.html?id=debt-1");
    expect(first.querySelector(".item-icon.receivable")).toHaveTextContent("🤝");
    expect(first).toHaveTextContent("ครบกำหนด 20 ธ.ค. 2569");
    expect(first.querySelector(".amount.receivable")).toHaveTextContent("฿500.00");
    expect(first.querySelector(".chev")).toHaveTextContent("›");

    const second = screen.getByRole("link", { name: /มาลี/ });
    expect(second).toHaveAttribute("href", "debt.html?id=debt-2");
    expect(second).toHaveTextContent("ไม่กำหนดวัน");
    expect(second.querySelector(".amount.receivable")).toHaveTextContent("฿1,200.50");

    const section = sectionByTitle("เขาติดเรา");
    expect(section?.querySelector(".section-title")).toHaveTextContent("เขาติดเรา");
    const viewAll = section?.querySelector(".section-head a.section-link");
    expect(viewAll).toHaveAttribute("href", "debts.html");
    expect(viewAll).toHaveTextContent("ดูทั้งหมด");
  });

  it("hides the เขาติดเรา section when there are no top debtors", () => {
    setBootstrap({ boot: makeBoot() });
    renderPage();

    const titles = Array.from(document.querySelectorAll(".section-title")).map(
      (element) => element.textContent
    );
    expect(titles).not.toContain("เขาติดเรา");
  });

  it("renders category and monthly charts as SVG, never canvas", () => {
    setBootstrap({
      boot: makeBoot({
        summary: {
          expense_by_category: [
            { name: "อาหาร", amount: 400 },
            { name: "เดินทาง", amount: "600" },
          ],
          monthly: [
            { month: "2026-11", income: 1000, expense: 500 },
            { month: "2026-12", income: "3000", expense: "1200" },
          ],
        },
      }),
    });
    renderPage();

    expect(document.querySelector("canvas")).toBeNull();
    expect(document.querySelectorAll("svg").length).toBeGreaterThanOrEqual(2);

    const category = sectionByTitle("รายจ่ายตามหมวด");
    expect(category?.querySelector(".chart-wrap.sm svg")).toBeInTheDocument();
    expect(category?.textContent).toContain("อาหาร");
    const link = category?.querySelector(".section-head a.section-link");
    expect(link).toHaveAttribute("href", "tx.html?view=list");
    expect(link).toHaveTextContent("ดูรายการ");

    const monthly = sectionByTitle("รายรับ–รายจ่าย 6 เดือน");
    expect(monthly?.querySelector(".chart-wrap svg")).toBeInTheDocument();
  });

  it("shows the exact category empty state when there is no expense", () => {
    setBootstrap({ boot: makeBoot({ summary: { expense_by_category: [] } }) });
    renderPage();

    const section = sectionByTitle("รายจ่ายตามหมวด");
    expect(section?.querySelector(".chart-wrap")).toBeNull();
    expect(section?.querySelector(".empty .ico")).toHaveTextContent("🧾");
    expect(section?.querySelector(".empty p.bold")).toHaveTextContent("ยังไม่มีรายจ่ายเดือนนี้");
    expect(section?.textContent).toContain("เริ่มบันทึกรายการแรกได้เลย");
  });

  it("maps all 13 legacy notification kinds with kind fallback", () => {
    expect(NOTI_TEXT).toEqual({
      debt_created: "มีรายการหนี้ใหม่",
      charge_added: "มียอดหนี้เพิ่ม",
      settle_request: "มีคำขอชำระเงินรอยืนยัน",
      settle_approved: "คำขอชำระได้รับการยืนยัน",
      settle_rejected: "คำขอชำระถูกปฏิเสธ",
      settle_cancelled: "คำขอชำระถูกยกเลิก",
      delete_request: "มีคำขอลบรายการ",
      delete_approved: "รายการถูกลบ",
      delete_rejected: "การขอลบถูกปฏิเสธ",
      dispute_notice: "มีข้อโต้แย้ง",
      dispute_resolved: "ข้อโต้แย้งถูกตัดสินแล้ว",
      due_reminder: "ใกล้ถึงกำหนดชำระ",
      daily_nudge: "เตือนบันทึกรายรับ–รายจ่าย",
    });
    expect(notiText("debt_created")).toBe("มีรายการหนี้ใหม่");
    expect(notiText("unknown_kind")).toBe("unknown_kind");
  });

  it("previews 3 notifications with unread chips and marks them read from the sheet", async () => {
    const notifications: Notification[] = [
      makeNotification({
        id: "n1",
        kind: "debt_created",
        read_at: null,
        created_at: "2026-12-05T07:05:00Z",
      }),
      makeNotification({
        id: "n2",
        kind: "charge_added",
        read_at: "2026-12-05T08:00:00Z",
        created_at: "2026-12-04T07:05:00Z",
      }),
      makeNotification({
        id: "n3",
        kind: "settle_request",
        read_at: null,
        created_at: "2026-12-03T07:05:00Z",
      }),
      makeNotification({
        id: "n4",
        kind: "settle_approved",
        read_at: null,
        created_at: "2026-12-02T07:05:00Z",
      }),
    ];
    const boot = makeBoot({ unread: 3, notifications });
    const { update } = setBootstrap({ boot });
    renderPage();

    const previewRows = Array.from(document.querySelectorAll("#notiPreview [data-noti]"));
    expect(previewRows).toHaveLength(3);
    expect(previewRows.map((row) => row.querySelector(".name")?.textContent)).toEqual([
      "มีรายการหนี้ใหม่",
      "มียอดหนี้เพิ่ม",
      "มีคำขอชำระเงินรอยืนยัน",
    ]);
    expect(previewRows[0].querySelector(".sub")?.textContent).toBe("05 Dec 14:05");
    expect(previewRows[0].querySelector(".item-icon")).toHaveTextContent("🔔");
    expect(previewRows[0].querySelector(".chip.primary")).toHaveTextContent("ใหม่");
    expect(previewRows[1].querySelector(".chip")).toBeNull();
    expect(previewRows[2].querySelector(".chip.primary")).toHaveTextContent("ใหม่");
    expect(screen.getByText("การแจ้งเตือน")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "อ่านทั้งหมด" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("การแจ้งเตือน")).toBeInTheDocument();
    expect(dialog.querySelectorAll(".list .item")).toHaveLength(4);
    expect(calledWith("notif.read")).toHaveLength(1);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "อ่านทั้งหมดแล้ว" })).toBeInTheDocument()
    );
    expect(update).toHaveBeenCalledTimes(1);
    const updater = (update.mock.calls[0] as unknown as [(prev: Bootstrap) => Bootstrap])[0];
    const next = updater(boot);
    expect(next.unread).toBe(0);
    expect(next.member).toBe(boot.member);
    await waitFor(() => expect(screen.queryAllByText("ใหม่")).toHaveLength(0));
    expect(document.querySelectorAll("[data-noti] .chip")).toHaveLength(0);
  });

  it("opens the notification sheet from the topbar bell and ignores notif.read errors", async () => {
    setBootstrap({
      boot: makeBoot({ unread: 1, notifications: [makeNotification()] }),
    });
    mockCallImpl(async (action) => {
      if (action === "notif.read") throw new Error("network");
      return {};
    });
    renderPage();

    const bell = document.querySelector(".topbar .topbar-action") as HTMLButtonElement;
    expect(bell).toHaveTextContent("🔔");
    fireEvent.click(bell);
    expect(screen.getByRole("dialog")).toHaveTextContent("การแจ้งเตือน");
    await act(async () => {});

    expect(screen.getByRole("button", { name: "อ่านทั้งหมด" })).toBeInTheDocument();
    expect(document.querySelector("#appToast")?.className).not.toContain("show");
    expect(document.querySelectorAll("[data-noti] .chip")).toHaveLength(1);
  });

  it("renders the empty notification messages in the preview and sheet", () => {
    setBootstrap({ boot: makeBoot({ notifications: [] }) });
    renderPage();

    expect(screen.getByText("ยังไม่มีการแจ้งเตือน")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "อ่านทั้งหมด" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("ยังไม่มีการแจ้งเตือน")).toBeInTheDocument();
    expect(dialog.querySelector(".empty .ico")).toHaveTextContent("🔔");
  });

  it("renders FatalPage when the initial load fails with no boot", () => {
    setBootstrap({ boot: null, status: "error", error: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ" });
    renderPage();

    expect(screen.getByText("เปิดแอปไม่สำเร็จ")).toBeInTheDocument();
    expect(screen.getByText("เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ")).toBeInTheDocument();
    expect(document.querySelector(".topbar")).toBeNull();
    expect(document.querySelector(".tabbar")).toBeNull();
  });

  it("keeps the cached dashboard and shows a toast when a refresh fails", async () => {
    setBootstrap({ boot: makeBoot(), status: "ready", error: "connection lost" });
    renderPage();

    expect(document.querySelector(".topbar")).toBeInTheDocument();
    expect(screen.getByText("สวัสดี")).toBeInTheDocument();
    await waitFor(() => {
      const toast = document.querySelector("#appToast");
      expect(toast).toHaveTextContent("connection lost");
      expect(toast).toHaveClass("show", "error");
    });
  });

  it("registers a 30-second visibility refresh that calls refresh and toasts errors", async () => {
    const { refresh } = setBootstrap({ boot: makeBoot(), status: "ready" });
    renderPage();

    expect(visibilityMock).toHaveBeenCalledTimes(1);
    const [callback, interval] = visibilityMock.mock.calls[0] as [
      () => Promise<void> | void,
      number,
    ];
    expect(interval).toBe(30_000);
    await act(async () => {
      await callback();
    });
    expect(refresh).toHaveBeenCalledTimes(1);

    refresh.mockRejectedValueOnce(new Error("refresh failed"));
    await act(async () => {
      await callback();
    });
    expect(refresh).toHaveBeenCalledTimes(2);
    await waitFor(() =>
      expect(document.querySelector("#appToast")).toHaveTextContent("refresh failed")
    );
  });
});
