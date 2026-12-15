import { act } from "react";
import { describe, expect, it } from "vitest";
import { mountPage } from "./mount";

describe("mountPage", () => {
  it("renders into #root and replaces the skeleton", async () => {
    document.body.innerHTML = '<div id="root"><main class="page">skeleton</main></div>';
    await act(async () => {
      mountPage(<div>hello</div>);
    });
    expect(document.querySelector("#root")?.textContent).toContain("hello");
    expect(document.querySelector("#root")?.textContent).not.toContain("skeleton");
  });

  it("throws when #root is missing", () => {
    document.body.innerHTML = "";
    expect(() => mountPage(<div />)).toThrow("missing #root");
  });
});
