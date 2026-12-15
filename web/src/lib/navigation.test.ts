import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { go, goAfter, replace } from "./navigation";

interface LocationStub {
  href: string;
  assign: ReturnType<typeof vi.fn>;
  replace: ReturnType<typeof vi.fn>;
}

let location: LocationStub;

beforeEach(() => {
  location = { href: "https://example.test/index.html", assign: vi.fn(), replace: vi.fn() };
  vi.stubGlobal("location", location);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("go", () => {
  it("assigns the target URL", () => {
    go("debts.html");

    expect(location.assign).toHaveBeenCalledWith("debts.html");
    expect(location.replace).not.toHaveBeenCalled();
    expect(location.href).toBe("https://example.test/index.html");
  });
});

describe("replace", () => {
  it("replaces the current entry with the target URL", () => {
    replace("onboarding.html");

    expect(location.replace).toHaveBeenCalledWith("onboarding.html");
    expect(location.assign).not.toHaveBeenCalled();
  });
});

describe("goAfter", () => {
  it("navigates after the requested delay", () => {
    vi.useFakeTimers();

    goAfter("tx.html?view=list", 450);

    expect(location.assign).not.toHaveBeenCalled();
    vi.advanceTimersByTime(449);
    expect(location.assign).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(location.assign).toHaveBeenCalledWith("tx.html?view=list");
  });
});
