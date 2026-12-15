import { useCallback, useEffect, useRef, useState } from "react";
import { fetchBootstrap } from "../lib/api";
import {
  clearBootstrapCache,
  isFresh as isEntryFresh,
  readBootstrapCache,
  writeBootstrapCache,
} from "../lib/bootstrapCache";
import { initLiff } from "../lib/liff";
import type { Bootstrap } from "../lib/types";

export type BootstrapStatus = "loading" | "ready" | "error" | "redirecting";

export interface UseBootstrapResult {
  boot: Bootstrap | null;
  status: BootstrapStatus;
  error: string | null;
  isFresh: boolean;
  refresh: (options?: { silent?: boolean }) => Promise<void>;
  update: (updater: (prev: Bootstrap) => Bootstrap) => void;
  invalidate: () => void;
}

function isLoginRequired(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as { code?: unknown; message?: unknown };
  return candidate.code === "LOGIN_REQUIRED" || candidate.message === "LOGIN_REQUIRED";
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return "โหลดข้อมูลไม่สำเร็จ";
}

export function useBootstrap(): UseBootstrapResult {
  const initialRef = useRef<{ boot: Bootstrap | null; status: BootstrapStatus; isFresh: boolean } | null>(
    null
  );
  if (initialRef.current === null) {
    const entry = readBootstrapCache();
    initialRef.current = {
      boot: entry?.data ?? null,
      status: entry ? "ready" : "loading",
      isFresh: entry ? isEntryFresh(entry) : false,
    };
  }

  const [boot, setBoot] = useState<Bootstrap | null>(initialRef.current.boot);
  const [status, setStatus] = useState<BootstrapStatus>(initialRef.current.status);
  const [error, setError] = useState<string | null>(null);
  const [fresh, setFresh] = useState<boolean>(initialRef.current.isFresh);

  const bootRef = useRef<Bootstrap | null>(initialRef.current.boot);
  const inFlightRef = useRef<Promise<void> | null>(null);

  const redirect = useCallback(() => {
    clearBootstrapCache();
    bootRef.current = null;
    setBoot(null);
    setFresh(false);
    setStatus("redirecting");
    setError(null);
  }, []);

  const refresh = useCallback(
    (options?: { silent?: boolean }): Promise<void> => {
      if (inFlightRef.current) return inFlightRef.current;
      const silent = options?.silent ?? false;
      if (!silent) {
        if (!bootRef.current) setStatus("loading");
        setError(null);
      }

      const run = async (): Promise<void> => {
        try {
          const data = await fetchBootstrap();
          if (data === null) {
            redirect();
            return;
          }
          writeBootstrapCache(data);
          bootRef.current = data;
          setBoot(data);
          setFresh(true);
          setStatus("ready");
          setError(null);
        } catch (err) {
          if (isLoginRequired(err)) {
            redirect();
            return;
          }
          const message = errorMessage(err);
          if (bootRef.current) {
            const entry = readBootstrapCache();
            setFresh(entry ? isEntryFresh(entry) : false);
            setStatus("ready");
          } else {
            setFresh(false);
            setStatus("error");
          }
          setError(message);
        }
      };

      const promise = run();
      inFlightRef.current = promise;
      void promise.finally(() => {
        if (inFlightRef.current === promise) inFlightRef.current = null;
      });
      return promise;
    },
    [redirect]
  );

  const update = useCallback((updater: (prev: Bootstrap) => Bootstrap) => {
    const prev = bootRef.current;
    if (!prev) return;
    const next = updater(prev);
    bootRef.current = next;
    writeBootstrapCache(next);
    setBoot(next);
    setFresh(true);
    setStatus("ready");
  }, []);

  const invalidate = useCallback(() => {
    clearBootstrapCache();
    setFresh(false);
    void refresh({ silent: true });
  }, [refresh]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await initLiff();
      } catch (err) {
        if (cancelled) return;
        if (isLoginRequired(err)) {
          redirect();
          return;
        }
        const message = errorMessage(err);
        if (bootRef.current) {
          setStatus("ready");
        } else {
          setStatus("error");
        }
        setError(message);
        return;
      }
      if (cancelled) return;
      await refresh();
    })();
    return () => {
      cancelled = true;
    };
  }, [redirect, refresh]);

  return { boot, status, error, isFresh: fresh, refresh, update, invalidate };
}
