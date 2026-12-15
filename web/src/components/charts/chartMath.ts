import { THAI_MONTHS } from "../../lib/format";

export const PALETTE: readonly string[] = [
  "#2563eb",
  "#f59e0b",
  "#16a34a",
  "#dc2626",
  "#8b5cf6",
  "#0891b2",
  "#ea580c",
  "#64748b",
];

export interface DonutSegment {
  value: number;
  fraction: number;
  start: number;
  end: number;
  color: string;
}

export function donutSegments(values: number[], colors: readonly string[] = PALETTE): DonutSegment[] {
  const palette = colors.length > 0 ? colors : PALETTE;
  const items = values
    .map((value, index) => {
      const n = Number(value);
      return { value: Number.isFinite(n) && n > 0 ? n : 0, index };
    })
    .filter((item) => item.value > 0);

  const total = items.reduce((sum, item) => sum + item.value, 0);
  if (!Number.isFinite(total) || total <= 0) return [];

  const segments: DonutSegment[] = [];
  let running = 0;
  for (const item of items) {
    const start = running / total;
    running += item.value;
    const end = running / total;
    segments.push({
      value: item.value,
      fraction: end - start,
      start,
      end,
      color: palette[item.index % palette.length],
    });
  }
  return segments;
}

export function niceMax(value: number): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 1;
  const step = 10 ** Math.floor(Math.log10(n));
  const ratio = n / step;
  const nice = ratio <= 1 ? 1 : ratio <= 2 ? 2 : ratio <= 5 ? 5 : 10;
  return nice * step;
}

export function shortMonth(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return month;
  const index = Number(match[2]) - 1;
  return index >= 0 && index < THAI_MONTHS.length ? THAI_MONTHS[index] : month;
}

export interface MonthBarRow {
  month: string;
  income: number | string;
  expense: number | string;
}
