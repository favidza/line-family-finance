import "./deno-stub.ts";
import assert from "node:assert/strict";
import test from "node:test";

import {
  C,
  flexConfirmPending,
  flexDailyNudge,
  flexDebtCreated,
  flexDebtList,
  flexDeleteRequest,
  flexDeleteResult,
  flexDisputeNotice,
  flexDisputeResolved,
  flexDueReminder,
  flexHelp,
  flexReceipt,
  flexRegisterRequired,
  flexSettlementRequest,
  flexSettlementResult,
  flexSimple,
  flexSummary,
  flexUnknown,
  flexWelcome,
} from "../../supabase/functions/_shared/flex.ts";

type Any = Record<string, any>;

const summary: Any = {
  member_id: "member-1",
  receivable: 1500,
  payable: 700,
  net: 800,
  month: { start: "2026-12-01", income: 5000, expense: 1200, balance: 3800 },
  prev_month: { start: "2026-11-01", income: 4000, expense: 900, balance: 3100 },
  top_debtors: [
    { debt_id: "debt-1", name: "นัท", amount: 500, due_date: "2026-12-20" },
    { debt_id: "debt-2", name: "มิ้นท์", amount: 1000, due_date: null },
  ],
  top_creditors: [],
  expense_by_category: [{ name: "อาหาร", amount: 800 }],
  monthly: [{ month: "2026-12", income: 5000, expense: 1200 }],
  pending_confirmations: 2,
  open_debts: 2,
};

const receiptTx: Any = {
  id: "abcd1234-0000-4000-8000-000000000000",
  type: "expense",
  amount: 50,
  category_name: "อาหาร",
  account: "เงินสด",
  note: "กาแฟ",
  tx_date: "2026-12-12",
  created_at: "2026-12-12T03:00:00.000Z",
};

const debtRow = (id: string, direction: "receivable" | "payable"): Any => ({
  id,
  family_id: "family-1",
  creditor_id: "member-1",
  debtor_id: "member-2",
  title: "ค่าข้าว",
  note: null,
  due_date: "2026-12-20",
  status: "open",
  created_by: "member-1",
  created_at: "2026-12-01T03:00:00.000Z",
  updated_at: "2026-12-01T03:00:00.000Z",
  last_reminded_on: null,
  total_charges: 1000,
  total_paid: 0,
  balance: 1000,
  pending_amount: 200,
  pending_count: 1,
  entry_count: 1,
  counterparty_name: "นัท",
  direction,
});

