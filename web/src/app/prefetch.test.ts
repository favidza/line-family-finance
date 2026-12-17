import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installPrefetch, PAGE_PATHS, siblingPages } from "./prefetch";

const ALL_PAGES = [
  "index.html",
  "tx.html",
  "debts.html",
  "debt.html",
  "settings.html",
  "admin.html",
  "onboarding.html"
];

function prefetchLinks(): HTMLLinkElement[] {
  return Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="prefetch"]'));
}

beforeEach(() => {
  document.head.innerHTML = "";
  document.body.innerHTML = "";
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("PAGE_PATHS", () => {
  it("lists the seven pages in the legacy order", () => {
    expect([...PAGE_PATHS]).toEqual(ALL_PAGES);
  });
});

describe("siblingPages", () => {
  it("returns the other six pages in legacy order for /tx.html", () => {
    expect(siblingPages("/tx.html")).toEqual([
      "index.html",
      "debts.html",
      "debt.html",
      "settings.html",
      "admin.html",
      "onboarding.html"
    ]);
  });

  it("treats / as index.html", () => {
    expect(siblingPages("/")).toEqual([
      "tx.html",
      "debts.html",
      "debt.html",
      "settings.html",
      "admin.html",
      "onboarding.html"
    ]);
  });

  it("handles a GitHub Pages prefix by using the last path segment", () => {
    expect(siblingPages("/family-finance/debt.html")).toEqual([
      "index.html",
      "tx.html",
      "debts.html",
      "settings.html",
      "admin.html",
      "onboarding.html"
    ]);
    expect(siblingPages("/family-finance/")).toEqual(siblingPages("/"));
  });
});

describe("installPrefetch", () => {
  it("does not insert anything before the idle callback fires (fake timers)", () => {
    vi.stubGlobal("requestIdleCallback", undefined);
    vi.useFakeTimers();

    const cleanup = installPrefetch("/tx.html");

    expect(prefetchLinks()).toHaveLength(0);
    vi.advanceTimersByTime(1499);
    expect(prefetchLinks()).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(prefetchLinks()).toHaveLength(6);

    cleanup();
  });

  it("inserts exactly one prefetch link per sibling", () => {
    vi.stubGlobal("requestIdleCallback", undefined);
    vi.useFakeTimers();

    const cleanup = installPrefetch("/tx.html");
    vi.advanceTimersByTime(1500);

    const links = prefetchLinks();
    expect(links).toHaveLength(6);
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "index.html",
      "debts.html",
      "debt.html",
      "settings.html",
      "admin.html",
      "onboarding.html"
    ]);
    expect(links.every((link) => link.rel === "prefetch")).toBe(true);

    cleanup();
  });

  it("dedupes links that already exist", () => {
    vi.stubGlobal("requestIdleCallback", undefined);
    vi.useFakeTimers();

    const existing = document.createElement("link");
    existing.rel = "prefetch";
    existing.href = "./tx.html";
    document.head.appendChild(existing);

    const cleanup = installPrefetch("/");
    vi.advanceTimersByTime(1500);

    const txLinks = prefetchLinks().filter(
      (link) => new URL(link.getAttribute("href") ?? link.href, window.location.href).pathname === "/tx.html"
    );
    expect(txLinks).toHaveLength(1);
    expect(prefetchLinks()).toHaveLength(6);

    cleanup();
  });

  it("returns a cleanup that removes only the links it added", () => {
    vi.stubGlobal("requestIdleCallback", undefined);
    vi.useFakeTimers();

    const existing = document.createElement("link");
    existing.rel = "prefetch";
    existing.href = "tx.html";
    document.head.appendChild(existing);

    const cleanup = installPrefetch("/");
    vi.advanceTimersByTime(1500);
    expect(prefetchLinks()).toHaveLength(6);

    cleanup();

    expect(prefetchLinks()).toEqual([existing]);
    expect(document.head.contains(existing)).toBe(true);
  });

  it("cancels the pending fallback when cleaned up before idle", () => {
    vi.stubGlobal("requestIdleCallback", undefined);
    vi.useFakeTimers();

    const cleanup = installPrefetch("/tx.html");
    cleanup();
    vi.advanceTimersByTime(2000);

    expect(prefetchLinks()).toHaveLength(0);
  });

  it("does not treat a non-page prefetch link as already covering index.html", () => {
    vi.stubGlobal("requestIdleCallback", undefined);
    vi.useFakeTimers();

    const existing = document.createElement("link");
    existing.rel = "prefetch";
    existing.href = "https://cdn.example.test/font.woff2";
    document.head.appendChild(existing);

    const cleanup = installPrefetch("/tx.html");
    vi.advanceTimersByTime(1500);

    const hrefs = prefetchLinks().map((link) => link.getAttribute("href"));
    expect(hrefs).toContain("index.html");
    expect(prefetchLinks()).toHaveLength(7);

    cleanup();
  });

  it("uses requestIdleCallback when available", () => {
    let idleCallback: (() => void) | undefined;
    vi.stubGlobal("requestIdleCallback", (callback: () => void) => {
      idleCallback = callback;
      return 42;
    });

    const cleanup = installPrefetch("/tx.html");

    expect(prefetchLinks()).toHaveLength(0);
    expect(idleCallback).toBeTypeOf("function");

    idleCallback?.();
    expect(prefetchLinks()).toHaveLength(6);

    cleanup();
    expect(prefetchLinks()).toHaveLength(0);
  });

  it("cancels a pending idle callback on cleanup", () => {
    const cancelIdleCallback = vi.fn();
    vi.stubGlobal("requestIdleCallback", () => 42);
    vi.stubGlobal("cancelIdleCallback", cancelIdleCallback);

    const cleanup = installPrefetch("/tx.html");
    cleanup();

    expect(cancelIdleCallback).toHaveBeenCalledWith(42);
    expect(prefetchLinks()).toHaveLength(0);
  });
});
