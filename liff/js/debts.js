import { bootApp, call } from "./api.js";
import {
  $,
  $$,
  dateThai,
  directionLabel,
  emptyState,
  escapeHtml,
  fatal,
  money,
  mountChrome,
  openSheet,
  setBusy,
  signedMoney,
  skeletonList,
  toast,
} from "./ui.js";

const TABS = [
  { key: "all", label: "ทั้งหมด" },
  { key: "owed_to_me", label: "เขาติดเรา" },
  { key: "i_owe", label: "เราติดเขา" },
  { key: "pending", label: "รอยืนยัน" },
  { key: "settled", label: "ปิดแล้ว" },
];

const params = new URLSearchParams(location.search);
const initialTab = TABS.some((t) => t.key === params.get("tab")) ? params.get("tab") : "all";

const state = {
  boot: null,
  tab: initialTab,
  debts: [],
  loading: false,
};

function summary() {
  return state.boot?.summary || {};
}

function heroHtml() {
  const s = summary();
  return `
    <div class="hero">
      <div class="hero-label">ยอดสุทธิ (เขาติดเรา − เราติดเขา)</div>
      <div class="hero-amount">${signedMoney(s.net ?? 0)}</div>
      <div class="hero-meta">อัปเดต ${dateThai(new Date().toISOString())}</div>
      <div class="hero-row">
        <div class="hero-mini">
          <div class="k">เขาติดเรา</div>
          <div class="v">${money(s.receivable ?? 0)}</div>
        </div>
        <div class="hero-mini">
          <div class="k">เราติดเขา</div>
          <div class="v">${money(s.payable ?? 0)}</div>
        </div>
      </div>
    </div>
  `;
}

function tabCount(key) {
  if (key === "pending") return Number(summary().pending_confirmations ?? 0);
  if (key === "all") return Number(summary().open_debts ?? 0);
  return 0;
}

function tabsHtml() {
  return `
    <div class="list-tabs" id="debtTabs">
      ${TABS.map((t) => {
        const count = tabCount(t.key);
        const suffix = t.key === "pending" && count > 0 ? ` (${count})` : "";
        return `<button data-tab="${t.key}" class="${state.tab === t.key ? "active" : ""}">${t.label}${suffix}</button>`;
      }).join("")}
    </div>
  `;
}

function debtItem(d) {
  const receivable = d.direction === "receivable";
  const status = d.status;
  const isSettled = status === "settled";
  const pending = Number(d.pending_amount ?? 0);
  const subParts = [
    d.title || "ไม่ระบุ",
    d.due_date ? `ครบกำหนด ${dateThai(d.due_date)}` : "",
  ].filter(Boolean);
  const statusBits = [];
  if (status === "disputed") statusBits.push('<span class="chip expense">โต้แย้ง</span>');
  if (status === "pending_delete") statusBits.push('<span class="chip expense">ขอลบ</span>');
  if (isSettled) statusBits.push('<span class="chip">ปิดยอด</span>');
  if (pending > 0) statusBits.push(`<span class="chip warning">รอยืนยัน ${money(pending)}</span>`);

  return `
    <a class="item" href="debt.html?id=${d.id}">
      <div class="item-icon ${receivable ? "receivable" : "payable"}">${receivable ? "🤝" : "💳"}</div>
      <div class="item-main">
        <div class="item-title">${escapeHtml(d.counterparty_name || "ไม่ทราบชื่อ")}</div>
        <div class="item-sub">${escapeHtml(subParts.join(" · "))}</div>
        ${statusBits.length ? `<div class="pill-row" style="margin-top:5px">${statusBits.join("")}</div>` : ""}
      </div>
      <div class="item-right">
        <div class="amount ${isSettled ? "" : receivable ? "receivable" : "payable"}">${money(d.balance)}</div>
        <div class="item-sub">${directionLabel(d.direction)}</div>
      </div>
    </a>
  `;
}

function listHtml() {
  if (state.loading) return skeletonList(3);
  if (!state.debts.length) {
    const messages = {
      all: ["🤝", "ยังไม่มีรายการหนี้", "สร้างรายการแรกเพื่อเริ่มติดตาม"],
      owed_to_me: ["🫱", "ยังไม่มีใครติดเรา", "เมื่อมีคนยืมเงิน เราจะแสดงที่นี่"],
      i_owe: ["💳", "เราไม่ติดใครอยู่", "ดีมาก! ไม่มีหนี้ค้างในฝั่งนี้"],
      pending: ["✅", "ไม่มีรายการรอยืนยัน", "เมื่อมีคำขอชำระหรือคำขอลบ จะแสดงที่นี่"],
      settled: ["🎉", "ยังไม่มีรายการที่ปิดแล้ว", "รายการที่ชำระครบจะย้ายมาอยู่ที่นี่"],
    };
    const [icon, title, sub] = messages[state.tab] || messages.all;
    return emptyState(icon, title, sub, state.tab === "all"
      ? '<button class="btn btn-primary mt" data-new-debt="1">สร้างรายการหนี้</button>'
      : "");
  }
  return `<div class="list">${state.debts.map(debtItem).join("")}</div>`;
}

function renderList() {
  const el = $("#debtList");
  if (el) el.innerHTML = listHtml();
}

async function loadDebts() {
  state.loading = true;
  renderList();
  try {
    const data = await call("debt.list", { tab: state.tab });
    state.debts = data.debts || [];
  } catch (e) {
    toast(e.message, "error");
    state.debts = [];
  } finally {
    state.loading = false;
    renderList();
  }
}

