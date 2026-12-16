import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../app/ToastProvider";
import { useBootstrap } from "../hooks/useBootstrap";
import type { BootstrapStatus, UseBootstrapResult } from "../hooks/useBootstrap";
import { call } from "../lib/api";
import { copyText } from "../lib/clipboard";
import { download } from "../lib/csv";
import { todayISO } from "../lib/format";
import type { AdminExportData, ApiActions, Bootstrap } from "../lib/types";
import { makeBoot, makeDebt, makeMember } from "../test/fixtures";
import { AdminPage } from "./AdminPage";

vi.mock("../lib/api", () => ({ call: vi.fn() }));
vi.mock("../hooks/useBootstrap", () => ({ useBootstrap: vi.fn() }));
vi.mock("../lib/clipboard", () => ({ copyText: vi.fn() }));
vi.mock("../lib/csv", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/csv")>();
  return { ...actual, download: vi.fn() };
});

const bootstrapMock = vi.mocked(useBootstrap);
const callMock = vi.mocked(call);
const copyMock = vi.mocked(copyText);
const downloadMock = vi.mocked(download);

type Dispute = ApiActions["admin.disputes"]["result"]["disputes"][number];

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function mockCallImpl(fn: (action: string, payload?: unknown) => Promise<unknown>): void {
  (callMock as unknown as { mockImplementation: (impl: typeof fn) => void }).mockImplementation(fn);
}

function calledWith(action: string): unknown[][] {
  return (callMock.mock.calls as unknown as [string, unknown?][]).filter(([name]) => name === action);
}

function setBootstrap(
  options: { boot?: Bootstrap | null; status?: BootstrapStatus; error?: string | null } = {}
): UseBootstrapResult {
  const boot = options.boot ?? null;
  const value: UseBootstrapResult = {
    boot,
    status: options.status ?? (boot ? "ready" : "loading"),
    error: options.error ?? null,
    isFresh: false,
    refresh: vi.fn(async (_options?: { silent?: boolean }): Promise<void> => {}),
    update: vi.fn((_updater: (prev: Bootstrap) => Bootstrap): void => {}),
    invalidate: vi.fn(),
  };
  bootstrapMock.mockReturnValue(value);
  return value;
}

function renderPage() {
  return render(
    <ToastProvider>
      <AdminPage />
    </ToastProvider>
  );
}

function toastEl(): HTMLElement {
  return document.querySelector("#appToast") as HTMLElement;
}

function adminBoot(): Bootstrap {
  return makeBoot({
    member: { id: "m1", display_name: "นัท", role: "admin", status: "active" },
    family: { id: "family-1", name: "บ้านสุขใจ", invite_code: "FAM-1234" },
    members: [
      makeMember({ id: "m1", display_name: "นัท", role: "admin", status: "active" }),
      makeMember({ id: "m2", display_name: "สมชาย", role: "member", status: "active" }),
      makeMember({ id: "m3", display_name: "มาลี", role: "member", status: "suspended" }),
    ],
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
    summary: { open_debts: 3, pending_confirmations: 2 },
  });
}

function makeDispute(overrides: Partial<Dispute> = {}): Dispute {
  return {
    id: "req-1",
    debt_id: "debt-1",
    kind: "dispute",
    status: "pending",
    requested_by: "m2",
    requested_by_name: "สมชาย",
    reason: "ไม่ได้ยืมเงิน",
    created_at: "2026-12-10T04:00:00.000Z",
    debt: makeDebt({
      id: "debt-1",
      title: "ค่าอาหาร",
      balance: 500,
      creditor_id: "m1",
      debtor_id: "m2",
    }),
    ...overrides,
  };
}