const samples: Array<{ name: string; payload: Any }> = [
  { name: "flexWelcome", payload: flexWelcome("นัท", true, "บ้านเรา") },
  { name: "flexWelcome unregistered", payload: flexWelcome("นัท", false) },
  { name: "flexRegisterRequired", payload: flexRegisterRequired() },
  { name: "flexHelp", payload: flexHelp() },
  { name: "flexUnknown", payload: flexUnknown("อะไรกันนะ") },
  { name: "flexSummary", payload: flexSummary(summary, "นัท") },
  {
    name: "flexDebtCreated",
    payload: flexDebtCreated({
      actorName: "นัท",
      viewerIsDebtor: true,
      amount: 500,
      title: "ค่าข้าว",
      dueDate: "2026-12-20",
      totalWithActor: 1500,
      debtId: "debt-1",
    }),
  },
  {
    name: "flexSettlementRequest",
    payload: flexSettlementRequest({
      actorName: "นัท",
      amount: 500,
      balance: 1500,
      balanceAfter: 1000,
      title: "ค่าข้าว",
      note: "โอนแล้ว",
      entryId: "entry-1",
      debtId: "debt-1",
      createdAt: "2026-12-12T03:00:00.000Z",
    }),
  },
  {
    name: "flexSettlementResult approved",
    payload: flexSettlementResult({
      approved: true,
      actorName: "นัท",
      amount: 500,
      balance: 0,
      debtStatus: "settled",
      debtId: "debt-1",
    }),
  },
  {
    name: "flexSettlementResult rejected",
    payload: flexSettlementResult({
      approved: false,
      actorName: "นัท",
      amount: 500,
      balance: 1500,
      debtStatus: "open",
      debtId: "debt-1",
    }),
  },
  {
    name: "flexDeleteRequest",
    payload: flexDeleteRequest({
      actorName: "นัท",
      amount: 500,
      title: "ค่าข้าว",
      reason: "บันทึกผิด",
      requestId: "request-1",
      debtId: "debt-1",
    }),
  },
  {
    name: "flexDeleteResult approved",
    payload: flexDeleteResult({
      approved: true,
      actorName: "นัท",
      amount: 500,
      title: "ค่าข้าว",
      debtId: "debt-1",
    }),
  },
  {
    name: "flexDeleteResult rejected",
    payload: flexDeleteResult({
      approved: false,
      actorName: "นัท",
      amount: 500,
      title: "ค่าข้าว",
      debtId: "debt-1",
    }),
  },
  {
    name: "flexDisputeNotice",
    payload: flexDisputeNotice({
      actorName: "นัท",
      amount: 500,
      title: "ค่าข้าว",
      reason: "ไม่เคยยืม",
      debtId: "debt-1",
    }),
  },
  {
    name: "flexDisputeResolved keep",
    payload: flexDisputeResolved({
      decision: "keep",
      title: "ค่าข้าว",
      amount: 500,
      adminName: "หัวหน้า",
      debtId: "debt-1",
    }),
  },
  {
    name: "flexDisputeResolved cancel",
    payload: flexDisputeResolved({
      decision: "cancel",
      title: "ค่าข้าว",
      amount: 500,
      adminName: "หัวหน้า",
      debtId: "debt-1",
    }),
  },
  {
    name: "flexDueReminder",
    payload: flexDueReminder({
      title: "ค่าข้าว",
      amount: 500,
      otherName: "นัท",
      dueDate: "2026-12-20",
      daysLeft: 3,
      direction: "receivable",
      debtId: "debt-1",
    }),
  },
  {
    name: "flexDueReminder overdue",
    payload: flexDueReminder({
      title: "ค่าข้าว",
      amount: 500,
      otherName: "นัท",
      dueDate: "2026-12-01",
      daysLeft: -2,
      direction: "payable",
      debtId: "debt-1",
    }),
  },
  { name: "flexDailyNudge", payload: flexDailyNudge() },
  { name: "flexReceipt bare", payload: flexReceipt(receiptTx) },
  {
    name: "flexReceipt with actions",
    payload: flexReceipt(receiptTx, { undo: true, saveRule: true }),
  },
  {
    name: "flexConfirmPending tx",
    payload: flexConfirmPending({
      kind: "tx",
      tx_type: "expense",
      amount: 50,
      note: "กาแฟ",
      category_id: null,
      category_name: "อาหาร",
      account: "เงินสด",
      tx_date: "2026-12-12",
      keyword: "กาแฟ",
      source_text: "50 กาแฟ",
    }, "pending-1"),
  },
  {
    name: "flexConfirmPending debt_new",
    payload: flexConfirmPending({
      kind: "debt_new",
      direction: "i_owe",
      amount: 1000,
      other_id: "member-2",
      other_name: "นัท",
      note: "ยืมเงิน",
      due_date: "2026-12-20",
      source_text: "ยืม 1000 นัท",
    }, "pending-2"),
  },
  {
    name: "flexConfirmPending settle",
    payload: flexConfirmPending({
      kind: "settle",
      debt_id: "debt-1",
      amount: 500,
      role: "receive",
      other_name: "นัท",
      source_text: "นัทคืน 500",
    }, "pending-3"),
  },
  {
    name: "flexDebtList",
    payload: flexDebtList([debtRow("debt-1", "receivable"), debtRow("debt-2", "payable")]),
  },
  { name: "flexDebtList empty", payload: flexDebtList([]) },
  {
    name: "flexSimple",
    payload: flexSimple({ title: "บันทึกแล้ว", bodyText: "รายการของคุณถูกบันทึกแล้ว", color: C.primary }),
  },
];

function walk(node: any, path: string, errors: string[]) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    node.forEach((child, i) => {
      if (child?.type === "spacer" && i !== 0 && i !== node.length - 1) {
        errors.push(`${path}[${i}] spacer in the middle of a box`);
      }
      walk(child, `${path}[${i}]`, errors);
    });
    return;
  }
  if (node.type === "separator" && "style" in node) {
    errors.push(`${path} separator has style=${node.style}`);
  }
  for (const [key, value] of Object.entries(node)) walk(value, `${path}.${key}`, errors);
}

function postbackData(node: any, out: string[] = []): string[] {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const child of node) postbackData(child, out);
    return out;
  }
  if (node.type === "button" && node.action?.type === "postback") {
    out.push(String(node.action.data ?? ""));
  }
  for (const value of Object.values(node)) postbackData(value, out);
  return out;
}

test("every Flex payload satisfies the LINE validation invariants", () => {
  const errors: string[] = [];

  for (const { name, payload } of samples) {
    if (payload?.type !== "flex") {
      errors.push(`${name}: type is ${String(payload?.type)}, expected "flex"`);
      continue;
    }
    const altText = typeof payload.altText === "string" ? payload.altText : "";
    if (!altText) errors.push(`${name}: missing altText`);
    if (altText.length > 390) {
      errors.push(`${name}: altText length ${altText.length} > 390`);
    }
    walk(payload.contents, `${name}.contents`, errors);
  }

  assert.equal(errors.length, 0, "Invalid Flex payloads:\n" + errors.join("\n"));
});

test("receipt undo and save-rule buttons only appear when requested", () => {
  const bare = postbackData(flexReceipt(receiptTx));
  assert.equal(bare.includes(`act=tx_undo&id=${receiptTx.id}`), false, "bare receipt must not offer undo");
  assert.equal(bare.includes(`act=rule_save&id=${receiptTx.id}`), false, "bare receipt must not offer save-rule");

  const withActions = postbackData(flexReceipt(receiptTx, { undo: true, saveRule: true }));
  assert.equal(
    withActions.includes(`act=tx_undo&id=${receiptTx.id}`),
    true,
    `expected act=tx_undo button, got ${JSON.stringify(withActions)}`,
  );
  assert.equal(
    withActions.includes(`act=rule_save&id=${receiptTx.id}`),
    true,
    `expected act=rule_save button, got ${JSON.stringify(withActions)}`,
  );
});
