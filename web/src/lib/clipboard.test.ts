import { afterEach, describe, expect, it, vi } from "vitest";
import { copyText } from "./clipboard";

type ExecCommand = (commandId: string, showUI?: boolean, value?: string) => boolean;

function setClipboard(value: Partial<Clipboard> | undefined): void {
  Object.defineProperty(navigator, "clipboard", { value, configurable: true });
}

function setExecCommand(fn: ExecCommand | undefined): void {
  if (fn) {
    Object.defineProperty(document, "execCommand", {
      value: fn,
      configurable: true,
      writable: true,
    });
    return;
  }
  delete (document as unknown as { execCommand?: unknown }).execCommand;
}

afterEach(() => {
  setClipboard(undefined);
  setExecCommand(undefined);
  vi.restoreAllMocks();
});

describe("copyText", () => {
  it("uses navigator.clipboard.writeText when available", async () => {
    const writeText = vi.fn(async (_text: string): Promise<void> => {});
    const execCommand = vi.fn(() => true);
    setClipboard({ writeText });
    setExecCommand(execCommand);

    await expect(copyText("FAM-1234")).resolves.toBeUndefined();

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith("FAM-1234");
    expect(execCommand).not.toHaveBeenCalled();
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("falls back to a textarea and document.execCommand('copy')", async () => {
    let observed:
      | {
          value: string;
          position: string;
          opacity: string;
          readOnly: boolean;
          inBody: boolean;
          selected: boolean;
        }
      | undefined;
    const execCommand = vi.fn((commandId: string): boolean => {
      const area = document.querySelector("textarea") as HTMLTextAreaElement | null;
      observed = {
        value: area?.value ?? "",
        position: area?.style.position ?? "",
        opacity: area?.style.opacity ?? "",
        readOnly: area?.readOnly ?? false,
        inBody: area !== null && document.body.contains(area),
        selected:
          area !== null &&
          area.selectionStart === 0 &&
          area.selectionEnd === area.value.length &&
          area.value.length > 0,
      };
      expect(commandId).toBe("copy");
      return true;
    });
    setClipboard(undefined);
    setExecCommand(execCommand);

    await expect(copyText("FAM-9999")).resolves.toBeUndefined();

    expect(execCommand).toHaveBeenCalledTimes(1);
    expect(execCommand).toHaveBeenCalledWith("copy");
    expect(observed).toEqual({
      value: "FAM-9999",
      position: "fixed",
      opacity: "0",
      readOnly: true,
      inBody: true,
      selected: true,
    });
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("falls back to execCommand when the Clipboard API rejects", async () => {
    const writeText = vi.fn(async (): Promise<void> => {
      throw new Error("denied");
    });
    const execCommand = vi.fn(() => true);
    setClipboard({ writeText });
    setExecCommand(execCommand);

    await expect(copyText("ABC")).resolves.toBeUndefined();

    expect(writeText).toHaveBeenCalledWith("ABC");
    expect(execCommand).toHaveBeenCalledWith("copy");
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("rejects and cleans up the textarea when execCommand returns false", async () => {
    setClipboard(undefined);
    setExecCommand(vi.fn(() => false));

    await expect(copyText("ABC")).rejects.toThrow();
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("rejects when execCommand throws", async () => {
    setClipboard(undefined);
    setExecCommand(
      vi.fn(() => {
        throw new Error("not supported");
      })
    );

    await expect(copyText("ABC")).rejects.toThrow();
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("rejects when both the Clipboard API and execCommand fail", async () => {
    const writeText = vi.fn(async (): Promise<void> => {
      throw new Error("denied");
    });
    setClipboard({ writeText });
    setExecCommand(vi.fn(() => false));

    await expect(copyText("ABC")).rejects.toThrow();
    expect(writeText).toHaveBeenCalledWith("ABC");
    expect(document.querySelector("textarea")).toBeNull();
  });
});
