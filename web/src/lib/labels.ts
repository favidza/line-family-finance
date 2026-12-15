export interface StatusChipInfo {
  label: string;
  tone: "" | "primary" | "income" | "expense" | "warning";
}

const STATUS: Record<string, StatusChipInfo> = {
  active: { label: "ใช้งาน", tone: "primary" },
  settled: { label: "ปิดยอด", tone: "" },
  disputed: { label: "โต้แย้ง", tone: "expense" },
  pending_delete: { label: "ขอลบ", tone: "expense" },
  cancelled: { label: "ยกเลิก", tone: "" },
  pending: { label: "รอยืนยัน", tone: "warning" },
  confirmed: { label: "ยืนยันแล้ว", tone: "income" },
  rejected: { label: "ปฏิเสธ", tone: "expense" },
  approved: { label: "อนุมัติ", tone: "income" },
  expired: { label: "หมดอายุ", tone: "" },
};

export function typeLabel(type: "income" | "expense"): string {
  return type === "income" ? "รายรับ" : "รายจ่าย";
}

export function directionLabel(direction: "receivable" | "payable"): string {
  return direction === "receivable" ? "เขาติดเรา" : "เราติดเขา";
}

export function statusLabel(status: string): string {
  return (STATUS[status] || { label: status }).label;
}

export function statusChip(status: string): StatusChipInfo {
  return STATUS[status] || { label: status, tone: "" };
}
