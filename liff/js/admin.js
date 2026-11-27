import { bootApp, call } from "./api.js";
import {
  $,
  $$,
  avatarHtml,
  dateTimeThai,
  emptyState,
  escapeHtml,
  money,
  mountChrome,
  openSheet,
  setBusy,
  toast,
  todayISO,
} from "./ui.js";

const state = {
  boot: null,
  disputes: [],
  disputesLoaded: false,
  exportData: null,
  busy: false,
};

function memberName(id) {
  return (state.boot.members || []).find((m) => m.id === id)?.display_name || id;
}

function copyText(text) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  document.execCommand("copy");
  area.remove();
  return Promise.resolve();
}

function statsHtml() {
  const members = (state.boot.members || []).filter((m) => m.status === "active");
  const s = state.boot.summary || {};
  return `
    <div class="stat-grid">
      <div class="stat">
        <div class="k">สมาชิกที่ใช้งาน</div>
        <div class="v">${members.length} <span class="small muted">/ 12</span></div>
      </div>
      <div class="stat">
        <div class="k">ข้อโต้แย้งค้าง</div>
        <div class="v" style="color:${state.disputes.length ? "var(--expense)" : "var(--income)"}">${state.disputes.length}</div>
      </div>
      <div class="stat">
        <div class="k">หนี้ที่เปิดอยู่</div>
        <div class="v">${Number(s.open_debts ?? 0)}</div>
      </div>
      <div class="stat">
        <div class="k">รอยืนยันการชำระ</div>
        <div class="v">${Number(s.pending_confirmations ?? 0)}</div>
      </div>
    </div>
  `;
}

function membersHtml() {
  const me = state.boot.member;
  const members = state.boot.members || [];
  return `
    <div class="card">
      <div class="row-between mb">
        <h3 class="card-title" style="margin:0">สมาชิกในครอบครัว</h3>
        <span class="chip">${members.length} คน</span>
      </div>
      ${members.map((m) => {
        const isMe = m.id === me.id;
        const suspended = m.status === "suspended";
        return `
          <div class="member-row">
            ${avatarHtml(m.display_name, m.picture_url, 40)}
            <div class="grow">
              <div class="name">${escapeHtml(m.display_name)}${isMe ? " (คุณ)" : ""}</div>
              <div class="sub">${m.role === "admin" ? "หัวหน้าครอบครัว" : "สมาชิก"} · ${suspended ? "ถูกระงับ" : "ใช้งาน"}</div>
            </div>
            ${isMe
              ? '<span class="chip primary">บัญชีของคุณ</span>'
              : `<button class="btn btn-sm ${suspended ? "btn-ghost" : "btn-danger"}"
                    data-member="${m.id}" data-next="${suspended ? "active" : "suspended"}">
                    ${suspended ? "เปิดใช้งาน" : "ระงับ"}
                  </button>`}
          </div>
        `;
      }).join("")}
      
    </div>
  `;
}

function disputesHtml() {
  if (!state.disputesLoaded) {
    return `<div class="card"><div class="skeleton" style="height:90px"></div></div>`;
  }
  if (!state.disputes.length) {
    return `<div class="card">${emptyState("✅", "ไม่มีข้อโต้แย้งค้าง", "ทุกอย่างเรียบร้อยดี")}</div>`;
  }
  return state.disputes.map((d) => {
    const debt = d.debt || {};
    return `
      <div class="card" style="border-left:4px solid var(--expense)">
        <div class="row-between mb">
          <div class="bold">${escapeHtml(debt.title || "ไม่ระบุ")}</div>
          <span class="chip expense">โต้แย้ง</span>
        </div>
        <div class="kv"><span class="k">ยอดคงเหลือ</span><span class="v" style="color:var(--expense)">${money(debt.balance)}</span></div>
        <div class="kv"><span class="k">เจ้าหนี้</span><span class="v">${escapeHtml(memberName(debt.creditor_id))}</span></div>
        <div class="kv"><span class="k">ลูกหนี้</span><span class="v">${escapeHtml(memberName(debt.debtor_id))}</span></div>
        <div class="kv"><span class="k">ผู้โต้แย้ง</span><span class="v">${escapeHtml(d.requested_by_name || memberName(d.requested_by))}</span></div>
        <div class="kv"><span class="k">เมื่อ</span><span class="v">${dateTimeThai(d.created_at)}</span></div>
        ${d.reason ? `<div class="notice danger mt">เหตุผล: ${escapeHtml(d.reason)}</div>` : ""}
        <div class="btn-row mt">
          <button class="btn btn-ghost" data-dispute="${d.id}" data-decision="keep">คงรายการไว้</button>
          <button class="btn btn-danger" data-dispute="${d.id}" data-decision="cancel">ยกเลิกหนี้</button>
        </div>
        <a class="btn btn-ghost btn-block mt" href="debt.html?id=${d.debt_id}">เปิดรายละเอียด</a>
      </div>
    `;
  }).join("");
}

