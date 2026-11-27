import { bootApp, call, uuid } from "./api.js";
import {
  $,
  $$,
  dateThai,
  dateTimeThai,
  directionLabel,
  emptyState,
  escapeHtml,
  fatal,
  money,
  mountChrome,
  openSheet,
  setBusy,
  statusLabel,
  toast,
} from "./ui.js";

const debtId = new URLSearchParams(location.search).get("id");

const state = {
  boot: null,
  detail: null,
  loading: false,
};

function ctx() {
  const boot = state.boot;
  const detail = state.detail;
  const debt = detail.debt;
  const me = boot.member;
  const receivable = debt.creditor_id === me.id;
  const other = receivable ? detail.debtor : detail.creditor;
  const isParty = me.id === debt.creditor_id || me.id === debt.debtor_id;
  const entries = detail.entries || [];
  const requests = detail.requests || [];
  const pendingSettle = entries.find((e) => e.kind === "settlement" && e.status === "pending") || null;
  const pendingDelete = requests.find((r) => r.kind === "delete" && r.status === "pending") || null;
  const pendingDispute = requests.find((r) => r.kind === "dispute" && r.status === "pending") || null;
  return { boot, detail, debt, me, receivable, other, isParty, entries, requests, pendingSettle, pendingDelete, pendingDispute };
}

function heroStyle(debt, receivable) {
  if (debt.status === "cancelled") return "linear-gradient(135deg,#9ca3af,#4b5563)";
  if (debt.status === "settled") return "linear-gradient(135deg,#34d399,#047857)";
  if (debt.status === "disputed" || debt.status === "pending_delete") {
    return "linear-gradient(135deg,#f87171,#b91c1c)";
  }
  return receivable
    ? "linear-gradient(135deg,#3b82f6 0%,#2563eb 48%,#1e40af 100%)"
    : "linear-gradient(135deg,#fb923c 0%,#ea580c 48%,#9a3412 100%)";
}

function heroHtml() {
  const { debt, me, receivable, other } = ctx();
  const status = debt.status;
  const statusText = {
    active: "ใช้งาน",
    settled: "ปิดยอดแล้ว",
    disputed: "อยู่ระหว่างโต้แย้ง",
    pending_delete: "รออนุมัติลบ",
    cancelled: "ยกเลิกแล้ว",
  }[status] || statusLabel(status);

  return `
    <div class="hero" style="background:${heroStyle(debt, receivable)}">
      <div class="row-between" style="position:relative;z-index:1">
        <div class="hero-label">${directionLabel(receivable ? "receivable" : "payable")}</div>
        <span class="chip" style="background:rgba(255,255,255,.2);color:#fff">${escapeHtml(statusText)}</span>
      </div>
      <div class="hero-amount">${money(debt.balance)}</div>
      <div class="hero-meta">${
        debt.status === "settled"
          ? "ไม่มี Outstanding"
          : receivable
            ? `${escapeHtml(other.name)} ต้องจ่ายคุณ`
            : `คุณต้องจ่าย ${escapeHtml(other.name)}`
      }</div>
      <div class="hero-row">
        <div class="hero-mini">
          <div class="k">คู่กรณี</div>
          <div class="v" style="font-size:14px">${escapeHtml(other.name)}</div>
        </div>
        <div class="hero-mini">
          <div class="k">ครบกำหนด</div>
          <div class="v" style="font-size:13px">${debt.due_date ? dateThai(debt.due_date) : "ไม่กำหนด"}</div>
        </div>
      </div>
    </div>
  `;
}

