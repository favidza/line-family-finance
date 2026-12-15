import { useCallback, useEffect, useRef, useState } from "react";
import type { JSX } from "react";
import { AppShell } from "../app/AppShell";
import { useToast } from "../app/ToastProvider";
import { EmptyState } from "../components/EmptyState";
import { FatalPage } from "../components/FatalPage";
import { Field } from "../components/Field";
import { Notice } from "../components/Notice";
import { Skeleton, SkeletonList } from "../components/Skeleton";
import { useBootstrap } from "../hooks/useBootstrap";
import { call } from "../lib/api";
import { clearBootstrapCache } from "../lib/bootstrapCache";
import { dateThai, money, todayISO } from "../lib/format";
import { goAfter } from "../lib/navigation";
import type { Category, Transaction, TxType } from "../lib/types";
import { uuid } from "../lib/uuid";
import {
  buildListPayload,
  buildTxPayload,
  categoriesFor,
  parseTxRoute,
  validateAmount,
} from "./txLogic";
import type { TxRoute } from "./txLogic";

const ACCOUNTS = ["เงินสด", "พร้อมเพย์", "บัญชีธนาคาร", "บัตรเครดิต", "TrueMoney"];

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return "โหลดข้อมูลไม่สำเร็จ";
}

interface TxFormProps {
  categories: Category[];
  editId: string | null;
  initialType: TxType;
  transaction: Transaction | null;
}

function TxForm({ categories, editId, initialType, transaction }: TxFormProps): JSX.Element {
  const toast = useToast();
  const [type, setType] = useState<TxType>(initialType);
  const [amount, setAmount] = useState<string>(() =>
    transaction ? String(Number(transaction.amount)) : ""
  );
  const [categoryId, setCategoryId] = useState<string>(() => transaction?.category_id ?? "");
  const [account, setAccount] = useState<string>(() => transaction?.account ?? "");
  const [date, setDate] = useState<string>(() => transaction?.tx_date ?? todayISO());
  const [note, setNote] = useState<string>(() => transaction?.note ?? "");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const amountRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      amountRef.current?.focus();
    }, 250);
    return () => window.clearTimeout(timer);
  }, []);

  const categoryRows = categoriesFor(categories, type);

  function selectType(next: TxType): void {
    if (next === type) return;
    setType(next);
    setCategoryId("");
  }

  async function handleSave(): Promise<void> {
    const validation = validateAmount(amount);
    if (validation) {
      toast(validation, "error");
      if (validation === "กรอกจำนวนเงินให้ถูกต้อง") amountRef.current?.focus();
      return;
    }
    if (saving || deleting) return;
    setSaving(true);
    try {
      if (editId) {
        await call("tx.update", {
          id: editId,
          type,
          amount: Number(amount),
          categoryId: categoryId || null,
          account: account.trim() || null,
          note: note.trim() || null,
          date: date || todayISO(),
        });
      } else {
        await call(
          "tx.create",
          buildTxPayload({
            type,
            amount,
            categoryId,
            account,
            note,
            date,
            clientRequestId: uuid(),
          })
        );
      }
      toast("บันทึกแล้ว ✅");
      clearBootstrapCache();
      goAfter(editId ? "tx.html?view=list" : "index.html", 550);
    } catch (err) {
      toast(errorMessage(err), "error");
      setSaving(false);
    }
  }

  async function handleDelete(): Promise<void> {
    if (!editId) return;
    if (!window.confirm("ลบรายการนี้ใช่ไหม? การลบไม่สามารถย้อนกลับได้")) return;
    if (saving || deleting) return;
    setDeleting(true);
    try {
      await call("tx.delete", { id: editId });
      toast("ลบรายการแล้ว");
      clearBootstrapCache();
      goAfter("tx.html?view=list", 450);
    } catch (err) {
      toast(errorMessage(err), "error");
      setDeleting(false);
    }
  }

  return (
    <>
      <div className="card" style={{ marginTop: 8 }}>
        <div className="segmented" id="typeSeg">
          <button
            type="button"
            data-type="expense"
            className={type === "expense" ? "active expense" : ""}
            onClick={() => selectType("expense")}
          >
            💸 รายจ่าย
          </button>
          <button
            type="button"
            data-type="income"
            className={type === "income" ? "active income" : ""}
            onClick={() => selectType("income")}
          >
            💰 รายรับ
          </button>
        </div>

        <div className="mt">
          <Field label="จำนวนเงิน" htmlFor="amount">
            <div className="amount-input">
              <span className="baht">฿</span>
              <input
                ref={amountRef}
                id="amount"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                placeholder="0.00"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            </div>
          </Field>
        </div>

        <Field label="หมวดหมู่" htmlFor="category">
          <select
            id="category"
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
          >
            <option value="">ไม่ระบุ</option>
            {categoryRows.map((category) => (
              <option key={category.id} value={category.id}>
                {`${category.icon ? category.icon + " " : ""}${category.name}`}
              </option>
            ))}
          </select>
        </Field>

        <div className="field-row">
          <Field label="ช่องทาง" htmlFor="account">
            <input
              id="account"
              list="accountList"
              placeholder="เงินสด / พร้อมเพย์"
              value={account}
              onChange={(event) => setAccount(event.target.value)}
            />
            <datalist id="accountList">
              {ACCOUNTS.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </Field>
          <Field label="วันที่" htmlFor="date">
            <input
              id="date"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </Field>
        </div>

        <div className="field" style={{ marginBottom: 4 }}>
          <label htmlFor="note">หมายเหตุ</label>
          <input
            id="note"
            maxLength={200}
            placeholder="เช่น กาแฟ, ค่าข้าว, เงินเดือน"
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
      </div>

      <div className="mb">
        <Notice tone="info">
          🔒 รายรับ–รายจ่ายของคุณเป็นส่วนตัว สมาชิกคนอื่นจะเห็นเฉพาะยอดสรุปของตัวเอง
        </Notice>
      </div>

      <button
        type="button"
        className="btn btn-primary btn-block"
        id="btnSave"
        disabled={saving}
        onClick={() => void handleSave()}
      >
        {saving ? "กำลังบันทึก..." : editId ? "บันทึกการแก้ไข" : "บันทึกทันที"}
      </button>
      {editId ? (
        <button
          type="button"
          className="btn btn-danger btn-block mt"
          id="btnDelete"
          disabled={deleting}
          onClick={() => void handleDelete()}
        >
          {deleting ? "กำลังลบ..." : "ลบรายการนี้"}
        </button>
      ) : null}
    </>
  );
}