function newDebtSheet() {
  const others = (state.boot.members || []).filter(
    (m) => m.id !== state.boot.member.id && m.status === "active",
  );

  if (!others.length) {
    openSheet("สร้างรายการหนี้", `
      <div class="notice warning">
        ยังไม่มีสมาชิกคนอื่นในครอบครัว<br>
        ให้สมาชิกคนอื่นผูกบัญชีด้วยรหัสเชิญก่อน แล้วจึงสร้างรายการหนี้ได้
      </div>
    `);
    return;
  }

  const html = `
    <div class="segmented" id="ndDir">
      <button type="button" data-dir="owed_to_me" class="active receivable">เขามาติดเรา</button>
      <button type="button" data-dir="i_owe" class="payable">เราไปติดเขา</button>
    </div>

    <div class="notice info" id="ndHint" style="margin-top:12px">
      อีกฝ่ายจะเป็นหนี้คุณ — คุณคือฝ่ายที่ต้องได้รับเงิน
    </div>

    <div class="field mt">
      <label>คู่กรณี</label>
      <select id="ndOther">
        ${others.map((m) => `<option value="${m.id}">${escapeHtml(m.display_name)}</option>`).join("")}
      </select>
    </div>

    <div class="field">
      <label>จำนวนเงิน</label>
      <div class="amount-input">
        <span class="baht">฿</span>
        <input id="ndAmount" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0.00">
      </div>
    </div>

    <div class="field">
      <label>รายการ</label>
      <input id="ndTitle" maxlength="200" placeholder="เช่น ค่าข้าว, เงินยืม, ค่าเดินทาง">
    </div>

    <div class="field">
      <label>ครบกำหนด (ไม่บังคับ)</label>
      <input id="ndDue" type="date">
    </div>

    <div class="field">
      <label>หมายเหตุ</label>
      <textarea id="ndNote" rows="2" maxlength="500" placeholder="รายละเอียดเพิ่มเติม"></textarea>
    </div>

    <div class="notice warning mb">
      ⚡ รายการมีผลทันที และคู่กรณีจะได้รับการแจ้งเตือนทางแชท
      หากข้อมูลไม่ถูกต้องอีกฝ่ายสามารถกด “โต้แย้ง” ได้
    </div>

    <button class="btn btn-primary btn-block" id="ndSave">สร้างรายการหนี้</button>
  `;

  const { modal, body, close } = openSheet("สร้างรายการหนี้", html);
  let direction = "owed_to_me";

  $$("#ndDir button", modal).forEach((btn) => {
    btn.addEventListener("click", () => {
      direction = btn.dataset.dir;
      $$("#ndDir button", modal).forEach((b) => {
        b.className = b.dataset.dir === direction ? `active ${direction === "owed_to_me" ? "receivable" : "payable"}` : "";
      });
      const hint = $("#ndHint", modal);
      if (hint) {
        hint.textContent = direction === "owed_to_me"
          ? "อีกฝ่ายจะเป็นหนี้คุณ — คุณคือฝ่ายที่ต้องได้รับเงิน"
          : "คุณจะเป็นหนี้อีกฝ่าย — คุณคือฝ่ายที่ต้องจ่ายคืน";
      }
    });
  });

  $("#ndSave", modal)?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const amount = Number($("#ndAmount", modal)?.value);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast("กรอกจำนวนเงินให้ถูกต้อง", "error");
      $("#ndAmount", modal)?.focus();
      return;
    }

    const payload = {
      otherMemberId: $("#ndOther", modal)?.value,
      direction,
      amount,
      title: $("#ndTitle", modal)?.value.trim() || null,
      note: $("#ndNote", modal)?.value.trim() || null,
      dueDate: $("#ndDue", modal)?.value || null,
    };

    setBusy(btn, true, "กำลังสร้าง...");
    try {
      const data = await call("debt.create", payload);
      close();
      toast("สร้างรายการแล้ว ✅");
      const debtId = data?.debt?.debt_id;
      setTimeout(() => {
        location.href = debtId ? `debt.html?id=${debtId}` : "debts.html";
      }, 400);
    } catch (err) {
      toast(err.message, "error");
      setBusy(btn, false);
    }
  });
}

async function refreshSummary() {
  try {
    const s = await call("summary.get");
    state.boot.summary = s;
    const hero = $("#heroWrap");
    if (hero) hero.innerHTML = heroHtml();
  } catch {
    // summary refresh is best-effort
  }
}

async function main() {
  try {
    const boot = await bootApp();
    if (!boot) return;
    state.boot = boot;
  } catch (e) {
    if (e.message === "LOGIN_REQUIRED") return;
    fatal(e.message);
    return;
  }

  mountChrome({
    title: "หนี้สิน",
    active: "debts",
    actionHtml: '<button class="topbar-action" id="btnTopNew">＋ สร้าง</button>',
  });

  $("#app").innerHTML = `
    <div id="heroWrap">${heroHtml()}</div>
    ${tabsHtml()}
    <div id="debtList">${skeletonList(3)}</div>
    <button class="fab" id="btnNewDebt" aria-label="สร้างรายการหนี้">＋</button>
  `;

  $$("#debtTabs button").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.tab === state.tab) return;
      state.tab = btn.dataset.tab;
      $$("#debtTabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === state.tab));
      history.replaceState(null, "", state.tab === "all" ? "debts.html" : `debts.html?tab=${state.tab}`);
      loadDebts();
    });
  });

  $("#btnTopNew")?.addEventListener("click", newDebtSheet);
  $("#btnNewDebt")?.addEventListener("click", newDebtSheet);
  $("#app").addEventListener("click", (e) => {
    if (e.target.closest("[data-new-debt]")) newDebtSheet();
  });

  await loadDebts();
  refreshSummary();

  let last = Date.now();
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState === "visible" && Date.now() - last > 20000) {
      last = Date.now();
      await loadDebts();
      refreshSummary();
    }
  });
}

main();