function pendingBoxHtml() {
  const { pendingSettle, pendingDelete, pendingDispute, me } = ctx();
  const boxes = [];

  if (pendingSettle) {
    const mine = pendingSettle.requested_by === me.id;
    boxes.push(`
      <div class="notice ${mine ? "warning" : "warning"} mb">
        ⏳ ${mine ? "คุณแจ้งชำระ" : `${escapeHtml(pendingSettle.requested_by_name || "อีกฝ่าย")} แจ้งชำระ`}
        <b>${money(pendingSettle.amount)}</b>
        ${mine ? " — รออีกฝ่ายกดยืนยันว่าลูกค้าได้รับเงิน" : " — กรุณาตรวจสอบและยืนยัน"}
      </div>
    `);
  }

  if (pendingDelete) {
    const mine = pendingDelete.requested_by === me.id;
    boxes.push(`
      <div class="notice danger mb">
        🗑 ${mine ? "คุณขอ" : `${escapeHtml(pendingDelete.requested_by_name || "อีกฝ่าย")} ขอ`}ลบรายการนี้
        ${pendingDelete.reason ? `<br>เหตุผล: ${escapeHtml(pendingDelete.reason)}` : ""}
        ${mine ? " — รออีกฝ่ายอนุมัติ" : ""}
      </div>
    `);
  }

  if (pendingDispute) {
    boxes.push(`
      <div class="notice danger mb">
        ⚠️ รายการนี้ถูกโต้แย้งและพักไว้ชั่วคราว<br>
        ผู้โต้แย้ง: ${escapeHtml(pendingDispute.requested_by_name || "ไม่ทราบ")}
        ${pendingDispute.reason ? `<br>เหตุผล: ${escapeHtml(pendingDispute.reason)}` : ""}
      </div>
    `);
  }

  return boxes.join("");
}

function actionHtml() {
  const { debt, me, isParty, pendingSettle, pendingDelete, pendingDispute } = ctx();

  if (!isParty) {
    return `<div class="notice info">👀 คุณไม่ได้เป็นคู่กรณีของรายการนี้ จึงดูได้อย่างเดียว</div>`;
  }
  if (debt.status === "cancelled") {
    return `<div class="notice">รายการนี้ถูกยกเลิกแล้ว ไม่มีผลกับยอดรวม</div>`;
  }

  const buttons = [];

  if (pendingDispute) {
    if (me.role === "admin") {
      buttons.push(`
        <div class="notice danger mb">ในฐานะหัวหน้าครอบครัว คุณต้องตัดสินข้อโต้แย้งนี้</div>
        <div class="btn-row">
          <button class="btn btn-ghost" data-action="resolve-keep">คงรายการไว้</button>
          <button class="btn btn-danger" data-action="resolve-cancel">ยกเลิกหนี้นี้</button>
        </div>
      `);
    }
    return buttons.join("");
  }

  if (debt.status === "pending_delete") {
    if (pendingDelete && pendingDelete.requested_by !== me.id) {
      buttons.push(`
        <div class="btn-row">
          <button class="btn btn-ghost" data-action="delete-reject">ไม่อนุมัติ</button>
          <button class="btn btn-danger" data-action="delete-approve">อนุมัติลบ</button>
        </div>
      `);
    }
    return buttons.join("");
  }

  if (pendingSettle) {
    if (pendingSettle.requested_by === me.id) {
      buttons.push(`<button class="btn btn-ghost btn-block" data-action="settle-cancel">ยกเลิกคำขอชำระ</button>`);
    } else {
      buttons.push(`
        <div class="btn-row">
          <button class="btn btn-ghost" data-action="settle-reject">ยังไม่ได้รับ</button>
          <button class="btn btn-income" data-action="settle-approve">ได้รับแล้ว</button>
        </div>
      `);
    }
    return buttons.join("");
  }

  if (debt.status === "active" && Number(debt.balance) > 0) {
    buttons.push(`
      <button class="btn btn-primary btn-block" data-action="settle">แจ้งชำระเงิน</button>
      <div class="btn-row mt">
        <button class="btn btn-ghost" data-action="charge">＋ เพิ่มยอด</button>
        <button class="btn btn-ghost" data-action="dispute">โต้แย้ง</button>
      </div>
    `);
  }

  if (debt.status === "settled") {
    buttons.push(`<div class="notice info mb">🎉 รายการนี้ชำระครบแล้ว ยอดคงเหลือเป็นศูนย์</div>`);
  }

  buttons.push(`
    <button class="btn btn-danger btn-block ${debt.status === "settled" ? "" : "mt"}" data-action="delete">
      ขอลบรายการ
    </button>
  `);

  return buttons.join("");
}

