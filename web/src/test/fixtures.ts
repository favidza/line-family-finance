import type {
  Bootstrap,
  Debt,
  DebtDetail,
  Member,
  Notification,
  Summary,
  Transaction,
} from "../lib/types";

export function makeMember(overrides: Partial<Member> = {}): Member {
  return {
    id: "member-1",
    family_id: "family-1",
    display_name: "นัท",
    picture_url: null,
    role: "admin",
    status: "active",
    created_at: "2026-01-01T00:00:00.000Z",
    last_seen_at: null,
    ...overrides,
  };
}

export function makeTransaction(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: "tx-1",
    member_id: "member-1",
    type: "expense",
    amount: 100,
    category_id: "cat-1",
    category_name: "อาหาร",
    account: null,
    note: "ข้าวกลางวัน",
    tx_date: "2026-12-05",
    created_at: "2026-12-05T04:00:00.000Z",
    ...overrides,
  };
}

export function makeNotification(overrides: Partial<Notification> = {}): Notification {
  return {
    id: "noti-1",
    member_id: "member-1",
    kind: "debt_created",
    read_at: null,
    created_at: "2026-12-05T07:05:00.000Z",
    ...overrides,
  };
}

export function makeSummary(overrides: Partial<Summary> = {}): Summary {
  return {
    member_id: "member-1",
    receivable: 0,
    payable: 0,
    net: 0,
    month: { start: "2026-12-01", income: 0, expense: 0, balance: 0 },
    top_debtors: [],
    top_creditors: [],
    expense_by_category: [],
    monthly: [],
    pending_confirmations: 0,
    open_debts: 0,
    ...overrides,
  };
}

export interface BootOverrides extends Omit<Partial<Bootstrap>, "member" | "summary"> {
  member?: Partial<Member>;
  summary?: Partial<Summary>;
}

export function makeBoot(overrides: BootOverrides = {}): Bootstrap {
  const { member: memberOverrides, summary: summaryOverrides, ...rest } = overrides;
  const member = makeMember(memberOverrides);
  return {
    member,
    family: { id: "family-1", name: "ครอบครัว" },
    members: [member],
    categories: [],
    summary: makeSummary(summaryOverrides),
    unread: 0,
    notifications: [],
    today: "2026-12-15",
    recent_transactions: [],
    ...rest,
  };
}

export function makeDebt(overrides: Partial<Debt> = {}): Debt {
  return {
    id: "debt-1",
    title: "ค่าอาหาร",
    status: "active",
    creditor_id: "member-1",
    debtor_id: "member-2",
    balance: 500,
    due_date: null,
    note: null,
    created_at: "2026-12-01T04:00:00.000Z",
    created_by: "member-1",
    direction: "receivable",
    counterparty_id: "member-2",
    counterparty_name: "สมชาย",
    counterparty_picture: null,
    is_party: true,
    pending_amount: 0,
    ...overrides,
  };
}

export function makeDebtDetail(overrides: Partial<DebtDetail> = {}): DebtDetail {
  const debt = makeDebt();
  return {
    debt,
    creditor: { id: debt.creditor_id, name: "นัท", picture_url: null },
    debtor: { id: debt.debtor_id, name: "สมชาย", picture_url: null },
    entries: [],
    requests: [],
    ...overrides,
  };
}
