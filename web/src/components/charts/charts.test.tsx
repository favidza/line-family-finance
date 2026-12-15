import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DoughnutChart } from "./DoughnutChart";
import { MonthlyBarChart } from "./MonthlyBarChart";
import { PALETTE, donutSegments, niceMax, shortMonth } from "./chartMath";

function expectNoBadAttributes(container: HTMLElement) {
  for (const el of Array.from(container.querySelectorAll("*"))) {
    for (const attr of Array.from(el.attributes)) {
      expect(attr.value).not.toMatch(/NaN|Infinity|undefined/);
    }
  }
}

describe("chartMath", () => {
  it("uses the fixed eight-color palette", () => {
    expect(PALETTE).toEqual([
      "#2563eb",
      "#f59e0b",
      "#16a34a",
      "#dc2626",
      "#8b5cf6",
      "#0891b2",
      "#ea580c",
      "#64748b",
    ]);
  });

  it("splits 50/50 into half segments", () => {
    const segments = donutSegments([50, 50]);
    expect(segments.map((s) => s.fraction)).toEqual([0.5, 0.5]);
    expect(segments.map((s) => s.start)).toEqual([0, 0.5]);
    expect(segments.map((s) => s.end)).toEqual([0.5, 1]);
    expect(segments.map((s) => s.color)).toEqual([PALETTE[0], PALETTE[1]]);
  });

  it("sums fractions to 1 and accumulates offsets", () => {
    const segments = donutSegments([1, 2, 3]);
    expect(segments).toHaveLength(3);
    expect(segments.reduce((sum, s) => sum + s.fraction, 0)).toBeCloseTo(1, 10);
    expect(segments[0].start).toBe(0);
    expect(segments[1].start).toBeCloseTo(segments[0].end, 10);
    expect(segments[2].start).toBeCloseTo(segments[1].end, 10);
    expect(segments[1].end).toBeCloseTo(0.5, 10);
    expect(segments[2].end).toBeCloseTo(1, 10);
  });

  it("returns no segments for empty or all-zero input", () => {
    expect(donutSegments([])).toEqual([]);
    expect(donutSegments([0, 0])).toEqual([]);
    expect(donutSegments([0, Number.NaN, -3])).toEqual([]);
  });

  it("computes a positive round nice max", () => {
    expect(niceMax(0)).toBeGreaterThan(0);
    expect(niceMax(-10)).toBeGreaterThan(0);
    expect(niceMax(Number.NaN)).toBeGreaterThan(0);
    expect(niceMax(900)).toBeGreaterThanOrEqual(900);
    expect(niceMax(1200)).toBeGreaterThanOrEqual(1200);
  });

  it("formats Thai short months and preserves invalid input", () => {
    expect(shortMonth("2026-01")).toBe("ม.ค.");
    expect(shortMonth("2026-12")).toBe("ธ.ค.");
    expect(shortMonth("bad")).toBe("bad");
    expect(shortMonth("2026-13")).toBe("2026-13");
  });
});

describe("DoughnutChart", () => {
  it("renders an img-role SVG with segment circles, legend, and no canvas", () => {
    const { container } = render(
      <DoughnutChart
        rows={[
          { name: "อาหาร", amount: 300 },
          { name: "เดินทาง", amount: "100" },
        ]}
      />
    );
    const svg = screen.getByRole("img");
    expect(svg.tagName.toLowerCase()).toBe("svg");
    expect(svg).toHaveClass("chart-svg");
    expect(svg).toHaveAttribute("viewBox", "0 0 100 100");
    expect(svg).toHaveAttribute("aria-label");
    expect(svg.getAttribute("aria-label")).toMatch(/[\u0E00-\u0E7F]/);

    const circles = svg.querySelectorAll("circle");
    expect(circles).toHaveLength(2);
    for (const circle of Array.from(circles)) {
      expect(circle).toHaveAttribute("r", "41.5");
      expect(circle).toHaveAttribute("stroke-width", "17");
      expect(circle).toHaveAttribute("transform", "rotate(-90 50 50)");
      expect(circle).toHaveAttribute("stroke-dasharray");
      expect(circle).toHaveAttribute("stroke-dashoffset");
    }
    expect(circles[0]).toHaveAttribute("stroke", PALETTE[0]);
    expect(circles[1]).toHaveAttribute("stroke", PALETTE[1]);

    expect(screen.getByText("อาหาร")).toBeInTheDocument();
    expect(screen.getByText("เดินทาง")).toBeInTheDocument();
    expect(container.querySelectorAll(".chart-legend .chart-dot")).toHaveLength(2);
    expect(container.querySelector("canvas")).toBeNull();
    expectNoBadAttributes(container);
  });

  it("renders no segments for all-zero data without NaN attributes", () => {
    const { container } = render(
      <DoughnutChart
        rows={[
          { name: "อาหาร", amount: 0 },
          { name: "เดินทาง", amount: 0 },
        ]}
      />
    );
    expect(container.querySelectorAll("svg circle")).toHaveLength(0);
    expect(container.querySelector("canvas")).toBeNull();
    expectNoBadAttributes(container);
  });
});

describe("MonthlyBarChart", () => {
  it("renders month labels, legend, and four grouped bars", () => {
    const { container } = render(
      <MonthlyBarChart
        rows={[
          { month: "2026-11", income: "1000", expense: 400 },
          { month: "2026-12", income: 500, expense: 900 },
        ]}
      />
    );
    const svg = screen.getByRole("img");
    expect(svg.tagName.toLowerCase()).toBe("svg");
    expect(svg).toHaveClass("chart-svg");
    expect(svg).toHaveAttribute("viewBox", "0 0 320 150");
    expect(svg).toHaveAttribute("aria-label");
    expect(svg.getAttribute("aria-label")).toMatch(/[\u0E00-\u0E7F]/);

    expect(screen.getByText("พ.ย.")).toBeInTheDocument();
    expect(screen.getByText("ธ.ค.")).toBeInTheDocument();
    expect(screen.getByText("รายรับ")).toBeInTheDocument();
    expect(screen.getByText("รายจ่าย")).toBeInTheDocument();
    expect(container.querySelectorAll(".chart-legend .chart-dot")).toHaveLength(2);

    const bars = svg.querySelectorAll("rect");
    expect(bars).toHaveLength(4);
    for (const bar of Array.from(bars)) {
      expect(bar).toHaveAttribute("rx", "2");
      expect(Number(bar.getAttribute("width"))).toBeLessThanOrEqual(16);
      expect(Number(bar.getAttribute("width"))).toBeGreaterThan(0);
      expect(Number(bar.getAttribute("height"))).toBeGreaterThanOrEqual(0);
    }
    expect(bars[0]).toHaveAttribute("fill", "#16a34a");
    expect(bars[1]).toHaveAttribute("fill", "#dc2626");
    expect(container.querySelector("canvas")).toBeNull();
    expectNoBadAttributes(container);
  });

  it("renders all-zero rows without NaN attributes", () => {
    const { container } = render(
      <MonthlyBarChart
        rows={[
          { month: "2026-11", income: 0, expense: 0 },
          { month: "2026-12", income: 0, expense: 0 },
        ]}
      />
    );
    expect(container.querySelectorAll("svg rect")).toHaveLength(4);
    expectNoBadAttributes(container);
  });

  it("renders empty rows without NaN attributes", () => {
    const { container } = render(<MonthlyBarChart rows={[]} />);
    expect(container.querySelectorAll("svg rect")).toHaveLength(0);
    expectNoBadAttributes(container);
  });
});