function timelineHtml() {
  const { detail, boot, debt } = ctx();
  const members = new Map((boot.members || []).map((m) => [m.id, m.display_name]));
  const rows = [];

  for (const e of detail.entries || []) {
    let title = "";
    let dot = "muted";
    let amount = "";
    let meta = `${escapeHtml(e.requested_by_name || members.get(e.requested_by) || "ไม่ทราบ")} · ${dateTimeThai(e.created_at)}`;
    let extra = "";

    if (e.kind === "charge") {
      title = "เพิ่มยอดหนี้";
      dot = "expense";
      amount = `<span class="tl-amount" style="color:var(--expense)">+${money(e.amount)}</span>`;
    } else if (e.kind === "settlement") {
      if (e.status === "pending") {
        title = "แจ้งชำระ · รอยืนยัน";
        dot = "pending";
        amount = `<span class="tl-amount" style="color:var(--warning)">−${money(e.amount)}</span>`;
      } else if (e.status === "confirmed") {
        title = "ชำระแล้ว · ยืนยันโดยอีกฝ่าย";
        dot = "income";
        amount = `<span class="tl-amount" style="color:var(--income)">−${money(e.amount)}</span>`;
      } else if (e.status === "rejected") {
        title = "คำขอชำระถูกปฏิเสธ";
        dot = "rejected";
        amount = `<span class="tl-amount muted">−${money(e.amount)}</span>`;
        if (e.reject_reason) extra = `<div class="tl-sub">เหตุผล: ${escapeHtml(e.reject_reason)}</div>`;
      } else {
        title = "คำขอชำระถูกยกเลิก";
        dot = "muted";
        amount = `<span class="tl-amount muted">−${money(e.amount)}</span>`;
      }
      if (e.responded_by_name) {
        meta += ` · ยืนยันโดย ${escapeHtml(e.responded_by_name)}`;
      }
    }

    rows.push({
      at: e.created_at,
      html: `
        <div class="tl-item">
          <div class="tl-dot ${dot}"></div>
          <div class="row-between">
            <div class="tl-title">${title}</div>
            ${amount}
          </div>
          <div class="tl-sub">${meta}</div>
          ${e.note ? `<div class="tl-sub">หมายเหตุ: ${escapeHtml(e.note)}</div>` : ""}
          ${extra}
        </div>
      `,
    });
  }

  for (const r of detail.requests || []) {
    const isDelete = r.kind === "delete";
    let title = isDelete ? "คำขอลบรายการ" : "ข้อโต้แย้ง";
    if (r.status === "approved") title += isDelete ? " · อนุมัติแล้ว" : " · ตรวจสอบแล้ว";
    if (r.status === "rejected") title += " · ไม่อนุมัติ";
    if (r.status === "pending") title += " · รอดำเนินการ";
    const dot = r.status === "approved" ? (isDelete ? "muted" : "income") : r.status === "rejected" ? "rejected" : "pending";

    rows.push({
      at: r.created_at,
      html: `
        <div class="tl-item">
          <div class="tl-dot ${dot}"></div>
          <div class="row-between">
            <div class="tl-title">${escapeHtml(title)}</div>
          </div>
          <div class="tl-sub">${escapeHtml(r.requested_by_name || "ไม่ทราบ")} · ${dateTimeThai(r.created_at)}</div>
          ${r.reason ? `<div class="tl-sub">เหตุผล: ${escapeHtml(r.reason)}</div>` : ""}
          ${r.response_note ? `<div class="tl-sub">ผล: ${escapeHtml(r.response_note)}</div>` : ""}
        </div>
      `,
    });
  }

  if (!rows.length) return emptyState("📜", "ยังไม่มีประวัติ");

  rows.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  return `<div class="timeline">${rows.slice(0, 40).map((r) => r.html).join("")}</div>`;
}

