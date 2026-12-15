import { memo, useCallback, useEffect, useRef, useState } from "react";
import type { JSX } from "react";
import { AppShell } from "../app/AppShell";
import { Sheet } from "../app/Sheet";
import { useToast } from "../app/ToastProvider";
import { Chip } from "../components/Chip";
import { EmptyState } from "../components/EmptyState";
import { FatalPage } from "../components/FatalPage";
import { Field } from "../components/Field";
import { Skeleton, SkeletonList } from "../components/Skeleton";
import { useBootstrap } from "../hooks/useBootstrap";
import { useVisibilityRefresh } from "../hooks/useVisibilityRefresh";
import { call } from "../lib/api";
import { dateThai, money, signedMoney } from "../lib/format";
import { directionLabel } from "../lib/labels";
import { goAfter } from "../lib/navigation";
import type { Bootstrap, Debt, Summary } from "../lib/types";
import {
  DEBT_TABS,
  buildDebtCreatePayload,
  emptyCopy,
  initialDebtTab,
  tabCount,
} from "./debtsLogic";
import type { DebtsTab } from "./debtsLogic";
import { validateAmount } from "./txLogic";

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return "โหลดข้อมูลไม่สำเร็จ";
}

const DebtsVisibilityRefresh = memo(function DebtsVisibilityRefresh({
  onRefresh,
}: {
  onRefresh: () => Promise<void>;
}): null {
  useVisibilityRefresh(onRefresh, 20_000);
  return null;
});

