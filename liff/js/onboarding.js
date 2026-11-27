import { callRaw, getProfile, initLiff } from "./api.js";
import { $, escapeHtml, toast } from "./ui.js";

const state = { profile: null, busy: false };

function shell(inner) {
  $("#app").innerHTML = `<div style="width:100%">${inner}</div>`;
}

function renderFatal(message) {
  shell(`
    <div class="center" style="padding-top:8vh">
      <div style="font-size:46px">⚠️</div>
      <h1 style="font-size:22px;margin:10px 0 6px">เปิดแอปไม่สำเร็จ</h1>
      <p class="sub">${escapeHtml(message)}</p>
      <div class="card">
        <div class="notice info" style="text-align:left">
          ตรวจสอบว่าได้ตั้งค่า <b>LIFF_ID</b> และ <b>API_URL</b> ใน
          <b>liff/js/config.js</b> แล้ว และเปิดแอปผ่านลิงก์ LIFF ของ LINE
        </div>
      </div>
    </div>
  `);
}

function formHtml(profile) {
  const name = profile?.displayName || "";
  return `
    <div class="text-center" style="text-align:center">
      <div class="logo">🏠</div>
      <h1>สมุดบัญชีครอบครัว</h1>
      <p class="sub">จดรายรับ–รายจ่าย และหนี้สองฝั่ง<br>ในที่เดียว สำหรับคนในครอบครัว</p>
    </div>

    <div class="card">
      <div class="row-between mb">
        <div class="bold">ผูกบัญชีกับครอบครัว</div>
        <span class="chip primary">ครั้งแรกครั้งเดียว</span>
      </div>

      <div class="field">
        <label>ชื่อที่ใช้แสดงในครอบครัว</label>
        <input id="obName" maxlength="40" placeholder="เช่น นัท" value="${escapeHtml(name)}">
        <div class="hint">ชื่อนี้ต้องไม่ซ้ำกับสมาชิกคนอื่น</div>
      </div>

      <div class="field">
        <label>รหัสเชิญของครอบครัว</label>
        <input id="obCode" maxlength="32" placeholder="เช่น FAMILY68" autocapitalize="characters"
          style="text-transform:uppercase;letter-spacing:0.08em;font-weight:700">
        <div class="hint">ขอรหัสได้จากหัวหน้าครอบครัว (คนแรกที่ผูกบัญชี)</div>
      </div>

      <div class="notice danger" id="obError" hidden></div>

      <button class="btn btn-primary btn-block mt" id="obSubmit">ผูกบัญชีและเริ่มใช้งาน</button>
    </div>

    <details class="mt small muted" style="padding:0 4px">
      <summary style="cursor:pointer">ยังไม่มีรหัสเชิญ / เพิ่งติดตั้งครั้งแรก?</summary>
      <div class="card" style="margin-top:10px">
        <ol style="margin:0;padding-left:18px;line-height:1.8">
          <li>หัวหน้าครอบครัวรันสคริปต์ <b>scripts/setup-family.sql</b> ใน Supabase SQL Editor</li>
          <li>จดรหัสเชิญที่สคริปต์สร้างให้</li>
          <li>สมาชิกทุกคนกรอกรหัสเดียวกันนี้</li>
          <li>คนแรกที่ผูกบัญชีจะได้สิทธิ์ <b>หัวหน้าครอบครัว (admin)</b> โดยอัตโนมัติ</li>
        </ol>
      </div>
    </details>
  `;
}

function bindForm() {
  const submit = async () => {
    if (state.busy) return;
    const name = $("#obName")?.value.trim() || "";
    const code = $("#obCode")?.value.trim() || "";
    const errorEl = $("#obError");

    if (!code) {
      if (errorEl) {
        errorEl.textContent = "กรุณากรอกรหัสเชิญของครอบครัว";
        errorEl.hidden = false;
      }
      return;
    }

    state.busy = true;
    const btn = $("#obSubmit");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "กำลังผูกบัญชี...";
    }
    if (errorEl) errorEl.hidden = true;

    try {
      const res = await callRaw("auth.register", { name, code });
      if (!res?.ok) {
        if (errorEl) {
          errorEl.textContent = res?.message || "ผูกบัญชีไม่สำเร็จ";
          errorEl.hidden = false;
        }
        state.busy = false;
        if (btn) {
          btn.disabled = false;
          btn.textContent = "ผูกบัญชีและเริ่มใช้งาน";
        }
        return;
      }

      const member = res.data?.member;
      const family = res.data?.family;
      shell(`
        <div class="center" style="padding-top:10vh">
          <div style="font-size:52px">🎉</div>
          <h1 style="font-size:24px;margin:12px 0 4px">ยินดีต้อนรับ!</h1>
          <p class="sub">${escapeHtml(member?.display_name || name)}<br>${escapeHtml(family?.name || "ครอบครัวของคุณ")}</p>
          <div class="card">
            <div class="notice info">ผูกบัญชีสำเร็จ กำลังพาเข้าแอป...</div>
          </div>
        </div>
      `);
      setTimeout(() => { location.replace("index.html"); }, 900);
    } catch (e) {
      if (errorEl) {
        errorEl.textContent = e.message;
        errorEl.hidden = false;
      }
      state.busy = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = "ผูกบัญชีและเริ่มใช้งาน";
      }
    }
  };

  $("#obSubmit")?.addEventListener("click", submit);
  $("#obCode")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") submit();
  });
  setTimeout(() => $("#obCode")?.focus(), 300);
}

async function main() {
  try {
    await initLiff();
  } catch (e) {
    renderFatal(e.message);
    return;
  }

  let res;
  try {
    res = await callRaw("bootstrap");
  } catch (e) {
    renderFatal(e.message);
    return;
  }

  if (res?.ok) {
    location.replace("index.html");
    return;
  }

  if (res?.code !== "NOT_REGISTERED") {
    renderFatal(res?.message || "ไม่สามารถตรวจสอบบัญชีได้");
    return;
  }

  const profile = (await getProfile()) || res.profile || null;
  state.profile = profile;
  shell(formHtml(profile));
  bindForm();
  if (profile?.displayName) {
    setTimeout(() => $("#obCode")?.focus(), 350);
  }
}

main();
