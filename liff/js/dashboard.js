import { bootApp, call } from "./api.js";
import {
  $,
  avatarHtml,
  dateThai,
  emptyState,
  escapeHtml,
  fatal,
  money,
  mountChrome,
  openSheet,
  signedMoney,
  skeletonList,
  toast,
} from "./ui.js";

const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const PALETTE = ["#2563eb", "#f59e0b", "#16a34a", "#dc2626", "#8b5cf6", "#0891b2", "#ea580c", "#64748b"];

const state = { boot: null, tx: [], charts: [] };

const NOTI_TEXT = {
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

async function load() {
  const boot = await bootApp();
  if (!boot) return false;
  const tx = await call("tx.list", { limit: 5 });
  state.boot = boot;
  state.tx = tx.transactions || [];
  return true;
}

function render() {
  const { boot, tx } = state;
  const s = boot.summary || {};
  const me = boot.member;
  const receivable = Number(s.receivable ?? 0);
  const payable = Number(s.payable ?? 0);
  const net = Number(s.net ?? 0);
  const month = s.month || { income: 0, expense: 0, balance: 0 };

  const pending = Number(s.pending_confirmations ?? 0);

  $("#app").innerHTML = `
    <div class="row-between" style="margin:6px 0 14px">
      <div style="display:flex;align-items:center;gap:10px">
        ${avatarHtml(me.display_name, me.picture_url, 42)}
        <div>
          <div class="muted tiny">สวัสดี</div>
          <div style="font-size:18px;font-weight:700">${escapeHtml(me.display_name)} 👋</div>
        </div>
      </div>
    </div>

    ${pending > 0 ? `
      <a href="debts.html?tab=pending" class="notice info" style="display:block;margin-bottom:14px">
        🔔 มี <b>${pending}</b> คำขอชำระที่รอคุณยืนยัน — แตะเพื่อตรวจสอบ
      </a>` : ""}

    <div class="hero">
      <div class="hero-label">ยอดสุทธิ (เขาติดเรา − เราติดเขา)</div>
      <div class="hero-amount">${signedMoney(net)}</div>
      <div class="hero-meta">อัปเดต ${dateThai(new Date().toISOString())}</div>
      <div class="hero-row">
        <div class="hero-mini">
          <div class="k">เขาติดเรา</div>
          <div class="v">${money(receivable)}</div>
        </div>
        <div class="hero-mini">
          <div class="k">เราติดเขา</div>
          <div class="v">${money(payable)}</div>
        </div>
      </div>
    </div>

    <div class="stat-grid">
      <div class="stat">
        <div class="k">รายรับเดือนนี้</div>
        <div class="v" style="color:var(--income)">${money(month.income)}</div>
      </div>
      <div class="stat">
        <div class="k">รายจ่ายเดือนนี้</div>
        <div class="v" style="color:var(--expense)">${money(month.expense)}</div>
      </div>
    </div>

    <div class="stat-grid">
      <a class="stat" href="tx.html" style="color:inherit">
        <div class="k">💸 เร็ว ๆ</div>
        <div class="v" style="font-size:15px">บันทึกรายจ่าย</div>
      </a>
      <a class="stat" href="tx.html?type=income" style="color:inherit">
        <div class="k">💰 เร็ว ๆ</div>
        <div class="v" style="font-size:15px">บันทึกรายรับ</div>
      </a>
    </div>

    <div class="section">
      <div class="section-head">
        <div class="section-title">รายจ่ายตามหมวด</div>
        <a class="section-link" href="tx.html?view=list">ดูรายการ</a>
      </div>
      <div class="card" style="padding:12px">
        ${(s.expense_by_category || []).length
          ? `<div class="chart-wrap sm"><canvas id="chartCat"></canvas></div>`
          : emptyState("🧾", "ยังไม่มีรายจ่ายเดือนนี้", "เริ่มบันทึกรายการแรกได้เลย")}
      </div>
    </div>

    <div class="section">
      <div class="section-head">
        <div class="section-title">รายรับ–รายจ่าย 6 เดือน</div>
      </div>
      <div class="card" style="padding:12px">
        <div class="chart-wrap"><canvas id="chartMonth"></canvas></div>
      </div>
    </div>

    ${(s.top_debtors || []).length ? `
      <div class="section">
        <div class="section-head">
          <div class="section-title">เขาติดเรา</div>
          <a class="section-link" href="debts.html">ดูทั้งหมด</a>
        </div>
        <div class="list">
          ${s.top_debtors.map((d) => `
            <a class="item" href="debt.html?id=${d.debt_id}">
              <div class="item-icon receivable">🤝</div>
              <div class="item-main">
                <div class="item-title">${escapeHtml(d.name)}</div>
                <div class="item-sub">${d.due_date ? "ครบกำหนด " + dateThai(d.due_date) : "ไม่กำหนดวัน"}</div>
              </div>
              <div class="item-right"><div class="amount receivable">${money(d.amount)}</div></div>
              <div class="chev">›</div>
            </a>`).join("")}
        </div>
      </div>` : ""}

    <div class="section">
      <div class="section-head">
        <div class="section-title">รายการล่าสุด</div>
        <a class="section-link" href="tx.html?view=list">ดูทั้งหมด</a>
      </div>
      <div class="list" id="recentList">${skeletonList(2)}</div>
    </div>

    <div class="section-head" style="margin-top:18px">
      <div class="section-title">การแจ้งเตือน</div>
      <button class="section-link" id="btnNoti">อ่านทั้งหมด</button>
    </div>
    <div class="card" style="padding:8px 14px" id="notiPreview"></div>
  `;

  renderRecent(tx);
  renderNotiPreview();
  requestAnimationFrame(drawCharts);
}

function renderRecent(tx) {
  const el = $("#recentList");
  if (!el) return;
  if (!tx.length) {
    el.innerHTML = emptyState("📋", "ยังไม่มีรายการ", "", `<a class="btn btn-primary mt" href="tx.html">บันทึกรายการแรก</a>`);
    return;
  }
  el.innerHTML = tx.map((t) => {
    const income = t.type === "income";
    return `
      <a class="item" href="tx.html?id=${t.id}">
        <div class="item-icon ${income ? "income" : "expense"}">${income ? "💰" : "💸"}</div>
        <div class="item-main">
          <div class="item-title">${escapeHtml(t.note || t.category_name || (income ? "รายรับ" : "รายจ่าย"))}</div>
          <div class="item-sub">${dateThai(t.tx_date)} · ${escapeHtml(t.category_name || "ไม่ระบุ")}</div>
        </div>
        <div class="item-right">
          <div class="amount ${income ? "income" : "expense"}">${income ? "+" : "−"}${money(t.amount)}</div>
        </div>
      </a>`;
  }).join("");
}

function renderNotiPreview() {
  const el = $("#notiPreview");
  if (!el) return;
  const list = (state.boot.notifications || []).slice(0, 3);
  if (!list.length) {
    el.innerHTML = `<div class="muted small" style="padding:8px 0">ยังไม่มีการแจ้งเตือน</div>`;
    return;
  }
  el.innerHTML = list.map((n) => `
    <div class="member-row" style="cursor:pointer" data-noti="1">
      <div class="item-icon" style="width:34px;height:34px;font-size:15px">🔔</div>
      <div class="grow">
        <div class="name" style="font-size:13px">${escapeHtml(NOTI_TEXT[n.kind] || n.kind)}</div>
        <div class="sub">${dateTime(n.created_at)}</div>
      </div>
      ${!n.read_at ? '<span class="chip primary">ใหม่</span>' : ""}
    </div>`).join("");
}

function dateTime(value) {
  const p = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(new Date(value));
  const o = {};
  for (const x of p) o[x.type] = x.value;
  return `${o.day} ${o.month} ${o.hour}:${o.minute}`;
}

function drawCharts() {
  const s = state.boot.summary || {};
  for (const c of state.charts) c.destroy();
  state.charts = [];

  const catEl = document.getElementById("chartCat");
  if (catEl && (s.expense_by_category || []).length) {
    const rows = s.expense_by_category;
    state.charts.push(new Chart(catEl, {
      type: "doughnut",
      data: {
        labels: rows.map((r) => r.name),
        datasets: [{
          data: rows.map((r) => Number(r.amount)),
          backgroundColor: rows.map((_, i) => PALETTE[i % PALETTE.length]),
          borderWidth: 0,
          hoverOffset: 4,
        }],
      },
      options: {
        cutout: "66%",
        plugins: {
          legend: { position: "bottom", labels: { boxWidth: 8, boxHeight: 8, font: { size: 11 }, padding: 12, usePointStyle: true } },
          tooltip: { callbacks: { label: (ctx) => ` ${ctx.label}: ฿${Number(ctx.raw).toLocaleString("th-TH")}` } },
        },
      },
    }));
  }

  const monthEl = document.getElementById("chartMonth");
  if (monthEl) {
    const rows = s.monthly || [];
    state.charts.push(new Chart(monthEl, {
      type: "bar",
      data: {
        labels: rows.map((r) => {
          const [, mm] = String(r.month).split("-");
          return MONTHS[Number(mm) - 1] || r.month;
        }),
        datasets: [
          { label: "รายรับ", data: rows.map((r) => Number(r.income)), backgroundColor: "#16a34a", borderRadius: 6, maxBarThickness: 16 },
          { label: "รายจ่าย", data: rows.map((r) => Number(r.expense)), backgroundColor: "#dc2626", borderRadius: 6, maxBarThickness: 16 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "bottom", labels: { boxWidth: 8, boxHeight: 8, font: { size: 11 }, usePointStyle: true } },
          tooltip: { callbacks: { label: (ctx) => ` ${ctx.dataset.label}: ฿${Number(ctx.raw).toLocaleString("th-TH")}` } },
        },
        scales: {
          x: { grid: { display: false }, ticks: { font: { size: 10 }, color: "#6b7280" } },
          y: {
            grid: { color: "#f1f5f9" },
            border: { display: false },
            ticks: { font: { size: 10 }, color: "#9ca3af", callback: (v) => Number(v).toLocaleString("th-TH") },
          },
        },
      },
    }));
  }
}

function showNotifications() {
  const list = state.boot.notifications || [];
  const html = list.length
    ? `<div class="list">${list.map((n) => `
        <div class="item" style="cursor:default">
          <div class="item-icon" style="width:36px;height:36px;font-size:16px">🔔</div>
          <div class="item-main">
            <div class="item-title" style="white-space:normal">${escapeHtml(NOTI_TEXT[n.kind] || n.kind)}</div>
            <div class="item-sub">${dateTime(n.created_at)}</div>
          </div>
          ${!n.read_at ? '<span class="chip primary">ใหม่</span>' : ""}
        </div>`).join("")}</div>`
    : emptyState("🔔", "ยังไม่มีการแจ้งเตือน");

  openSheet("การแจ้งเตือน", html);
  call("notif.read").then(() => {
    state.boot.unread = 0;
    const btn = $("#btnNoti");
    if (btn) btn.textContent = "อ่านทั้งหมดแล้ว";
    document.querySelectorAll("[data-noti] .chip").forEach((el) => el.remove());
  }).catch(() => {});
}

async function main() {
  try {
    const ok = await load();
    if (!ok) return;
  } catch (e) {
    if (e.message === "LOGIN_REQUIRED") return;
    fatal(e.message);
    return;
  }

  mountChrome({
    title: "สมุดบัญชีครอบครัว",
    active: "home",
    actionHtml: `<button class="topbar-action" id="btnTopNoti">🔔</button>`,
  });

  render();

  $("#btnTopNoti")?.addEventListener("click", showNotifications);
  $("#btnNoti")?.addEventListener("click", showNotifications);

  let last = Date.now();
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState === "visible" && Date.now() - last > 30000) {
      last = Date.now();
      try {
        await load();
        render();
      } catch (e) {
        toast(e.message, "error");
      }
    }
  });
}

main();
