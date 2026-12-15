import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../app/ToastProvider";
import { useBootstrap } from "../hooks/useBootstrap";
import type { BootstrapStatus, UseBootstrapResult } from "../hooks/useBootstrap";
import { useVisibilityRefresh } from "../hooks/useVisibilityRefresh";
import { call } from "../lib/api";
import type {
  Bootstrap,
  DebtDetail,
  DebtEntry,
  DebtRequest,
  Member,
} from "../lib/types";
import { makeBoot, makeDebt, makeDebtDetail, makeMember } from "../test/fixtures";
import { DebtPage } from "./DebtPage";

const { goMock } = vi.hoisted(() => ({ goMock: vi.fn() }));

vi.mock("../lib/api", () => ({ call: vi.fn() }));
vi.mock("../hooks/useBootstrap", () => ({ useBootstrap: vi.fn() }));
vi.mock("../hooks/useVisibilityRefresh", () => ({ useVisibilityRefresh: vi.fn() }));
vi.mock("../lib/uuid", () => ({ uuid: vi.fn(() => "uuid-1") }));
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

const member1 = makeMember({ id: "member-1", display_name: "นัท", role: "admin" });
const member2 = makeMember({ id: "member-2", display_name: "สมชาย", role: "member" });
const member3 = makeMember({ id: "member-3", display_name: "มาลี", role: "member" });

function mockCallImpl(fn: (action: string, payload?: unknown) => Promise<unknown>): void {
  (callMock as unknown as { mockImplementation: (impl: typeof fn) => void }).mockImplementation(fn);
}

function calledWith(action: string): unknown[][] {
  return (callMock.mock.calls as unknown as [string, unknown?][]).filter(([name]) => name === action);
}

function payloadFor(action: string, index = 0): unknown {
  return calledWith(action)[index]?.[1];
}

