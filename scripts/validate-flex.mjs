// Validate every Flex payload against the live LINE Messaging API.
// Usage: node scripts/validate-flex.mjs
// Reads .env (KEY=VALUE lines) and never prints the access token.
import { readFileSync } from "node:fs";

function readEnv() {
  const values = {};
  let text = "";
  try {
    text = readFileSync(new URL("../.env", import.meta.url), "utf8");
  } catch {
    // .env is optional; process.env can supply the token instead.
  }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return { ...values, ...process.env };
}

const env = readEnv();
const token = String(env.LINE_CHANNEL_ACCESS_TOKEN || "").trim();
if (!token) {
  console.error("❌ ต้องตั้งค่า LINE_CHANNEL_ACCESS_TOKEN ใน .env ก่อน");
  process.exit(1);
}

// The Flex builders import env.ts, which reads Deno.env.
globalThis.Deno = { env: { get: (key) => env[key] } };

const {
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
} = await import("../supabase/functions/_shared/flex.ts");

const summary = {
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

const receiptTx = {
  id: "abcd1234-0000-4000-8000-000000000000",
  type: "expense",
  amount: 50,
  category_name: "อาหาร",
  account: "เงินสด",
  note: "กาแฟ",
  tx_date: "2026-12-12",
  created_at: "2026-12-12T03:00:00.000Z",
};

function debtRow(id, direction) {
  return {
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
  };
}

const samples = [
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

const endpoint = "https://api.line.me/v2/bot/message/validate/reply";
let failed = 0;

for (const { name, payload } of samples) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ messages: [payload] }),
  });
  const body = await res.text();
  if (res.ok) {
    console.log(`✅ ${name} — ${res.status}`);
  } else {
    failed++;
    console.error(`❌ ${name} — ${res.status}\n${body}`);
  }
}

if (failed) {
  console.error(`\n❌ ไม่ผ่าน ${failed}/${samples.length} payloads`);
  process.exit(1);
}
console.log(`\n✅ ผ่านทั้งหมด ${samples.length} payloads`);
