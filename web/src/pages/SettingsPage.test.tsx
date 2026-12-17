import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../app/ToastProvider";
import { useBootstrap } from "../hooks/useBootstrap";
import type { BootstrapStatus, UseBootstrapResult } from "../hooks/useBootstrap";
import { copyText } from "../lib/clipboard";
import { logoutLiff } from "../lib/liff";
import type { Bootstrap } from "../lib/types";
import { makeBoot, makeMember } from "../test/fixtures";
import { SettingsPage } from "./SettingsPage";

vi.mock("../hooks/useBootstrap", () => ({ useBootstrap: vi.fn() }));
vi.mock("../lib/clipboard", () => ({ copyText: vi.fn() }));
vi.mock("../lib/liff", () => ({ logoutLiff: vi.fn() }));

const bootstrapMock = vi.mocked(useBootstrap);
const copyMock = vi.mocked(copyText);
const logoutMock = vi.mocked(logoutLiff);

function setBootstrap(
  options: { boot?: Bootstrap | null; status?: BootstrapStatus; error?: string | null } = {}
): void {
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
}

function renderPage() {
  return render(
    <ToastProvider>
      <SettingsPage />
    </ToastProvider>
  );
}

const HELP_ROWS: ReadonlyArray<readonly [string, string]> = [
  ["50 กาแฟ", "บันทึกรายจ่าย 50 บาท"],
  ["+5000 เงินเดือน", "บันทึกรายรับ 5,000 บาท"],
  ["ให้ยืม 500 นัท", "นัทติดเรา 500 บาท"],
  ["ยืม 1000 นัท", "เราติดนัท 1,000 บาท"],
  ["นัทคืน 500", "นัทแจ้งคืนเงินเรา"],
  ["คืนนัท 500", "เราแจ้งคืนเงินนัท"],
  ["สรุป", "สรุปยอดรวม"],
  ["หนี้", "รายการหนี้ที่ยังเปิดอยู่"],
  ["รายการ", "รายการล่าสุดของคุณ"],
  ["ช่วย", "แสดงวิธีใช้ทั้งหมด"],
];

function adminBoot(): Bootstrap {
  return makeBoot({
    member: {
      id: "m1",
      display_name: "นัท",
      role: "admin",
      status: "active",
      created_at: "2026-01-15T00:00:00.000Z",
    },
    family: { id: "family-1", name: "บ้านสุขใจ", invite_code: "FAM-1234" },
    members: [
      makeMember({ id: "m1", display_name: "นัท", role: "admin", status: "active" }),
      makeMember({ id: "m2", display_name: "สมชาย", role: "member", status: "active" }),
      makeMember({ id: "m3", display_name: "มาลี", role: "member", status: "suspended" }),
    ],
  });
}

function membersCard(): HTMLElement {
  return screen.getByText("สมาชิกในครอบครัว").closest(".card") as HTMLElement;
}

