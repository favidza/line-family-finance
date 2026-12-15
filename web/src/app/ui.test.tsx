import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AppShell } from "./AppShell";
import { ErrorBoundary } from "./ErrorBoundary";
import { Sheet } from "./Sheet";
import { ToastProvider, useToast } from "./ToastProvider";

describe("AppShell", () => {
  it("renders the title, action, and five tabs in exact order with settings active", () => {
    render(
      <AppShell
        title="ตั้งค่า"
        active="settings"
        action={<button type="button">บันทึก</button>}
      >
        <p>เนื้อหา</p>
      </AppShell>
    );

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("ตั้งค่า");
    const header = document.querySelector(".topbar");
    expect(header?.querySelector("h1")).toHaveTextContent("ตั้งค่า");
    expect(header?.lastElementChild).toHaveTextContent("บันทึก");

    const tabs = Array.from(document.querySelectorAll(".tabbar a.tab"));
    expect(tabs).toHaveLength(5);
    expect(tabs.map((a) => [a.getAttribute("href"), a.textContent?.trim()])).toEqual([
      ["index.html", "🏠หน้าหลัก"],
      ["debts.html", "🤝หนี้สิน"],
      ["tx.html", "＋"],
      ["tx.html?view=list", "📋รายการ"],
      ["settings.html", "⚙️ตั้งค่า"],
    ]);
    expect(tabs[4]).toHaveClass("active");
    expect(document.querySelectorAll(".tab.active")).toHaveLength(1);
    expect(document.querySelector("main.page")).toHaveTextContent("เนื้อหา");
  });

  it("renders a back button that calls history.back()", () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    render(<AppShell title="รายละเอียด" back><p>เนื้อหา</p></AppShell>);

    const btn = screen.getByRole("button", { name: "ย้อนกลับ" });
    expect(btn).toHaveClass("back-btn");
    expect(btn).toHaveTextContent("‹");
    fireEvent.click(btn);
    expect(back).toHaveBeenCalledTimes(1);
  });
});

function ToastHarness() {
  const toast = useToast();
  return (
    <>
      <button type="button" onClick={() => toast("บันทึกแล้ว ✅")}>
        ok
      </button>
      <button type="button" onClick={() => toast("พลาด", "error")}>
        error
      </button>
    </>
  );
}

describe("ToastProvider", () => {
  it("shows a toast for 2800ms, supports error tone, and resets the timer", () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>
    );

    const el = document.querySelector("#appToast") as HTMLElement;
    expect(el).toHaveAttribute("aria-live", "polite");
    expect(el).toHaveClass("toast");

    fireEvent.click(screen.getByText("ok"));
    expect(el).toHaveTextContent("บันทึกแล้ว ✅");
    expect(el).toHaveClass("toast", "show");
    expect(el).not.toHaveClass("error");

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(el).toHaveClass("toast", "show");

    fireEvent.click(screen.getByText("ok"));
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(el).toHaveClass("toast", "show");
    act(() => {
      vi.advanceTimersByTime(1800);
    });
    expect(el).toHaveClass("toast");
    expect(el).not.toHaveClass("show");

    fireEvent.click(screen.getByText("error"));
    expect(el).toHaveClass("toast", "show", "error");

    act(() => {
      vi.advanceTimersByTime(2800);
    });
    expect(el.className).toBe("toast");
  });

  it("throws when useToast is used outside the provider", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<ToastHarness />)).toThrow(/ToastProvider/);
  });
});

describe("Sheet", () => {
  it("renders a portal dialog and closes on close button, backdrop, not inside", () => {
    const onClose = vi.fn();
    const { unmount } = render(
      <Sheet title="เพิ่มรายการ" onClose={onClose}>
        <p>เนื้อหาในชีต</p>
      </Sheet>
    );

    const modal = document.querySelector(".modal") as HTMLElement;
    const sheet = document.querySelector(".sheet") as HTMLElement;
    expect(modal.parentElement).toBe(document.body);
    expect(sheet).toHaveAttribute("role", "dialog");
    expect(sheet).toHaveAttribute("aria-modal", "true");
    expect(document.querySelector(".sheet-title")).toHaveTextContent("เพิ่มรายการ");
    expect(document.querySelector(".sheet-body")).toHaveTextContent("เนื้อหาในชีต");

    const close = document.querySelector(".sheet-close") as HTMLButtonElement;
    expect(close).toHaveAttribute("type", "button");
    expect(close).toHaveAttribute("aria-label", "ปิด");
    expect(close).toHaveTextContent("✕");

    fireEvent.click(sheet);
    fireEvent.click(screen.getByText("เนื้อหาในชีต"));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(close);
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(modal);
    expect(onClose).toHaveBeenCalledTimes(2);
    unmount();
  });
});

describe("ErrorBoundary", () => {
  it("renders FatalPage when a child throws", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    function Boom(): React.ReactNode {
      throw new Error("ระเบิด");
    }
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    );

    expect(screen.getByText("เปิดแอปไม่สำเร็จ")).toBeInTheDocument();
    expect(screen.getByText("ระเบิด")).toBeInTheDocument();
    expect(document.querySelector("main.page")).toBeInTheDocument();
  });
});