function setBoot(boot: Bootstrap | null, options: { status?: BootstrapStatus; error?: string | null } = {}) {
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

function defaultBoot(me: Member = member1): Bootstrap {
  return makeBoot({ member: me, members: [member1, member2, member3] });
}

function entry(overrides: Partial<DebtEntry> = {}): DebtEntry {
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

function request(overrides: Partial<DebtRequest> = {}): DebtRequest {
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

function setSearch(search: string): void {
  window.history.replaceState({}, "", `/debt.html${search}`);
}

function renderPage() {
  return render(
    <ToastProvider>
      <DebtPage />
    </ToastProvider>
  );
}

function normalizedText(el: Element | null): string {
  return (el?.textContent ?? "").replace(/\s+/g, " ").trim();
}

let currentDetail: DebtDetail;
let handlers: Record<string, (payload: unknown) => unknown>;
let failDetail: string | null;

function setupMocks(): void {
  handlers = {};
  failDetail = null;
  mockCallImpl(async (action, payload) => {
    if (action === "debt.detail") {
      if (failDetail) throw new Error(failDetail);
      return currentDetail;
    }
    const handler = handlers[action];
    if (handler) return handler(payload);
    return {};
  });
}

async function renderDetail(
  detail: DebtDetail,
  boot: Bootstrap = defaultBoot()
): Promise<ReturnType<typeof render>> {
  currentDetail = detail;
  setBoot(boot);
  setSearch("?id=debt-1");
  const view = renderPage();
  await waitFor(() => expect(calledWith("debt.detail")).toHaveLength(1));
  await waitFor(() => expect(document.querySelector(".hero")).toBeInTheDocument());
  return view;
}

beforeEach(() => {
  bootstrapMock.mockReset();
  visibilityMock.mockReset();
  callMock.mockReset();
  goMock.mockReset();
  setupMocks();
  setSearch("");
});

describe("DebtPage shell and errors", () => {
  it("renders the missing-id empty state without loading bootstrap or detail", () => {
    renderPage();

    expect(bootstrapMock).not.toHaveBeenCalled();
    expect(calledWith("debt.detail")).toHaveLength(0);
    expect(document.querySelector(".topbar h1")).toHaveTextContent("รายละเอียดหนี้");
    expect(document.querySelector(".topbar .back-btn")).toHaveAttribute("aria-label", "ย้อนกลับ");
    expect(document.querySelector(".tabbar a.tab.active")).toHaveAttribute("href", "debts.html");
    const empty = document.querySelector("main.page .empty") as HTMLElement;
    expect(empty.querySelector(".ico")).toHaveTextContent("⚠️");
    expect(empty.querySelector("p.bold")).toHaveTextContent("ไม่พบรายการ");
    expect(empty.querySelectorAll("p")[1]).toHaveTextContent("ลิงก์อาจไม่ถูกต้อง");
    const link = empty.querySelector("a") as HTMLAnchorElement;
    expect(link).toHaveTextContent("กลับไปหนี้สิน");
    expect(link).toHaveClass("btn", "btn-primary", "mt");
    expect(link).toHaveAttribute("href", "debts.html");
  });

  it("renders the fetch error empty state with the message and debts link", async () => {
    currentDetail = detailWith();
    failDetail = "ไม่พบรายการหนี้";
    setBoot(defaultBoot());
    setSearch("?id=debt-1");
    renderPage();

    await waitFor(() => expect(document.querySelector(".empty")).toBeInTheDocument());
    expect(document.querySelector(".topbar h1")).toHaveTextContent("รายละเอียดหนี้");
    expect(document.querySelector(".topbar .back-btn")).toBeInTheDocument();
    expect(document.querySelector(".tabbar a.tab.active")).toHaveAttribute("href", "debts.html");
    const empty = document.querySelector("main.page .empty") as HTMLElement;
    expect(empty.querySelector(".ico")).toHaveTextContent("⚠️");
    expect(empty.querySelector("p.bold")).toHaveTextContent("เปิดรายการไม่สำเร็จ");
    expect(empty.querySelectorAll("p")[1]).toHaveTextContent("ไม่พบรายการหนี้");
    const link = empty.querySelector("a") as HTMLAnchorElement;
    expect(link).toHaveTextContent("กลับไปหนี้สิน");
    expect(link).toHaveAttribute("href", "debts.html");
    expect(payloadFor("debt.detail")).toEqual({ id: "debt-1" });
  });

  it("shows the legacy skeleton while bootstrap is pending with an id", () => {
    setBoot(null, { status: "loading" });
    setSearch("?id=debt-1");
    renderPage();

    expect(calledWith("debt.detail")).toHaveLength(0);
    const skeletons = Array.from(document.querySelectorAll(".skeleton")) as HTMLElement[];
    expect(skeletons).toHaveLength(2);
    expect(skeletons[0].style.height).toBe("190px");
    expect(skeletons[0].style.borderRadius).toBe("26px");
    expect(skeletons[0].style.marginTop).toBe("12px");
    expect(skeletons[1].style.height).toBe("250px");
    expect(skeletons[1].style.marginTop).toBe("14px");
  });
});

describe("DebtPage hero, pending boxes, info, and timeline", () => {
  it("renders the receivable hero, info card, due date, and party footer", async () => {
    await renderDetail(
      detailWith(
        {
          entries: [],
          requests: [],
        },
        {
          title: "ค่าอาหาร",
          balance: "500",
          due_date: "2026-12-25",
          note: "มื้อกลางวัน",
          created_at: "2026-12-01T04:00:00.000Z",
          created_by: "member-1",
        }
      )
    );

    const hero = document.querySelector(".hero") as HTMLElement;
    expect(hero.getAttribute("style")).toContain(
      "linear-gradient(135deg, rgb(59, 130, 246) 0%, rgb(37, 99, 235) 48%, rgb(30, 64, 175) 100%)"
    );
    expect(hero.querySelector(".hero-label")).toHaveTextContent("เขาติดเรา");
    expect(hero.querySelector(".chip")).toHaveTextContent("ใช้งาน");
    expect(hero.querySelector(".chip")!.getAttribute("style")).toContain(
      "rgba(255, 255, 255, 0.2)"
    );
    expect(hero.querySelector(".hero-amount")).toHaveTextContent("฿500.00");
    expect(hero.querySelector(".hero-meta")).toHaveTextContent("สมชาย ต้องจ่ายคุณ");
    const minis = Array.from(hero.querySelectorAll(".hero-mini")).map((mini) => ({
      k: mini.querySelector(".k")?.textContent,
      v: mini.querySelector(".v")?.textContent,
      size: (mini.querySelector(".v") as HTMLElement).style.fontSize,
    }));
    expect(minis).toEqual([
      { k: "คู่กรณี", v: "สมชาย", size: "14px" },
      { k: "ครบกำหนด", v: "25 ธ.ค. 2569", size: "13px" },
    ]);

    const cards = Array.from(document.querySelectorAll(".card")) as HTMLElement[];
    const info = cards[1];
    expect(info.querySelector(".card-title")).toHaveTextContent("รายละเอียด");
    const kvs = Array.from(info.querySelectorAll(".kv")).map((kv) => [
      kv.querySelector(".k")?.textContent,
      kv.querySelector(".v")?.textContent,
    ]);
    expect(kvs).toEqual([
      ["รายการ", "ค่าอาหาร"],
      ["เจ้าหนี้", "นัท"],
      ["ลูกหนี้", "สมชาย"],
      ["สร้างโดย", "นัท"],
      ["สร้างเมื่อ", "1 ธ.ค. 2569 · 11:00"],
      ["ครบกำหนด", "25 ธ.ค. 2569"],
    ]);
    expect(info.querySelector(".divider")).toBeInTheDocument();
    expect(info.querySelector(".small.muted")).toHaveTextContent("มื้อกลางวัน");

    const footer = document.querySelector("main.page > .center.tiny.muted") as HTMLElement;
    expect(footer).toHaveTextContent("รายการนี้มีผลกับทั้งสองฝ่ายทันทีเมื่อสร้าง");
    expect(footer.style.marginBottom).toBe("16px");
  });

  it("renders the payable hero and settled state copy", async () => {
    const view = await renderDetail(
      detailWith({}, { balance: 250, due_date: null }),
      defaultBoot(member2)
    );
    let hero = document.querySelector(".hero") as HTMLElement;
    expect(hero.getAttribute("style")).toContain(
      "linear-gradient(135deg, rgb(251, 146, 60) 0%, rgb(234, 88, 12) 48%, rgb(154, 52, 18) 100%)"
    );
    expect(hero.querySelector(".hero-label")).toHaveTextContent("เราติดเขา");
    expect(hero.querySelector(".hero-meta")).toHaveTextContent("คุณต้องจ่าย นัท");
    expect(hero.querySelectorAll(".hero-mini .v")[1]).toHaveTextContent("ไม่กำหนด");
    view.unmount();

    callMock.mockClear();
    await renderDetail(
      detailWith({}, { status: "settled", balance: 0 }),
      defaultBoot(member1)
    );
    hero = document.querySelector(".hero") as HTMLElement;
    expect(hero.getAttribute("style")).toContain(
      "linear-gradient(135deg, rgb(52, 211, 153), rgb(4, 120, 87))"
    );
    expect(hero.querySelector(".chip")).toHaveTextContent("ปิดยอดแล้ว");
    expect(hero.querySelector(".hero-meta")).toHaveTextContent("ไม่มี Outstanding");
  });

  it("renders settlement, delete, and dispute pending boxes for the requester and other party", async () => {
    const view = await renderDetail(
      detailWith(
        {
          entries: [pendingSettle],
          requests: [pendingDelete, pendingDispute],
        },
        { status: "disputed" }
      ),
      defaultBoot(member1)
    );

    const text = normalizedText(document.querySelector("main.page"));
    expect(text).toContain("⏳ สมชาย แจ้งชำระ ฿120.00 — กรุณาตรวจสอบและยืนยัน");
    expect(text).toContain("🗑 คุณขอลบรายการนี้ เหตุผล: บันทึกผิด — รออีกฝ่ายอนุมัติ");
    expect(text).toContain("⚠️ รายการนี้ถูกโต้แย้งและพักไว้ชั่วคราว ผู้โต้แย้ง: สมชาย เหตุผล: จำนวนไม่ถูก");
    expect(document.querySelectorAll("main.page > .notice")).toHaveLength(3);
    expect(document.querySelector(".notice.info")).toBeNull();
    view.unmount();

    callMock.mockClear();
    await renderDetail(
      detailWith({ entries: [pendingSettle] }, { status: "active" }),
      defaultBoot(member2)
    );
    const requesterText = normalizedText(document.querySelector("main.page"));
    expect(requesterText).toContain(
      "⏳ คุณแจ้งชำระ ฿120.00 — รออีกฝ่ายกดยืนยันว่าลูกค้าได้รับเงิน"
    );
  });

  it("renders the full action matrix buttons with legacy labels, order, and classes", async () => {
    const view = await renderDetail(detailWith());
    const actions = Array.from(document.querySelectorAll("[data-action]")) as HTMLButtonElement[];
    expect(actions.map((button) => [button.dataset.action, button.textContent?.trim()])).toEqual([
      ["settle", "แจ้งชำระเงิน"],
      ["charge", "＋ เพิ่มยอด"],
      ["dispute", "โต้แย้ง"],
      ["delete", "ขอลบรายการ"],
    ]);
    expect(actions[0]).toHaveClass("btn", "btn-primary", "btn-block");
    expect(actions[1]).toHaveClass("btn", "btn-ghost");
    expect(actions[2]).toHaveClass("btn", "btn-ghost");
    expect(actions[3]).toHaveClass("btn", "btn-danger", "btn-block", "mt");
    expect(actions[1].parentElement).toHaveClass("btn-row", "mt");
    view.unmount();

    callMock.mockClear();
    await renderDetail(
      detailWith({ requests: [pendingDispute] }, { status: "disputed" }),
      defaultBoot(member1)
    );
    expect(document.querySelector(".card .notice.danger.mb")).toHaveTextContent(
      "ในฐานะหัวหน้าครอบครัว คุณต้องตัดสินข้อโต้แย้งนี้"
    );
    const resolveActions = Array.from(document.querySelectorAll("[data-action]")) as HTMLButtonElement[];
    expect(resolveActions.map((button) => [button.dataset.action, button.textContent?.trim()])).toEqual([
      ["resolve-keep", "คงรายการไว้"],
      ["resolve-cancel", "ยกเลิกหนี้นี้"],
    ]);
    expect(resolveActions[0]).toHaveClass("btn", "btn-ghost");
    expect(resolveActions[1]).toHaveClass("btn", "btn-danger");
  });

  it("renders no action buttons for non-admin dispute, requester pending delete, and not-party", async () => {
    let view = await renderDetail(
      detailWith({ requests: [pendingDispute] }, { status: "disputed" }),
      defaultBoot(member2)
    );
    expect(document.querySelectorAll("[data-action]")).toHaveLength(0);
    expect(document.querySelector(".card .muted.small.center")).toHaveTextContent(
      "ไม่มีปุ่มดำเนินการในสถานะนี้"
    );
    view.unmount();

    callMock.mockClear();
    view = await renderDetail(
      detailWith({ requests: [pendingDelete] }, { status: "pending_delete" }),
      defaultBoot(member1)
    );
    expect(document.querySelectorAll("[data-action]")).toHaveLength(0);
    expect(document.querySelector(".card .muted.small.center")).toHaveTextContent(
      "ไม่มีปุ่มดำเนินการในสถานะนี้"
    );
    view.unmount();

    callMock.mockClear();
    await renderDetail(detailWith(), defaultBoot(member3));
    expect(document.querySelector(".card .notice.info")).toHaveTextContent(
      "👀 คุณไม่ได้เป็นคู่กรณีของรายการนี้ จึงดูได้อย่างเดียว"
    );
    expect(document.querySelectorAll("[data-action]")).toHaveLength(0);
    expect(document.querySelector("main.page > .center.tiny.muted")).toBeNull();
  });

  it("renders settled and cancelled action notices and pending approval buttons", async () => {
    let view = await renderDetail(
      detailWith({}, { status: "settled", balance: 0 })
    );
    expect(document.querySelector(".card .notice.info.mb")).toHaveTextContent(
      "🎉 รายการนี้ชำระครบแล้ว ยอดคงเหลือเป็นศูนย์"
    );
    const settledDelete = document.querySelector('[data-action="delete"]') as HTMLButtonElement;
    expect(settledDelete).toHaveClass("btn", "btn-danger", "btn-block");
    expect(settledDelete).not.toHaveClass("mt");
    view.unmount();

    callMock.mockClear();
    view = await renderDetail(
      detailWith({}, { status: "cancelled" })
    );
    expect(document.querySelector(".card .notice")).toHaveTextContent(
      "รายการนี้ถูกยกเลิกแล้ว ไม่มีผลกับยอดรวม"
    );
    expect(document.querySelectorAll("[data-action]")).toHaveLength(0);
    expect(document.querySelector("main.page > .center.tiny.muted")).toHaveTextContent(
      "รายการนี้มีผลกับทั้งสองฝ่ายทันทีเมื่อสร้าง"
    );
    view.unmount();

    callMock.mockClear();
    view = await renderDetail(
      detailWith({}, { status: "active", balance: 0 })
    );
    const zeroDelete = document.querySelector('[data-action="delete"]') as HTMLButtonElement;
    expect(zeroDelete).toHaveClass("btn", "btn-danger", "btn-block", "mt");
    expect(document.querySelectorAll("[data-action]")).toHaveLength(1);
    view.unmount();

    callMock.mockClear();
    view = await renderDetail(
      detailWith({ requests: [pendingDelete] }, { status: "pending_delete" }),
      defaultBoot(member2)
    );
    const deleteActions = Array.from(document.querySelectorAll("[data-action]")) as HTMLButtonElement[];
    expect(deleteActions.map((button) => [button.dataset.action, button.textContent?.trim()])) .toEqual([
      ["delete-reject", "ไม่อนุมัติ"],
      ["delete-approve", "อนุมัติลบ"],
    ]);
    expect(deleteActions[0]).toHaveClass("btn", "btn-ghost");
    expect(deleteActions[1]).toHaveClass("btn", "btn-danger");
    view.unmount();

    callMock.mockClear();
    view = await renderDetail(
      detailWith({ entries: [pendingSettle] }),
      defaultBoot(member2)
    );
    expect(document.querySelectorAll("[data-action]")[0]).toHaveTextContent("ยกเลิกคำขอชำระ");
    expect(document.querySelectorAll("[data-action]")[0]).toHaveClass("btn", "btn-ghost", "btn-block");
    view.unmount();

    callMock.mockClear();
    await renderDetail(
      detailWith({ entries: [pendingSettle] }),
      defaultBoot(member1)
    );
    const settleActions = Array.from(document.querySelectorAll("[data-action]")) as HTMLButtonElement[];
    expect(settleActions.map((button) => [button.dataset.action, button.textContent?.trim()])).toEqual([
      ["settle-reject", "ยังไม่ได้รับ"],
      ["settle-approve", "ได้รับแล้ว"],
    ]);
    expect(settleActions[0]).toHaveClass("btn", "btn-ghost");
    expect(settleActions[1]).toHaveClass("btn", "btn-income");
  });

  it("renders timeline rows and the empty timeline state", async () => {
    const view = await renderDetail(
      detailWith({
        entries: [
          entry({
            id: "charge-1",
            kind: "charge",
            amount: 500,
            requested_by_name: "สมชาย",
            note: "ค่าข้าวเพิ่ม",
            created_at: "2026-12-01T01:00:00.000Z",
          }),
          entry({
            id: "settle-1",
            kind: "settlement",
            status: "confirmed",
            amount: 200,
            requested_by_name: "นัท",
            responded_by_name: "สมชาย",
            created_at: "2026-12-01T04:00:00.000Z",
          }),
        ],
        requests: [
          request({
            id: "delete-1",
            kind: "delete",
            status: "pending",
            requested_by_name: "นัท",
            reason: "บันทึกผิด",
            created_at: "2026-12-01T02:00:00.000Z",
          }),
        ],
      })
    );

    const items = Array.from(document.querySelectorAll(".timeline .tl-item")) as HTMLElement[];
    expect(items).toHaveLength(3);
    expect(items.map((item) => item.querySelector(".tl-title")?.textContent)).toEqual([
      "ชำระแล้ว · ยืนยันโดยอีกฝ่าย",
      "คำขอลบรายการ · รอดำเนินการ",
      "เพิ่มยอดหนี้",
    ]);
    expect(items[0].querySelector(".tl-dot")).toHaveClass("income");
    expect(items[0].querySelector(".tl-amount")).toHaveTextContent("−฿200.00");
    expect((items[0].querySelector(".tl-amount") as HTMLElement).style.color).toBe(
      "var(--income)"
    );
    expect(items[0].querySelectorAll(".tl-sub")[0]).toHaveTextContent("นัท · 1 ธ.ค. 2569 · 11:00 · ยืนยันโดย สมชาย");
    expect(items[1].querySelector(".tl-dot")).toHaveClass("pending");
    expect(items[1].querySelectorAll(".tl-sub")).toHaveLength(2);
    expect(items[1].querySelectorAll(".tl-sub")[1]).toHaveTextContent("เหตุผล: บันทึกผิด");
    expect(items[2].querySelector(".tl-amount")).toHaveTextContent("+฿500.00");
    expect((items[2].querySelector(".tl-amount") as HTMLElement).style.color).toBe(
      "var(--expense)"
    );
    expect(items[2].querySelectorAll(".tl-sub")[1]).toHaveTextContent("หมายเหตุ: ค่าข้าวเพิ่ม");
    view.unmount();

    callMock.mockClear();
    await renderDetail(detailWith());
    const empty = document.querySelector(".card .empty") as HTMLElement;
    expect(empty.querySelector(".ico")).toHaveTextContent("📜");
    expect(empty.querySelector("p.bold")).toHaveTextContent("ยังไม่มีประวัติ");
  });

  it("falls back to ไม่ทราบ for an unknown creator and ไม่ระบุ for a missing title", async () => {
    await renderDetail(
      detailWith({}, { title: null, created_by: "missing-member" })
    );
    const info = document.querySelectorAll(".card")[1] as HTMLElement;
    const kvs = Array.from(info.querySelectorAll(".kv")).map((kv) => [
      kv.querySelector(".k")?.textContent,
      kv.querySelector(".v")?.textContent,
    ]);
    expect(kvs[0]).toEqual(["รายการ", "ไม่ระบุ"]);
    expect(kvs[3]).toEqual(["สร้างโดย", "ไม่ทราบ"]);
  });
});

describe("DebtPage sheets", () => {
  it("validates and submits the settle sheet with exact payload, toast, and reload", async () => {
    await renderDetail(detailWith());
    fireEvent.click(document.querySelector('[data-action="settle"]') as HTMLButtonElement);
    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector(".sheet-title")).toHaveTextContent("แจ้งชำระเงิน");
    const notice = dialog.querySelector(".notice.info.mb") as HTMLElement;
    expect(notice).toHaveTextContent(
      "สมชาย จะต้องกดยืนยันว่าได้รับเงินก่อน ยอดจึงจะลดลง"
    );
    const amount = dialog.querySelector("#stAmount") as HTMLInputElement;
    expect(amount.value).toBe("500");
    expect(dialog.querySelector(".hint")).toHaveTextContent("ยอดคงเหลือ ฿500.00");
    expect(dialog.querySelector("#stNote")).toHaveAttribute("placeholder", "เช่น โอนพร้อมเพย์, เงินสด");

    fireEvent.change(amount, { target: { value: "0" } });
    fireEvent.click(dialog.querySelector("#stSave") as HTMLButtonElement);
    expect(document.querySelector("#appToast")).toHaveTextContent("กรอกจำนวนเงินให้ถูกต้อง");
    expect(document.querySelector("#appToast")).toHaveClass("show", "error");
    expect(calledWith("settle.request")).toHaveLength(0);

    fireEvent.change(amount, { target: { value: "600" } });
    fireEvent.click(dialog.querySelector("#stSave") as HTMLButtonElement);
    expect(document.querySelector("#appToast")).toHaveTextContent("จำนวนเงินเกินยอดคงเหลือ");
    expect(calledWith("settle.request")).toHaveLength(0);

    fireEvent.change(amount, { target: { value: "125.5" } });
    fireEvent.change(dialog.querySelector("#stNote") as HTMLTextAreaElement, {
      target: { value: "  โอนพร้อมเพย์  " },
    });
    await act(async () => {
      fireEvent.click(dialog.querySelector("#stSave") as HTMLButtonElement);
    });

    await waitFor(() => expect(calledWith("settle.request")).toHaveLength(1));
    const payload = payloadFor("settle.request") as Record<string, unknown>;
    expect(payload).toEqual({
      debtId: "debt-1",
      amount: 125.5,
      note: "โอนพร้อมเพย์",
      clientRequestId: "uuid-1",
    });
    expect(Object.keys(payload)).toEqual(["debtId", "amount", "note", "clientRequestId"]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.querySelector("#appToast")).toHaveTextContent("ส่งคำขอแล้ว รออีกฝ่ายยืนยัน ✅");
    expect(document.querySelector("#appToast")).toHaveClass("show");
    await waitFor(() => expect(calledWith("debt.detail")).toHaveLength(2));
  });

  it("uses the payable settle notice and null note when empty", async () => {
    await renderDetail(detailWith(), defaultBoot(member2));
    fireEvent.click(document.querySelector('[data-action="settle"]') as HTMLButtonElement);
    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector(".notice.warning.mb")).toHaveTextContent(
      "คุณกำลังแจ้งว่าได้จ่ายเงินคืน นัท — อีกฝ่ายต้องกดยืนยัน"
    );
    fireEvent.change(dialog.querySelector("#stNote") as HTMLTextAreaElement, {
      target: { value: "   " },
    });
    await act(async () => {
      fireEvent.click(dialog.querySelector("#stSave") as HTMLButtonElement);
    });
    await waitFor(() => expect(calledWith("settle.request")).toHaveLength(1));
    expect(payloadFor("settle.request")).toMatchObject({ amount: 500, note: null });
  });

  it("submits the charge sheet with validation, payload, toast, and reload", async () => {
    await renderDetail(detailWith());
    fireEvent.click(document.querySelector('[data-action="charge"]') as HTMLButtonElement);
    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector(".sheet-title")).toHaveTextContent("เพิ่มยอดหนี้");
    expect(dialog.querySelector(".notice.warning.mb")).toHaveTextContent(
      "การเพิ่มยอดจะมีผลทันทีกับทั้งสองฝ่าย และอีกฝ่ายจะได้รับการแจ้งเตือน"
    );
    const amount = dialog.querySelector("#chAmount") as HTMLInputElement;
    expect(amount).toHaveAttribute("placeholder", "0.00");
    expect(dialog.querySelector("#chNote")).toHaveAttribute(
      "placeholder",
      "เช่น ค่าข้าวเพิ่ม, ดอกเบี้ย"
    );

    fireEvent.click(dialog.querySelector("#chSave") as HTMLButtonElement);
    expect(document.querySelector("#appToast")).toHaveTextContent("กรอกจำนวนเงินให้ถูกต้อง");
    expect(calledWith("debt.addCharge")).toHaveLength(0);

    fireEvent.change(amount, { target: { value: "100" } });
    fireEvent.change(dialog.querySelector("#chNote") as HTMLInputElement, {
      target: { value: "  ค่าข้าว  " },
    });
    await act(async () => {
      fireEvent.click(dialog.querySelector("#chSave") as HTMLButtonElement);
    });

    await waitFor(() => expect(calledWith("debt.addCharge")).toHaveLength(1));
    expect(payloadFor("debt.addCharge")).toEqual({
      debtId: "debt-1",
      amount: 100,
      note: "ค่าข้าว",
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.querySelector("#appToast")).toHaveTextContent("เพิ่มยอดแล้ว");
    await waitFor(() => expect(calledWith("debt.detail")).toHaveLength(2));
  });

  it("submits a delete request and reloads when not instant", async () => {
    handlers["debt.requestDelete"] = () => ({ instant: false, request_id: "r1", debt_id: "debt-1" });
    await renderDetail(detailWith());
    fireEvent.click(document.querySelector('[data-action="delete"]') as HTMLButtonElement);
    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector(".sheet-title")).toHaveTextContent("ขอลบรายการ");
    expect(dialog.querySelector(".notice.danger.mb")).toHaveTextContent(
      "หากคุณเป็นผู้สร้างและยังไม่เกิน 5 นาที รายการจะถูกลบทันที มิฉะนั้นคู่กรณีต้องอนุมัติ"
    );
    expect(dialog.querySelector("#rsReason")).toHaveAttribute(
      "placeholder",
      "เช่น บันทึกผิดรายการ"
    );
    expect(dialog.querySelector("#rsSave")).toHaveTextContent("ยืนยันขอลบ");
    expect(dialog.querySelector("#rsSave")).toHaveClass("btn", "btn-danger", "btn-block");

    fireEvent.change(dialog.querySelector("#rsReason") as HTMLTextAreaElement, {
      target: { value: "  บันทึกผิด  " },
    });
    await act(async () => {
      fireEvent.click(dialog.querySelector("#rsSave") as HTMLButtonElement);
    });

    await waitFor(() => expect(calledWith("debt.requestDelete")).toHaveLength(1));
    expect(payloadFor("debt.requestDelete")).toEqual({
      debtId: "debt-1",
      reason: "บันทึกผิด",
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.querySelector("#appToast")).toHaveTextContent(
      "ส่งคำขอลบแล้ว รออีกฝ่ายอนุมัติ"
    );
    await waitFor(() => expect(calledWith("debt.detail")).toHaveLength(2));
    expect(goMock).not.toHaveBeenCalled();
  });

  it("navigates to debts.html after 450ms without reloading when delete is instant", async () => {
    handlers["debt.requestDelete"] = () => ({ instant: true, debt_id: "debt-1" });
    await renderDetail(detailWith());
    vi.useFakeTimers();
    fireEvent.click(document.querySelector('[data-action="delete"]') as HTMLButtonElement);
    const dialog = screen.getByRole("dialog");
    await act(async () => {
      fireEvent.click(dialog.querySelector("#rsSave") as HTMLButtonElement);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(calledWith("debt.requestDelete")).toHaveLength(1);
    expect(payloadFor("debt.requestDelete")).toEqual({ debtId: "debt-1", reason: null });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.querySelector("#appToast")).toHaveTextContent("ลบรายการแล้ว");
    expect(calledWith("debt.detail")).toHaveLength(1);
    expect(goMock).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(449);
    });
    expect(goMock).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(goMock).toHaveBeenCalledWith("debts.html");
  });

  it("submits the dispute sheet with exact copy, payload, toast, and reload", async () => {
    await renderDetail(detailWith());
    fireEvent.click(document.querySelector('[data-action="dispute"]') as HTMLButtonElement);
    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector(".sheet-title")).toHaveTextContent("โต้แย้งรายการ");
    expect(dialog.querySelector(".notice.warning.mb")).toHaveTextContent(
      "รายการจะถูกพักไว้ทันที หัวหน้าครอบครัวจะเข้ามาตรวจสอบ"
    );
    expect(dialog.querySelector("#rsReason")).toHaveAttribute(
      "placeholder",
      "เช่น จำนวนเงินไม่ถูกต้อง"
    );
    expect(dialog.querySelector("#rsSave")).toHaveTextContent("ส่งข้อโต้แย้ง");
    expect(dialog.querySelector("#rsSave")).toHaveClass("btn", "btn-primary", "btn-block");

    fireEvent.change(dialog.querySelector("#rsReason") as HTMLTextAreaElement, {
      target: { value: "  จำนวนไม่ถูกต้อง  " },
    });
    await act(async () => {
      fireEvent.click(dialog.querySelector("#rsSave") as HTMLButtonElement);
    });

    await waitFor(() => expect(calledWith("debt.dispute")).toHaveLength(1));
    expect(payloadFor("debt.dispute")).toEqual({
      debtId: "debt-1",
      reason: "จำนวนไม่ถูกต้อง",
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.querySelector("#appToast")).toHaveTextContent("ส่งข้อโต้แย้งแล้ว");
    await waitFor(() => expect(calledWith("debt.detail")).toHaveLength(2));
  });

  it("keeps the sheet open, toasts, and re-enables save when an action fails", async () => {
    handlers["debt.addCharge"] = () => {
      throw new Error("บันทึกไม่สำเร็จ");
    };
    await renderDetail(detailWith());
    fireEvent.click(document.querySelector('[data-action="charge"]') as HTMLButtonElement);
    const dialog = screen.getByRole("dialog");
    fireEvent.change(dialog.querySelector("#chAmount") as HTMLInputElement, {
      target: { value: "50" },
    });
    fireEvent.click(dialog.querySelector("#chSave") as HTMLButtonElement);

    await waitFor(() => {
      const save = dialog.querySelector("#chSave") as HTMLButtonElement;
      expect(save).not.toBeDisabled();
      expect(save).toHaveTextContent("เพิ่มยอด");
    });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(document.querySelector("#appToast")).toHaveTextContent("บันทึกไม่สำเร็จ");
    expect(document.querySelector("#appToast")).toHaveClass("show", "error");
    expect(calledWith("debt.detail")).toHaveLength(1);
  });
});