function exportHtml() {
  return `
    <div class="card">
      <h3 class="card-title">ส่งออกข้อมูล</h3>
      <p class="small muted" style="margin-top:-4px">
        ดาวน์โหลดข้อมูลครอบครัวเป็น CSV (เปิดได้ใน Excel) หรือ JSON สำหรับสำรอง
      </p>
      <div class="btn-row">
        <button class="btn btn-ghost" data-export="debts">หนี้สิน.csv</button>
        <button class="btn btn-ghost" data-export="entries">รายการเดินบัญชี.csv</button>
        <button class="btn btn-ghost" data-export="transactions">รายรับรายจ่าย.csv</button>
        <button class="btn btn-ghost" data-export="members">สมาชิก.csv</button>
      </div>
      <button class="btn btn-primary btn-block mt" id="btnBackupJson">สำรองข้อมูลทั้งหมด (JSON)</button>
      <div class="tiny muted center mt" id="exportHint">ดึงข้อมูลล่าสุดจาก Supabase ก่อนสร้างไฟล์</div>
    </div>
  `;
}

function render() {
  const boot = state.boot;
  const me = boot.member;
  const family = boot.family || {};

  if (me.role !== "admin") {
    $("#app").innerHTML = `
      <div class="card" style="margin-top:20px">
        ${emptyState("🔒", "เฉพาะหัวหน้าครอบครัว", "คุณไม่มีสิทธิ์เข้าหน้านี้", '<a class="btn btn-primary mt" href="settings.html">กลับไปตั้งค่า</a>')}
      </div>
    `;
    return;
  }

  $("#app").innerHTML = `
    <div class="card" style="margin-top:8px">
      <div class="row-between">
        <div>
          <div class="tiny muted">ครอบครัว</div>
          <div style="font-size:19px;font-weight:700">${escapeHtml(family.name || "ครอบครัว")}</div>
        </div>
        ${family.invite_code ? `<button class="btn btn-ghost btn-sm" id="btnCopyCode">คัดลอกรหัสเชิญ</button>` : ""}
      </div>
      ${family.invite_code ? `<div class="notice info mt">รหัสเชิญ: <b style="letter-spacing:0.08em">${escapeHtml(family.invite_code)}</b></div>` : ""}
    </div>

    ${statsHtml()}
    ${membersHtml()}

    <div class="section-head" style="margin-top:20px">
      <div class="section-title">ข้อโต้แย้ง</div>
      <button class="section-link" id="btnReloadDisputes">รีเฟรช</button>
    </div>
    <div id="disputesWrap">${disputesHtml()}</div>

    ${exportHtml()}
  `;

  $("#btnCopyCode")?.addEventListener("click", async () => {
    try {
      await copyText(family.invite_code);
      toast("คัดลอกรหัสเชิญแล้ว ✅");
    } catch {
      toast("คัดลอกไม่สำเร็จ", "error");
    }
  });

  $$("[data-member]").forEach((btn) => {
    btn.addEventListener("click", () => toggleMember(btn));
  });
  $$("[data-dispute]").forEach((btn) => {
    btn.addEventListener("click", () => resolveDispute(btn));
  });
  $$("[data-export]").forEach((btn) => {
    btn.addEventListener("click", () => exportCsv(btn.dataset.export, btn));
  });
  $("#btnBackupJson")?.addEventListener("click", backupJson);
  $("#btnReloadDisputes")?.addEventListener("click", loadDisputes);
}

