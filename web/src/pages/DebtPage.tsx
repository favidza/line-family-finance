import { memo, useCallback, useEffect, useRef, useState } from "react";
import type { JSX } from "react";
import { AppShell } from "../app/AppShell";
import { Sheet } from "../app/Sheet";
import { useToast } from "../app/ToastProvider";
import { EmptyState } from "../components/EmptyState";
import { Field } from "../components/Field";
import { useBootstrap } from "../hooks/useBootstrap";
import { useVisibilityRefresh } from "../hooks/useVisibilityRefresh";
import { call } from "../lib/api";
import { dateThai, dateTimeThai, money } from "../lib/format";
import { directionLabel, statusLabel } from "../lib/labels";
import { goAfter } from "../lib/navigation";
import type { Bootstrap, DebtDetail } from "../lib/types";
import { uuid } from "../lib/uuid";
import {
  debtActions,
  debtContext,
  heroStyle,
  timelineRows,
} from "./debtLogic";
import type { DebtActionKey, DebtContext, TimelineRow } from "./debtLogic";

const HERO_STATUS_TEXT: Record<string, string> = {
  active: "ใช้งาน",
  settled: "ปิดยอดแล้ว",
  disputed: "อยู่ระหว่างโต้แย้ง",
  pending_delete: "รออนุมัติลบ",
  cancelled: "ยกเลิกแล้ว",
};

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return "โหลดข้อมูลไม่สำเร็จ";
}

function DebtSkeleton(): JSX.Element {
  return (
    <main className="page">
      <div
        className="skeleton"
        style={{ height: 190, borderRadius: 26, marginTop: 12 }}
      />
      <div className="skeleton" style={{ height: 250, marginTop: 14 }} />
    </main>
  );
}

const DebtVisibilityRefresh = memo(function DebtVisibilityRefresh({
  onRefresh,
}: {
  onRefresh: () => Promise<void>;
}): null {
  useVisibilityRefresh(onRefresh, 0);
  return null;
});

function BackToDebtsLink(): JSX.Element {
  return (
    <a className="btn btn-primary mt" href="debts.html">
      กลับไปหนี้สิน
    </a>
  );
}

function Hero({ ctx }: { ctx: DebtContext }): JSX.Element {
  const { debt, receivable, other } = ctx;
  const statusText = HERO_STATUS_TEXT[debt.status] ?? statusLabel(debt.status);

  return (
    <div className="hero" style={{ background: heroStyle(debt, receivable) }}>
      <div className="row-between" style={{ position: "relative", zIndex: 1 }}>
        <div className="hero-label">
          {directionLabel(receivable ? "receivable" : "payable")}
        </div>
        <span
          className="chip"
          style={{ background: "rgba(255,255,255,.2)", color: "#fff" }}
        >
          {statusText}
        </span>
      </div>
      <div className="hero-amount">{money(debt.balance)}</div>
      <div className="hero-meta">
        {debt.status === "settled"
          ? "ไม่มี Outstanding"
          : receivable
            ? `${other.name} ต้องจ่ายคุณ`
            : `คุณต้องจ่าย ${other.name}`}
      </div>
      <div className="hero-row">
        <div className="hero-mini">
          <div className="k">คู่กรณี</div>
          <div className="v" style={{ fontSize: 14 }}>
            {other.name}
          </div>
        </div>
        <div className="hero-mini">
          <div className="k">ครบกำหนด</div>
          <div className="v" style={{ fontSize: 13 }}>
            {debt.due_date ? dateThai(debt.due_date) : "ไม่กำหนด"}
          </div>
        </div>
      </div>
    </div>
  );
}