function exportData(): AdminExportData {
  return {
    debts: [
      {
        id: "debt-1",
        title: "ค่าอาหาร",
        status: "active",
        creditor_id: "m1",
        debtor_id: "m2",
        balance: 500,
        total_charges: 0,
        total_paid: 0,
        due_date: null,
        created_at: "2026-12-01T00:00:00.000Z",
      },
    ],
    entries: [
      {
        id: "entry-1",
        debt_id: "debt-1",
        kind: "charge",
        amount: 100,
        status: "confirmed",
        requested_by: "m1",
        responded_by: null,
        note: null,
        reject_reason: null,
        created_at: "2026-12-02T00:00:00.000Z",
        responded_at: null,
      },
    ],
    transactions: [
      {
        id: "tx-1",
        member_id: "m2",
        type: "expense",
        amount: 100,
        category_id: "cat-1",
        account: "cash",
        note: "ข้าว",
        tx_date: "2026-12-05",
        created_at: "2026-12-05T04:00:00.000Z",
      },
      {
        id: "tx-2",
        member_id: "m2",
        type: "expense",
        amount: 20,
        category_id: "cat-unknown",
        account: null,
        note: null,
        tx_date: "2026-12-06",
        created_at: "2026-12-06T04:00:00.000Z",
      },
    ],
    members: [
      { id: "m1", display_name: "นัท" },
      { id: "m2", display_name: "สมชาย" },
    ],
  };
}

function membersCard(): HTMLElement {
  return screen.getByText("สมาชิกในครอบครัว").closest(".card") as HTMLElement;
}

function memberRow(name: string): HTMLElement {
  const row = Array.from(membersCard().querySelectorAll(".member-row")).find(
    (candidate) => candidate.querySelector(".name")?.textContent === name
  );
  if (!row) throw new Error(`missing member row ${name}`);
  return row as HTMLElement;
}

function stat(label: string): HTMLElement {
  const key = Array.from(document.querySelectorAll(".stat .k")).find(
    (candidate) => candidate.textContent === label
  );
  if (!key) throw new Error(`missing stat ${label}`);
  return key.closest(".stat") as HTMLElement;
}

async function waitForDisputesLoaded(): Promise<void> {
  await waitFor(() => expect(document.querySelectorAll(".skeleton")).toHaveLength(0));
}

beforeEach(() => {
  bootstrapMock.mockReset();
  callMock.mockReset();
  copyMock.mockReset();
  downloadMock.mockReset();
  mockCallImpl(async (action) => {
    if (action === "admin.disputes") return { disputes: [] };
    if (action === "admin.export") return exportData();
    return {};
  });
});