async function toggleMember(btn) {
  const id = btn.dataset.member;
  const next = btn.dataset.next;
  const member = state.boot.members.find((m) => m.id === id);
  if (!member) return;
  const message = next === "suspended"
    ? `ระงับบัญชีของ ${member.display_name}? สมาชิกคนนี้จะใช้งานไม่ได้จนกว่าจะเปิดอีกครั้ง`
    : `เปิดใช้งานบัญชีของ ${member.display_name} อีกครั้ง?`;
  if (!window.confirm(message)) return;

  setBusy(btn, true, "...");
  try {
    await call("admin.suspend", { memberId: id, status: next });
    member.status = next;
    toast(next === "suspended" ? "ระงับบัญชีแล้ว" : "เปิดใช้งานแล้ว");
    render();
  } catch (e) {
    toast(e.message, "error");
    setBusy(btn, false);
  }
}

async function loadDisputes() {
  state.disputesLoaded = false;
  const wrap = $("#disputesWrap");
  if (wrap) wrap.innerHTML = disputesHtml();
  try {
    const data = await call("admin.disputes");
    state.disputes = data.disputes || [];
  } catch (e) {
    toast(e.message, "error");
    state.disputes = [];
  } finally {
    state.disputesLoaded = true;
    const el = $("#disputesWrap");
    if (el) {
      el.innerHTML = disputesHtml();
      $$("[data-dispute]").forEach((btn) => {
        btn.addEventListener("click", () => resolveDispute(btn));
      });
    }
  }
}

async function resolveDispute(btn) {
  const requestId = btn.dataset.dispute;
  const decision = btn.dataset.decision;
  const cancel = decision === "cancel";
  const message = cancel
    ? "ยืนยันยกเลิกหนี้รายการนี้? รายการจะถูกยกเลิกและไม่นับในยอดรวม"
    : "ยืนยันคงรายการหนี้ไว้? รายการจะกลับมาใช้งานตามปกติ";
  if (!window.confirm(message)) return;

  setBusy(btn, true, "...");
  try {
    await call("debt.resolveDispute", { requestId, decision });
    toast(cancel ? "ยกเลิกหนี้แล้ว" : "คงรายการไว้แล้ว");
    state.disputes = state.disputes.filter((d) => d.id !== requestId);
    state.disputesLoaded = true;
    const wrap = $("#disputesWrap");
    if (wrap) {
      wrap.innerHTML = disputesHtml();
      $$("[data-dispute]").forEach((b) => b.addEventListener("click", () => resolveDispute(b)));
    }
  } catch (e) {
    toast(e.message, "error");
    setBusy(btn, false);
  }
}

function csvCell(value) {
  const s = value === null || value === undefined ? "" : String(value);
  return `"${s.replaceAll('"', '""')}"`;
}

function toCsv(columns, rows, mapRow) {
  const header = columns.map((c) => csvCell(c.label)).join(",");
  const body = rows.map((row) => columns.map((c) => csvCell(mapRow(row, c))).join(","));
  return [header, ...body].join("\r\n");
}

