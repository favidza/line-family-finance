export type Member = {
  id: string;
  family_id: string;
  line_user_id: string;
  display_name: string;
  picture_url: string | null;
  role: "admin" | "member";
  status: "active" | "suspended";
  created_at: string;
  last_seen_at: string | null;
};

export type Family = {
  id: string;
  name: string;
  invite_code?: string | null;
};

export type DebtBalance = {
  id: string;
  family_id: string;
  creditor_id: string;
  debtor_id: string;
  title: string | null;
  note: string | null;
  due_date: string | null;
  status: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  last_reminded_on: string | null;
  total_charges: number;
  total_paid: number;
  balance: number;
  pending_amount: number;
  pending_count: number;
  entry_count: number;
};

export type Summary = {
  member_id: string;
  receivable: number;
  payable: number;
  net: number;
  month: { start: string; income: number; expense: number; balance: number };
  prev_month: { start: string; income: number; expense: number; balance: number };
  top_debtors: Array<{ debt_id: string; name: string; amount: number; due_date: string | null }>;
  top_creditors: Array<{ debt_id: string; name: string; amount: number; due_date: string | null }>;
  expense_by_category: Array<{ name: string; amount: number }>;
  monthly: Array<{ month: string; income: number; expense: number }>;
  pending_confirmations: number;
  open_debts: number;
};

export type LineProfile = {
  userId: string;
  displayName: string;
  pictureUrl: string | null;
  email: string | null;
};

export type PendingPayload =
  | {
      kind: "tx";
      tx_type: "income" | "expense";
      amount: number;
      note: string;
      category_id: string | null;
      category_name: string;
      account: string | null;
      tx_date: string;
      keyword: string;
      source_text: string;
    }
  | {
      kind: "debt_new";
      direction: "owed_to_me" | "i_owe";
      amount: number;
      other_id: string;
      other_name: string;
      note: string;
      due_date: string | null;
      source_text: string;
    }
  | {
      kind: "settle";
      debt_id: string;
      amount: number;
      role: "receive" | "pay";
      other_name: string;
      source_text: string;
    };
