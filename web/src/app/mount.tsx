import { createRoot } from "react-dom/client";
import type { ReactNode } from "react";

export function mountPage(node: ReactNode): void {
  const el = document.getElementById("root");
  if (!el) throw new Error("missing #root");
  createRoot(el).render(node);
}
