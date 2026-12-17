import { useCallback, useEffect, useRef, useState } from "react";
import type { JSX } from "react";
import { AppShell } from "../app/AppShell";
import { useToast } from "../app/ToastProvider";
import { Avatar } from "../components/Avatar";
import { Chip } from "../components/Chip";
import { EmptyState } from "../components/EmptyState";
import { FatalPage } from "../components/FatalPage";
import { Notice } from "../components/Notice";
import { Skeleton } from "../components/Skeleton";
import { useBootstrap } from "../hooks/useBootstrap";
import { call } from "../lib/api";
import { copyText } from "../lib/clipboard";
import { download, toCsv } from "../lib/csv";
import { dateTimeThai, money, todayISO } from "../lib/format";
import type {
  AdminExportData,
  ApiActions,
  Member,
  MemberStatus,
} from "../lib/types";
import {
  activeMemberCount,
  buildBackupPayload,
  exportColumns,
  exportFilename,
} from "./adminLogic";
import type { ExportKind } from "./adminLogic";

type Dispute = ApiActions["admin.disputes"]["result"]["disputes"][number];
type BusyExport = ExportKind | "backup";

const EXPORT_BUTTONS: ReadonlyArray<readonly [ExportKind, string]> = [
  ["debts", "หนี้สิน.csv"],
  ["entries", "รายการเดินบัญชี.csv"],
  ["transactions", "รายรับรายจ่าย.csv"],
  ["members", "สมาชิก.csv"],
];

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return "ทำรายการไม่สำเร็จ";
}

function AdminSkeleton(): JSX.Element {
  return (
    <main className="page">
      <Skeleton height={200} marginTop={12} />
      <Skeleton height={200} marginTop={14} />
    </main>
  );
}

