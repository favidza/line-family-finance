import { useCallback, useEffect, useRef, useState } from "react";
import type { JSX } from "react";
import { AppShell } from "../app/AppShell";
import { Sheet } from "../app/Sheet";
import { useToast } from "../app/ToastProvider";
import { Avatar } from "../components/Avatar";
import { Chip } from "../components/Chip";
import { EmptyState } from "../components/EmptyState";
import { FatalPage } from "../components/FatalPage";
import { Skeleton, SkeletonList } from "../components/Skeleton";
import { DoughnutChart } from "../components/charts/DoughnutChart";
import { MonthlyBarChart } from "../components/charts/MonthlyBarChart";
import { useBootstrap } from "../hooks/useBootstrap";
import { useVisibilityRefresh } from "../hooks/useVisibilityRefresh";
import { call } from "../lib/api";
import { dateThai, dateTimeShort, money, signedMoney } from "../lib/format";
import type { Bootstrap, Notification, Summary, Transaction } from "../lib/types";

export const NOTI_TEXT: Record<string, string> = {
  debt_created: "มีรายการหนี้ใหม่",
  charge_added: "มียอดหนี้เพิ่ม",
  settle_request: "มีคำขอชำระเงินรอยืนยัน",
  settle_approved: "คำขอชำระได้รับการยืนยัน",
  settle_rejected: "คำขอชำระถูกปฏิเสธ",
  settle_cancelled: "คำขอชำระถูกยกเลิก",
  delete_request: "มีคำขอลบรายการ",
  delete_approved: "รายการถูกลบ",
  delete_rejected: "การขอลบถูกปฏิเสธ",
  dispute_notice: "มีข้อโต้แย้ง",
  dispute_resolved: "ข้อโต้แย้งถูกตัดสินแล้ว",
  due_reminder: "ใกล้ถึงกำหนดชำระ",
  daily_nudge: "เตือนบันทึกรายรับ–รายจ่าย",
};

export function notiText(kind: string): string {
  return NOTI_TEXT[kind] || kind;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return "โหลดข้อมูลไม่สำเร็จ";
}

function hasRecentTransactions(boot: Bootstrap): boolean {
  return Object.prototype.hasOwnProperty.call(boot, "recent_transactions");
}

function DashboardSkeleton(): JSX.Element {
  return (
    <main className="page">
      <Skeleton height={190} radius={26} marginTop={12} />
      <Skeleton height={90} marginTop={14} />
      <Skeleton height={220} marginTop={14} />
    </main>
  );
}

function NotificationPreviewRow({
  notification,
  showUnread,
}: {
  notification: Notification;
  showUnread: boolean;
}): JSX.Element {
  return (
    <div className="member-row" style={{ cursor: "pointer" }} data-noti="1">
      <div className="item-icon" style={{ width: 34, height: 34, fontSize: 15 }}>🔔</div>
      <div className="grow">
        <div className="name" style={{ fontSize: 13 }}>{notiText(notification.kind)}</div>
        <div className="sub">{dateTimeShort(notification.created_at)}</div>
      </div>
      {showUnread ? <Chip tone="primary">ใหม่</Chip> : null}
    </div>
  );
}

function NotificationSheetRow({
  notification,
  showUnread,
}: {
  notification: Notification;
  showUnread: boolean;
}): JSX.Element {
  return (
    <div className="item" style={{ cursor: "default" }}>
      <div className="item-icon" style={{ width: 36, height: 36, fontSize: 16 }}>🔔</div>
      <div className="item-main">
        <div className="item-title" style={{ whiteSpace: "normal" }}>
          {notiText(notification.kind)}
        </div>
        <div className="item-sub">{dateTimeShort(notification.created_at)}</div>
      </div>
      {showUnread ? <Chip tone="primary">ใหม่</Chip> : null}
    </div>
  );
}

