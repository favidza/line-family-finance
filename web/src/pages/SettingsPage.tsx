import { useState } from "react";
import type { JSX } from "react";
import { AppShell } from "../app/AppShell";
import { Sheet } from "../app/Sheet";
import { useToast } from "../app/ToastProvider";
import { Avatar } from "../components/Avatar";
import { Chip } from "../components/Chip";
import { FatalPage } from "../components/FatalPage";
import { Skeleton } from "../components/Skeleton";
import { useBootstrap } from "../hooks/useBootstrap";
import { copyText } from "../lib/clipboard";
import { dateThai } from "../lib/format";
import { logoutLiff } from "../lib/liff";
import type { Family, Member } from "../lib/types";

const HELP_ROWS: ReadonlyArray<readonly [cmd: string, desc: string]> = [
  ["50 กาแฟ", "บันทึกรายจ่าย 50 บาท"],
  ["+5000 เงินเดือน", "บันทึกรายรับ 5,000 บาท"],
  ["ให้ยืม 500 นัท", "นัทติดเรา 500 บาท"],
  ["ยืม 1000 นัท", "เราติดนัท 1,000 บาท"],
  ["นัทคืน 500", "นัทแจ้งคืนเงินเรา"],
  ["คืนนัท 500", "เราแจ้งคืนเงินนัท"],
  ["สรุป", "สรุปยอดรวม"],
  ["หนี้", "รายการหนี้ที่ยังเปิดอยู่"],
  ["รายการ", "รายการล่าสุดของคุณ"],
  ["ช่วย", "แสดงวิธีใช้ทั้งหมด"],
];

function SettingsSkeleton(): JSX.Element {
  return (
    <main className="page">
      <Skeleton height={120} marginTop={12} />
      <Skeleton height={200} marginTop={14} />
    </main>
  );
}

function HelpSheet({ onClose }: { onClose: () => void }): JSX.Element {
  return (
    <Sheet title="วิธีใช้ผ่านแชท" onClose={onClose}>
      <div className="notice info mb">
        พิมพ์ข้อความเหล่านี้ในแชทกับ LINE Official Account ได้เลย
        ระบบจะแสดงการ์ดยืนยันก่อนบันทึกทุกครั้ง
      </div>
      <div
        className="card"
        style={{ padding: "4px 14px", boxShadow: "none", border: "1px solid var(--line)" }}
      >
        {HELP_ROWS.map(([cmd, desc]) => (
          <div
            key={cmd}
            className="kv"
            style={{ padding: "10px 0", borderBottom: "1px solid var(--line)" }}
          >
            <span
              className="k"
              style={{ fontFamily: "monospace", color: "var(--primary)", fontWeight: 700 }}
            >
              {cmd}
            </span>
            <span className="v">{desc}</span>
          </div>
        ))}
      </div>
      <div className="small muted mt">
        หลังพิมพ์คำสั่ง ระบบจะสร้างการ์ด “ตรวจสอบก่อนบันทึก” ให้กดยืนยัน
        และสามารถกด “จำคำนี้” เพื่อใช้คำสั่งเดิมครั้งต่อไปได้
      </div>
    </Sheet>
  );
}

function MemberRow({ member, isSelf }: { member: Member; isSelf: boolean }): JSX.Element {
  const suspended = member.status === "suspended";
  return (
    <div className="member-row">
      <Avatar name={member.display_name} picture={member.picture_url} size={38} />
      <div className="grow">
        <div className="name">
          {member.display_name}
          {isSelf ? " (คุณ)" : ""}
        </div>
        <div className="sub">
          {member.role === "admin" ? "หัวหน้าครอบครัว" : "สมาชิก"}
          {suspended ? " · ถูกระงับ" : ""}
        </div>
      </div>
      {suspended ? <Chip tone="expense">ระงับ</Chip> : <Chip tone="income">ใช้งาน</Chip>}
    </div>
  );
}