beforeEach(() => {
  bootstrapMock.mockReset();
  copyMock.mockReset();
  logoutMock.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SettingsPage", () => {
  it("renders the shell and the profile card with avatar, name, role chip, and join date", () => {
    setBootstrap({ boot: adminBoot() });
    renderPage();

    expect(document.querySelector(".topbar h1")).toHaveTextContent("ตั้งค่า");
    const activeTab = document.querySelector(".tabbar a.tab.active");
    expect(activeTab).toHaveAttribute("href", "settings.html");
    expect(activeTab).toHaveTextContent("ตั้งค่า");

    const profileCard = document.querySelector(".page > .card") as HTMLElement;
    const avatar = profileCard.querySelector(".avatar") as HTMLElement;
    expect(avatar).toHaveStyle({ width: "56px", height: "56px" });
    expect(within(profileCard).getByText("นัท")).toHaveStyle({ fontSize: "19px", fontWeight: "700" });
    expect(within(profileCard).getByText("หัวหน้าครอบครัว")).toHaveClass("chip", "primary");
    expect(within(profileCard).getByText("ใช้งานตั้งแต่ 15 ม.ค. 2569")).toHaveClass("chip");
  });

  it("shows the admin family card with invite code, active member count, and admin link", () => {
    setBootstrap({ boot: adminBoot() });
    renderPage();

    const familyCard = screen.getByText("บ้านสุขใจ").closest(".card") as HTMLElement;
    expect(within(familyCard).getByText("2 สมาชิก")).toHaveClass("chip");

    const input = within(familyCard).getByLabelText("รหัสเชิญสำหรับสมาชิกใหม่") as HTMLInputElement;
    expect(input).toHaveAttribute("id", "inviteCode");
    expect(input).toHaveValue("FAM-1234");
    expect(input).toHaveAttribute("readonly");
    expect(input.style.fontWeight).toBe("700");
    expect(input.style.letterSpacing).toBe("0.1em");
    expect(input.style.textAlign).toBe("center");
    expect(input.style.background).toBe("var(--primary-soft)");
    expect(input.style.color).toBe("var(--primary)");

    expect(within(familyCard).getByRole("button", { name: "คัดลอก" })).toHaveClass("btn", "btn-ghost");
    expect(
      within(familyCard).getByText("ส่งรหัสนี้ให้สมาชิกในครอบครัวเพื่อผูกบัญชี (สูงสุด 12 คน)")
    ).toHaveClass("hint");

    const adminLink = within(familyCard).getByRole("link", { name: "จัดการครอบครัว" });
    expect(adminLink).toHaveAttribute("href", "admin.html");
    expect(adminLink).toHaveClass("btn", "btn-primary", "btn-block", "mt");
    expect(
      within(familyCard).queryByText(
        "รหัสเชิญดูแลโดยหัวหน้าครอบครัว — สอบถามได้จากเจ้าของบัญชี"
      )
    ).toBeNull();
  });

  it("shows the invite notice and no admin controls for a member even when a code exists", () => {
    setBootstrap({
      boot: makeBoot({
        member: { id: "m2", display_name: "สมชาย", role: "member", status: "active" },
        family: { id: "family-1", name: "บ้านสุขใจ", invite_code: "FAM-1234" },
        members: [
          makeMember({ id: "m2", display_name: "สมชาย", role: "member", status: "active" }),
        ],
      }),
    });
    renderPage();

    const notice = screen.getByText(
      "รหัสเชิญดูแลโดยหัวหน้าครอบครัว — สอบถามได้จากเจ้าของบัญชี"
    );
    expect(notice).toHaveClass("notice", "info");
    expect(screen.getByText("1 สมาชิก")).toHaveClass("chip");
    expect(screen.queryByLabelText("รหัสเชิญสำหรับสมาชิกใหม่")).toBeNull();
    expect(screen.queryByRole("button", { name: "คัดลอก" })).toBeNull();
    expect(screen.queryByRole("link", { name: "จัดการครอบครัว" })).toBeNull();

    const profileCard = document.querySelector(".page > .card") as HTMLElement;
    const roleChip = within(profileCard).getByText("สมาชิก");
    expect(roleChip).toHaveClass("chip");
    expect(roleChip).not.toHaveClass("primary");
  });

  it("shows the invite notice for an admin without an invite code but keeps the admin link", () => {
    const boot = adminBoot();
    boot.family = { id: "family-1", name: "" };
    setBootstrap({ boot });
    renderPage();

    expect(
      screen.getByText("รหัสเชิญดูแลโดยหัวหน้าครอบครัว — สอบถามได้จากเจ้าของบัญชี")
    ).toHaveClass("notice", "info");
    expect(screen.queryByLabelText("รหัสเชิญสำหรับสมาชิกใหม่")).toBeNull();
    expect(screen.queryByRole("button", { name: "คัดลอก" })).toBeNull();
    expect(screen.getByRole("link", { name: "จัดการครอบครัว" })).toHaveAttribute(
      "href",
      "admin.html"
    );
    expect(screen.getByText("ครอบครัว")).toHaveClass("card-title");
  });

  it("renders member rows with avatar 38, self marker, role/status sub, and status chips", () => {
    setBootstrap({ boot: adminBoot() });
    renderPage();

    const rows = Array.from(membersCard().querySelectorAll(".member-row"));
    expect(rows).toHaveLength(3);
    const rendered = rows.map((row) => ({
      avatar: (row.querySelector(".avatar") as HTMLElement).style.width,
      name: row.querySelector(".name")?.textContent,
      sub: row.querySelector(".sub")?.textContent,
      chip: row.querySelector(".chip")?.textContent,
      chipClass: row.querySelector(".chip")?.className,
    }));
    expect(rendered).toEqual([
      {
        avatar: "38px",
        name: "นัท (คุณ)",
        sub: "หัวหน้าครอบครัว",
        chip: "ใช้งาน",
        chipClass: "chip income",
      },
      { avatar: "38px", name: "สมชาย", sub: "สมาชิก", chip: "ใช้งาน", chipClass: "chip income" },
      {
        avatar: "38px",
        name: "มาลี",
        sub: "สมาชิก · ถูกระงับ",
        chip: "ระงับ",
        chipClass: "chip expense",
      },
    ]);
  });

  it("copies the invite code and shows the success toast", async () => {
    copyMock.mockResolvedValue(undefined);
    setBootstrap({ boot: adminBoot() });
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "คัดลอก" }));

    await waitFor(() => expect(copyMock).toHaveBeenCalledWith("FAM-1234"));
    const toast = document.querySelector("#appToast") as HTMLElement;
    await waitFor(() => {
      expect(toast).toHaveTextContent("คัดลอกรหัสเชิญแล้ว ✅");
      expect(toast).toHaveClass("show");
      expect(toast).not.toHaveClass("error");
    });
  });

  it("shows an error toast when copying fails", async () => {
    copyMock.mockRejectedValue(new Error("denied"));
    setBootstrap({ boot: adminBoot() });
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "คัดลอก" }));

    const toast = document.querySelector("#appToast") as HTMLElement;
    await waitFor(() => {
      expect(toast).toHaveTextContent("คัดลอกไม่สำเร็จ กรุณากดค้างเพื่อคัดลอก");
      expect(toast).toHaveClass("show", "error");
    });
  });

  it("renders the help, debts, and logout rows", () => {
    setBootstrap({ boot: adminBoot() });
    renderPage();

    const helpButton = screen.getByRole("button", { name: /วิธีใช้ผ่านแชท/ });
    expect(helpButton).toHaveClass("member-row");
    expect(helpButton).toHaveAttribute("id", "btnHelp");
    expect(helpButton.querySelector(".item-icon")).toHaveTextContent("💬");
    expect(within(helpButton).getByText("พิมพ์คำสั่งสั้น ๆ ใน LINE")).toHaveClass("sub");
    expect(helpButton.querySelector(".chev")).toHaveTextContent("›");

    const debtsLink = screen.getByRole("link", { name: /รายการหนี้ทั้งหมด/ });
    expect(debtsLink).toHaveAttribute("href", "debts.html");
    expect(debtsLink).toHaveClass("member-row");
    expect(debtsLink.querySelector(".item-icon")).toHaveTextContent("🤝");
    expect(within(debtsLink).getByText("ดูยอดค้างและประวัติ")).toHaveClass("sub");

    const logoutButton = screen.getByRole("button", { name: /ออกจากระบบ LINE/ });
    expect(logoutButton).toHaveClass("member-row");
    expect(logoutButton).toHaveAttribute("id", "btnLogout");
    const logoutIcon = logoutButton.querySelector(".item-icon") as HTMLElement;
    expect(logoutIcon).toHaveTextContent("🚪");
    expect(logoutIcon.style.background).toBe("var(--expense-soft)");
    expect(within(logoutButton).getByText("ออกจากระบบ LINE").style.color).toBe(
      "var(--expense)"
    );
    expect(
      within(logoutButton).getByText("กลับเข้าสู่ระบบใหม่เมื่อเปิดแอปอีกครั้ง")
    ).toHaveClass("sub");
  });

  it("opens the help sheet with the exact notice, 10 command rows in order, and footnote", () => {
    setBootstrap({ boot: adminBoot() });
    renderPage();

    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /วิธีใช้ผ่านแชท/ }));

    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector(".sheet-title")).toHaveTextContent("วิธีใช้ผ่านแชท");
    expect(
      within(dialog).getByText(
        "พิมพ์ข้อความเหล่านี้ในแชทกับ LINE Official Account ได้เลย ระบบจะแสดงการ์ดยืนยันก่อนบันทึกทุกครั้ง"
      )
    ).toHaveClass("notice", "info", "mb");

    const rows = Array.from(dialog.querySelectorAll(".kv")).map((row) => [
      row.querySelector(".k")?.textContent,
      row.querySelector(".v")?.textContent,
    ]);
    expect(rows).toEqual(HELP_ROWS);
    expect(rows).toHaveLength(10);

    expect(
      within(dialog).getByText(
        "หลังพิมพ์คำสั่ง ระบบจะสร้างการ์ด “ตรวจสอบก่อนบันทึก” ให้กดยืนยัน และสามารถกด “จำคำนี้” เพื่อใช้คำสั่งเดิมครั้งต่อไปได้"
      )
    ).toHaveClass("small", "muted", "mt");

    fireEvent.click(within(dialog).getByRole("button", { name: "ปิด" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks for confirmation before logging out", () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    setBootstrap({ boot: adminBoot() });
    renderPage();

    const logoutButton = screen.getByRole("button", { name: /ออกจากระบบ LINE/ });
    fireEvent.click(logoutButton);
    expect(confirmSpy).toHaveBeenCalledWith("ออกจากระบบ LINE ใช่ไหม?");
    expect(logoutMock).not.toHaveBeenCalled();

    confirmSpy.mockReturnValue(true);
    fireEvent.click(logoutButton);
    expect(confirmSpy).toHaveBeenCalledTimes(2);
    expect(logoutMock).toHaveBeenCalledTimes(1);
  });

  it("renders the footer copy", () => {
    setBootstrap({ boot: adminBoot() });
    renderPage();

    const footer = document.querySelector(".center.tiny.muted.mt") as HTMLElement;
    expect(footer).not.toBeNull();
    expect(footer.innerHTML).toBe(
      "LINE Family Finance · v1.0.0<br>ข้อมูลหลักเก็บใน Supabase และสำรองไป Google Sheets"
    );
    expect(footer.style.paddingBottom).toBe("10px");
    expect(footer.style.lineHeight).toBe("1.8");
  });

  it("renders the legacy skeleton while loading and FatalPage on error", () => {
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
      { height: "120px", marginTop: "12px" },
      { height: "200px", marginTop: "14px" },
    ]);
    unmount();

    setBootstrap({ boot: null, status: "error", error: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ" });
    renderPage();

    expect(screen.getByText("เปิดแอปไม่สำเร็จ")).toBeInTheDocument();
    expect(screen.getByText("เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ")).toBeInTheDocument();
    expect(document.querySelector(".topbar")).toBeNull();
    expect(document.querySelector(".tabbar")).toBeNull();
  });
});