function infoHtml() {
  const { debt, boot, detail } = ctx();
  const creator = (boot.members || []).find((m) => m.id === debt.created_by)?.display_name || "ไม่ทราบ";
  return `
    <div class="card">
      <h3 class="card-title">รายละเอียด</h3>
      <div class="kv"><span class="k">รายการ</span><span class="v">${escapeHtml(debt.title || "ไม่ระบุ")}</span></div>
      <div class="kv"><span class="k">เจ้าหนี้</span><span class="v">${escapeHtml(detail.creditor?.name || "-")}</span></div>
      <div class="kv"><span class="k">ลูกหนี้</span><span class="v">${escapeHtml(detail.debtor?.name || "-")}</span></div>
      <div class="kv"><span class="k">สร้างโดย</span><span class="v">${escapeHtml(creator)}</span></div>
      <div class="kv"><span class="k">สร้างเมื่อ</span><span class="v">${dateTimeThai(debt.created_at)}</span></div>
      <div class="kv"><span class="k">ครบกำหนด</span><span class="v">${debt.due_date ? dateThai(debt.due_date) : "ไม่กำหนด"}</span></div>
      ${debt.note ? `<div class="divider"></div><div class="small muted">${escapeHtml(debt.note)}</div>` : ""}
    </div>
  `;
}

function render() {
  if (!state.detail) return;
  const { debt, isParty } = ctx();

  $("#app").innerHTML = `
    ${heroHtml()}
    ${pendingBoxHtml()}
    <div class="card" style="padding:14px">
      ${actionHtml() || '<div class="muted small center">ไม่มีปุ่มดำเนินการในสถานะนี้</div>'}
    </div>
    ${infoHtml()}
    <div class="card">
      <h3 class="card-title">ประวัติรายการ</h3>
      ${timelineHtml()}
    </div>
    ${isParty ? `<div class="center tiny muted" style="margin-bottom:16px">รายการนี้มีผลกับทั้งสองฝ่ายทันทีเมื่อสร้าง</div>` : ""}
  `;

  bindActions();
}

function closeAllSheets() {
  $$(".modal").forEach((m) => m.remove());
}

function bindActions() {
  $$("[data-action]").forEach((btn) => {
    btn.addEventListener("click", () => handleAction(btn.dataset.action, btn));
  });
}

async function reload() {
  try {
    state.detail = await call("debt.detail", { id: debtId });
    render();
  } catch (e) {
    toast(e.message, "error");
  }
}

function settleSheet() {
  const { debt, receivable, other } = ctx();
  const html = `
    <div class="notice ${receivable ? "info" : "warning"} mb">
      ${receivable
        ? `${escapeHtml(other.name)} จะต้องกดยืนยันว่าได้รับเงินก่อน ยอดจึงจะลดลง`
        : `คุณกำลังแจ้งว่าได้จ่ายเงินคืน ${escapeHtml(other.name)} — อีกฝ่ายต้องกดยืนยัน`}
    </div>
    <div class="field">
      <label>จำนวนที่ชำระ</label>
      <div class="amount-input">
        <span class="baht">฿</span>
        <input id="stAmount" type="number" inputmode="decimal" min="0" step="0.01" value="${Number(debt.balance)}">
      </div>
      <div class="hint">ยอดคงเหลือ ${money(debt.balance)}</div>
    </div>
    <div class="field">
      <label>หมายเหตุ / เลขอ้างอิง</label>
      <textarea id="stNote" rows="2" maxlength="500" placeholder="เช่น โอนพร้อมเพย์, เงินสด"></textarea>
    </div>
    <button class="btn btn-primary btn-block" id="stSave">ส่งคำขอชำระ</button>
  `;
  const { modal, close } = openSheet("แจ้งชำระเงิน", html);

  $("#stSave", modal)?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const amount = Number($("#stAmount", modal)?.value);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast("กรอกจำนวนเงินให้ถูกต้อง", "error");
      return;
    }
    if (amount > Number(debt.balance)) {
      toast("จำนวนเงินเกินยอดคงเหลือ", "error");
      return;
    }
    setBusy(btn, true, "กำลังส่ง...");
    try {
      await call("settle.request", {
        debtId,
        amount,
        note: $("#stNote", modal)?.value.trim() || null,
        clientRequestId: uuid(),
      });
      close();
      toast("ส่งคำขอแล้ว รออีกฝ่ายยืนยัน ✅");
      await reload();
    } catch (err) {
      toast(err.message, "error");
      setBusy(btn, false);
    }
  });
}