describe("AdminPage access", () => {
  it("locks non-admin members out without calling any admin API", () => {
    setBootstrap({
      boot: makeBoot({
        member: { id: "m2", display_name: "สมชาย", role: "member" },
        members: [makeMember({ id: "m2", display_name: "สมชาย", role: "member" })],
      }),
    });
    renderPage();

    expect(document.querySelector(".topbar h1")).toHaveTextContent("จัดการครอบครัว");
    expect(document.querySelector(".tabbar a.tab.active")).toHaveAttribute(
      "href",
      "settings.html"
    );

    const card = document.querySelector(".page > .card") as HTMLElement;
    expect(card.style.marginTop).toBe("20px");
    const empty = card.querySelector(".empty") as HTMLElement;
    expect(empty.querySelector(".ico")).toHaveTextContent("🔒");
    expect(screen.getByText("เฉพาะหัวหน้าครอบครัว")).toHaveClass("bold");
    expect(screen.getByText("คุณไม่มีสิทธิ์เข้าหน้านี้")).toBeInTheDocument();

    const link = screen.getByRole("link", { name: "กลับไปตั้งค่า" });
    expect(link).toHaveAttribute("href", "settings.html");
    expect(link).toHaveClass("btn", "btn-primary", "mt");

    expect(callMock).not.toHaveBeenCalled();
  });

  it("shows the legacy skeletons while loading and FatalPage on error", () => {
    setBootstrap({ boot: null, status: "loading" });
    const { unmount } = renderPage();

    expect(document.querySelector(".topbar")).toBeNull();
    expect(document.querySelector(".tabbar")).toBeNull();
    const skeletons = Array.from(document.querySelectorAll(".skeleton")) as HTMLElement[];
    expect(
      skeletons.map((skeleton) => ({
        height: skeleton.style.height,
        marginTop: skeleton.style.marginTop,
      }))
    ).toEqual([
      { height: "200px", marginTop: "12px" },
      { height: "200px", marginTop: "14px" },
    ]);
    unmount();

    setBootstrap({ boot: null, status: "error", error: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ" });
    renderPage();

    expect(screen.getByText("เปิดแอปไม่สำเร็จ")).toBeInTheDocument();
    expect(screen.getByText("เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ")).toBeInTheDocument();
  });
});

describe("AdminPage admin view", () => {
  it("renders the shell, invite family card, and stats", async () => {
    setBootstrap({ boot: adminBoot() });
    renderPage();
    await waitForDisputesLoaded();

    expect(document.querySelector(".topbar h1")).toHaveTextContent("จัดการครอบครัว");
    expect(document.querySelector(".topbar .back-btn")).toHaveAttribute("aria-label", "ย้อนกลับ");
    expect(document.querySelector(".tabbar a.tab.active")).toHaveAttribute(
      "href",
      "settings.html"
    );

    const familyCard = screen.getByText("บ้านสุขใจ").closest(".card") as HTMLElement;
    expect(familyCard.style.marginTop).toBe("8px");
    expect(within(familyCard).getByText("ครอบครัว")).toHaveClass("tiny", "muted");
    expect(within(familyCard).getByRole("button", { name: "คัดลอกรหัสเชิญ" })).toHaveClass(
      "btn",
      "btn-ghost",
      "btn-sm"
    );

    const notice = familyCard.querySelector(".notice.info") as HTMLElement;
    expect(notice).toHaveTextContent("รหัสเชิญ: FAM-1234");
    expect((notice.querySelector("b") as HTMLElement).style.letterSpacing).toBe("0.08em");

    expect(stat("สมาชิกที่ใช้งาน").querySelector(".v")).toHaveTextContent("2 / 12");
    expect(stat("ข้อโต้แย้งค้าง").querySelector(".v")).toHaveTextContent("0");
    expect((stat("ข้อโต้แย้งค้าง").querySelector(".v") as HTMLElement).style.color).toBe(
      "var(--income)"
    );
    expect(stat("หนี้ที่เปิดอยู่").querySelector(".v")).toHaveTextContent("3");
    expect(stat("รอยืนยันการชำระ").querySelector(".v")).toHaveTextContent("2");
  });

  it("hides the invite button and notice when the family has no invite code", async () => {
    const boot = adminBoot();
    boot.family = { id: "family-1", name: "บ้านสุขใจ" };
    setBootstrap({ boot });
    renderPage();
    await waitForDisputesLoaded();

    const familyCard = screen.getByText("บ้านสุขใจ").closest(".card") as HTMLElement;
    expect(within(familyCard).queryByRole("button", { name: "คัดลอกรหัสเชิญ" })).toBeNull();
    expect(familyCard.querySelector(".notice")).toBeNull();
  });

  it("renders member rows with avatar 40, self chip, and suspend controls", async () => {
    setBootstrap({ boot: adminBoot() });
    renderPage();
    await waitForDisputesLoaded();

    const card = membersCard();
    expect(within(card).getByText("3 คน")).toHaveClass("chip");
    const rows = Array.from(card.querySelectorAll(".member-row")).map((row) => ({
      avatar: (row.querySelector(".avatar") as HTMLElement).style.width,
      name: row.querySelector(".name")?.textContent,
      sub: row.querySelector(".sub")?.textContent,
      chip: row.querySelector(".chip")?.textContent,
      button: row.querySelector("button")?.textContent ?? null,
    }));

    expect(rows).toEqual([
      {
        avatar: "40px",
        name: "นัท (คุณ)",
        sub: "หัวหน้าครอบครัว · ใช้งาน",
        chip: "บัญชีของคุณ",
        button: null,
      },
      {
        avatar: "40px",
        name: "สมชาย",
        sub: "สมาชิก · ใช้งาน",
        chip: undefined,
        button: "ระงับ",
      },
      {
        avatar: "40px",
        name: "มาลี",
        sub: "สมาชิก · ถูกระงับ",
        chip: undefined,
        button: "เปิดใช้งาน",
      },
    ]);

    expect(memberRow("นัท (คุณ)").querySelector(".chip")).toHaveClass("chip", "primary");
    expect(memberRow("สมชาย").querySelector("button")).toHaveClass("btn-sm", "btn-danger");
    expect(memberRow("มาลี").querySelector("button")).toHaveClass("btn-sm", "btn-ghost");
  });

  it("confirms suspend/activate, sends admin.suspend, updates locally, and toasts", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    setBootstrap({ boot: adminBoot() });
    renderPage();
    await waitForDisputesLoaded();

    fireEvent.click(within(memberRow("สมชาย")).getByRole("button", { name: "ระงับ" }));
    expect(confirmSpy).toHaveBeenCalledWith(
      "ระงับบัญชีของ สมชาย? สมาชิกคนนี้จะใช้งานไม่ได้จนกว่าจะเปิดอีกครั้ง"
    );
    expect(calledWith("admin.suspend")).toHaveLength(0);

    confirmSpy.mockReturnValue(true);
    fireEvent.click(within(memberRow("สมชาย")).getByRole("button", { name: "ระงับ" }));

    await waitFor(() =>
      expect(callMock).toHaveBeenCalledWith("admin.suspend", {
        memberId: "m2",
        status: "suspended",
      })
    );
    await waitFor(() => expect(toastEl()).toHaveTextContent("ระงับบัญชีแล้ว"));
    expect(toastEl()).not.toHaveClass("error");
    expect(memberRow("สมชาย").querySelector(".sub")).toHaveTextContent("สมาชิก · ถูกระงับ");
    expect(within(memberRow("สมชาย")).getByRole("button", { name: "เปิดใช้งาน" })).toHaveClass(
      "btn-ghost"
    );

    fireEvent.click(within(memberRow("สมชาย")).getByRole("button", { name: "เปิดใช้งาน" }));
    expect(confirmSpy).toHaveBeenLastCalledWith("เปิดใช้งานบัญชีของ สมชาย อีกครั้ง?");
    await waitFor(() =>
      expect(callMock).toHaveBeenCalledWith("admin.suspend", {
        memberId: "m2",
        status: "active",
      })
    );
    await waitFor(() => expect(toastEl()).toHaveTextContent("เปิดใช้งานแล้ว"));
    expect(memberRow("สมชาย").querySelector(".sub")).toHaveTextContent("สมาชิก · ใช้งาน");
    expect(within(memberRow("สมชาย")).getByRole("button", { name: "ระงับ" })).toBeInTheDocument();
  });
});

describe("AdminPage disputes", () => {
  it("shows a skeleton before loading and the empty state after an empty response", async () => {
    const pending = deferred<{ disputes: Dispute[] }>();
    mockCallImpl(async (action) => {
      if (action === "admin.disputes") return pending.promise;
      return {};
    });
    setBootstrap({ boot: adminBoot() });
    renderPage();

    expect(screen.getByText("ข้อโต้แย้ง")).toHaveClass("section-title");
    const skeleton = document.querySelector(".card .skeleton") as HTMLElement;
    expect(skeleton).not.toBeNull();
    expect(skeleton.style.height).toBe("90px");

    await act(async () => {
      pending.resolve({ disputes: [] });
    });

    await waitFor(() => expect(screen.getByText("ไม่มีข้อโต้แย้งค้าง")).toBeInTheDocument());
    expect(screen.getByText("ทุกอย่างเรียบร้อยดี")).toBeInTheDocument();
    expect(document.querySelector(".empty .ico")).toHaveTextContent("✅");
    expect((stat("ข้อโต้แย้งค้าง").querySelector(".v") as HTMLElement).style.color).toBe(
      "var(--income)"
    );
  });

  it("renders dispute cards with the legacy fields, reason notice, actions, and link", async () => {
    mockCallImpl(async (action) => {
      if (action === "admin.disputes") return { disputes: [makeDispute()] };
      return {};
    });
    setBootstrap({ boot: adminBoot() });
    renderPage();

    await waitFor(() => expect(screen.getByText("ค่าอาหาร")).toBeInTheDocument());
    const card = screen.getByText("ค่าอาหาร").closest(".card") as HTMLElement;
    expect(card.getAttribute("style")).toContain("border-left: 4px solid var(--expense)");
    expect(within(card).getByText("โต้แย้ง")).toHaveClass("chip", "expense");
    expect((stat("ข้อโต้แย้งค้าง").querySelector(".v") as HTMLElement).style.color).toBe(
      "var(--expense)"
    );

    const rows = Array.from(card.querySelectorAll(".kv")).map((row) => [
      row.querySelector(".k")?.textContent,
      row.querySelector(".v")?.textContent,
    ]);
    expect(rows).toEqual([
      ["ยอดคงเหลือ", "฿500.00"],
      ["เจ้าหนี้", "นัท"],
      ["ลูกหนี้", "สมชาย"],
      ["ผู้โต้แย้ง", "สมชาย"],
      ["เมื่อ", "10 ธ.ค. 2569 · 11:00"],
    ]);
    expect((card.querySelectorAll(".kv .v")[0] as HTMLElement).style.color).toBe(
      "var(--expense)"
    );
    expect(card.querySelector(".notice.danger")).toHaveTextContent("เหตุผล: ไม่ได้ยืมเงิน");

    const keep = within(card).getByRole("button", { name: "คงรายการไว้" });
    const cancel = within(card).getByRole("button", { name: "ยกเลิกหนี้" });
    expect(keep).toHaveClass("btn", "btn-ghost");
    expect(cancel).toHaveClass("btn", "btn-danger");
    const link = within(card).getByRole("link", { name: "เปิดรายละเอียด" });
    expect(link).toHaveAttribute("href", "debt.html?id=debt-1");
    expect(link).toHaveClass("btn", "btn-ghost", "btn-block", "mt");
  });

  it("resolves keep/cancel with the exact payload, removes cards, and toasts", async () => {
    const second = makeDispute({
      id: "req-2",
      debt_id: "debt-2",
      debt: makeDebt({
        id: "debt-2",
        title: "ค่าเดินทาง",
        balance: 250,
        creditor_id: "m1",
        debtor_id: "m3",
      }),
    });
    mockCallImpl(async (action) => {
      if (action === "admin.disputes") return { disputes: [makeDispute(), second] };
      return {};
    });
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    setBootstrap({ boot: adminBoot() });
    renderPage();

    await waitFor(() => expect(screen.getByText("ค่าอาหาร")).toBeInTheDocument());
    const firstCard = screen.getByText("ค่าอาหาร").closest(".card") as HTMLElement;
    fireEvent.click(within(firstCard).getByRole("button", { name: "คงรายการไว้" }));
    expect(confirmSpy).toHaveBeenCalledWith(
      "ยืนยันคงรายการหนี้ไว้? รายการจะกลับมาใช้งานตามปกติ"
    );
    await waitFor(() =>
      expect(callMock).toHaveBeenCalledWith("debt.resolveDispute", {
        requestId: "req-1",
        decision: "keep",
      })
    );
    await waitFor(() => expect(toastEl()).toHaveTextContent("คงรายการไว้แล้ว"));
    await waitFor(() => expect(screen.queryByText("ค่าอาหาร")).toBeNull());
    expect(screen.getByText("ค่าเดินทาง")).toBeInTheDocument();

    const secondCard = screen.getByText("ค่าเดินทาง").closest(".card") as HTMLElement;
    fireEvent.click(within(secondCard).getByRole("button", { name: "ยกเลิกหนี้" }));
    expect(confirmSpy).toHaveBeenLastCalledWith(
      "ยืนยันยกเลิกหนี้รายการนี้? รายการจะถูกยกเลิกและไม่นับในยอดรวม"
    );
    await waitFor(() =>
      expect(callMock).toHaveBeenCalledWith("debt.resolveDispute", {
        requestId: "req-2",
        decision: "cancel",
      })
    );
    await waitFor(() => expect(toastEl()).toHaveTextContent("ยกเลิกหนี้แล้ว"));
    await waitFor(() => expect(screen.queryByText("ค่าเดินทาง")).toBeNull());
    expect(screen.getByText("ไม่มีข้อโต้แย้งค้าง")).toBeInTheDocument();
    expect(stat("ข้อโต้แย้งค้าง").querySelector(".v")).toHaveTextContent("0");
  });

  it("reloads disputes when the refresh button is pressed", async () => {
    let round = 0;
    mockCallImpl(async (action) => {
      if (action === "admin.disputes") {
        round += 1;
        return { disputes: round === 1 ? [] : [makeDispute()] };
      }
      return {};
    });
    setBootstrap({ boot: adminBoot() });
    renderPage();

    await waitFor(() => expect(screen.getByText("ไม่มีข้อโต้แย้งค้าง")).toBeInTheDocument());
    expect(calledWith("admin.disputes")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "รีเฟรช" }));

    await waitFor(() => expect(screen.getByText("ค่าอาหาร")).toBeInTheDocument());
    expect(calledWith("admin.disputes")).toHaveLength(2);
    expect(stat("ข้อโต้แย้งค้าง").querySelector(".v")).toHaveTextContent("1");
  });
});