export function DashboardPage(): JSX.Element {
  const { boot, status, error, refresh, update } = useBootstrap();
  const toast = useToast();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [notiRead, setNotiRead] = useState(false);
  const [recent, setRecent] = useState<Transaction[] | null>(null);

  const bootRef = useRef<Bootstrap | null>(boot);
  const lastErrorRef = useRef<string | null>(null);

  const memberId = boot?.member.id ?? null;
  const bootHasRecent = boot !== null && hasRecentTransactions(boot);
  const bootRecent = bootHasRecent ? boot.recent_transactions ?? [] : undefined;

  useEffect(() => {
    bootRef.current = boot;
  }, [boot]);

  useEffect(() => {
    if (!error) {
      lastErrorRef.current = null;
      return;
    }
    if (!boot) return;
    if (lastErrorRef.current === error) return;
    lastErrorRef.current = error;
    toast(error, "error");
  }, [boot, error, toast]);

  useEffect(() => {
    if (bootHasRecent || !memberId) return undefined;
    let cancelled = false;
    void call("tx.list", { limit: 5 })
      .then((result) => {
        if (cancelled) return;
        setRecent(result.transactions ?? []);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setRecent([]);
        toast(errorMessage(err), "error");
      });
    return () => {
      cancelled = true;
    };
  }, [bootHasRecent, bootRecent, memberId, toast]);

  const refreshWithToast = useCallback(async (): Promise<void> => {
    try {
      await refresh();
    } catch (err) {
      if (bootRef.current) toast(errorMessage(err), "error");
    }
  }, [refresh, toast]);

  useVisibilityRefresh(refreshWithToast, 30_000);

  const openNotifications = useCallback(() => {
    setSheetOpen(true);
    void call("notif.read")
      .then(() => {
        setNotiRead(true);
        update((prev) => ({ ...prev, unread: 0 }));
      })
      .catch(() => {});
  }, [update]);

  if (!boot) {
    if (status === "error") {
      return <FatalPage message={error ?? "โหลดข้อมูลไม่สำเร็จ"} />;
    }
    return <DashboardSkeleton />;
  }

  const s: Partial<Summary> = boot.summary ?? {};
  const me = boot.member;
  const receivable = Number(s.receivable ?? 0);
  const payable = Number(s.payable ?? 0);
  const net = Number(s.net ?? 0);
  const month = s.month ?? { start: "", income: 0, expense: 0, balance: 0 };
  const monthIncome = Number(month.income ?? 0);
  const monthExpense = Number(month.expense ?? 0);
  const pending = Number(s.pending_confirmations ?? 0);
  const expenseByCategory = s.expense_by_category ?? [];
  const monthly = s.monthly ?? [];
  const topDebtors = s.top_debtors ?? [];
  const notifications = boot.notifications ?? [];
  const previewNotifications = notifications.slice(0, 3);
  const recentTransactions: Transaction[] | null = bootHasRecent ? bootRecent ?? [] : recent;

  return (
    <>
      <AppShell
        title="สมุดบัญชีครอบครัว"
        active="home"
        action={
          <button className="topbar-action" id="btnTopNoti" onClick={openNotifications}>
            🔔
          </button>
        }
      >
        <div className="row-between" style={{ margin: "6px 0 14px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Avatar name={me.display_name} picture={me.picture_url} size={42} />
            <div>
              <div className="muted tiny">สวัสดี</div>
              <div style={{ fontSize: 18, fontWeight: 700 }}>{me.display_name} 👋</div>
            </div>
          </div>
        </div>

        {pending > 0 ? (
          <a
            href="debts.html?tab=pending"
            className="notice info"
            style={{ display: "block", marginBottom: 14 }}
          >
            {"🔔 มี "}
            <b>{pending}</b>
            {" คำขอชำระที่รอคุณยืนยัน — แตะเพื่อตรวจสอบ"}
          </a>
        ) : null}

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

        <div className="stat-grid">
          <div className="stat">
            <div className="k">รายรับเดือนนี้</div>
            <div className="v" style={{ color: "var(--income)" }}>{money(monthIncome)}</div>
          </div>
          <div className="stat">
            <div className="k">รายจ่ายเดือนนี้</div>
            <div className="v" style={{ color: "var(--expense)" }}>{money(monthExpense)}</div>
          </div>
        </div>

        <div className="stat-grid">
          <a className="stat" href="tx.html" style={{ color: "inherit" }}>
            <div className="k">💸 เร็ว ๆ</div>
            <div className="v" style={{ fontSize: 15 }}>บันทึกรายจ่าย</div>
          </a>
          <a className="stat" href="tx.html?type=income" style={{ color: "inherit" }}>
            <div className="k">💰 เร็ว ๆ</div>
            <div className="v" style={{ fontSize: 15 }}>บันทึกรายรับ</div>
          </a>
        </div>

        <div className="section">
          <div className="section-head">
            <div className="section-title">รายจ่ายตามหมวด</div>
            <a className="section-link" href="tx.html?view=list">ดูรายการ</a>
          </div>
          <div className="card" style={{ padding: 12 }}>
            {expenseByCategory.length ? (
              <div className="chart-wrap sm">
                <DoughnutChart rows={expenseByCategory} />
              </div>
            ) : (
              <EmptyState
                icon="🧾"
                title="ยังไม่มีรายจ่ายเดือนนี้"
                sub="เริ่มบันทึกรายการแรกได้เลย"
              />
            )}
          </div>
        </div>

        <div className="section">
          <div className="section-head">
            <div className="section-title">รายรับ–รายจ่าย 6 เดือน</div>
          </div>
          <div className="card" style={{ padding: 12 }}>
            <div className="chart-wrap">
              <MonthlyBarChart rows={monthly} />
            </div>
          </div>
        </div>

        {topDebtors.length ? (
          <div className="section">
            <div className="section-head">
              <div className="section-title">เขาติดเรา</div>
              <a className="section-link" href="debts.html">ดูทั้งหมด</a>
            </div>
            <div className="list">
              {topDebtors.map((d) => (
                <a key={d.debt_id} className="item" href={`debt.html?id=${d.debt_id}`}>
                  <div className="item-icon receivable">🤝</div>
                  <div className="item-main">
                    <div className="item-title">{d.name}</div>
                    <div className="item-sub">
                      {d.due_date ? "ครบกำหนด " + dateThai(d.due_date) : "ไม่กำหนดวัน"}
                    </div>
                  </div>
                  <div className="item-right">
                    <div className="amount receivable">{money(d.amount)}</div>
                  </div>
                  <div className="chev">›</div>
                </a>
              ))}
            </div>
          </div>
        ) : null}

        <div className="section">
          <div className="section-head">
            <div className="section-title">รายการล่าสุด</div>
            <a className="section-link" href="tx.html?view=list">ดูทั้งหมด</a>
          </div>
          <div className="list" id="recentList">
            {recentTransactions === null ? (
              <SkeletonList count={2} />
            ) : recentTransactions.length === 0 ? (
              <EmptyState
                icon="📋"
                title="ยังไม่มีรายการ"
                action={
                  <a className="btn btn-primary mt" href="tx.html">บันทึกรายการแรก</a>
                }
              />
            ) : (
              recentTransactions.map((t) => {
                const income = t.type === "income";
                return (
                  <a key={t.id} className="item" href={`tx.html?id=${t.id}`}>
                    <div className={`item-icon ${income ? "income" : "expense"}`}>
                      {income ? "💰" : "💸"}
                    </div>
                    <div className="item-main">
                      <div className="item-title">
                        {t.note || t.category_name || (income ? "รายรับ" : "รายจ่าย")}
                      </div>
                      <div className="item-sub">
                        {dateThai(t.tx_date)} · {t.category_name || "ไม่ระบุ"}
                      </div>
                    </div>
                    <div className="item-right">
                      <div className={`amount ${income ? "income" : "expense"}`}>
                        {income ? "+" : "−"}{money(t.amount)}
                      </div>
                    </div>
                  </a>
                );
              })
            )}
          </div>
        </div>

        <div className="section-head" style={{ marginTop: 18 }}>
          <div className="section-title">การแจ้งเตือน</div>
          <button className="section-link" id="btnNoti" onClick={openNotifications}>
            {notiRead ? "อ่านทั้งหมดแล้ว" : "อ่านทั้งหมด"}
          </button>
        </div>
        <div className="card" style={{ padding: "8px 14px" }} id="notiPreview">
          {previewNotifications.length ? (
            previewNotifications.map((n) => (
              <NotificationPreviewRow
                key={n.id}
                notification={n}
                showUnread={!notiRead && !n.read_at}
              />
            ))
          ) : (
            <div className="muted small" style={{ padding: "8px 0" }}>
              ยังไม่มีการแจ้งเตือน
            </div>
          )}
        </div>
      </AppShell>

      {sheetOpen ? (
        <Sheet title="การแจ้งเตือน" onClose={() => setSheetOpen(false)}>
          {notifications.length ? (
            <div className="list">
              {notifications.map((n) => (
                <NotificationSheetRow
                  key={n.id}
                  notification={n}
                  showUnread={!notiRead && !n.read_at}
                />
              ))}
            </div>
          ) : (
            <EmptyState icon="🔔" title="ยังไม่มีการแจ้งเตือน" />
          )}
        </Sheet>
      ) : null}
    </>
  );
}