function download(filename, content, type = "text/csv;charset=utf-8") {
  const prefix = type.startsWith("text/csv") ? "\ufeff" : "";
  const blob = new Blob([prefix + content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function ensureExportData() {
  if (state.exportData) return state.exportData;
  const data = await call("admin.export");
  state.exportData = data;
  return data;
}

async function exportCsv(kind, btn) {
  setBusy(btn, true, "กำลังดึง...");
  try {
    const data = await ensureExportData();
    const memberMap = new Map((data.members || []).map((m) => [m.id, m.display_name]));
    const categoryMap = new Map((state.boot.categories || []).map((c) => [c.id, c.name]));
    const suffix = todayISO();

    if (kind === "debts") {
      const columns = [
        { key: "id", label: "id" },
        { key: "title", label: "title" },
        { key: "status", label: "status" },
        { key: "creditor_id", label: "creditor", map: (r) => memberMap.get(r.creditor_id) || r.creditor_id },
        { key: "debtor_id", label: "debtor", map: (r) => memberMap.get(r.debtor_id) || r.debtor_id },
        { key: "balance", label: "balance" },
        { key: "total_charges", label: "total_charges" },
        { key: "total_paid", label: "total_paid" },
        { key: "due_date", label: "due_date" },
        { key: "created_at", label: "created_at" },
      ];
      download(`หนี้สิน-${suffix}.csv`, toCsv(columns, data.debts || [], (r, c) => c.map ? c.map(r) : r[c.key]));
    } else if (kind === "entries") {
      const columns = [
        { key: "id", label: "id" },
        { key: "debt_id", label: "debt_id" },
        { key: "kind", label: "kind" },
        { key: "amount", label: "amount" },
        { key: "status", label: "status" },
        { key: "requested_by", label: "requested_by", map: (r) => memberMap.get(r.requested_by) || r.requested_by },
        { key: "responded_by", label: "responded_by", map: (r) => memberMap.get(r.responded_by) || r.responded_by || "" },
        { key: "note", label: "note" },
        { key: "reject_reason", label: "reject_reason" },
        { key: "created_at", label: "created_at" },
        { key: "responded_at", label: "responded_at" },
      ];
      download(`รายการเดินบัญชี-${suffix}.csv`, toCsv(columns, data.entries || [], (r, c) => c.map ? c.map(r) : r[c.key]));
    } else if (kind === "transactions") {
      const columns = [
        { key: "id", label: "id" },
        { key: "member_id", label: "member", map: (r) => memberMap.get(r.member_id) || r.member_id },
        { key: "type", label: "type" },
        { key: "amount", label: "amount" },
        { key: "category_id", label: "category", map: (r) => categoryMap.get(r.category_id) || "" },
        { key: "account", label: "account" },
        { key: "note", label: "note" },
        { key: "tx_date", label: "tx_date" },
        { key: "created_at", label: "created_at" },
      ];
      download(`รายรับรายจ่าย-${suffix}.csv`, toCsv(columns, data.transactions || [], (r, c) => c.map ? c.map(r) : r[c.key]));
    } else if (kind === "members") {
      const columns = [
        { key: "id", label: "id" },
        { key: "display_name", label: "display_name" },
        { key: "role", label: "role" },
        { key: "status", label: "status" },
        { key: "created_at", label: "created_at" },
        { key: "last_seen_at", label: "last_seen_at" },
      ];
      download(`สมาชิก-${suffix}.csv`, toCsv(columns, data.members || [], (r, c) => r[c.key]));
    }
    toast("สร้างไฟล์แล้ว ✅");
  } catch (e) {
    toast(e.message, "error");
  } finally {
    setBusy(btn, false);
  }
}

async function backupJson() {
  const btn = $("#btnBackupJson");
  setBusy(btn, true, "กำลังสำรอง...");
  try {
    const data = await ensureExportData();
    const payload = {
      generated_at: new Date().toISOString(),
      family: state.boot.family,
      members: state.boot.members,
      categories: state.boot.categories,
      ...data,
    };
    download(
      `สำรองข้อมูล-${todayISO()}.json`,
      JSON.stringify(payload, null, 2),
      "application/json;charset=utf-8",
    );
    toast("สำรองข้อมูลแล้ว ✅");
  } catch (e) {
    toast(e.message, "error");
  } finally {
    setBusy(btn, false);
  }
}

async function main() {
  try {
    const boot = await bootApp();
    if (!boot) return;
    state.boot = boot;
  } catch (e) {
    if (e.message === "LOGIN_REQUIRED") return;
    toast(e.message, "error");
    return;
  }

  mountChrome({ title: "จัดการครอบครัว", back: true, active: "settings" });
  render();

  if (state.boot.member.role === "admin") {
    loadDisputes();
  }
}

main();
