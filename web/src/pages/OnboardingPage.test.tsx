import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callRaw } from "../lib/api";
import { getProfile, initLiff } from "../lib/liff";
import { replace } from "../lib/navigation";
import { makeMember } from "../test/fixtures";
import { OnboardingPage } from "./OnboardingPage";

vi.mock("../lib/api", () => ({ callRaw: vi.fn() }));
vi.mock("../lib/liff", () => ({ initLiff: vi.fn(), getProfile: vi.fn() }));
vi.mock("../lib/navigation", () => ({ replace: vi.fn() }));

const callRawMock = vi.mocked(callRaw);
const initLiffMock = vi.mocked(initLiff);
const getProfileMock = vi.mocked(getProfile);
const replaceMock = vi.mocked(replace);

type CallRawImpl = (action: string, payload?: unknown) => Promise<unknown>;

function mockCallRaw(impl: CallRawImpl): void {
  (callRawMock as unknown as { mockImplementation: (fn: CallRawImpl) => void }).mockImplementation(
    impl
  );
}

function registerCalls(): unknown[][] {
  return (callRawMock.mock.calls as unknown as [string, unknown?][]).filter(
    ([action]) => action === "auth.register"
  );
}

function notRegistered(profile?: { name?: string; picture?: string }): void {
  mockCallRaw(async (action) => {
    if (action === "bootstrap") {
      return { ok: false, code: "NOT_REGISTERED", message: "ยังไม่ได้ผูกบัญชี", profile };
    }
    throw new Error(`unexpected action: ${action}`);
  });
}

/** Drains the mocked promise chain (initLiff → bootstrap → getProfile) under fake timers. */
async function flushAsync(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 8; i += 1) await Promise.resolve();
  });
}

function renderPage() {
  return render(<OnboardingPage />);
}

const member = makeMember({ id: "member-9", display_name: "นัท" });
const family = { id: "family-9", name: "บ้านสุขใจ" };

beforeEach(() => {
  callRawMock.mockReset();
  initLiffMock.mockReset();
  getProfileMock.mockReset();
  replaceMock.mockReset();
  initLiffMock.mockResolvedValue(undefined);
  getProfileMock.mockResolvedValue({ userId: "user-1", displayName: "นัท" });
});