describe("DebtPage confirm and prompt actions", () => {
  it("approves a settlement with exact confirm copy, payload, toast, and reload", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    await renderDetail(detailWith({ entries: [pendingSettle] }), defaultBoot(member1));
    await act(async () => {
      fireEvent.click(document.querySelector('[data-action="settle-approve"]') as HTMLButtonElement);
    });

    expect(confirmSpy).toHaveBeenCalledWith("ยืนยันว่าได้รับเงิน ฿120.00 แล้วใช่ไหม?");
    await waitFor(() => expect(calledWith("settle.respond")).toHaveLength(1));
    const payload = payloadFor("settle.respond") as Record<string, unknown>;
    expect(payload).toEqual({ entryId: "settle-1", approve: true });
    expect(Object.keys(payload)).toEqual(["entryId", "approve"]);
    await waitFor(() =>
      expect(document.querySelector("#appToast")).toHaveTextContent("ยืนยันการชำระแล้ว ✅")
    );
    await waitFor(() => expect(calledWith("debt.detail")).toHaveLength(2));
  });

  it("does nothing when a confirm is dismissed", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    await renderDetail(detailWith({ entries: [pendingSettle] }), defaultBoot(member1));
    fireEvent.click(document.querySelector('[data-action="settle-approve"]') as HTMLButtonElement);
    await act(async () => {
      await Promise.resolve();
    });
    expect(calledWith("settle.respond")).toHaveLength(0);
    expect(calledWith("debt.detail")).toHaveLength(1);
  });

  it("rejects a settlement with exact prompt copy, trimmed fallback, payload, toast, and reload", async () => {
    const promptSpy = vi.spyOn(window, "prompt").mockReturnValue("   ");
    await renderDetail(detailWith({ entries: [pendingSettle] }), defaultBoot(member1));
    await act(async () => {
      fireEvent.click(document.querySelector('[data-action="settle-reject"]') as HTMLButtonElement);
    });

    expect(promptSpy).toHaveBeenCalledWith("เหตุผลที่ยังไม่ได้รับเงิน", "ยังไม่ได้รับเงิน");
    await waitFor(() => expect(calledWith("settle.respond")).toHaveLength(1));
    expect(payloadFor("settle.respond")).toEqual({
      entryId: "settle-1",
      approve: false,
      reason: "ไม่ได้รับเงิน",
    });
    await waitFor(() =>
      expect(document.querySelector("#appToast")).toHaveTextContent("แจ้งผลแล้ว")
    );
    await waitFor(() => expect(calledWith("debt.detail")).toHaveLength(2));
  });

  it("does nothing when a prompt is cancelled", async () => {
    vi.spyOn(window, "prompt").mockReturnValue(null);
    await renderDetail(detailWith({ entries: [pendingSettle] }), defaultBoot(member1));
    fireEvent.click(document.querySelector('[data-action="settle-reject"]') as HTMLButtonElement);
    await act(async () => {
      await Promise.resolve();
    });
    expect(calledWith("settle.respond")).toHaveLength(0);
  });

  it("cancels the pending settlement with exact confirm copy, payload, toast, and reload", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    await renderDetail(detailWith({ entries: [pendingSettle] }), defaultBoot(member2));
    await act(async () => {
      fireEvent.click(document.querySelector('[data-action="settle-cancel"]') as HTMLButtonElement);
    });

    expect(confirmSpy).toHaveBeenCalledWith("ยกเลิกคำขอชำระนี้ใช่ไหม?");
    await waitFor(() => expect(calledWith("settle.cancel")).toHaveLength(1));
    expect(payloadFor("settle.cancel")).toEqual({ entryId: "settle-1" });
    await waitFor(() =>
      expect(document.querySelector("#appToast")).toHaveTextContent("ยกเลิกคำขอแล้ว")
    );
    await waitFor(() => expect(calledWith("debt.detail")).toHaveLength(2));
  });

  it("approves a delete request with exact confirm copy and payload", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    await renderDetail(
      detailWith({ requests: [pendingDelete] }, { status: "pending_delete" }),
      defaultBoot(member2)
    );
    await act(async () => {
      fireEvent.click(document.querySelector('[data-action="delete-approve"]') as HTMLButtonElement);
    });

    expect(confirmSpy).toHaveBeenCalledWith(
      "อนุมัติลบรายการนี้ใช่ไหม? รายการจะถูกซ่อนจากยอดรวม"
    );
    await waitFor(() => expect(calledWith("debt.respondDelete")).toHaveLength(1));
    const payload = payloadFor("debt.respondDelete") as Record<string, unknown>;
    expect(payload).toEqual({ requestId: "delete-1", approve: true });
    expect(Object.keys(payload)).toEqual(["requestId", "approve"]);
    await waitFor(() =>
      expect(document.querySelector("#appToast")).toHaveTextContent("อนุมัติลบแล้ว")
    );
    await waitFor(() => expect(calledWith("debt.detail")).toHaveLength(2));
  });

  it("rejects a delete request with exact prompt copy, payload, toast, and reload", async () => {
    const promptSpy = vi.spyOn(window, "prompt").mockReturnValue("  รายการถูกต้อง  ");
    await renderDetail(
      detailWith({ requests: [pendingDelete] }, { status: "pending_delete" }),
      defaultBoot(member2)
    );
    await act(async () => {
      fireEvent.click(document.querySelector('[data-action="delete-reject"]') as HTMLButtonElement);
    });

    expect(promptSpy).toHaveBeenCalledWith("เหตุผลที่ไม่อนุมัติการลบ", "รายการนี้ถูกต้อง");
    await waitFor(() => expect(calledWith("debt.respondDelete")).toHaveLength(1));
    expect(payloadFor("debt.respondDelete")).toEqual({
      requestId: "delete-1",
      approve: false,
      reason: "รายการถูกต้อง",
    });
    await waitFor(() =>
      expect(document.querySelector("#appToast")).toHaveTextContent("ไม่อนุมัติการลบแล้ว")
    );
    await waitFor(() => expect(calledWith("debt.detail")).toHaveLength(2));
  });

  it("resolves a dispute with keep and cancel decisions and exact confirms", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    const view = await renderDetail(
      detailWith({ requests: [pendingDispute] }, { status: "disputed" }),
      defaultBoot(member1)
    );
    await act(async () => {
      fireEvent.click(document.querySelector('[data-action="resolve-keep"]') as HTMLButtonElement);
    });
    expect(confirmSpy).toHaveBeenCalledWith(
      "ยืนยันคงรายการหนี้ไว้? รายการจะกลับมาใช้งานตามปกติ"
    );
    await waitFor(() => expect(calledWith("debt.resolveDispute")).toHaveLength(1));
    expect(payloadFor("debt.resolveDispute")).toEqual({
      requestId: "dispute-1",
      decision: "keep",
    });
    await waitFor(() =>
      expect(document.querySelector("#appToast")).toHaveTextContent("คงรายการไว้แล้ว")
    );
    await waitFor(() => expect(calledWith("debt.detail")).toHaveLength(2));
    view.unmount();

    callMock.mockClear();
    confirmSpy.mockClear();
    await renderDetail(
      detailWith({ requests: [pendingDispute] }, { status: "disputed" }),
      defaultBoot(member1)
    );
    await act(async () => {
      fireEvent.click(document.querySelector('[data-action="resolve-cancel"]') as HTMLButtonElement);
    });
    expect(confirmSpy).toHaveBeenCalledWith(
      "ยืนยันยกเลิกหนี้รายการนี้? รายการจะถูกยกเลิกและไม่นับในยอดรวม"
    );
    await waitFor(() => expect(calledWith("debt.resolveDispute")).toHaveLength(1));
    expect(payloadFor("debt.resolveDispute")).toEqual({
      requestId: "dispute-1",
      decision: "cancel",
    });
    await waitFor(() =>
      expect(document.querySelector("#appToast")).toHaveTextContent("ยกเลิกรายการแล้ว")
    );
    await waitFor(() => expect(calledWith("debt.detail")).toHaveLength(2));
  });

  it("toasts the error and re-enables the action button when an action fails", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    handlers["settle.respond"] = () => {
      throw new Error("ยืนยันไม่สำเร็จ");
    };
    await renderDetail(detailWith({ entries: [pendingSettle] }), defaultBoot(member1));
    const button = document.querySelector('[data-action="settle-approve"]') as HTMLButtonElement;
    fireEvent.click(button);

    await waitFor(() => {
      expect(button).not.toBeDisabled();
      expect(button).toHaveTextContent("ได้รับแล้ว");
    });
    expect(document.querySelector("#appToast")).toHaveTextContent("ยืนยันไม่สำเร็จ");
    expect(document.querySelector("#appToast")).toHaveClass("show", "error");
    expect(calledWith("debt.detail")).toHaveLength(1);
  });
});

describe("DebtPage visibility refresh", () => {
  it("registers an immediate visibility refresh that re-fetches and ignores errors", async () => {
    await renderDetail(detailWith({}, { balance: 500 }));

    expect(visibilityMock).toHaveBeenCalledTimes(1);
    const [callback, interval] = visibilityMock.mock.calls[0] as [
      () => Promise<void> | void,
      number,
    ];
    expect(interval).toBe(0);

    currentDetail = detailWith({}, { balance: 999 });
    await act(async () => {
      await callback();
    });
    expect(calledWith("debt.detail")).toHaveLength(2);
    expect(payloadFor("debt.detail", 1)).toEqual({ id: "debt-1" });
    expect(document.querySelector(".hero-amount")).toHaveTextContent("฿999.00");

    failDetail = "network down";
    await act(async () => {
      await callback();
    });
    expect(calledWith("debt.detail")).toHaveLength(3);
    expect(document.querySelector(".hero-amount")).toHaveTextContent("฿999.00");
    expect(document.querySelector("#appToast")).not.toHaveClass("show");
  });
});
