const THAI_MONTHS = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
];

export function $(selector, root = document) {
  return root.querySelector(selector);
}

export function $$(selector, root = document) {
  return [...root.querySelectorAll(selector)];
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function money(value) {
  const n = Number(value ?? 0);
  return "฿" + n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function signedMoney(value) {
  const n = Number(value ?? 0);
  const sign = n > 0 ? "+" : n < 0 ? "−" : "";
  return sign + money(Math.abs(n));
}

export function bkkParts(value) {
  const d = value ? new Date(value) : new Date();
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const out = {};
  for (const p of fmt.formatToParts(d)) out[p.type] = p.value;
  return out;
}

export function dateThai(value) {
  if (!value) return "ไม่ระบุ";
  const s = String(value);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${Number(m[3])} ${THAI_MONTHS[Number(m[2]) - 1]} ${Number(m[1]) + 543}`;
  const p = bkkParts(s);
  return `${Number(p.day)} ${THAI_MONTHS[Number(p.month) - 1]} ${Number(p.year) + 543}`;
}

export function dateTimeThai(value) {
  if (!value) return "ไม่ระบุ";
  const p = bkkParts(value);
  return `${Number(p.day)} ${THAI_MONTHS[Number(p.month) - 1]} ${Number(p.year) + 543} · ${p.hour}:${p.minute}`;
}

export function todayISO() {
  const p = bkkParts();
  return `${p.year}-${p.month}-${p.day}`;
}

export function initials(name) {
  const s = String(name ?? "").trim();
  return s ? s.slice(0, 1).toUpperCase() : "?";
}

export function avatarHtml(name, picture, size = 38) {
  if (picture) {
    return `<img class="avatar" src="${escapeHtml(picture)}" alt="" style="width:${size}px;height:${size}px">`;
  }
  return `<div class="avatar" style="width:${size}px;height:${size}px">${escapeHtml(initials(name))}</div>`;
}

export function mountChrome({ title, back = false, active = "", actionHtml = "" }) {
  const top = document.createElement("header");
  top.className = "topbar";
  top.innerHTML = `
    ${back ? '<button class="back-btn" id="navBack" aria-label="ย้อนกลับ">‹</button>' : ""}
    <h1>${escapeHtml(title)}</h1>
    ${actionHtml}
  `;
  document.body.prepend(top);
  if (back) {
    $("#navBack").addEventListener("click", () => history.back());
  }

  const nav = document.createElement("nav");
  nav.className = "tabbar";
  nav.innerHTML = `
    <a class="tab ${active === "home" ? "active" : ""}" href="index.html"><span class="ico">🏠</span>หน้าหลัก</a>
    <a class="tab ${active === "debts" ? "active" : ""}" href="debts.html"><span class="ico">🤝</span>หนี้สิน</a>
    <a class="tab" href="tx.html"><span class="tab-plus">＋</span></a>
    <a class="tab ${active === "tx" ? "active" : ""}" href="tx.html?view=list"><span class="ico">📋</span>รายการ</a>
    <a class="tab ${active === "settings" ? "active" : ""}" href="settings.html"><span class="ico">⚙️</span>ตั้งค่า</a>
  `;
  document.body.append(nav);
}

let toastTimer = null;
export function toast(message, type = "ok") {
  let el = $("#appToast");
  if (!el) {
    el = document.createElement("div");
    el.id = "appToast";
    el.className = "toast";
    document.body.append(el);
  }
  el.textContent = message;
  el.className = `toast show${type === "error" ? " error" : ""}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.className = "toast";
  }, 2800);
}

export function openSheet(title, html) {
  const modal = document.createElement("div");
  modal.className = "modal";
  modal.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true">
      <div class="sheet-head">
        <div class="sheet-title">${escapeHtml(title)}</div>
        <button class="sheet-close" type="button" aria-label="ปิด">✕</button>
      </div>
      <div class="sheet-body">${html}</div>
    </div>
  `;
  document.body.append(modal);
  const close = () => modal.remove();
  $(".sheet-close", modal).addEventListener("click", close);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) close();
  });
  return { modal, close, body: $(".sheet-body", modal) };
}

export function confirmAction(message) {
  return window.confirm(message);
}

export function setBusy(button, busy, label) {
  if (!button) return;
  if (busy) {
    button.dataset.label = button.textContent;
    button.disabled = true;
    button.textContent = label || "กำลังบันทึก...";
  } else {
    button.disabled = false;
    button.textContent = button.dataset.label || label || button.textContent;
  }
}

const STATUS = {
  active: { label: "ใช้งาน", cls: "primary" },
  settled: { label: "ปิดยอด", cls: "" },
  disputed: { label: "โต้แย้ง", cls: "expense" },
  pending_delete: { label: "ขอลบ", cls: "expense" },
  cancelled: { label: "ยกเลิก", cls: "" },
  pending: { label: "รอยืนยัน", cls: "warning" },
  confirmed: { label: "ยืนยันแล้ว", cls: "income" },
  rejected: { label: "ปฏิเสธ", cls: "expense" },
  approved: { label: "อนุมัติ", cls: "income" },
  expired: { label: "หมดอายุ", cls: "" },
};

export function statusChip(status) {
  const s = STATUS[status] || { label: status, cls: "" };
  return `<span class="chip ${s.cls}">${escapeHtml(s.label)}</span>`;
}

export function statusLabel(status) {
  return (STATUS[status] || { label: status }).label;
}

export function typeLabel(type) {
  return type === "income" ? "รายรับ" : "รายจ่าย";
}

export function directionLabel(direction) {
  return direction === "receivable" ? "เขาติดเรา" : "เราติดเขา";
}

export function skeletonList(count = 3) {
  return Array.from({ length: count }).map(() =>
    `<div class="skeleton" style="height:68px;margin-bottom:10px"></div>`
  ).join("");
}

export function emptyState(icon, title, sub = "", actionHtml = "") {
  return `
    <div class="empty">
      <span class="ico">${icon}</span>
      <p class="bold">${escapeHtml(title)}</p>
      ${sub ? `<p>${escapeHtml(sub)}</p>` : ""}
      ${actionHtml}
    </div>
  `;
}

export function fatal(message) {
  const main = $("#app");
  if (main) {
    main.innerHTML = `
      <div class="card" style="margin-top:40px">
        <div class="center" style="font-size:38px">⚠️</div>
        <h2 class="center" style="font-size:18px;margin:10px 0 6px">เปิดแอปไม่สำเร็จ</h2>
        <p class="center muted small">${escapeHtml(message)}</p>
        <div class="notice info mt">ตรวจสอบการตั้งค่า LIFF_ID / API_URL ใน <b>liff/js/config.js</b> และเปิดผ่านลิงก์ LIFF เท่านั้น</div>
      </div>
    `;
  }
  const chrome = $("#chrome");
  if (chrome) chrome.innerHTML = "";
}
