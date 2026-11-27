import { bootApp, call, uuid } from "./api.js";
import {
  $,
  $$,
  dateThai,
  emptyState,
  escapeHtml,
  fatal,
  money,
  mountChrome,
  setBusy,
  skeletonList,
  toast,
  todayISO,
} from "./ui.js";

const params = new URLSearchParams(location.search);
const editId = params.get("id");
const listMode = params.get("view") === "list";

const ACCOUNTS = ["เงินสด", "พร้อมเพย์", "บัญชีธนาคาร", "บัตรเครดิต", "TrueMoney"];

const state = {
  boot: null,
  mode: listMode ? "list" : "form",
  type: params.get("type") === "income" ? "income" : "expense",
  transactions: [],
  total: 0,
  offset: 0,
  filterType: "all",
  month: "",
  loading: false,
};

const PAGE_SIZE = 30;

function categoryOptions(type, selectedId = "") {
  const rows = (state.boot.categories || []).filter((c) => c.type === type || c.type === "both");
  const options = rows.map((c) => {
    const label = `${c.icon ? c.icon + " " : ""}${c.name}`;
    return `<option value="${escapeHtml(c.id)}" ${c.id === selectedId ? "selected" : ""}>${escapeHtml(label)}</option>`;
  });
  return `<option value="">ไม่ระบุ</option>${options.join("")}`;
}

function accountOptions(selected = "") {
  const rows = ACCOUNTS.map((a) => `<option value="${escapeHtml(a)}"></option>`);
  return `<datalist id="accountList">${rows.join("")}</datalist>`;
}

function formHtml(tx) {
  const type = state.type;
  return `
    <div class="card" style="margin-top:8px">
      <div class="segmented" id="typeSeg">
        <button type="button" data-type="expense" class="${type === "expense" ? "active expense" : ""}">💸 รายจ่าย</button>
        <button type="button" data-type="income" class="${type === "income" ? "active income" : ""}">💰 รายรับ</button>
      </div>

      <div class="field mt">
        <label>จำนวนเงิน</label>
        <div class="amount-input">
          <span class="baht">฿</span>
          <input id="amount" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0.00" value="${tx ? Number(tx.amount) : ""}">
        </div>
      </div>

      <div class="field">
        <label>หมวดหมู่</label>
        <select id="category">${categoryOptions(type, tx?.category_id ?? "")}</select>
      </div>

      <div class="field-row">
        <div class="field">
          <label>ช่องทาง</label>
          <input id="account" list="accountList" placeholder="เงินสด / พร้อมเพย์" value="${escapeHtml(tx?.account ?? "")}">
          ${accountOptions()}
        </div>
        <div class="field">
          <label>วันที่</label>
          <input id="date" type="date" value="${tx?.tx_date ?? todayISO()}">
        </div>
      </div>

      <div class="field" style="margin-bottom:4px">
        <label>หมายเหตุ</label>
        <input id="note" maxlength="200" placeholder="เช่น กาแฟ, ค่าข้าว, เงินเดือน" value="${escapeHtml(tx?.note ?? "")}">
      </div>
    </div>

    <div class="notice info mb">
      🔒 รายรับ–รายจ่ายของคุณเป็นส่วนตัว สมาชิกคนอื่นจะเห็นเฉพาะยอดสรุปของตัวเอง
    </div>

    <button class="btn btn-primary btn-block" id="btnSave">${editId ? "บันทึกการแก้ไข" : "บันทึกทันที"}</button>
    ${editId ? '<button class="btn btn-danger btn-block mt" id="btnDelete">ลบรายการนี้</button>' : ""}
  `;
}

function listHtml() {
  return `
    <div class="list-tabs" id="typeTabs">
      <button data-filter="all" class="${state.filterType === "all" ? "active" : ""}">ทั้งหมด</button>
      <button data-filter="income" class="${state.filterType === "income" ? "active" : ""}">รายรับ</button>
      <button data-filter="expense" class="${state.filterType === "expense" ? "active" : ""}">รายจ่าย</button>
    </div>

    <div class="card" style="padding:12px 14px">
      <div class="row-between">
        <div class="small muted">กรองตามเดือน</div>
        <div style="display:flex;gap:8px;align-items:center">
          <input id="fMonth" type="month" value="${state.month}" style="border:1.5px solid var(--line);border-radius:12px;padding:8px 10px;background:#fff">
          <button class="btn btn-ghost btn-sm" id="clearMonth" type="button">ทั้งหมด</button>
        </div>
      </div>
    </div>

    <div class="list" id="txList">${skeletonList(4)}</div>
    <div class="center mt" id="listFoot"></div>
  `;
}

function renderItems() {
  const el = $("#txList");
  const foot = $("#listFoot");
  if (!el) return;

  if (!state.transactions.length) {
    el.innerHTML = emptyState(
      "🧾",
      "ยังไม่มีรายการ",
      state.month || state.filterType !== "all" ? "ลองล้างตัวกรองหรือเปลี่ยนเดือน" : "เริ่มบันทึกรายการแรกได้เลย",
      '<a class="btn btn-primary mt" href="tx.html">บันทึกรายการ</a>',
    );
    if (foot) foot.innerHTML = "";
    return;
  }

  el.innerHTML = state.transactions.map((t) => {
    const income = t.type === "income";
    const title = t.note || t.category_name || (income ? "รายรับ" : "รายจ่าย");
    const sub = [dateThai(t.tx_date), t.category_name, t.account].filter(Boolean).join(" · ");
    return `
      <a class="item" href="tx.html?id=${t.id}">
        <div class="item-icon ${income ? "income" : "expense"}">${income ? "💰" : "💸"}</div>
        <div class="item-main">
          <div class="item-title">${escapeHtml(title)}</div>
          <div class="item-sub">${escapeHtml(sub)}</div>
        </div>
        <div class="item-right">
          <div class="amount ${income ? "income" : "expense"}">${income ? "+" : "−"}${money(t.amount)}</div>
          <div class="item-sub">${escapeHtml(t.category_name || "")}</div>
        </div>
      </a>`;
  }).join("");

  if (foot) {
    foot.innerHTML = state.transactions.length < state.total
      ? `<button class="btn btn-ghost btn-block" id="loadMore">โหลดเพิ่ม (${state.transactions.length}/${state.total})</button>`
      : `<div class="muted tiny">แสดงครบ ${state.total} รายการแล้ว</div>`;
    $("#loadMore")?.addEventListener("click", () => loadList(false));
  }
}

