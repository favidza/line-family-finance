import type { ExportColumn } from "../pages/adminLogic";

export function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

export function toCsv(columns: ExportColumn[], rows: Record<string, unknown>[]): string {
  const header = columns.map((column) => csvCell(column.label)).join(",");
  const body = rows.map((row) =>
    columns.map((column) => csvCell(column.map ? column.map(row) : row[column.key])).join(",")
  );
  return [header, ...body].join("\r\n");
}

export function download(
  filename: string,
  content: string,
  type = "text/csv;charset=utf-8"
): void {
  const prefix = type.startsWith("text/csv") ? "\ufeff" : "";
  const blob = new Blob([prefix + content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
