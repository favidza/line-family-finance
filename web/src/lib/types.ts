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

export interface TxCreatePayload {
  type: TxType;
  amount: number;
  categoryId: string | null;
  account: string | null;
  note: string | null;
  date: string;
  clientRequestId: string;
}

export interface TxUpdatePayload {
  id: string;
  type?: TxType;
  amount?: number;
  categoryId?: string | null;
  account?: string | null;
  note?: string | null;
  date?: string;
}

export interface TxListPayload {
  limit?: number;
  offset?: number;
  type?: "all" | TxType;
  from?: string;
  to?: string;
  categoryId?: string;
}

export interface TxListResult {
  transactions: Transaction[];
  total: number;
}

export interface DebtCreatePayload {
  otherMemberId: string;
  direction: "owed_to_me" | "i_owe";
  amount: number;
  title: string | null;
  note: string | null;
  dueDate: string | null;
}

export interface DebtListPayload {
  tab: "all" | "owed_to_me" | "i_owe" | "pending" | "settled";
}

export interface AdminExportData {
  debts: Record<string, unknown>[];
  entries: Record<string, unknown>[];
  transactions: Record<string, unknown>[];
  members: { id: string; display_name: string }[];
}

export interface ApiActions {
  bootstrap: { payload: Record<string, never>; result: Bootstrap };
  "auth.register": {
    payload: { code: string; name: string };
    result: { registered: boolean; member: Member; family: Family; existing?: boolean };
  };
  "tx.create": { payload: TxCreatePayload; result: { transaction: Transaction; duplicate?: boolean } };
  "tx.list": { payload: TxListPayload; result: TxListResult };
  "tx.get": { payload: { id: string }; result: { transaction: Transaction } };
  "tx.update": { payload: TxUpdatePayload; result: { transaction: Transaction } };
  "tx.delete": { payload: { id: string }; result: { deleted: true } };
  "debt.create": {
    payload: DebtCreatePayload;
    result: {
      debt: {
        debt_id: string;
        balance: number | string;
        creditor_id: string;
        debtor_id: string;
        direction_for_actor: string;
      };
    };
  };
  "debt.list": { payload: DebtListPayload; result: { debts: Debt[] } };
  "debt.detail": { payload: { id: string }; result: DebtDetail };
  "debt.addCharge": { payload: { debtId: string; amount: number; note: string | null }; result: { balance: number | string } };
  "debt.requestDelete": {
    payload: { debtId: string; reason: string | null };
    result: { instant: boolean; debt_id?: string; request_id?: string };
  };
  "debt.respondDelete": {
    payload: { requestId: string; approve: boolean; reason?: string | null };
    result: Record<string, unknown>;
  };
  "debt.dispute": { payload: { debtId: string; reason: string | null }; result: Record<string, unknown> };
  "debt.resolveDispute": {
    payload: { requestId: string; decision: "keep" | "cancel" };
    result: Record<string, unknown>;
  };
  "settle.request": {
    payload: { debtId: string; amount: number; note: string | null; clientRequestId: string };
    result: Record<string, unknown>;
  };
  "settle.respond": {
    payload: { entryId: string; approve: boolean; reason?: string };
    result: Record<string, unknown>;
  };
  "settle.cancel": { payload: { entryId: string }; result: Record<string, unknown> };
  "summary.get": { payload: Record<string, never>; result: Summary };
  "notif.list": { payload: Record<string, never>; result: { notifications: Notification[] } };
  "notif.read": { payload: Record<string, never>; result: { read: true } };
  "admin.members": { payload: Record<string, never>; result: { members: Member[] } };
  "admin.suspend": {
    payload: { memberId: string; status: "active" | "suspended" };
    result: Record<string, unknown>;
  };
  "admin.disputes": {
    payload: Record<string, never>;
    result: { disputes: (DebtRequest & { debt_id: string; debt: Debt })[] };
  };
  "admin.export": { payload: Record<string, never>; result: AdminExportData };
}
