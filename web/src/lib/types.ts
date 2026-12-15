export type Role = "admin" | "member";
export type MemberStatus = "active" | "suspended";
export type TxType = "income" | "expense";
export type DebtStatus = "active" | "settled" | "disputed" | "pending_delete" | "cancelled";
export type DebtDirection = "receivable" | "payable";

export interface Member {
  id: string;
  family_id: string;
  display_name: string;
  picture_url: string | null;
  role: Role;
  status: MemberStatus;
  created_at: string;
  last_seen_at: string | null;
}

export interface Family {
  id: string;
  name: string;
  invite_code?: string;
}

export interface Category {
  id: string;
  family_id: string;
  name: string;
  type: TxType | "both";
  icon: string | null;
  sort_order: number;
}

export interface MonthTotals {
  start: string;
  income: number | string;
  expense: number | string;
  balance: number | string;
}

export interface Summary {
  member_id: string;
  receivable: number | string;
  payable: number | string;
  net: number | string;
  month: MonthTotals;
  prev_month?: MonthTotals;
  top_debtors: TopDebtor[];
  top_creditors: TopDebtor[];
  expense_by_category: { name: string; amount: number | string }[];
  monthly: { month: string; income: number | string; expense: number | string }[];
  pending_confirmations: number | string;
  open_debts: number | string;
}

export interface TopDebtor {
  debt_id: string;
  name: string;
  amount: number | string;
  due_date: string | null;
}

export interface Notification {
  id: string;
  member_id?: string;
  kind: string;
  payload?: unknown;
  read_at: string | null;
  created_at: string;
}

export interface Transaction {
  id: string;
  member_id: string;
  type: TxType;
  amount: number | string;
  category_id: string | null;
  category_name?: string | null;
  account: string | null;
  note: string | null;
  tx_date: string;
  source?: string;
  created_at: string;
}

export interface Bootstrap {
  member: Member;
  family: Family;
  members: Member[];
  categories: Category[];
  summary: Summary;
  unread: number;
  notifications: Notification[];
  today: string;
  recent_transactions?: Transaction[];
}

export interface Debt {
  id: string;
  title: string | null;
  status: DebtStatus;
  creditor_id: string;
  debtor_id: string;
  balance: number | string;
  due_date: string | null;
  note?: string | null;
  created_at: string;
  created_by: string;
  direction?: DebtDirection;
  counterparty_id?: string;
  counterparty_name?: string;
  counterparty_picture?: string | null;
  is_party?: boolean;
  pending_amount?: number | string;
}

export interface DebtEntry {
  id: string;
  kind: "charge" | "settlement";
  amount: number | string;
  status: "pending" | "confirmed" | "rejected" | "cancelled" | string;
  requested_by: string;
  requested_by_name?: string;
  responded_by?: string | null;
  responded_by_name?: string | null;
  note?: string | null;
  reject_reason?: string | null;
  created_at: string;
}

export interface DebtRequest {
  id: string;
  kind: "delete" | "dispute";
  status: "pending" | "approved" | "rejected" | string;
  requested_by: string;
  requested_by_name?: string;
  reason?: string | null;
  response_note?: string | null;
  created_at: string;
}

export interface DebtDetail {
  debt: Debt;
  creditor: { id: string; name: string; picture_url?: string | null };
  debtor: { id: string; name: string; picture_url?: string | null };
  entries: DebtEntry[];
  requests: DebtRequest[];
}