function Hero({ summary }: { summary: Partial<Summary> }): JSX.Element {
  const receivable = Number(summary.receivable ?? 0);
  const payable = Number(summary.payable ?? 0);
  const net = Number(summary.net ?? 0);

  return (
    <div id="heroWrap">
      <div className="hero">
        <div className="hero-label">ยอดสุทธิ (เขาติดเรา − เราติดเขา)</div>
        <div className="hero-amount">{signedMoney(net)}</div>
        <div className="hero-meta">อัปเดต {dateThai(new Date().toISOString())}</div>
        <div className="hero-row">
          <div className="hero-mini">
            <div className="k">เขาติดเรา</div>
            <div className="v">{money(receivable)}</div>
          </div>
          <div className="hero-mini">
            <div className="k">เราติดเขา</div>
            <div className="v">{money(payable)}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

function DebtItem({ debt: d }: { debt: Debt }): JSX.Element {
  const receivable = d.direction === "receivable";
  const isSettled = d.status === "settled";
  const pending = Number(d.pending_amount ?? 0);
  const subParts = [
    d.title || "ไม่ระบุ",
    d.due_date ? `ครบกำหนด ${dateThai(d.due_date)}` : "",
  ].filter(Boolean);

  const statusBits: JSX.Element[] = [];
  if (d.status === "disputed") {
    statusBits.push(
      <Chip key="disputed" tone="expense">
        โต้แย้ง
      </Chip>
    );
  }
  if (d.status === "pending_delete") {
    statusBits.push(
      <Chip key="pending_delete" tone="expense">
        ขอลบ
      </Chip>
    );
  }
  if (isSettled) {
    statusBits.push(<Chip key="settled">ปิดยอด</Chip>);
  }
  if (pending > 0) {
    statusBits.push(
      <Chip key="pending_amount" tone="warning">
        {`รอยืนยัน ${money(pending)}`}
      </Chip>
    );
  }

  return (
    <a className="item" href={`debt.html?id=${d.id}`}>
      <div className={`item-icon ${receivable ? "receivable" : "payable"}`}>
        {receivable ? "🤝" : "💳"}
      </div>
      <div className="item-main">
        <div className="item-title">{d.counterparty_name || "ไม่ทราบชื่อ"}</div>
        <div className="item-sub">{subParts.join(" · ")}</div>
        {statusBits.length ? (
          <div className="pill-row" style={{ marginTop: 5 }}>
            {statusBits}
          </div>
        ) : null}
      </div>
      <div className="item-right">
        <div className={isSettled ? "amount" : `amount ${receivable ? "receivable" : "payable"}`}>
          {money(d.balance)}
        </div>
        <div className="item-sub">{directionLabel(receivable ? "receivable" : "payable")}</div>
      </div>
    </a>
  );
}

function CreateDebtSheet({
  boot,
  onClose,
}: {
  boot: Bootstrap;
  onClose: () => void;
}): JSX.Element {
  const toast = useToast();
  const others = (boot.members || []).filter(
    (member) => member.id !== boot.member.id && member.status === "active"
  );

  const [direction, setDirection] = useState<"owed_to_me" | "i_owe">("owed_to_me");
  const [otherMemberId, setOtherMemberId] = useState<string>(() => others[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const amountRef = useRef<HTMLInputElement | null>(null);

  async function handleSave(): Promise<void> {
    const validation = validateAmount(amount);
    if (validation) {
      toast(validation, "error");
      if (validation === "กรอกจำนวนเงินให้ถูกต้อง") amountRef.current?.focus();
      return;
    }
    if (saving) return;
    setSaving(true);
    try {
      const data = await call(
        "debt.create",
        buildDebtCreatePayload({
          otherMemberId,
          direction,
          amount,
          title,
          note,
          dueDate,
        })
      );
      onClose();
      toast("สร้างรายการแล้ว ✅");
      const debtId = data?.debt?.debt_id;
      goAfter(debtId ? `debt.html?id=${debtId}` : "debts.html", 400);
    } catch (err) {
      toast(errorMessage(err), "error");
      setSaving(false);
    }
  }

  if (!others.length) {
    return (
      <Sheet title="สร้างรายการหนี้" onClose={onClose}>
        <div className="notice warning">
          ยังไม่มีสมาชิกคนอื่นในครอบครัว
          <br />
          ให้สมาชิกคนอื่นผูกบัญชีด้วยรหัสเชิญก่อน แล้วจึงสร้างรายการหนี้ได้
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title="สร้างรายการหนี้" onClose={onClose}>
      <div className="segmented" id="ndDir">
        <button
          type="button"
          data-dir="owed_to_me"
          className={direction === "owed_to_me" ? "active receivable" : ""}
          onClick={() => setDirection("owed_to_me")}
        >
          เขามาติดเรา
        </button>
        <button
          type="button"
          data-dir="i_owe"
          className={direction === "i_owe" ? "active payable" : ""}
          onClick={() => setDirection("i_owe")}
        >
          เราไปติดเขา
        </button>
      </div>

      <div className="notice info" id="ndHint" style={{ marginTop: 12 }}>
        {direction === "owed_to_me"
          ? "อีกฝ่ายจะเป็นหนี้คุณ — คุณคือฝ่ายที่ต้องได้รับเงิน"
          : "คุณจะเป็นหนี้อีกฝ่าย — คุณคือฝ่ายที่ต้องจ่ายคืน"}
      </div>

      <div className="mt">
        <Field label="คู่กรณี" htmlFor="ndOther">
          <select
            id="ndOther"
            value={otherMemberId}
            onChange={(event) => setOtherMemberId(event.target.value)}
          >
            {others.map((member) => (
              <option key={member.id} value={member.id}>
                {member.display_name}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <Field label="จำนวนเงิน" htmlFor="ndAmount">
        <div className="amount-input">
          <span className="baht">฿</span>
          <input
            ref={amountRef}
            id="ndAmount"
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

      <Field label="รายการ" htmlFor="ndTitle">
        <input
          id="ndTitle"
          maxLength={200}
          placeholder="เช่น ค่าข้าว, เงินยืม, ค่าเดินทาง"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </Field>

      <Field label="ครบกำหนด (ไม่บังคับ)" htmlFor="ndDue">
        <input
          id="ndDue"
          type="date"
          value={dueDate}
          onChange={(event) => setDueDate(event.target.value)}
        />
      </Field>

      <Field label="หมายเหตุ" htmlFor="ndNote">
        <textarea
          id="ndNote"
          rows={2}
          maxLength={500}
          placeholder="รายละเอียดเพิ่มเติม"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>

      <div className="notice warning mb">
        ⚡ รายการมีผลทันที และคู่กรณีจะได้รับการแจ้งเตือนทางแชท หากข้อมูลไม่ถูกต้องอีกฝ่ายสามารถกด
        “โต้แย้ง” ได้
      </div>

      <button
        type="button"
        className="btn btn-primary btn-block"
        id="ndSave"
        disabled={saving}
        onClick={() => void handleSave()}
      >
        {saving ? "กำลังสร้าง..." : "สร้างรายการหนี้"}
      </button>
    </Sheet>
  );
}

export function DebtsPage(): JSX.Element {
  const { boot, status, error } = useBootstrap();
  const toast = useToast();
  const [tab, setTab] = useState<DebtsTab>(() => initialDebtTab(window.location.search));
  const tabRef = useRef<DebtsTab>(tab);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [loading, setLoading] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [summaryOverride, setSummaryOverride] = useState<Summary | null>(null);
  const requestSeqRef = useRef(0);

  const loadDebts = useCallback(
    async (targetTab: DebtsTab): Promise<void> => {
      const seq = ++requestSeqRef.current;
      setLoading(true);
      try {
        const data = await call("debt.list", { tab: targetTab });
        if (seq !== requestSeqRef.current) return;
        setDebts(data.debts ?? []);
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        toast(errorMessage(err), "error");
        setDebts([]);
      } finally {
        if (seq === requestSeqRef.current) setLoading(false);
      }
    },
    [toast]
  );

  const refreshSummary = useCallback(async (): Promise<void> => {
    try {
      const summary = await call("summary.get");
      setSummaryOverride(summary);
    } catch {
      // summary refresh is best-effort
    }
  }, []);

  const bootReady = boot !== null;

  useEffect(() => {
    if (!bootReady) return;
    void (async () => {
      await loadDebts(tabRef.current);
      await refreshSummary();
    })();
  }, [bootReady, loadDebts, refreshSummary]);

  const refreshVisible = useCallback(async (): Promise<void> => {
    await loadDebts(tabRef.current);
    await refreshSummary();
  }, [loadDebts, refreshSummary]);

  function selectTab(next: DebtsTab): void {
    if (next === tab) return;
    tabRef.current = next;
    setTab(next);
    window.history.replaceState(null, "", next === "all" ? "debts.html" : `debts.html?tab=${next}`);
    void loadDebts(next);
  }

  if (!boot) {
    if (status === "error") {
      return <FatalPage message={error ?? "โหลดข้อมูลไม่สำเร็จ"} />;
    }
    return (
      <main className="page">
        <Skeleton height={90} marginTop={12} marginBottom={12} />
        <Skeleton height={74} marginBottom={10} />
        <Skeleton height={74} marginBottom={10} />
      </main>
    );
  }

  const summary: Partial<Summary> = summaryOverride ?? boot.summary ?? {};
  const copy = emptyCopy(tab);

  return (
    <>
      <AppShell
        title="หนี้สิน"
        active="debts"
        action={
          <button
            type="button"
            className="topbar-action"
            id="btnTopNew"
            onClick={() => setSheetOpen(true)}
          >
            ＋ สร้าง
          </button>
        }
      >
        <Hero summary={summary} />

        <div className="list-tabs" id="debtTabs">
          {DEBT_TABS.map((item) => {
            const count = tabCount(summary, item.key);
            const suffix = item.key === "pending" && count > 0 ? ` (${count})` : "";
            return (
              <button
                key={item.key}
                type="button"
                data-tab={item.key}
                className={tab === item.key ? "active" : ""}
                onClick={() => selectTab(item.key)}
              >
                {item.label}
                {suffix}
              </button>
            );
          })}
        </div>

        <div id="debtList">
          {loading ? (
            <SkeletonList count={3} />
          ) : debts.length === 0 ? (
            <EmptyState
              icon={copy.icon}
              title={copy.title}
              sub={copy.sub}
              action={
                tab === "all" ? (
                  <button
                    type="button"
                    className="btn btn-primary mt"
                    data-new-debt="1"
                    onClick={() => setSheetOpen(true)}
                  >
                    สร้างรายการหนี้
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="list">
              {debts.map((debt) => (
                <DebtItem key={debt.id} debt={debt} />
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          className="fab"
          id="btnNewDebt"
          aria-label="สร้างรายการหนี้"
          onClick={() => setSheetOpen(true)}
        >
          ＋
        </button>
      </AppShell>

      <DebtsVisibilityRefresh onRefresh={refreshVisible} />

      {sheetOpen ? <CreateDebtSheet boot={boot} onClose={() => setSheetOpen(false)} /> : null}
    </>
  );
}