function chargeSheet() {
  const html = `
    <div class="notice warning mb">
      การเพิ่มยอดจะมีผลทันทีกับทั้งสองฝ่าย และอีกฝ่ายจะได้รับการแจ้งเตือน
    </div>
    <div class="field">
      <label>จำนวนที่เพิ่ม</label>
      <div class="amount-input">
        <span class="baht">฿</span>
        <input id="chAmount" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0.00">
      </div>
    </div>
    <div class="field">
      <label>รายการ</label>
      <input id="chNote" maxlength="500" placeholder="เช่น ค่าข้าวเพิ่ม, ดอกเบี้ย">
    </div>
    <button class="btn btn-primary btn-block" id="chSave">เพิ่มยอด</button>
  `;
  const { modal, close } = openSheet("เพิ่มยอดหนี้", html);

  $("#chSave", modal)?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const amount = Number($("#chAmount", modal)?.value);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast("กรอกจำนวนเงินให้ถูกต้อง", "error");
      return;
    }
    setBusy(btn, true, "กำลังบันทึก...");
    try {
      await call("debt.addCharge", {
        debtId,
        amount,
        note: $("#chNote", modal)?.value.trim() || null,
      });
      close();
      toast("เพิ่มยอดแล้ว");
      await reload();
    } catch (err) {
      toast(err.message, "error");
      setBusy(btn, false);
    }
  });
}

function reasonSheet(kind) {
  const isDelete = kind === "delete";
  const html = `
    <div class="notice ${isDelete ? "danger" : "warning"} mb">
      ${isDelete
        ? "หากคุณเป็นผู้สร้างและยังไม่เกิน 5 นาที รายการจะถูกลบทันที มิฉะนั้นคู่กรณีต้องอนุมัติ"
        : "รายการจะถูกพักไว้ทันที หัวหน้าครอบครัวจะเข้ามาตรวจสอบ"}
    </div>
    <div class="field">
      <label>เหตุผล</label>
      <textarea id="rsReason" rows="3" maxlength="500" placeholder="${isDelete ? "เช่น บันทึกผิดรายการ" : "เช่น จำนวนเงินไม่ถูกต้อง"}"></textarea>
    </div>
    <button class="btn ${isDelete ? "btn-danger" : "btn-primary"} btn-block" id="rsSave">
      ${isDelete ? "ยืนยันขอลบ" : "ส่งข้อโต้แย้ง"}
    </button>
  `;
  const { modal, close } = openSheet(isDelete ? "ขอลบรายการ" : "โต้แย้งรายการ", html);

  $("#rsSave", modal)?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const reason = $("#rsReason", modal)?.value.trim() || null;
    setBusy(btn, true, "กำลังส่ง...");
    try {
      if (isDelete) {
        const data = await call("debt.requestDelete", { debtId, reason });
        close();
        if (data?.instant) {
          toast("ลบรายการแล้ว");
          setTimeout(() => { location.href = "debts.html"; }, 450);
          return;
        }
        toast("ส่งคำขอลบแล้ว รออีกฝ่ายอนุมัติ");
      } else {
        await call("debt.dispute", { debtId, reason });
        close();
        toast("ส่งข้อโต้แย้งแล้ว");
      }
      await reload();
    } catch (err) {
      toast(err.message, "error");
      setBusy(btn, false);
    }
  });
}