function PendingBoxes({ ctx }: { ctx: DebtContext }): JSX.Element {
  const { pendingSettle, pendingDelete, pendingDispute, me } = ctx;
  const boxes: JSX.Element[] = [];

  if (pendingSettle) {
    const mine = pendingSettle.requested_by === me.id;
    boxes.push(
      <div className="notice warning mb" key="pending-settle">
        {"⏳ "}
        {mine
          ? "คุณแจ้งชำระ"
          : `${pendingSettle.requested_by_name || "อีกฝ่าย"} แจ้งชำระ`}{" "}
        <b>{money(pendingSettle.amount)}</b>
        {mine
          ? " — รออีกฝ่ายกดยืนยันว่าลูกค้าได้รับเงิน"
          : " — กรุณาตรวจสอบและยืนยัน"}
      </div>
    );
  }

  if (pendingDelete) {
    const mine = pendingDelete.requested_by === me.id;
    boxes.push(
      <div className="notice danger mb" key="pending-delete">
        {"🗑 "}
        {mine
          ? "คุณขอ"
          : `${pendingDelete.requested_by_name || "อีกฝ่าย"} ขอ`}
        ลบรายการนี้
        {pendingDelete.reason ? (
          <>
            {" "}
            <br />
            {"เหตุผล: "}
            {pendingDelete.reason}
          </>
        ) : null}
        {mine ? " — รออีกฝ่ายอนุมัติ" : ""}
      </div>
    );
  }

  if (pendingDispute) {
    boxes.push(
      <div className="notice danger mb" key="pending-dispute">
        {"⚠️ รายการนี้ถูกโต้แย้งและพักไว้ชั่วคราว"}{" "}
        <br />
        {"ผู้โต้แย้ง: "}
        {pendingDispute.requested_by_name || "ไม่ทราบ"}
        {pendingDispute.reason ? (
          <>
            {" "}
            <br />
            {"เหตุผล: "}
            {pendingDispute.reason}
          </>
        ) : null}
      </div>
    );
  }

  return <>{boxes}</>;
}

function actionNoticeClass(ctx: DebtContext): string {
  if (!ctx.isParty) return "notice info";
  if (ctx.debt.status === "cancelled") return "notice";
  if (ctx.pendingDispute && ctx.me.role === "admin") return "notice danger mb";
  if (ctx.debt.status === "settled") return "notice info mb";
  return "notice";
}

const ACTION_LABELS: Record<DebtActionKey, string> = {
  settle: "แจ้งชำระเงิน",
  charge: "＋ เพิ่มยอด",
  delete: "ขอลบรายการ",
  dispute: "โต้แย้ง",
  "settle-approve": "ได้รับแล้ว",
  "settle-reject": "ยังไม่ได้รับ",
  "settle-cancel": "ยกเลิกคำขอชำระ",
  "delete-approve": "อนุมัติลบ",
  "delete-reject": "ไม่อนุมัติ",
  "resolve-keep": "คงรายการไว้",
  "resolve-cancel": "ยกเลิกหนี้นี้",
};

const ACTION_BUSY_LABELS: Record<DebtActionKey, string> = {
  settle: "กำลังส่ง...",
  charge: "กำลังบันทึก...",
  delete: "กำลังส่ง...",
  dispute: "กำลังส่ง...",
  "settle-approve": "กำลังยืนยัน...",
  "settle-reject": "กำลังส่ง...",
  "settle-cancel": "กำลังยกเลิก...",
  "delete-approve": "กำลังอนุมัติ...",
  "delete-reject": "กำลังส่ง...",
  "resolve-keep": "กำลังบันทึก...",
  "resolve-cancel": "กำลังบันทึก...",
};

function actionButtonClass(key: DebtActionKey, ctx: DebtContext): string {
  switch (key) {
    case "settle":
      return "btn btn-primary btn-block";
    case "charge":
    case "dispute":
    case "settle-reject":
    case "delete-reject":
    case "resolve-keep":
      return "btn btn-ghost";
    case "settle-cancel":
      return "btn btn-ghost btn-block";
    case "settle-approve":
      return "btn btn-income";
    case "delete":
      return `btn btn-danger btn-block${ctx.debt.status === "settled" ? "" : " mt"}`;
    case "delete-approve":
    case "resolve-cancel":
      return "btn btn-danger";
  }
}