export function SettingsPage(): JSX.Element {
  const { boot, status, error } = useBootstrap();
  const toast = useToast();
  const [helpOpen, setHelpOpen] = useState(false);

  if (!boot) {
    if (status === "error") {
      return <FatalPage message={error ?? "โหลดข้อมูลไม่สำเร็จ"} />;
    }
    return <SettingsSkeleton />;
  }

  const me = boot.member;
  const family: Partial<Family> = boot.family ?? {};
  const members = boot.members ?? [];
  const isAdmin = me.role === "admin";
  const inviteCode = family.invite_code ?? "";
  const activeCount = members.filter((member) => member.status === "active").length;

  async function handleCopy(): Promise<void> {
    try {
      await copyText(inviteCode);
      toast("คัดลอกรหัสเชิญแล้ว ✅");
    } catch {
      toast("คัดลอกไม่สำเร็จ กรุณากดค้างเพื่อคัดลอก", "error");
    }
  }

  function handleLogout(): void {
    if (window.confirm("ออกจากระบบ LINE ใช่ไหม?")) logoutLiff();
  }

  return (
    <>
      <AppShell title="ตั้งค่า" active="settings">
        <div className="card" style={{ marginTop: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <Avatar name={me.display_name} picture={me.picture_url} size={56} />
            <div className="grow">
              <div style={{ fontSize: 19, fontWeight: 700 }}>{me.display_name}</div>
              <div className="pill-row" style={{ marginTop: 5 }}>
                {isAdmin ? (
                  <Chip tone="primary">หัวหน้าครอบครัว</Chip>
                ) : (
                  <Chip>สมาชิก</Chip>
                )}
                <Chip>ใช้งานตั้งแต่ {dateThai(me.created_at)}</Chip>
              </div>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="row-between mb">
            <div className="card-title" style={{ margin: 0 }}>
              {family.name || "ครอบครัว"}
            </div>
            <Chip>{activeCount} สมาชิก</Chip>
          </div>

          {isAdmin && inviteCode ? (
            <div className="field" style={{ marginBottom: 8 }}>
              <label htmlFor="inviteCode">รหัสเชิญสำหรับสมาชิกใหม่</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  id="inviteCode"
                  value={inviteCode}
                  readOnly
                  style={{
                    fontWeight: 700,
                    letterSpacing: "0.1em",
                    textAlign: "center",
                    background: "var(--primary-soft)",
                    color: "var(--primary)",
                  }}
                />
                <button
                  className="btn btn-ghost"
                  id="btnCopyInvite"
                  type="button"
                  style={{ flex: "none" }}
                  onClick={() => void handleCopy()}
                >
                  คัดลอก
                </button>
              </div>
              <div className="hint">
                ส่งรหัสนี้ให้สมาชิกในครอบครัวเพื่อผูกบัญชี (สูงสุด 12 คน)
              </div>
            </div>
          ) : (
            <div className="notice info" style={{ marginBottom: 8 }}>
              รหัสเชิญดูแลโดยหัวหน้าครอบครัว — สอบถามได้จากเจ้าของบัญชี
            </div>
          )}

          {isAdmin ? (
            <a className="btn btn-primary btn-block mt" href="admin.html">
              จัดการครอบครัว
            </a>
          ) : null}
        </div>

        <div className="card">
          <h3 className="card-title">สมาชิกในครอบครัว</h3>
          {members.map((member) => (
            <MemberRow key={member.id} member={member} isSelf={member.id === me.id} />
          ))}
        </div>

        <div className="card" style={{ padding: "8px 14px" }}>
          <button
            className="member-row"
            id="btnHelp"
            type="button"
            style={{
              width: "100%",
              background: "none",
              border: "none",
              cursor: "pointer",
              textAlign: "left",
            }}
            onClick={() => setHelpOpen(true)}
          >
            <div className="item-icon" style={{ width: 38, height: 38, fontSize: 17 }}>
              💬
            </div>
            <div className="grow">
              <div className="name">วิธีใช้ผ่านแชท</div>
              <div className="sub">พิมพ์คำสั่งสั้น ๆ ใน LINE</div>
            </div>
            <div className="chev">›</div>
          </button>
          <a
            className="member-row"
            href="debts.html"
            style={{ textDecoration: "none", color: "inherit" }}
          >
            <div className="item-icon" style={{ width: 38, height: 38, fontSize: 17 }}>
              🤝
            </div>
            <div className="grow">
              <div className="name">รายการหนี้ทั้งหมด</div>
              <div className="sub">ดูยอดค้างและประวัติ</div>
            </div>
            <div className="chev">›</div>
          </a>
          <button
            className="member-row"
            id="btnLogout"
            type="button"
            style={{
              width: "100%",
              background: "none",
              border: "none",
              cursor: "pointer",
              textAlign: "left",
            }}
            onClick={handleLogout}
          >
            <div
              className="item-icon"
              style={{
                width: 38,
                height: 38,
                fontSize: 17,
                background: "var(--expense-soft)",
              }}
            >
              🚪
            </div>
            <div className="grow">
              <div className="name" style={{ color: "var(--expense)" }}>
                ออกจากระบบ LINE
              </div>
              <div className="sub">กลับเข้าสู่ระบบใหม่เมื่อเปิดแอปอีกครั้ง</div>
            </div>
          </button>
        </div>

        <div
          className="center tiny muted mt"
          style={{ paddingBottom: 10, lineHeight: 1.8 }}
        >
          LINE Family Finance · v1.0.0
          <br />
          ข้อมูลหลักเก็บใน Supabase และสำรองไป Google Sheets
        </div>
      </AppShell>

      {helpOpen ? <HelpSheet onClose={() => setHelpOpen(false)} /> : null}
    </>
  );
}
