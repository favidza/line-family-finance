import { bootApp, logoutLiff } from "./api.js";
import {
  $,
  avatarHtml,
  dateThai,
  escapeHtml,
  fatal,
  mountChrome,
  openSheet,
  toast,
} from "./ui.js";

const state = { boot: null };

function roleChip(role) {
  return role === "admin"
    ? '<span class="chip primary">หัวหน้าครอบครัว</span>'
    : '<span class="chip">สมาชิก</span>';
}

function copyText(text) {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text);
  }
  return new Promise((resolve, reject) => {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    try {
      document.execCommand("copy");
      resolve();
    } catch (e) {
      reject(e);
    } finally {
      area.remove();
    }
  });
}

function render() {
  const boot = state.boot;
  const me = boot.member;
  const family = boot.family || {};
  const members = boot.members || [];
  const isAdmin = me.role === "admin";

  $("#app").innerHTML = `
    <div class="card" style="margin-top:8px">
      <div style="display:flex;align-items:center;gap:14px">
        ${avatarHtml(me.display_name, me.picture_url, 56)}
        <div class="grow">
          <div style="font-size:19px;font-weight:700">${escapeHtml(me.display_name)}</div>
          <div class="pill-row" style="margin-top:5px">
            ${roleChip(me.role)}
            <span class="chip">ใช้งานตั้งแต่ ${dateThai(me.created_at)}</span>
          </div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="row-between mb">
        <div class="card-title" style="margin:0">${escapeHtml(family.name || "ครอบครัว")}</div>
        <span class="chip">${members.filter((m) => m.status === "active").length} สมาชิก</span>
      </div>

      ${isAdmin && family.invite_code ? `
        <div class="field" style="margin-bottom:8px">
          <label>รหัสเชิญสำหรับสมาชิกใหม่</label>
          <div style="display:flex;gap:8px">
            <input id="inviteCode" value="${escapeHtml(family.invite_code)}" readonly
              style="font-weight:700;letter-spacing:0.1em;text-align:center;background:var(--primary-soft);color:var(--primary)">
            <button class="btn btn-ghost" id="btnCopyInvite" type="button" style="flex:none">คัดลอก</button>
          </div>
          <div class="hint">ส่งรหัสนี้ให้สมาชิกในครอบครัวเพื่อผูกบัญชี (สูงสุด 12 คน)</div>
        </div>
      ` : `
        <div class="notice info" style="margin-bottom:8px">
          รหัสเชิญดูแลโดยหัวหน้าครอบครัว — สอบถามได้จากเจ้าของบัญชี
        </div>
      `}

      ${isAdmin ? `
        <a class="btn btn-primary btn-block mt" href="admin.html">จัดการครอบครัว</a>
      ` : ""}
    </div>

    <div class="card">
      <h3 class="card-title">สมาชิกในครอบครัว</h3>
      ${members.map((m) => `
        <div class="member-row">
          ${avatarHtml(m.display_name, m.picture_url, 38)}
          <div class="grow">
            <div class="name">${escapeHtml(m.display_name)}${m.id === me.id ? " (คุณ)" : ""}</div>
            <div class="sub">${m.role === "admin" ? "หัวหน้าครอบครัว" : "สมาชิก"}${m.status === "suspended" ? " · ถูกระงับ" : ""}</div>
          </div>
          ${m.status === "suspended" ? '<span class="chip expense">ระงับ</span>' : '<span class="chip income">ใช้งาน</span>'}
        </div>
      `).join("")}
    </div>

    <div class="card" style="padding:8px 14px">
      <button class="member-row" id="btnHelp" style="width:100%;background:none;border:none;cursor:pointer;text-align:left">
        <div class="item-icon" style="width:38px;height:38px;font-size:17px">💬</div>
        <div class="grow">
          <div class="name">วิธีใช้ผ่านแชท</div>
          <div class="sub">พิมพ์คำสั่งสั้น ๆ ใน LINE</div>
        </div>
        <div class="chev">›</div>
      </button>
      <a class="member-row" href="debts.html" style="text-decoration:none;color:inherit">
        <div class="item-icon" style="width:38px;height:38px;font-size:17px">🤝</div>
        <div class="grow">
          <div class="name">รายการหนี้ทั้งหมด</div>
          <div class="sub">ดูยอดค้างและประวัติ</div>
        </div>
        <div class="chev">›</div>
      </a>
      <button class="member-row" id="btnLogout" style="width:100%;background:none;border:none;cursor:pointer;text-align:left">
        <div class="item-icon" style="width:38px;height:38px;font-size:17px;background:var(--expense-soft)">🚪</div>
        <div class="grow">
          <div class="name" style="color:var(--expense)">ออกจากระบบ LINE</div>
          <div class="sub">กลับเข้าสู่ระบบใหม่เมื่อเปิดแอปอีกครั้ง</div>
        </div>
      </button>
    </div>

    <div class="center tiny muted mt" style="padding-bottom:10px;line-height:1.8">
      LINE Family Finance · v1.0.0<br>
      ข้อมูลหลักเก็บใน Supabase และสำรองไป Google Sheets
    </div>
  `;

  $("#btnCopyInvite")?.addEventListener("click", async () => {
    try {
      await copyText(family.invite_code);
      toast("คัดลอกรหัสเชิญแล้ว ✅");
    } catch {
      toast("คัดลอกไม่สำเร็จ กรุณากดค้างเพื่อคัดลอก", "error");
    }
  });

  $("#btnHelp")?.addEventListener("click", showHelp);
  $("#btnLogout")?.addEventListener("click", () => {
    if (window.confirm("ออกจากระบบ LINE ใช่ไหม?")) logoutLiff();
  });
}

function showHelp() {
  const rows = [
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
  openSheet("วิธีใช้ผ่านแชท", `
    <div class="notice info mb">
      พิมพ์ข้อความเหล่านี้ในแชทกับ LINE Official Account ได้เลย
      ระบบจะแสดงการ์ดยืนยันก่อนบันทึกทุกครั้ง
    </div>
    <div class="card" style="padding:4px 14px;box-shadow:none;border:1px solid var(--line)">
      ${rows.map(([cmd, desc]) => `
        <div class="kv" style="padding:10px 0;border-bottom:1px solid var(--line)">
          <span class="k" style="font-family:monospace;color:var(--primary);font-weight:700">${escapeHtml(cmd)}</span>
          <span class="v">${escapeHtml(desc)}</span>
        </div>
      `).join("")}
    </div>
    <div class="small muted mt">
      หลังพิมพ์คำสั่ง ระบบจะสร้างการ์ด “ตรวจสอบก่อนบันทึก” ให้กดยืนยัน
      และสามารถกด “จำคำนี้” เพื่อใช้คำสั่งเดิมครั้งต่อไปได้
    </div>
  `);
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

  mountChrome({ title: "ตั้งค่า", active: "settings" });
  render();
}

main();