function renderActionButtons(
  keys: DebtActionKey[],
  ctx: DebtContext,
  busyKey: DebtActionKey | null,
  runAction: (key: DebtActionKey) => Promise<void>
): JSX.Element {
  const button = (key: DebtActionKey): JSX.Element => {
    const busy = busyKey === key;
    return (
      <button
        key={key}
        type="button"
        className={actionButtonClass(key, ctx)}
        data-action={key}
        disabled={busy}
        onClick={() => void runAction(key)}
      >
        {busy ? ACTION_BUSY_LABELS[key] : ACTION_LABELS[key]}
      </button>
    );
  };

  if (keys.length === 4 && keys.join(",") === "settle,charge,dispute,delete") {
    return (
      <>
        {button("settle")}
        <div className="btn-row mt">
          {button("charge")}
          {button("dispute")}
        </div>
        {button("delete")}
      </>
    );
  }

  if (keys.length === 2) {
    return <div className="btn-row">{keys.map(button)}</div>;
  }

  return <>{keys.map(button)}</>;
}

function InfoCard({ ctx }: { ctx: DebtContext }): JSX.Element {
  const { debt, boot, detail } = ctx;
  const creator =
    (boot.members || []).find((member) => member.id === debt.created_by)
      ?.display_name || "ไม่ทราบ";

  return (
    <div className="card">
      <h3 className="card-title">รายละเอียด</h3>
      <div className="kv">
        <span className="k">รายการ</span>
        <span className="v">{debt.title || "ไม่ระบุ"}</span>
      </div>
      <div className="kv">
        <span className="k">เจ้าหนี้</span>
        <span className="v">{detail.creditor?.name || "-"}</span>
      </div>
      <div className="kv">
        <span className="k">ลูกหนี้</span>
        <span className="v">{detail.debtor?.name || "-"}</span>
      </div>
      <div className="kv">
        <span className="k">สร้างโดย</span>
        <span className="v">{creator}</span>
      </div>
      <div className="kv">
        <span className="k">สร้างเมื่อ</span>
        <span className="v">{dateTimeThai(debt.created_at)}</span>
      </div>
      <div className="kv">
        <span className="k">ครบกำหนด</span>
        <span className="v">
          {debt.due_date ? dateThai(debt.due_date) : "ไม่กำหนด"}
        </span>
      </div>
      {debt.note ? (
        <>
          <div className="divider" />
          <div className="small muted">{debt.note}</div>
        </>
      ) : null}
    </div>
  );
}

function timelineAmountClass(kind: string): string {
  return kind === "rejected" || kind === "muted"
    ? "tl-amount muted"
    : "tl-amount";
}

function timelineAmountColor(kind: string): string | undefined {
  if (kind === "expense") return "var(--expense)";
  if (kind === "pending") return "var(--warning)";
  if (kind === "income") return "var(--income)";
  return undefined;
}

function TimelineRowView({ row }: { row: TimelineRow }): JSX.Element {
  const color = timelineAmountColor(row.kind);
  return (
    <div className="tl-item">
      <div className={`tl-dot ${row.kind}`} />
      <div className="row-between">
        <div className="tl-title">{row.title}</div>
        {row.amount ? (
          <span
            className={timelineAmountClass(row.kind)}
            style={color ? { color } : undefined}
          >
            {row.amount}
          </span>
        ) : null}
      </div>
      <div className="tl-sub">{row.meta}</div>
      {row.extra
        ? row.extra.split("\n").map((line, index) => (
            <div className="tl-sub" key={index}>
              {line}
            </div>
          ))
        : null}
    </div>
  );
}