describe("AdminPage export", () => {
  it("caches admin.export across all four CSV files with exact headers and filenames", async () => {
    setBootstrap({ boot: adminBoot() });
    renderPage();
    await waitForDisputesLoaded();

    fireEvent.click(screen.getByRole("button", { name: "หนี้สิน.csv" }));
    await waitFor(() => expect(downloadMock).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "รายการเดินบัญชี.csv" }));
    await waitFor(() => expect(downloadMock).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("button", { name: "รายรับรายจ่าย.csv" }));
    await waitFor(() => expect(downloadMock).toHaveBeenCalledTimes(3));
    fireEvent.click(screen.getByRole("button", { name: "สมาชิก.csv" }));
    await waitFor(() => expect(downloadMock).toHaveBeenCalledTimes(4));

    expect(calledWith("admin.export")).toHaveLength(1);
    const today = todayISO();
    const calls = downloadMock.mock.calls.map(([filename, content]) => ({
      filename,
      content,
    }));

    expect(calls.map((entry) => entry.filename)).toEqual([
      `หนี้สิน-${today}.csv`,
      `รายการเดินบัญชี-${today}.csv`,
      `รายรับรายจ่าย-${today}.csv`,
      `สมาชิก-${today}.csv`,
    ]);

    const headers = calls.map((entry) => entry.content.split("\r\n")[0]);
    expect(headers).toEqual([
      '"id","title","status","creditor","debtor","balance","total_charges","total_paid","due_date","created_at"',
      '"id","debt_id","kind","amount","status","requested_by","responded_by","note","reject_reason","created_at","responded_at"',
      '"id","member","type","amount","category","account","note","tx_date","created_at"',
      '"id","display_name","role","status","created_at","last_seen_at"',
    ]);

    expect(calls[0]?.content).toContain('"debt-1","ค่าอาหาร","active","นัท","สมชาย","500"');
    expect(calls[1]?.content).toContain('"entry-1","debt-1","charge","100","confirmed","นัท",""');
    expect(calls[2]?.content).toContain(
      '"tx-1","สมชาย","expense","100","อาหาร","cash","ข้าว","2026-12-05"'
    );
    expect(calls[2]?.content).toContain('"tx-2","สมชาย","expense","20","",');
    expect(calls[3]?.content).toContain('"m1","นัท"');

    await waitFor(() => expect(toastEl()).toHaveTextContent("สร้างไฟล์แล้ว ✅"));
  });

  it("downloads the JSON backup with the legacy payload shape and no CSV BOM", async () => {
    const boot = adminBoot();
    setBootstrap({ boot });
    renderPage();
    await waitForDisputesLoaded();

    fireEvent.click(screen.getByRole("button", { name: "สำรองข้อมูลทั้งหมด (JSON)" }));
    await waitFor(() => expect(downloadMock).toHaveBeenCalledTimes(1));

    const [filename, content, type] = downloadMock.mock.calls[0] as [string, string, string];
    expect(filename).toBe(`สำรองข้อมูล-${todayISO()}.json`);
    expect(type).toBe("application/json;charset=utf-8");
    expect(content.startsWith("\ufeff")).toBe(false);

    const payload = JSON.parse(content) as Record<string, unknown>;
    expect(Object.keys(payload)).toEqual([
      "generated_at",
      "family",
      "members",
      "categories",
      "debts",
      "entries",
      "transactions",
    ]);
    expect(payload.family).toEqual(boot.family);
    expect(payload.members).toEqual(exportData().members);
    expect(payload.categories).toEqual(boot.categories);
    expect(payload.debts).toEqual(exportData().debts);
    expect(payload.generated_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(content).toContain('\n  "family": {');

    await waitFor(() => expect(toastEl()).toHaveTextContent("สำรองข้อมูลแล้ว ✅"));
  });

  it("shows the busy label while fetching export data and resets it afterwards", async () => {
    const pending = deferred<AdminExportData>();
    mockCallImpl(async (action) => {
      if (action === "admin.disputes") return { disputes: [] };
      if (action === "admin.export") return pending.promise;
      return {};
    });
    setBootstrap({ boot: adminBoot() });
    renderPage();
    await waitForDisputesLoaded();

    const button = screen.getByRole("button", { name: "หนี้สิน.csv" });
    fireEvent.click(button);
    expect(button).toHaveTextContent("กำลังดึง...");
    expect(button).toBeDisabled();

    await act(async () => {
      pending.resolve(exportData());
    });

    await waitFor(() => expect(button).toHaveTextContent("หนี้สิน.csv"));
    expect(button).not.toBeDisabled();
    expect(downloadMock).toHaveBeenCalledTimes(1);
  });

  it("shows the backup busy label and resets it afterwards", async () => {
    const pending = deferred<AdminExportData>();
    mockCallImpl(async (action) => {
      if (action === "admin.disputes") return { disputes: [] };
      if (action === "admin.export") return pending.promise;
      return {};
    });
    setBootstrap({ boot: adminBoot() });
    renderPage();
    await waitForDisputesLoaded();

    const button = screen.getByRole("button", { name: "สำรองข้อมูลทั้งหมด (JSON)" });
    fireEvent.click(button);
    expect(button).toHaveTextContent("กำลังสำรอง...");
    expect(button).toBeDisabled();

    await act(async () => {
      pending.resolve(exportData());
    });

    await waitFor(() =>
      expect(button).toHaveTextContent("สำรองข้อมูลทั้งหมด (JSON)")
    );
    expect(button).not.toBeDisabled();
    expect(downloadMock).toHaveBeenCalledTimes(1);
  });

  it("toasts the API error and resets the export button when export data fails", async () => {
    mockCallImpl(async (action) => {
      if (action === "admin.disputes") return { disputes: [] };
      if (action === "admin.export") throw new Error("ดึงข้อมูลไม่สำเร็จ");
      return {};
    });
    setBootstrap({ boot: adminBoot() });
    renderPage();
    await waitForDisputesLoaded();

    const button = screen.getByRole("button", { name: "หนี้สิน.csv" });
    fireEvent.click(button);

    await waitFor(() => {
      expect(toastEl()).toHaveTextContent("ดึงข้อมูลไม่สำเร็จ");
      expect(toastEl()).toHaveClass("error");
    });
    expect(button).toHaveTextContent("หนี้สิน.csv");
    expect(button).not.toBeDisabled();
    expect(downloadMock).not.toHaveBeenCalled();
  });
});

describe("AdminPage invite code", () => {
  it("copies the invite code and toasts success or failure", async () => {
    copyMock.mockRejectedValueOnce(new Error("denied"));
    setBootstrap({ boot: adminBoot() });
    renderPage();
    await waitForDisputesLoaded();

    const button = screen.getByRole("button", { name: "คัดลอกรหัสเชิญ" });
    fireEvent.click(button);

    await waitFor(() => {
      expect(toastEl()).toHaveTextContent("คัดลอกไม่สำเร็จ");
      expect(toastEl()).toHaveClass("error");
    });

    copyMock.mockResolvedValueOnce(undefined);
    fireEvent.click(button);

    await waitFor(() => {
      expect(copyMock).toHaveBeenLastCalledWith("FAM-1234");
      expect(toastEl()).toHaveTextContent("คัดลอกรหัสเชิญแล้ว ✅");
      expect(toastEl()).not.toHaveClass("error");
    });
  });
});
