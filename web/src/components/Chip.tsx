import type { JSX, ReactNode } from "react";

export type ChipTone = "" | "primary" | "income" | "expense" | "warning" | "receivable" | "payable";

export function Chip({ tone = "", children }: { tone?: ChipTone; children: ReactNode }): JSX.Element {
  return <span className={tone ? `chip ${tone}` : "chip"}>{children}</span>;
}
