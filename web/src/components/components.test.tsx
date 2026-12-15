import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Avatar } from "./Avatar";
import { Chip } from "./Chip";
import { EmptyState } from "./EmptyState";
import { FatalPage } from "./FatalPage";
import { Field } from "./Field";
import { Notice } from "./Notice";
import { Skeleton, SkeletonList } from "./Skeleton";

describe("Avatar", () => {
  it("renders an image when picture is present", () => {
    render(<Avatar name="สมชาย" picture="https://example.com/a.png" />);
    const img = document.querySelector("img.avatar") as HTMLImageElement;
    expect(img).toBeInTheDocument();
    expect(img).toHaveAttribute("src", "https://example.com/a.png");
    expect(img).toHaveAttribute("alt", "");
    expect(img.style.width).toBe("38px");
    expect(img.style.height).toBe("38px");
  });

  it("renders initials with a custom size when picture is absent", () => {
    render(<Avatar name="somchai" size={48} />);
    const avatar = document.querySelector("div.avatar") as HTMLElement;
    expect(avatar).toBeInTheDocument();
    expect(avatar).toHaveTextContent("S");
    expect(avatar.style.width).toBe("48px");
    expect(avatar.style.height).toBe("48px");
  });
});

describe("Chip", () => {
  it("maps tones to chip classes", () => {
    const tones = ["", "primary", "income", "expense", "warning", "receivable", "payable"] as const;
    for (const tone of tones) {
      const { unmount } = render(<Chip tone={tone}>ป้าย</Chip>);
      const chip = document.querySelector(".chip") as HTMLElement;
      expect(chip).toHaveTextContent("ป้าย");
      expect(chip.className).toBe(tone ? `chip ${tone}` : "chip");
      unmount();
    }
  });
});

describe("EmptyState", () => {
  it("renders icon, title, sub, and action", () => {
    render(
      <EmptyState
        icon="📭"
        title="ยังไม่มีรายการ"
        sub="เพิ่มรายการแรก"
        action={<button type="button">เพิ่ม</button>}
      />
    );
    const empty = document.querySelector(".empty") as HTMLElement;
    expect(empty.querySelector(".ico")).toHaveTextContent("📭");
    expect(empty.querySelector("p.bold")).toHaveTextContent("ยังไม่มีรายการ");
    expect(empty).toHaveTextContent("เพิ่มรายการแรก");
    expect(screen.getByRole("button", { name: "เพิ่ม" })).toBeInTheDocument();
  });
});

describe("FatalPage", () => {
  it("renders legacy copy and config hint", () => {
    render(<FatalPage message="โหลดไม่สำเร็จ" />);
    expect(document.querySelector("main.page")).toBeInTheDocument();
    const card = document.querySelector(".card") as HTMLElement;
    expect(card.style.marginTop).toBe("40px");
    expect(screen.getByText("เปิดแอปไม่สำเร็จ")).toBeInTheDocument();
    expect(screen.getByText("โหลดไม่สำเร็จ")).toBeInTheDocument();
    expect(card).toHaveTextContent("ตรวจสอบการตั้งค่า LIFF_ID / API_URL ใน js/config.js และเปิดผ่านลิงก์ LIFF เท่านั้น");
    expect(card.querySelector(".notice.info")).toBeInTheDocument();
  });
});

describe("Field", () => {
  it("renders a label with htmlFor and a hint", () => {
    render(
      <Field label="จำนวนเงิน" htmlFor="amount" hint="กรอกตัวเลข">
        <input id="amount" />
      </Field>
    );
    const label = document.querySelector("label") as HTMLLabelElement;
    expect(label).toHaveAttribute("for", "amount");
    expect(label).toHaveTextContent("จำนวนเงิน");
    expect(document.querySelector(".field .hint")).toHaveTextContent("กรอกตัวเลข");
    expect(screen.getByLabelText("จำนวนเงิน")).toBeInTheDocument();
  });
});

describe("Notice", () => {
  it("maps tones to notice classes", () => {
    const { unmount } = render(<Notice>เตือน</Notice>);
    expect(document.querySelector(".notice")?.className).toBe("notice");
    unmount();
    const info = render(<Notice tone="info">ข้อมูล</Notice>);
    expect(document.querySelector(".notice")?.className).toBe("notice info");
    info.unmount();
    render(<Notice tone="danger">อันตราย</Notice>);
    expect(document.querySelector(".notice")?.className).toBe("notice danger");
  });
});

describe("Skeleton", () => {
  it("renders styled skeleton and a list of three", () => {
    const { unmount } = render(<Skeleton height={90} radius={12} marginTop={4} marginBottom={8} />);
    const one = document.querySelector(".skeleton") as HTMLElement;
    expect(one.style.height).toBe("90px");
    expect(one.style.borderRadius).toBe("12px");
    expect(one.style.marginTop).toBe("4px");
    expect(one.style.marginBottom).toBe("8px");
    unmount();

    render(<SkeletonList count={3} />);
    const items = document.querySelectorAll(".skeleton");
    expect(items).toHaveLength(3);
    expect((items[0] as HTMLElement).style.height).toBe("68px");
    expect((items[0] as HTMLElement).style.marginBottom).toBe("10px");
  });
});
