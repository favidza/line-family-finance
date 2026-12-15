import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { JSX, ReactNode } from "react";

export type ToastType = "ok" | "error";

type ToastFn = (message: string, type?: ToastType) => void;

const ToastContext = createContext<ToastFn | null>(null);

interface ToastState {
  message: string;
  type: ToastType;
  show: boolean;
}

export function ToastProvider({ children }: { children: ReactNode }): JSX.Element {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback<ToastFn>((message, type = "ok") => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ message, type, show: true });
    timer.current = setTimeout(() => {
      timer.current = null;
      setToast((current) => (current ? { ...current, show: false } : current));
    }, 2800);
  }, []);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const shown = toast?.show === true;
  const className = `toast${shown ? " show" : ""}${shown && toast.type === "error" ? " error" : ""}`;

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div id="appToast" className={className} aria-live="polite">
        {toast?.message ?? ""}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastFn {
  const toast = useContext(ToastContext);
  if (!toast) throw new Error("useToast must be used within ToastProvider");
  return toast;
}