function TxEditView({
  editId,
  categories,
}: {
  editId: string;
  categories: Category[];
}): JSX.Element {
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "error"; message: string }
    | { status: "ready"; transaction: Transaction }
  >({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    void call("tx.get", { id: editId })
      .then((data) => {
        if (cancelled) return;
        setState({ status: "ready", transaction: data.transaction });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setState({ status: "error", message: errorMessage(err) });
      });
    return () => {
      cancelled = true;
    };
  }, [editId]);

  if (state.status === "loading") return <></>;

  if (state.status === "error") {
    return (
      <EmptyState
        icon="⚠️"
        title="ไม่พบรายการ"
        sub={state.message}
        action={
          <a className="btn btn-primary mt" href="tx.html?view=list">
            กลับไปหน้ารายการ
          </a>
        }
      />
    );
  }

  const transaction = state.transaction;
  return (
    <TxForm
      categories={categories}
      editId={editId}
      initialType={transaction.type === "income" ? "income" : "expense"}
      transaction={transaction}
    />
  );
}

function TxListItem({ transaction: t }: { transaction: Transaction }): JSX.Element {
  const income = t.type === "income";
  const title = t.note || t.category_name || (income ? "รายรับ" : "รายจ่าย");
  const sub = [dateThai(t.tx_date), t.category_name, t.account].filter(Boolean).join(" · ");
  return (
    <a className="item" href={`tx.html?id=${t.id}`}>
      <div className={`item-icon ${income ? "income" : "expense"}`}>
        {income ? "💰" : "💸"}
      </div>
      <div className="item-main">
        <div className="item-title">{title}</div>
        <div className="item-sub">{sub}</div>
      </div>
      <div className="item-right">
        <div className={`amount ${income ? "income" : "expense"}`}>
          {income ? "+" : "−"}
          {money(t.amount)}
        </div>
        <div className="item-sub">{t.category_name || ""}</div>
      </div>
    </a>
  );
}