export function AdminPage(): JSX.Element {
  const { boot, status, error } = useBootstrap();
  const toast = useToast();
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [disputesLoaded, setDisputesLoaded] = useState(false);
  const [busyDispute, setBusyDispute] = useState<string | null>(null);
  const [busyMember, setBusyMember] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState<BusyExport | null>(null);
  const [statusOverrides, setStatusOverrides] = useState<Record<string, MemberStatus>>({});
  const exportRef = useRef<AdminExportData | null>(null);

  const loadDisputes = useCallback(async (): Promise<void> => {
    setDisputesLoaded(false);
    try {
      const data = await call("admin.disputes");
      setDisputes(data.disputes ?? []);
    } catch (err) {
      toast(errorMessage(err), "error");
      setDisputes([]);
    } finally {
      setDisputesLoaded(true);
    }
  }, [toast]);

  const memberId = boot?.member.id ?? null;
  const isAdmin = boot?.member.role === "admin";

  useEffect(() => {
    if (!memberId || !isAdmin) return;
    void loadDisputes();
  }, [memberId, isAdmin, loadDisputes]);

  if (!boot) {
    if (status === "error") {
      return <FatalPage message={error ?? "โหลดข้อมูลไม่สำเร็จ"} />;
    }
    return <AdminSkeleton />;
  }

  const loadedBoot = boot;
  const me = loadedBoot.member;
  const family = loadedBoot.family ?? {};
  const inviteCode = family.invite_code ?? "";
  const members: Member[] = (loadedBoot.members ?? []).map((member) => {
    const override = statusOverrides[member.id];
    return override ? { ...member, status: override } : member;
  });

  function memberName(id: string | null | undefined): string {
    return members.find((member) => member.id === id)?.display_name ?? String(id ?? "");
  }

  async function handleCopy(): Promise<void> {
    try {
      await copyText(inviteCode);
      toast("คัดลอกรหัสเชิญแล้ว ✅");
    } catch {
      toast("คัดลอกไม่สำเร็จ", "error");
    }
  }

  async function handleToggle(member: Member): Promise<void> {
    const next: MemberStatus = member.status === "suspended" ? "active" : "suspended";
    const message =
      next === "suspended"
        ? `ระงับบัญชีของ ${member.display_name}? สมาชิกคนนี้จะใช้งานไม่ได้จนกว่าจะเปิดอีกครั้ง`
        : `เปิดใช้งานบัญชีของ ${member.display_name} อีกครั้ง?`;
    if (!window.confirm(message)) return;

    setBusyMember(member.id);
    try {
      await call("admin.suspend", { memberId: member.id, status: next });
      setStatusOverrides((current) => ({ ...current, [member.id]: next }));
      toast(next === "suspended" ? "ระงับบัญชีแล้ว" : "เปิดใช้งานแล้ว");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusyMember(null);
    }
  }

  async function handleResolve(dispute: Dispute, decision: "keep" | "cancel"): Promise<void> {
    const cancel = decision === "cancel";
    const message = cancel
      ? "ยืนยันยกเลิกหนี้รายการนี้? รายการจะถูกยกเลิกและไม่นับในยอดรวม"
      : "ยืนยันคงรายการหนี้ไว้? รายการจะกลับมาใช้งานตามปกติ";
    if (!window.confirm(message)) return;

    setBusyDispute(`${dispute.id}:${decision}`);
    try {
      await call("debt.resolveDispute", { requestId: dispute.id, decision });
      toast(cancel ? "ยกเลิกหนี้แล้ว" : "คงรายการไว้แล้ว");
      setDisputes((current) => current.filter((item) => item.id !== dispute.id));
      setDisputesLoaded(true);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusyDispute(null);
    }
  }

  async function ensureExportData(): Promise<AdminExportData> {
    if (exportRef.current) return exportRef.current;
    const data = await call("admin.export");
    exportRef.current = data;
    return data;
  }

  async function handleExport(kind: ExportKind): Promise<void> {
    setExportBusy(kind);
    try {
      const data = await ensureExportData();
      const memberNames = new Map<string, string>(
        (data.members ?? []).map((member) => [member.id, member.display_name] as const)
      );
      const categoryNames = new Map<string, string>(
        (loadedBoot.categories ?? []).map((category) => [category.id, category.name] as const)
      );
      const columns = exportColumns(kind, { memberNames, categoryNames });
      const rows = (data[kind] as Record<string, unknown>[] | undefined) ?? [];
      download(exportFilename(kind, todayISO()), toCsv(columns, rows));
      toast("สร้างไฟล์แล้ว ✅");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setExportBusy(null);
    }
  }

  async function handleBackup(): Promise<void> {
    setExportBusy("backup");
    try {
      const data = await ensureExportData();
      const payload = buildBackupPayload(loadedBoot, data);
      download(
        `สำรองข้อมูล-${todayISO()}.json`,
        JSON.stringify(payload, null, 2),
        "application/json;charset=utf-8"
      );
      toast("สำรองข้อมูลแล้ว ✅");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setExportBusy(null);
    }
  }

  if (!isAdmin) {
    return (
      <AppShell title="จัดการครอบครัว" back active="settings">
        <div className="card" style={{ marginTop: 20 }}>
          <EmptyState
            icon="🔒"
            title="เฉพาะหัวหน้าครอบครัว"
            sub="คุณไม่มีสิทธิ์เข้าหน้านี้"
            action={
              <a className="btn btn-primary mt" href="settings.html">
                กลับไปตั้งค่า
              </a>
            }
          />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell title="จัดการครอบครัว" back active="settings">
      <div className="card" style={{ marginTop: 8 }}>
        <div className="row-between">
          <div>
            <div className="tiny muted">ครอบครัว</div>
            <div style={{ fontSize: 19, fontWeight: 700 }}>{family.name || "ครอบครัว"}</div>
          </div>
          {inviteCode ? (
            <button
              className="btn btn-ghost btn-sm"
              id="btnCopyCode"
              type="button"
              onClick={() => void handleCopy()}
            >
              คัดลอกรหัสเชิญ
            </button>
          ) : null}
        </div>
        {inviteCode ? (
          <div className="mt">
            <Notice tone="info">
              รหัสเชิญ: <b style={{ letterSpacing: "0.08em" }}>{inviteCode}</b>
            </Notice>
          </div>
        ) : null}
      </div>

      <div className="stat-grid">
        <div className="stat">
          <div className="k">สมาชิกที่ใช้งาน</div>
          <div className="v">
            {activeMemberCount(members)} <span className="small muted">/ 12</span>
          </div>
        </div>
        <div className="stat">
          <div className="k">ข้อโต้แย้งค้าง</div>
          <div
            className="v"
            style={{ color: disputes.length ? "var(--expense)" : "var(--income)" }}
          >
            {disputes.length}
          </div>
        </div>
        <div className="stat">
          <div className="k">หนี้ที่เปิดอยู่</div>
          <div className="v">{Number(loadedBoot.summary?.open_debts ?? 0)}</div>
        </div>
        <div className="stat">
          <div className="k">รอยืนยันการชำระ</div>
          <div className="v">{Number(loadedBoot.summary?.pending_confirmations ?? 0)}</div>
        </div>
      </div>

      <div className="card">
        <div className="row-between mb">
          <h3 className="card-title" style={{ margin: 0 }}>
            สมาชิกในครอบครัว
          </h3>
          <Chip>{members.length} คน</Chip>
        </div>
        {members.map((member) => {
          const isMe = member.id === me.id;
          const suspended = member.status === "suspended";
          return (
            <div className="member-row" key={member.id}>
              <Avatar name={member.display_name} picture={member.picture_url} size={40} />
              <div className="grow">
                <div className="name">
                  {member.display_name}
                  {isMe ? " (คุณ)" : ""}
                </div>
                <div className="sub">
                  {member.role === "admin" ? "หัวหน้าครอบครัว" : "สมาชิก"} ·{" "}
                  {suspended ? "ถูกระงับ" : "ใช้งาน"}
                </div>
              </div>
              {isMe ? (
                <Chip tone="primary">บัญชีของคุณ</Chip>
              ) : (
                <button
                  className={`btn btn-sm ${suspended ? "btn-ghost" : "btn-danger"}`}
                  type="button"
                  data-member={member.id}
                  data-next={suspended ? "active" : "suspended"}
                  disabled={busyMember === member.id}
                  onClick={() => void handleToggle(member)}
                >
                  {busyMember === member.id ? "..." : suspended ? "เปิดใช้งาน" : "ระงับ"}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="section-head" style={{ marginTop: 20 }}>
        <div className="section-title">ข้อโต้แย้ง</div>
        <button
          className="section-link"
          id="btnReloadDisputes"
          type="button"
          onClick={() => void loadDisputes()}
        >
          รีเฟรช
        </button>
      </div>

      {!disputesLoaded ? (
        <div className="card">
          <Skeleton height={90} />
        </div>
      ) : disputes.length === 0 ? (
        <div className="card">
          <EmptyState icon="✅" title="ไม่มีข้อโต้แย้งค้าง" sub="ทุกอย่างเรียบร้อยดี" />
        </div>
      ) : (
        disputes.map((dispute) => {
          const debt = dispute.debt;
          return (
            <div
              className="card"
              key={dispute.id}
              style={{ borderLeft: "4px solid var(--expense)" }}
            >
              <div className="row-between mb">
                <div className="bold">{debt.title || "ไม่ระบุ"}</div>
                <Chip tone="expense">โต้แย้ง</Chip>
              </div>
              <div className="kv">
                <span className="k">ยอดคงเหลือ</span>
                <span className="v" style={{ color: "var(--expense)" }}>
                  {money(debt.balance)}
                </span>
              </div>
              <div className="kv">
                <span className="k">เจ้าหนี้</span>
                <span className="v">{memberName(debt.creditor_id)}</span>
              </div>
              <div className="kv">
                <span className="k">ลูกหนี้</span>
                <span className="v">{memberName(debt.debtor_id)}</span>
              </div>
              <div className="kv">
                <span className="k">ผู้โต้แย้ง</span>
                <span className="v">
                  {dispute.requested_by_name || memberName(dispute.requested_by)}
                </span>
              </div>
              <div className="kv">
                <span className="k">เมื่อ</span>
                <span className="v">{dateTimeThai(dispute.created_at)}</span>
              </div>
              {dispute.reason ? (
                <div className="mt">
                  <Notice tone="danger">เหตุผล: {dispute.reason}</Notice>
                </div>
              ) : null}
              <div className="btn-row mt">
                <button
                  className="btn btn-ghost"
                  type="button"
                  data-dispute={dispute.id}
                  data-decision="keep"
                  disabled={busyDispute !== null}
                  onClick={() => void handleResolve(dispute, "keep")}
                >
                  {busyDispute === `${dispute.id}:keep` ? "..." : "คงรายการไว้"}
                </button>
                <button
                  className="btn btn-danger"
                  type="button"
                  data-dispute={dispute.id}
                  data-decision="cancel"
                  disabled={busyDispute !== null}
                  onClick={() => void handleResolve(dispute, "cancel")}
                >
                  {busyDispute === `${dispute.id}:cancel` ? "..." : "ยกเลิกหนี้"}
                </button>
              </div>
              <a className="btn btn-ghost btn-block mt" href={`debt.html?id=${dispute.debt_id}`}>
                เปิดรายละเอียด
              </a>
            </div>
          );
        })
      )}

      <div className="card">
        <h3 className="card-title">ส่งออกข้อมูล</h3>
        <p className="small muted" style={{ marginTop: -4 }}>
          ดาวน์โหลดข้อมูลครอบครัวเป็น CSV (เปิดได้ใน Excel) หรือ JSON สำหรับสำรอง
        </p>
        <div className="btn-row">
          {EXPORT_BUTTONS.map(([kind, label]) => (
            <button
              className="btn btn-ghost"
              key={kind}
              type="button"
              data-export={kind}
              disabled={exportBusy !== null}
              onClick={() => void handleExport(kind)}
            >
              {exportBusy === kind ? "กำลังดึง..." : label}
            </button>
          ))}
        </div>
        <button
          className="btn btn-primary btn-block mt"
          id="btnBackupJson"
          type="button"
          disabled={exportBusy !== null}
          onClick={() => void handleBackup()}
        >
          {exportBusy === "backup" ? "กำลังสำรอง..." : "สำรองข้อมูลทั้งหมด (JSON)"}
        </button>
        <div className="tiny muted center mt" id="exportHint">
          ดึงข้อมูลล่าสุดจาก Supabase ก่อนสร้างไฟล์
        </div>
      </div>
    </AppShell>
  );
}
