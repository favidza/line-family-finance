import type {
  AdminExportData,
  Bootstrap,
  Category,
  Debt,
  DebtDetail,
  Family,
  Member,
  Notification,
  Summary,
  Transaction,
} from "../web/src/lib/types";

export const ME_ID = "member-1";
export const OTHER_ID = "member-2";
export const DEBT_ID = "debt-1";

export const family: Family = {
  id: "family-1",
  name: "ครอบครัวสุขสันต์",
  invite_code: "FAMILY68",
};

export const members: Member[] = [
  {
    id: ME_ID,
    family_id: family.id,
    display_name: "นัท",
    picture_url: null,
    role: "admin",
    status: "active",
    created_at: "2026-01-01T04:00:00.000Z",
    last_seen_at: "2026-12-15T02:00:00.000Z",
  },
  {
    id: OTHER_ID,
    family_id: family.id,
    display_name: "สมชาย",
    picture_url: null,
    role: "member",
    status: "active",
    created_at: "2026-02-01T04:00:00.000Z",
    last_seen_at: null,
  },
];

export const categories: Category[] = [
  { id: "cat-1", family_id: family.id, name: "อาหาร", type: "expense", icon: "🍜", sort_order: 1 },
  { id: "cat-2", family_id: family.id, name: "เดินทาง", type: "expense", icon: "🚌", sort_order: 2 },
  { id: "cat-3", family_id: family.id, name: "เงินเดือน", type: "income", icon: "💰", sort_order: 3 },
  { id: "cat-4", family_id: family.id, name: "อื่น ๆ", type: "both", icon: "📦", sort_order: 4 },
];

export const summary: Summary = {
  member_id: ME_ID,
  receivable: 800,
  payable: 300,
  net: 500,
  month: { start: "2026-12-01", income: 25000, expense: 1250, balance: 23750 },
  top_debtors: [
    { debt_id: DEBT_ID, name: "สมชาย", amount: 800, due_date: "2026-12-20" },
  ],
  top_creditors: [],
  expense_by_category: [
    { name: "อาหาร", amount: 750 },
    { name: "เดินทาง", amount: 500 },
  ],
  monthly: [
    { month: "2026-07", income: 23000, expense: 11000 },
    { month: "2026-08", income: 23000, expense: 12500 },
    { month: "2026-09", income: 23000, expense: 9800 },
    { month: "2026-10", income: 24000, expense: 13200 },
    { month: "2026-11", income: 24000, expense: 11800 },
    { month: "2026-12", income: 25000, expense: 1250 },
  ],
  pending_confirmations: 1,
  open_debts: 2,
};

export const notifications: Notification[] = [
  {
    id: "noti-1",
    member_id: ME_ID,
    kind: "settle_request",
    payload: {},
    read_at: null,
    created_at: "2026-12-15T02:30:00.000Z",
  },
  {
    id: "noti-2",
    member_id: ME_ID,
    kind: "debt_created",
    payload: {},
    read_at: "2026-12-14T04:00:00.000Z",
    created_at: "2026-12-14T03:00:00.000Z",
  },
];

export const transactions: Transaction[] = [
  {
    id: "tx-1",
    member_id: ME_ID,
    type: "expense",
    amount: 50,
    category_id: "cat-1",
    category_name: "อาหาร",
    account: "เงินสด",
    note: "ข้าวกลางวัน",
    tx_date: "2026-12-15",
    created_at: "2026-12-15T03:00:00.000Z",
  },
  {
    id: "tx-2",
    member_id: ME_ID,
    type: "income",
    amount: 25000,
    category_id: "cat-3",
    category_name: "เงินเดือน",
    account: "บัญชีธนาคาร",
    note: "เงินเดือน ธ.ค.",
    tx_date: "2026-12-10",
    created_at: "2026-12-10T03:00:00.000Z",
  },
  {
    id: "tx-3",
    member_id: ME_ID,
    type: "expense",
    amount: 120,
    category_id: "cat-2",
    category_name: "เดินทาง",
    account: "พร้อมเพย์",
    note: "ค่า BTS",
    tx_date: "2026-12-08",
    created_at: "2026-12-08T03:00:00.000Z",
  },
];

export const debts: Debt[] = [
  {
    id: DEBT_ID,
    title: "ค่าอาหารทริป",
    status: "active",
    creditor_id: ME_ID,
    debtor_id: OTHER_ID,
    balance: 800,
    due_date: "2026-12-20",
    note: null,
    created_at: "2026-12-01T04:00:00.000Z",
    created_by: ME_ID,
    direction: "receivable",
    counterparty_id: OTHER_ID,
    counterparty_name: "สมชาย",
    counterparty_picture: null,
    is_party: true,
    pending_amount: 0,
  },
  {
    id: "debt-2",
    title: "ค่าตั๋วเครื่องบิน",
    status: "settled",
    creditor_id: OTHER_ID,
    debtor_id: ME_ID,
    balance: 0,
    due_date: null,
    note: null,
    created_at: "2026-11-01T04:00:00.000Z",
    created_by: OTHER_ID,
    direction: "payable",
    counterparty_id: OTHER_ID,
    counterparty_name: "สมชาย",
    counterparty_picture: null,
    is_party: true,
    pending_amount: 0,
  },
];

export const debtDetail: DebtDetail = {
  debt: debts[0],
  creditor: { id: ME_ID, name: "นัท", picture_url: null },
  debtor: { id: OTHER_ID, name: "สมชาย", picture_url: null },
  entries: [],
  requests: [],
};

export const adminExport: AdminExportData = {
  debts: [],
  entries: [],
  transactions: [],
  members: members.map((member) => ({ id: member.id, display_name: member.display_name })),
};

export const bootstrap: Bootstrap = {
  member: members[0],
  family,
  members,
  categories,
  summary,
  unread: 1,
  notifications,
  today: "2026-12-15",
  recent_transactions: transactions,
};

/** Builds a bootstrap payload whose recent list mirrors the mock's transaction state. */
export function bootstrapFor(rows: Transaction[]): Bootstrap {
  return { ...bootstrap, recent_transactions: rows.slice(0, 5) };
}