describe("OnboardingPage", () => {
  it("redirects to index.html and renders nothing when bootstrap succeeds", async () => {
    mockCallRaw(async (action) => {
      expect(action).toBe("bootstrap");
      return { ok: true, data: { member } };
    });

    renderPage();

    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith("index.html"));
    expect(replaceMock).toHaveBeenCalledTimes(1);
    expect(getProfileMock).not.toHaveBeenCalled();
    expect(screen.queryByText("สมุดบัญชีครอบครัว")).toBeNull();
    expect(screen.queryByRole("button", { name: "ผูกบัญชีและเริ่มใช้งาน" })).toBeNull();
  });

  it("renders the legacy fatal markup for a non-NOT_REGISTERED bootstrap error", async () => {
    mockCallRaw(async () => ({ ok: false, code: "SUSPENDED", message: "บัญชีนี้ถูกระงับการใช้งาน" }));

    renderPage();

    await waitFor(() => expect(screen.getByText("เปิดแอปไม่สำเร็จ")).toBeInTheDocument());
    expect(screen.getByText("บัญชีนี้ถูกระงับการใช้งาน")).toHaveClass("sub");
    expect(document.querySelector("main.page")).toBeNull();
    expect(document.querySelector(".topbar")).toBeNull();
    expect(document.querySelector(".tabbar")).toBeNull();

    const wrapper = document.querySelector("body > div")?.firstElementChild as HTMLElement;
    expect(wrapper.style.width).toBe("100%");
    expect((wrapper.querySelector(".center") as HTMLElement).style.paddingTop).toBe("8vh");
    expect(wrapper.querySelector(".center > div")).toHaveTextContent("⚠️");

    const notice = wrapper.querySelector(".card .notice.info") as HTMLElement;
    expect(notice).toHaveClass("notice", "info");
    expect(notice.style.textAlign).toBe("left");
    expect(notice.textContent).toContain("LIFF_ID");
    expect(notice.textContent).toContain("API_URL");
    expect(notice.textContent).toContain("js/config.js");
    expect(notice.textContent).not.toContain("liff/js/config.js");
    expect(notice.textContent).toContain("เปิดแอปผ่านลิงก์ LIFF ของ LINE");
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it("falls back to the default fatal message when bootstrap fails without one", async () => {
    mockCallRaw(async () => ({ ok: false, code: "UNKNOWN" }));

    renderPage();

    await waitFor(() => expect(screen.getByText("ไม่สามารถตรวจสอบบัญชีได้")).toBeInTheDocument());
    expect(screen.getByText("เปิดแอปไม่สำเร็จ")).toBeInTheDocument();
  });

  it("renders the fatal markup when LIFF initialization fails", async () => {
    initLiffMock.mockRejectedValue(new Error("โหลด LIFF SDK ไม่สำเร็จ"));

    renderPage();

    await waitFor(() => expect(screen.getByText("เปิดแอปไม่สำเร็จ")).toBeInTheDocument());
    expect(screen.getByText("โหลด LIFF SDK ไม่สำเร็จ")).toHaveClass("sub");
    expect(callRawMock).not.toHaveBeenCalled();
  });

  it("prefills the name and focuses the code field after 300 ms for NOT_REGISTERED", async () => {
    vi.useFakeTimers();
    getProfileMock.mockResolvedValue({ userId: "user-1", displayName: "นัท" });
    notRegistered();

    renderPage();
    await flushAsync();

    const nameInput = screen.getByLabelText("ชื่อที่ใช้แสดงในครอบครัว") as HTMLInputElement;
    expect(nameInput).toHaveValue("นัท");

    const codeInput = screen.getByLabelText("รหัสเชิญของครอบครัว");
    expect(codeInput).not.toHaveFocus();

    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(codeInput).not.toHaveFocus();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(codeInput).toHaveFocus();
  });

  it("renders an empty name field when no profile is available", async () => {
    getProfileMock.mockResolvedValue(null);
    notRegistered();

    renderPage();

    await waitFor(() =>
      expect(screen.getByText("สมุดบัญชีครอบครัว")).toBeInTheDocument()
    );
    expect(screen.getByLabelText("ชื่อที่ใช้แสดงในครอบครัว")).toHaveValue("");
  });

  it("prefills the name from the bootstrap profile name fallback", async () => {
    getProfileMock.mockResolvedValue(null);
    notRegistered({ name: "นัท" });

    renderPage();

    await waitFor(() =>
      expect(screen.getByText("สมุดบัญชีครอบครัว")).toBeInTheDocument()
    );
    expect(screen.getByLabelText("ชื่อที่ใช้แสดงในครอบครัว")).toHaveValue("นัท");
  });

  it("renders the legacy form markup with the exact copy", async () => {
    notRegistered();

    renderPage();

    await waitFor(() => expect(screen.getByText("สมุดบัญชีครอบครัว")).toBeInTheDocument());

    const wrapper = document.querySelector("body > div")?.firstElementChild as HTMLElement;
    expect(wrapper.style.width).toBe("100%");
    expect(wrapper.querySelector(".text-center .logo")).toHaveTextContent("🏠");

    const sub = screen.getByText(/จดรายรับ–รายจ่าย และหนี้สองฝั่ง/);
    expect(sub.tagName).toBe("P");
    expect(sub).toHaveClass("sub");
    expect(sub.innerHTML).toBe(
      "จดรายรับ–รายจ่าย และหนี้สองฝั่ง<br>ในที่เดียว สำหรับคนในครอบครัว"
    );

    expect(screen.getByText("ผูกบัญชีกับครอบครัว")).toHaveClass("bold");
    expect(screen.getByText("ครั้งแรกครั้งเดียว")).toHaveClass("chip", "primary");

    const nameInput = screen.getByLabelText("ชื่อที่ใช้แสดงในครอบครัว") as HTMLInputElement;
    expect(nameInput).toHaveAttribute("id", "obName");
    expect(nameInput).toHaveAttribute("maxlength", "40");
    expect(nameInput).toHaveAttribute("placeholder", "เช่น นัท");
    expect(screen.getByText("ชื่อนี้ต้องไม่ซ้ำกับสมาชิกคนอื่น")).toHaveClass("hint");

    const codeInput = screen.getByLabelText("รหัสเชิญของครอบครัว") as HTMLInputElement;
    expect(codeInput).toHaveAttribute("id", "obCode");
    expect(codeInput).toHaveAttribute("maxlength", "32");
    expect(codeInput).toHaveAttribute("placeholder", "เช่น FAMILY68");
    expect(codeInput).toHaveAttribute("autocapitalize", "characters");
    expect(codeInput.style.textTransform).toBe("uppercase");
    expect(codeInput.style.letterSpacing).toBe("0.08em");
    expect(codeInput.style.fontWeight).toBe("700");
    expect(
      screen.getByText("ขอรหัสได้จากหัวหน้าครอบครัว (คนแรกที่ผูกบัญชี)")
    ).toHaveClass("hint");

    const errorEl = document.querySelector("#obError") as HTMLElement;
    expect(errorEl).toHaveClass("notice", "danger");
    expect(errorEl).toHaveAttribute("hidden");
    expect(errorEl).toBeEmptyDOMElement();

    expect(screen.getByRole("button", { name: "ผูกบัญชีและเริ่มใช้งาน" })).toHaveClass(
      "btn",
      "btn-primary",
      "btn-block",
      "mt"
    );

    const details = document.querySelector("details") as HTMLElement;
    expect(details).toHaveClass("mt", "small", "muted");
    expect(details.style.padding).toBe("0px 4px");
    const summary = details.querySelector("summary") as HTMLElement;
    expect(summary).toHaveTextContent("ยังไม่มีรหัสเชิญ / เพิ่งติดตั้งครั้งแรก?");
    expect(summary.style.cursor).toBe("pointer");
    expect((details.querySelector(".card") as HTMLElement).style.marginTop).toBe("10px");
    expect((details.querySelector("ol") as HTMLElement).style.paddingLeft).toBe("18px");
    expect((details.querySelector("ol") as HTMLElement).style.lineHeight).toBe("1.8");
    const steps = Array.from(details.querySelectorAll("li")).map((li) => li.textContent);
    expect(steps).toEqual([
      "หัวหน้าครอบครัวรันสคริปต์ scripts/setup-family.sql ใน Supabase SQL Editor",
      "จดรหัสเชิญที่สคริปต์สร้างให้",
      "สมาชิกทุกคนกรอกรหัสเดียวกันนี้",
      "คนแรกที่ผูกบัญชีจะได้สิทธิ์ หัวหน้าครอบครัว (admin) โดยอัตโนมัติ",
    ]);

    expect(document.querySelector(".topbar")).toBeNull();
    expect(document.querySelector(".tabbar")).toBeNull();
  });

  it("shows the exact error and skips the API when the code is empty", async () => {
    notRegistered();

    renderPage();

    await waitFor(() => expect(screen.getByText("สมุดบัญชีครอบครัว")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "ผูกบัญชีและเริ่มใช้งาน" }));

    const errorEl = document.querySelector("#obError") as HTMLElement;
    expect(errorEl).toHaveTextContent("กรุณากรอกรหัสเชิญของครอบครัว");
    expect(errorEl).not.toHaveAttribute("hidden");
    expect(registerCalls()).toHaveLength(0);
  });

  it("submits auth.register with the trimmed name and code, shows busy, then the success screen and redirects after 900 ms", async () => {
    vi.useFakeTimers();
    let resolveRegister: (value: unknown) => void = () => {};
    mockCallRaw(async (action) => {
      if (action === "bootstrap") return { ok: false, code: "NOT_REGISTERED" };
      return await new Promise((resolve) => {
        resolveRegister = resolve;
      });
    });

    renderPage();
    await flushAsync();

    fireEvent.change(screen.getByLabelText("ชื่อที่ใช้แสดงในครอบครัว"), {
      target: { value: "  นัท  " },
    });
    fireEvent.change(screen.getByLabelText("รหัสเชิญของครอบครัว"), {
      target: { value: "  FAMILY68  " },
    });

    const button = screen.getByRole("button", { name: "ผูกบัญชีและเริ่มใช้งาน" });
    fireEvent.click(button);

    expect(button).toBeDisabled();
    expect(button).toHaveTextContent("กำลังผูกบัญชี...");
    expect(registerCalls()).toHaveLength(1);
    expect(registerCalls()[0][1]).toEqual({ name: "นัท", code: "FAMILY68" });

    await act(async () => {
      resolveRegister({ ok: true, data: { member, family } });
      for (let i = 0; i < 8; i += 1) await Promise.resolve();
    });

    expect(screen.getByText("ยินดีต้อนรับ!")).toBeInTheDocument();
    expect(document.querySelector(".center > div")).toHaveTextContent("🎉");
    const successSub = document.querySelector(".center .sub") as HTMLElement;
    expect(successSub).toHaveClass("sub");
    expect(successSub.innerHTML).toBe("นัท<br>บ้านสุขใจ");
    expect(screen.getByText("ผูกบัญชีสำเร็จ กำลังพาเข้าแอป...")).toHaveClass("notice", "info");
    expect(document.querySelector(".topbar")).toBeNull();
    expect(document.querySelector(".tabbar")).toBeNull();

    act(() => {
      vi.advanceTimersByTime(899);
    });
    expect(replaceMock).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(replaceMock).toHaveBeenCalledWith("index.html");
  });

  it("falls back to ครอบครัวของคุณ and the typed name when the register result omits them", async () => {
    mockCallRaw(async (action) => {
      if (action === "bootstrap") return { ok: false, code: "NOT_REGISTERED" };
      return {
        ok: true,
        data: { member: { ...member, display_name: "" }, family: { id: "family-9", name: "" } },
      };
    });

    renderPage();

    await waitFor(() => expect(screen.getByText("สมุดบัญชีครอบครัว")).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText("รหัสเชิญของครอบครัว"), {
      target: { value: "FAMILY68" },
    });
    fireEvent.click(screen.getByRole("button", { name: "ผูกบัญชีและเริ่มใช้งาน" }));

    await waitFor(() => expect(screen.getByText("ยินดีต้อนรับ!")).toBeInTheDocument());
    expect(document.querySelector(".center .sub")?.innerHTML).toBe("นัท<br>ครอบครัวของคุณ");
  });

  it("shows the error envelope message and re-enables the button", async () => {
    mockCallRaw(async (action) => {
      if (action === "bootstrap") return { ok: false, code: "NOT_REGISTERED" };
      return { ok: false, code: "INVALID_CODE", message: "รหัสเชิญไม่ถูกต้อง" };
    });

    renderPage();

    await waitFor(() => expect(screen.getByText("สมุดบัญชีครอบครัว")).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText("รหัสเชิญของครอบครัว"), {
      target: { value: "WRONG" },
    });
    fireEvent.click(screen.getByRole("button", { name: "ผูกบัญชีและเริ่มใช้งาน" }));

    await waitFor(() => expect(screen.getByText("รหัสเชิญไม่ถูกต้อง")).toBeInTheDocument());
    const errorEl = document.querySelector("#obError") as HTMLElement;
    expect(errorEl).toHaveClass("notice", "danger");
    expect(errorEl).not.toHaveAttribute("hidden");

    const button = screen.getByRole("button", { name: "ผูกบัญชีและเริ่มใช้งาน" });
    expect(button).toBeEnabled();
    expect(screen.queryByText("ยินดีต้อนรับ!")).toBeNull();
  });

  it("submits when Enter is pressed in the code field", async () => {
    mockCallRaw(async (action) => {
      if (action === "bootstrap") return { ok: false, code: "NOT_REGISTERED" };
      return { ok: false, code: "INVALID_CODE", message: "รหัสเชิญไม่ถูกต้อง" };
    });

    renderPage();

    await waitFor(() => expect(screen.getByText("สมุดบัญชีครอบครัว")).toBeInTheDocument());
    const codeInput = screen.getByLabelText("รหัสเชิญของครอบครัว");
    fireEvent.change(codeInput, { target: { value: "FAMILY68" } });
    fireEvent.keyDown(codeInput, { key: "Enter" });

    await waitFor(() => expect(registerCalls()).toHaveLength(1));
    expect(registerCalls()[0][1]).toEqual({ name: "นัท", code: "FAMILY68" });
  });
});