async function handleAction(action, btn) {
  const { pendingSettle, pendingDelete, pendingDispute } = ctx();

  if (action === "settle") return settleSheet();
  if (action === "charge") return chargeSheet();
  if (action === "delete") return reasonSheet("delete");
  if (action === "dispute") return reasonSheet("dispute");

  if (action === "settle-approve") {
    if (!pendingSettle) return;
    if (!window.confirm(`ยืนยันว่าได้รับเงิน ${money(pendingSettle.amount)} แล้วใช่ไหม?`)) return;
    setBusy(btn, true, "กำลังยืนยัน...");
    try {
      await call("settle.respond", { entryId: pendingSettle.id, approve: true });
      toast("ยืนยันการชำระแล้ว ✅");
      await reload();
    } catch (e) {
      toast(e.message, "error");
      setBusy(btn, false);
    }
    return;
  }

  if (action === "settle-reject") {
    if (!pendingSettle) return;
    const reason = window.prompt("เหตุผลที่ยังไม่ได้รับเงิน", "ยังไม่ได้รับเงิน");
    if (reason === null) return;
    setBusy(btn, true, "กำลังส่ง...");
    try {
      await call("settle.respond", {
        entryId: pendingSettle.id,
        approve: false,
        reason: reason.trim() || "ไม่ได้รับเงิน",
      });
      toast("แจ้งผลแล้ว");
      await reload();
    } catch (e) {
      toast(e.message, "error");
      setBusy(btn, false);
    }
    return;
  }

  if (action === "settle-cancel") {
    if (!pendingSettle) return;
    if (!window.confirm("ยกเลิกคำขอชำระนี้ใช่ไหม?")) return;
    setBusy(btn, true, "กำลังยกเลิก...");
    try {
      await call("settle.cancel", { entryId: pendingSettle.id });
      toast("ยกเลิกคำขอแล้ว");
      await reload();
    } catch (e) {
      toast(e.message, "error");
      setBusy(btn, false);
    }
    return;
  }

  if (action === "delete-approve") {
    if (!pendingDelete) return;
    if (!window.confirm("อนุมัติลบรายการนี้ใช่ไหม? รายการจะถูกซ่อนจากยอดรวม")) return;
    setBusy(btn, true, "กำลังอนุมัติ...");
    try {
      await call("debt.respondDelete", { requestId: pendingDelete.id, approve: true });
      toast("อนุมัติลบแล้ว");
      await reload();
    } catch (e) {
      toast(e.message, "error");
      setBusy(btn, false);
    }
    return;
  }

  if (action === "delete-reject") {
    if (!pendingDelete) return;
    const reason = window.prompt("เหตุผลที่ไม่อนุมัติการลบ", "รายการนี้ถูกต้อง");
    if (reason === null) return;
    setBusy(btn, true, "กำลังส่ง...");
    try {
      await call("debt.respondDelete", {
        requestId: pendingDelete.id,
        approve: false,
        reason: reason.trim() || "ไม่อนุมัติ",
      });
      toast("ไม่อนุมัติการลบแล้ว");
      await reload();
    } catch (e) {
      toast(e.message, "error");
      setBusy(btn, false);
    }
    return;
  }

  if (action === "resolve-keep" || action === "resolve-cancel") {
    if (!pendingDispute) return;
    const cancel = action === "resolve-cancel";
    const message = cancel
      ? "ยืนยันยกเลิกหนี้รายการนี้? รายการจะถูกยกเลิกและไม่นับในยอดรวม"
      : "ยืนยันคงรายการหนี้ไว้? รายการจะกลับมาใช้งานตามปกติ";
    if (!window.confirm(message)) return;
    setBusy(btn, true, "กำลังบันทึก...");
    try {
      await call("debt.resolveDispute", {
        requestId: pendingDispute.id,
        decision: cancel ? "cancel" : "keep",
      });
      toast(cancel ? "ยกเลิกรายการแล้ว" : "คงรายการไว้แล้ว");
      await reload();
    } catch (e) {
      toast(e.message, "error");
      setBusy(btn, false);
    }
  }
}

async function main() {
  if (!debtId) {
    mountChrome({ title: "รายละเอียดหนี้", back: true, active: "debts" });
    $("#app").innerHTML = emptyState("⚠️", "ไม่พบรายการ", "ลิงก์อาจไม่ถูกต้อง", '<a class="btn btn-primary mt" href="debts.html">กลับไปหนี้สิน</a>');
    return;
  }

  try {
    const boot = await bootApp();
    if (!boot) return;
    state.boot = boot;
    state.detail = await call("debt.detail", { id: debtId });
  } catch (e) {
    if (e.message === "LOGIN_REQUIRED") return;
    mountChrome({ title: "รายละเอียดหนี้", back: true, active: "debts" });
    $("#app").innerHTML = emptyState(
      "⚠️",
      "เปิดรายการไม่สำเร็จ",
      e.message,
      '<a class="btn btn-primary mt" href="debts.html">กลับไปหนี้สิน</a>',
    );
    return;
  }

  mountChrome({ title: "รายละเอียดหนี้", back: true, active: "debts" });
  render();

  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState === "visible") {
      try {
        state.detail = await call("debt.detail", { id: debtId });
        render();
      } catch {
        // keep current view
      }
    }
  });
}

main();