function TimelineCard({ ctx }: { ctx: DebtContext }): JSX.Element {
  const rows = timelineRows(ctx.detail, ctx.boot.members || []);
  return (
    <div className="card">
      <h3 className="card-title">ประวัติรายการ</h3>
      {rows.length ? (
        <div className="timeline">
          {rows.map((row, index) => (
            <TimelineRowView key={`${row.at}-${index}-${row.title}`} row={row} />
          ))}
        </div>
      ) : (
        <EmptyState icon="📜" title="ยังไม่มีประวัติ" />
      )}
    </div>
  );
}

interface SheetProps {
  ctx: DebtContext;
  debtId: string;
  onClose: () => void;
  reload: () => Promise<void>;
}

function SettleSheet({ ctx, debtId, onClose, reload }: SheetProps): JSX.Element {
  const toast = useToast();
  const [amountRaw, setAmountRaw] = useState(() => String(Number(ctx.debt.balance)));
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSave(): Promise<void> {
    const amount = Number(amountRaw);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast("กรอกจำนวนเงินให้ถูกต้อง", "error");
      return;
    }
    if (amount > Number(ctx.debt.balance)) {
      toast("จำนวนเงินเกินยอดคงเหลือ", "error");
      return;
    }
    if (saving) return;
    setSaving(true);
    try {
      await call("settle.request", {
        debtId,
        amount,
        note: note.trim() || null,
        clientRequestId: uuid(),
      });
      onClose();
      toast("ส่งคำขอแล้ว รออีกฝ่ายยืนยัน ✅");
      await reload();
    } catch (err) {
      toast(errorMessage(err), "error");
      setSaving(false);
    }
  }

  return (
    <Sheet title="แจ้งชำระเงิน" onClose={onClose}>
      <div className={`notice ${ctx.receivable ? "info" : "warning"} mb`}>
        {ctx.receivable
          ? `${ctx.other.name} จะต้องกดยืนยันว่าได้รับเงินก่อน ยอดจึงจะลดลง`
          : `คุณกำลังแจ้งว่าได้จ่ายเงินคืน ${ctx.other.name} — อีกฝ่ายต้องกดยืนยัน`}
      </div>
      <Field
        label="จำนวนที่ชำระ"
        htmlFor="stAmount"
        hint={`ยอดคงเหลือ ${money(ctx.debt.balance)}`}
      >
        <div className="amount-input">
          <span className="baht">฿</span>
          <input
            id="stAmount"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={amountRaw}
            onChange={(event) => setAmountRaw(event.target.value)}
          />
        </div>
      </Field>
      <Field label="หมายเหตุ / เลขอ้างอิง" htmlFor="stNote">
        <textarea
          id="stNote"
          rows={2}
          maxLength={500}
          placeholder="เช่น โอนพร้อมเพย์, เงินสด"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <button
        className="btn btn-primary btn-block"
        id="stSave"
        type="button"
        disabled={saving}
        onClick={() => void handleSave()}
      >
        {saving ? "กำลังส่ง..." : "ส่งคำขอชำระ"}
      </button>
    </Sheet>
  );
}

function ChargeSheet({ ctx, debtId, onClose, reload }: SheetProps): JSX.Element {
  const toast = useToast();
  const [amountRaw, setAmountRaw] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSave(): Promise<void> {
    const amount = Number(amountRaw);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast("กรอกจำนวนเงินให้ถูกต้อง", "error");
      return;
    }
    if (saving) return;
    setSaving(true);
    try {
      await call("debt.addCharge", {
        debtId,
        amount,
        note: note.trim() || null,
      });
      onClose();
      toast("เพิ่มยอดแล้ว");
      await reload();
    } catch (err) {
      toast(errorMessage(err), "error");
      setSaving(false);
    }
  }

  return (
    <Sheet title="เพิ่มยอดหนี้" onClose={onClose}>
      <div className="notice warning mb">
        การเพิ่มยอดจะมีผลทันทีกับทั้งสองฝ่าย และอีกฝ่ายจะได้รับการแจ้งเตือน
      </div>
      <Field label="จำนวนที่เพิ่ม" htmlFor="chAmount">
        <div className="amount-input">
          <span className="baht">฿</span>
          <input
            id="chAmount"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            placeholder="0.00"
            value={amountRaw}
            onChange={(event) => setAmountRaw(event.target.value)}
          />
        </div>
      </Field>
      <Field label="รายการ" htmlFor="chNote">
        <input
          id="chNote"
          maxLength={500}
          placeholder="เช่น ค่าข้าวเพิ่ม, ดอกเบี้ย"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <button
        className="btn btn-primary btn-block"
        id="chSave"
        type="button"
        disabled={saving}
        onClick={() => void handleSave()}
      >
        {saving ? "กำลังบันทึก..." : "เพิ่มยอด"}
      </button>
    </Sheet>
  );
}

