import type { JSX, ReactNode } from "react";

export type NoticeTone = "" | "info" | "danger";

export function Notice({ tone = "", children }: { tone?: NoticeTone; children: ReactNode }): JSX.Element {
  return <div className={`notice${tone ? ` ${tone}` : ""}`}>{children}</div>;
}
