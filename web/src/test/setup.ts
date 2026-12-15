import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  vi.useRealTimers();
  sessionStorage.clear();
  localStorage.clear();
});