function ReasonSheet({
  debtId,
  kind,
  onClose,
  reload,
}: Omit<SheetProps, "ctx"> & { kind: "delete" | "dispute" }): JSX.Element {
  const toast = useToast();
  const isDelete = kind === "delete";
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSave(): Promise<void> {
    if (saving) return;
    const value = reason.trim() || null;
    setSaving(true);
    try {
      if (isDelete) {
        const data = await call("debt.requestDelete", { debtId, reason: value });
        onClose();
        if (data?.instant) {
          toast("ลบรายการแล้ว");
          goAfter("debts.html", 450);
          return;
        }
        toast("ส่งคำขอลบแล้ว รออีกฝ่ายอนุมัติ");
      } else {
        await call("debt.dispute", { debtId, reason: value });
        onClose();
        toast("ส่งข้อโต้แย้งแล้ว");
      }
      await reload();
    } catch (err) {
      toast(errorMessage(err), "error");
      setSaving(false);
    }
  }

  return (
    <Sheet title={isDelete ? "ขอลบรายการ" : "โต้แย้งรายการ"} onClose={onClose}>
      <div className={`notice ${isDelete ? "danger" : "warning"} mb`}>
        {isDelete
          ? "หากคุณเป็นผู้สร้างและยังไม่เกิน 5 นาที รายการจะถูกลบทันที มิฉะนั้นคู่กรณีต้องอนุมัติ"
          : "รายการจะถูกพักไว้ทันที หัวหน้าครอบครัวจะเข้ามาตรวจสอบ"}
      </div>
      <Field label="เหตุผล" htmlFor="rsReason">
        <textarea
          id="rsReason"
          rows={3}
          maxLength={500}
          placeholder={
            isDelete ? "เช่น บันทึกผิดรายการ" : "เช่น จำนวนเงินไม่ถูกต้อง"
          }
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      <button
        className={`btn ${isDelete ? "btn-danger" : "btn-primary"} btn-block`}
        id="rsSave"
        type="button"
        disabled={saving}
        onClick={() => void handleSave()}
      >
        {saving ? "กำลังส่ง..." : isDelete ? "ยืนยันขอลบ" : "ส่งข้อโต้แย้ง"}
      </button>
    </Sheet>
  );
}

