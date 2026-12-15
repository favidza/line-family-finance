import { createRoot } from "react-dom/client";
import type { ReactNode } from "react";
import { ErrorBoundary } from "./ErrorBoundary";
import { ToastProvider } from "./ToastProvider";

export function mountPage(node: ReactNode): void {
  const el = document.getElementById("root");
  if (!el) throw new Error("missing #root");
  createRoot(el).render(
    <ErrorBoundary>
      <ToastProvider>{node}</ToastProvider>
    </ErrorBoundary>
  );
}