function monthRange(month) {
  if (!month) return {};
  const [y, m] = month.split("-").map(Number);
  const from = `${month}-01`;
  const last = new Date(y, m, 0).getDate();
  return { from, to: `${month}-${String(last).padStart(2, "0")}` };
}

async function loadList(reset = true) {
  if (state.loading) return;
  state.loading = true;

  if (reset) {
    state.offset = 0;
    state.transactions = [];
    const el = $("#txList");
    if (el) el.innerHTML = skeletonList(4);
  }

  try {
    const range = monthRange(state.month);
    const data = await call("tx.list", {
      limit: PAGE_SIZE,
      offset: state.offset,
      type: state.filterType,
      ...range,
    });
    state.transactions = reset ? data.transactions : [...state.transactions, ...data.transactions];
    state.total = Number(data.total ?? state.transactions.length);
    state.offset = state.transactions.length;
    renderItems();
  } catch (e) {
    toast(e.message, "error");
    if (reset) {
      const el = $("#txList");
      if (el) el.innerHTML = emptyState("⚠️", "โหลดรายการไม่สำเร็จ", e.message);
    }
  } finally {
    state.loading = false;
  }
}

function bindForm() {
  $$("#typeSeg button").forEach((btn) => {
    btn.addEventListener("click", () => {
      const type = btn.dataset.type;
      if (type === state.type) return;
      state.type = type;
      $$("#typeSeg button").forEach((b) => {
        b.className = b.dataset.type === type ? `active ${type}` : "";
      });
      const cat = $("#category");
      if (cat) cat.innerHTML = categoryOptions(type);
    });
  });

  $("#btnSave")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const amount = Number($("#amount")?.value);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast("กรอกจำนวนเงินให้ถูกต้อง", "error");
      $("#amount")?.focus();
      return;
    }
    if (amount > 1000000) {
      toast("จำนวนเงินเกิน 1,000,000 บาท", "error");
      return;
    }

    const payload = {
      type: state.type,
      amount,
      categoryId: $("#category")?.value || null,
      account: $("#account")?.value.trim() || null,
      note: $("#note")?.value.trim() || null,
      date: $("#date")?.value || todayISO(),
    };

    setBusy(btn, true, "กำลังบันทึก...");
    try {
      if (editId) {
        await call("tx.update", { id: editId, ...payload });
      } else {
        await call("tx.create", { ...payload, clientRequestId: uuid() });
      }
      toast("บันทึกแล้ว ✅");
      setTimeout(() => {
        location.href = editId ? "tx.html?view=list" : "index.html";
      }, 550);
    } catch (err) {
      toast(err.message, "error");
      setBusy(btn, false);
    }
  });

  $("#btnDelete")?.addEventListener("click", async (e) => {
    if (!window.confirm("ลบรายการนี้ใช่ไหม? การลบไม่สามารถย้อนกลับได้")) return;
    const btn = e.currentTarget;
    setBusy(btn, true, "กำลังลบ...");
    try {
      await call("tx.delete", { id: editId });
      toast("ลบรายการแล้ว");
      setTimeout(() => { location.href = "tx.html?view=list"; }, 450);
    } catch (err) {
      toast(err.message, "error");
      setBusy(btn, false);
    }
  });

  setTimeout(() => $("#amount")?.focus(), 250);
}

function bindList() {
  $$("#typeTabs button").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.filterType = btn.dataset.filter;
      $$("#typeTabs button").forEach((b) => {
        b.classList.toggle("active", b.dataset.filter === state.filterType);
      });
      loadList(true);
    });
  });

  $("#fMonth")?.addEventListener("change", (e) => {
    state.month = e.target.value;
    loadList(true);
  });

  $("#clearMonth")?.addEventListener("click", () => {
    state.month = "";
    const input = $("#fMonth");
    if (input) input.value = "";
    loadList(true);
  });

  loadList(true);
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
    title: state.mode === "list" ? "รายการทั้งหมด" : editId ? "แก้ไขรายการ" : "บันทึกธุรกรรม",
    back: !!editId,
    active: "tx",
  });

  if (state.mode === "list") {
    $("#app").innerHTML = listHtml();
    bindList();
    return;
  }

  if (editId) {
    try {
      const data = await call("tx.get", { id: editId });
      state.type = data.transaction.type === "income" ? "income" : "expense";
      $("#app").innerHTML = formHtml(data.transaction);
    } catch (e) {
      $("#app").innerHTML = emptyState("⚠️", "ไม่พบรายการ", e.message, '<a class="btn btn-primary mt" href="tx.html?view=list">กลับไปหน้ารายการ</a>');
      return;
    }
  } else {
    $("#app").innerHTML = formHtml(null);
  }

  bindForm();
}

main();
