import { useEffect, useRef } from "react";

const DEFAULT_MIN_INTERVAL_MS = 30_000;

export function useVisibilityRefresh(
  callback: () => void | Promise<void>,
  minIntervalMs: number = DEFAULT_MIN_INTERVAL_MS
): void {
  const callbackRef = useRef(callback);
  const lastRunRef = useRef<number>(Date.now());

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastRunRef.current < minIntervalMs) return;
      lastRunRef.current = now;
      void callbackRef.current();
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [minIntervalMs]);
}