function TxListView(): JSX.Element {
  const toast = useToast();
  const [filterType, setFilterType] = useState<"all" | TxType>("all");
  const [month, setMonth] = useState("");
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [total, setTotal] = useState(0);
  const [resetting, setResetting] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const filterRef = useRef<"all" | TxType>("all");
  const monthRef = useRef("");
  const transactionsRef = useRef<Transaction[]>([]);
  const offsetRef = useRef(0);
  const loadingRef = useRef(false);

  const loadList = useCallback(
    async (reset: boolean): Promise<void> => {
      if (loadingRef.current) return;
      loadingRef.current = true;
      if (reset) {
        offsetRef.current = 0;
        transactionsRef.current = [];
        setTransactions([]);
        setListError(null);
        setResetting(true);
      }
      try {
        const payload = buildListPayload({
          filterType: filterRef.current,
          month: monthRef.current,
          offset: offsetRef.current,
        });
        const data = await call("tx.list", payload);
        const rows = data.transactions ?? [];
        const next = reset ? rows : [...transactionsRef.current, ...rows];
        const nextTotal = Number(data.total ?? next.length);
        transactionsRef.current = next;
        offsetRef.current = next.length;
        setTransactions(next);
        setTotal(nextTotal);
        setListError(null);
      } catch (err) {
        const message = errorMessage(err);
        toast(message, "error");
        if (reset) {
          transactionsRef.current = [];
          offsetRef.current = 0;
          setTransactions([]);
          setTotal(0);
          setListError(message);
        }
      } finally {
        loadingRef.current = false;
        if (reset) setResetting(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    void loadList(true);
  }, [loadList]);

  function selectFilter(next: "all" | TxType): void {
    filterRef.current = next;
    setFilterType(next);
    void loadList(true);
  }

  function changeMonth(next: string): void {
    monthRef.current = next;
    setMonth(next);
    void loadList(true);
  }

  function clearMonth(): void {
    monthRef.current = "";
    setMonth("");
    void loadList(true);
  }

  const showFoot = !resetting && !listError && transactions.length > 0;

  return (
    <>
      <div className="list-tabs" id="typeTabs">
        <button
          type="button"
          data-filter="all"
          className={filterType === "all" ? "active" : ""}
          onClick={() => selectFilter("all")}
        >
          ทั้งหมด
        </button>
        <button
          type="button"
          data-filter="income"
          className={filterType === "income" ? "active" : ""}
          onClick={() => selectFilter("income")}
        >
          รายรับ
        </button>
        <button
          type="button"
          data-filter="expense"
          className={filterType === "expense" ? "active" : ""}
          onClick={() => selectFilter("expense")}
        >
          รายจ่าย
        </button>
      </div>

      <div className="card" style={{ padding: "12px 14px" }}>
        <div className="row-between">
          <div className="small muted">กรองตามเดือน</div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input
              id="fMonth"
              type="month"
              value={month}
              onChange={(event) => changeMonth(event.target.value)}
              style={{
                border: "1.5px solid var(--line)",
                borderRadius: 12,
                padding: "8px 10px",
                background: "#fff",
              }}
            />
            <button
              className="btn btn-ghost btn-sm"
              id="clearMonth"
              type="button"
              onClick={clearMonth}
            >
              ทั้งหมด
            </button>
          </div>
        </div>
      </div>

      <div className="list" id="txList">
        {resetting ? (
          <SkeletonList count={4} />
        ) : listError ? (
          <EmptyState icon="⚠️" title="โหลดรายการไม่สำเร็จ" sub={listError} />
        ) : transactions.length === 0 ? (
          <EmptyState
            icon="🧾"
            title="ยังไม่มีรายการ"
            sub={
              month || filterType !== "all"
                ? "ลองล้างตัวกรองหรือเปลี่ยนเดือน"
                : "เริ่มบันทึกรายการแรกได้เลย"
            }
            action={
              <a className="btn btn-primary mt" href="tx.html">
                บันทึกรายการ
              </a>
            }
          />
        ) : (
          transactions.map((transaction) => (
            <TxListItem key={transaction.id} transaction={transaction} />
          ))
        )}
      </div>

      <div className="center mt" id="listFoot">
        {showFoot ? (
          transactions.length < total ? (
            <button
              className="btn btn-ghost btn-block"
              id="loadMore"
              type="button"
              onClick={() => void loadList(false)}
            >
              โหลดเพิ่ม ({transactions.length}/{total})
            </button>
          ) : (
            <div className="muted tiny">แสดงครบ {total} รายการแล้ว</div>
          )
        ) : null}
      </div>
    </>
  );
}

export function TxPage(): JSX.Element {
  const { boot, status, error } = useBootstrap();
  const [route] = useState<TxRoute>(() => parseTxRoute(window.location.search));

  if (!boot) {
    if (status === "error") {
      return <FatalPage message={error ?? "โหลดข้อมูลไม่สำเร็จ"} />;
    }
    return (
      <main className="page">
        <Skeleton height={330} marginTop={12} />
      </main>
    );
  }

  const hasEditId = Boolean(route.editId);
  const title =
    route.mode === "list"
      ? "รายการทั้งหมด"
      : hasEditId
        ? "แก้ไขรายการ"
        : "บันทึกธุรกรรม";

  return (
    <AppShell title={title} back={hasEditId} active="tx">
      {route.mode === "list" ? (
        <TxListView />
      ) : hasEditId && route.editId ? (
        <TxEditView editId={route.editId} categories={boot.categories ?? []} />
      ) : (
        <TxForm
          categories={boot.categories ?? []}
          editId={null}
          initialType={route.initialType}
          transaction={null}
        />
      )}
    </AppShell>
  );
}