function DebtDetailView({ id }: { id: string }): JSX.Element {
  const { boot, status, error } = useBootstrap();
  const toast = useToast();
  const [detail, setDetail] = useState<DebtDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<null | "settle" | "charge" | "delete" | "dispute">(null);
  const [busyKey, setBusyKey] = useState<DebtActionKey | null>(null);
  const loadedRef = useRef(false);

  const bootReady = boot !== null;

  useEffect(() => {
    if (!bootReady) return;
    let cancelled = false;
    void call("debt.detail", { id })
      .then((data) => {
        if (cancelled) return;
        loadedRef.current = true;
        setDetail(data);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = errorMessage(err);
        if (message === "LOGIN_REQUIRED") return;
        setLoadError(message);
      });
    return () => {
      cancelled = true;
    };
  }, [bootReady, id]);

  const reload = useCallback(async (): Promise<void> => {
    try {
      const data = await call("debt.detail", { id });
      setDetail(data);
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  }, [id, toast]);

  const refreshVisible = useCallback(async (): Promise<void> => {
    if (!loadedRef.current) return;
    try {
      const data = await call("debt.detail", { id });
      setDetail(data);
    } catch {
      // keep current view
    }
  }, [id]);

  if (!boot) {
    if (status === "error") {
      return (
        <AppShell title="รายละเอียดหนี้" back active="debts">
          <EmptyState
            icon="⚠️"
            title="เปิดรายการไม่สำเร็จ"
            sub={error ?? "โหลดข้อมูลไม่สำเร็จ"}
            action={<BackToDebtsLink />}
          />
        </AppShell>
      );
    }
    return <DebtSkeleton />;
  }

  if (loadError) {
    return (
      <AppShell title="รายละเอียดหนี้" back active="debts">
        <EmptyState
          icon="⚠️"
          title="เปิดรายการไม่สำเร็จ"
          sub={loadError}
          action={<BackToDebtsLink />}
        />
      </AppShell>
    );
  }

  if (!detail) {
    return <DebtSkeleton />;
  }

  const ctx = debtContext(boot, detail);
  const actions = debtActions(ctx);

  async function runAction(key: DebtActionKey): Promise<void> {
    if (key === "settle") {
      setSheet("settle");
      return;
    }
    if (key === "charge") {
      setSheet("charge");
      return;
    }
    if (key === "delete") {
      setSheet("delete");
      return;
    }
    if (key === "dispute") {
      setSheet("dispute");
      return;
    }
    if (busyKey) return;

    const { pendingSettle, pendingDelete, pendingDispute } = ctx;

    if (key === "settle-approve") {
      if (!pendingSettle) return;
      if (!window.confirm(`ยืนยันว่าได้รับเงิน ${money(pendingSettle.amount)} แล้วใช่ไหม?`)) {
        return;
      }
      setBusyKey(key);
      try {
        await call("settle.respond", { entryId: pendingSettle.id, approve: true });
        toast("ยืนยันการชำระแล้ว ✅");
        await reload();
      } catch (err) {
        toast(errorMessage(err), "error");
      } finally {
        setBusyKey(null);
      }
      return;
    }

    if (key === "settle-reject") {
      if (!pendingSettle) return;
      const reason = window.prompt("เหตุผลที่ยังไม่ได้รับเงิน", "ยังไม่ได้รับเงิน");
      if (reason === null) return;
      setBusyKey(key);
      try {
        await call("settle.respond", {
          entryId: pendingSettle.id,
          approve: false,
          reason: reason.trim() || "ไม่ได้รับเงิน",
        });
        toast("แจ้งผลแล้ว");
        await reload();
      } catch (err) {
        toast(errorMessage(err), "error");
      } finally {
        setBusyKey(null);
      }
      return;
    }

    if (key === "settle-cancel") {
      if (!pendingSettle) return;
      if (!window.confirm("ยกเลิกคำขอชำระนี้ใช่ไหม?")) return;
      setBusyKey(key);
      try {
        await call("settle.cancel", { entryId: pendingSettle.id });
        toast("ยกเลิกคำขอแล้ว");
        await reload();
      } catch (err) {
        toast(errorMessage(err), "error");
      } finally {
        setBusyKey(null);
      }
      return;
    }

    if (key === "delete-approve") {
      if (!pendingDelete) return;
      if (!window.confirm("อนุมัติลบรายการนี้ใช่ไหม? รายการจะถูกซ่อนจากยอดรวม")) {
        return;
      }
      setBusyKey(key);
      try {
        await call("debt.respondDelete", {
          requestId: pendingDelete.id,
          approve: true,
        });
        toast("อนุมัติลบแล้ว");
        await reload();
      } catch (err) {
        toast(errorMessage(err), "error");
      } finally {
        setBusyKey(null);
      }
      return;
    }

    if (key === "delete-reject") {
      if (!pendingDelete) return;
      const reason = window.prompt("เหตุผลที่ไม่อนุมัติการลบ", "รายการนี้ถูกต้อง");
      if (reason === null) return;
      setBusyKey(key);
      try {
        await call("debt.respondDelete", {
          requestId: pendingDelete.id,
          approve: false,
          reason: reason.trim() || "ไม่อนุมัติ",
        });
        toast("ไม่อนุมัติการลบแล้ว");
        await reload();
      } catch (err) {
        toast(errorMessage(err), "error");
      } finally {
        setBusyKey(null);
      }
      return;
    }

    if (key === "resolve-keep" || key === "resolve-cancel") {
      if (!pendingDispute) return;
      const cancel = key === "resolve-cancel";
      const message = cancel
        ? "ยืนยันยกเลิกหนี้รายการนี้? รายการจะถูกยกเลิกและไม่นับในยอดรวม"
        : "ยืนยันคงรายการหนี้ไว้? รายการจะกลับมาใช้งานตามปกติ";
      if (!window.confirm(message)) return;
      setBusyKey(key);
      const decision: "keep" | "cancel" = cancel ? "cancel" : "keep";
      try {
        await call("debt.resolveDispute", {
          requestId: pendingDispute.id,
          decision,
        });
        toast(cancel ? "ยกเลิกรายการแล้ว" : "คงรายการไว้แล้ว");
        await reload();
      } catch (err) {
        toast(errorMessage(err), "error");
      } finally {
        setBusyKey(null);
      }
    }
  }

  return (
    <>
      <AppShell title="รายละเอียดหนี้" back active="debts">
        <Hero ctx={ctx} />
        <PendingBoxes ctx={ctx} />
        <div className="card" style={{ padding: 14 }}>
          {actions.notice ? (
            <div className={actionNoticeClass(ctx)}>{actions.notice}</div>
          ) : null}
          {actions.buttons.length ? (
            renderActionButtons(actions.buttons, ctx, busyKey, runAction)
          ) : actions.notice ? null : (
            <div className="muted small center">ไม่มีปุ่มดำเนินการในสถานะนี้</div>
          )}
        </div>
        <InfoCard ctx={ctx} />
        <TimelineCard ctx={ctx} />
        {ctx.isParty ? (
          <div className="center tiny muted" style={{ marginBottom: 16 }}>
            รายการนี้มีผลกับทั้งสองฝ่ายทันทีเมื่อสร้าง
          </div>
        ) : null}
      </AppShell>

      <DebtVisibilityRefresh onRefresh={refreshVisible} />

      {sheet === "settle" ? (
        <SettleSheet
          ctx={ctx}
          debtId={id}
          onClose={() => setSheet(null)}
          reload={reload}
        />
      ) : null}
      {sheet === "charge" ? (
        <ChargeSheet
          ctx={ctx}
          debtId={id}
          onClose={() => setSheet(null)}
          reload={reload}
        />
      ) : null}
      {sheet === "delete" ? (
        <ReasonSheet
          debtId={id}
          kind="delete"
          onClose={() => setSheet(null)}
          reload={reload}
        />
      ) : null}
      {sheet === "dispute" ? (
        <ReasonSheet
          debtId={id}
          kind="dispute"
          onClose={() => setSheet(null)}
          reload={reload}
        />
      ) : null}
    </>
  );
}

export function DebtPage(): JSX.Element {
  const [debtId] = useState(() => new URLSearchParams(window.location.search).get("id"));

  if (!debtId) {
    return (
      <AppShell title="รายละเอียดหนี้" back active="debts">
        <EmptyState
          icon="⚠️"
          title="ไม่พบรายการ"
          sub="ลิงก์อาจไม่ถูกต้อง"
          action={<BackToDebtsLink />}
        />
      </AppShell>
    );
  }

  return <DebtDetailView id={debtId} />;
}
