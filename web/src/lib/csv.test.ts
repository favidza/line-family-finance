import { describe, expect, it, vi } from "vitest";
import type { ExportColumn } from "../pages/adminLogic";
import { csvCell, download, toCsv } from "./csv";

function stubObjectUrl(): {
  create: ReturnType<typeof vi.fn>;
  revoke: ReturnType<typeof vi.fn>;
} {
  const create = vi.fn((_blob: Blob): string => "blob:test");
  const revoke = vi.fn((_url: string): void => {});
  Object.defineProperty(URL, "createObjectURL", {
    value: create,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    value: revoke,
    configurable: true,
    writable: true,
  });
  return { create, revoke };
}

function readBytes(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

const UTF8_BOM = [0xef, 0xbb, 0xbf];

describe("csvCell", () => {
  it("always quotes and doubles embedded quotes", () => {
    expect(csvCell('a"b')).toBe('"a""b"');
    expect(csvCell("ข้อความ")).toBe('"ข้อความ"');
    expect(csvCell(12.5)).toBe('"12.5"');
    expect(csvCell(0)).toBe('"0"');
  });

  it("renders null and undefined as empty quoted cells", () => {
    expect(csvCell(null)).toBe('""');
    expect(csvCell(undefined)).toBe('""');
  });
});

describe("toCsv", () => {
  it("writes a quoted header and CRLF-separated rows using each column map", () => {
    const columns: ExportColumn[] = [
      { key: "id", label: "id" },
      { key: "name", label: "ชื่อ" },
      {
        key: "creditor_id",
        label: "creditor",
        map: (row) => (row.creditor_id === "m1" ? "นัท" : row.creditor_id),
      },
    ];

    const csv = toCsv(columns, [
      { id: "debt-1", name: 'a"b', creditor_id: "m1" },
      { id: "debt-2", name: "ค่าข้าว", creditor_id: "m2" },
    ]);

    expect(csv).toBe(
      '"id","ชื่อ","creditor"\r\n"debt-1","a""b","นัท"\r\n"debt-2","ค่าข้าว","m2"'
    );
    expect(csv).not.toContain("\n\n");
    expect(csv.startsWith("\ufeff")).toBe(false);
  });

  it("renders only the header when there are no rows", () => {
    expect(toCsv([{ key: "id", label: "id" }], [])).toBe('"id"');
  });
});

describe("download", () => {
  it("adds a UTF-8 BOM for CSV and clicks a temporary anchor", async () => {
    vi.useFakeTimers();
    const { create, revoke } = stubObjectUrl();
    const clicks: Array<{ download: string; href: string; inBody: boolean }> = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      clicks.push({
        download: this.download,
        href: this.getAttribute("href") ?? "",
        inBody: document.body.contains(this),
      });
    });

    download("หนี้สิน-2026-12-16.csv", '"id"\r\n"1"');

    expect(create).toHaveBeenCalledTimes(1);
    const blob = create.mock.calls[0]?.[0] as Blob;
    expect(blob.type).toBe("text/csv;charset=utf-8");
    expect(clicks).toEqual([
      { download: "หนี้สิน-2026-12-16.csv", href: "blob:test", inBody: true },
    ]);
    expect(document.querySelector("a")).toBeNull();

    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1499);
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(revoke).toHaveBeenCalledWith("blob:test");

    vi.useRealTimers();
    const bytes = await readBytes(blob);
    expect(Array.from(bytes.slice(0, 3))).toEqual(UTF8_BOM);
    expect(new TextDecoder().decode(bytes)).toBe('"id"\r\n"1"');
  });

  it("downloads JSON without a BOM and with the requested MIME type", async () => {
    vi.useFakeTimers();
    const { create, revoke } = stubObjectUrl();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    download("สำรองข้อมูล-2026-12-16.json", '{"a":1}', "application/json;charset=utf-8");

    const blob = create.mock.calls[0]?.[0] as Blob;
    expect(blob.type).toBe("application/json;charset=utf-8");
    expect(revoke).not.toHaveBeenCalled();

    vi.useRealTimers();
    const bytes = await readBytes(blob);
    expect(Array.from(bytes.slice(0, 3))).not.toEqual(UTF8_BOM);
    expect(new TextDecoder().decode(bytes)).toBe('{"a":1}');
  });
});
