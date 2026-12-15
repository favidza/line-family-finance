import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useVisibilityRefresh } from "./useVisibilityRefresh";

let visibility: DocumentVisibilityState = "visible";

function setVisibility(state: DocumentVisibilityState): void {
  visibility = state;
}

function fireVisibilityChange(): void {
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
  visibility = "visible";
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => visibility,
  });
});

afterEach(() => {
  delete (document as unknown as Record<string, unknown>).visibilityState;
});

describe("useVisibilityRefresh", () => {
  it("does not call before minIntervalMs, then calls once when visible", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    const callback = vi.fn();
    renderHook(() => useVisibilityRefresh(callback, 5000));

    fireVisibilityChange();
    expect(callback).not.toHaveBeenCalled();

    vi.advanceTimersByTime(4999);
    fireVisibilityChange();
    expect(callback).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    fireVisibilityChange();
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it("ignores repeated visibility events inside the interval", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    const callback = vi.fn();
    renderHook(() => useVisibilityRefresh(callback, 5000));

    vi.advanceTimersByTime(5000);
    fireVisibilityChange();
    fireVisibilityChange();
    expect(callback).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1000);
    fireVisibilityChange();
    expect(callback).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(4000);
    fireVisibilityChange();
    expect(callback).toHaveBeenCalledTimes(2);
  });

  it("does not call while the document is hidden", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    const callback = vi.fn();
    renderHook(() => useVisibilityRefresh(callback, 5000));

    setVisibility("hidden");
    vi.advanceTimersByTime(10_000);
    fireVisibilityChange();

    expect(callback).not.toHaveBeenCalled();
  });

  it("removes the listener on unmount", () => {
    const removeSpy = vi.spyOn(document, "removeEventListener");
    const callback = vi.fn();
    const { unmount } = renderHook(() => useVisibilityRefresh(callback, 5000));

    unmount();

    expect(removeSpy).toHaveBeenCalledWith("visibilitychange", expect.any(Function));

    vi.useFakeTimers();
    vi.setSystemTime(100_000);
    fireVisibilityChange();
    expect(callback).not.toHaveBeenCalled();
  });
});
