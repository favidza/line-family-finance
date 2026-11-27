/**
 * Google Sheets mirror for LINE Family Finance
 * ------------------------------------------------------------
 * Source of truth อยู่ที่ Supabase (Postgres)
 * สคริปต์นี้ดึงข้อมูลจาก Edge Function `sheets-export` มาแสดง
 * แบบอ่านอย่างเดียว (one-way mirror) ทุก 6 ชั่วโมง
 *
 * วิธีติดตั้ง: ดู docs/SETUP.md หัวข้อ "Google Sheets mirror"
 */

const PROPS = PropertiesService.getScriptProperties();

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("สมุดบัญชีครอบครัว")
    .addItem("ซิงก์ข้อมูลตอนนี้", "syncMirror")
    .addItem("ติดตั้งตัวซิงก์ทุก 6 ชั่วโมง", "installTrigger")
    .addItem("ลบตัวซิงก์อัตโนมัติ", "removeTriggers")
    .addToUi();
}

function installTrigger() {
  removeTriggers();
  ScriptApp.newTrigger("syncMirror").timeBased().everyHours(6).create();
  SpreadsheetApp.getActiveSpreadsheet().toast("ติดตั้งตัวซิงก์ทุก 6 ชั่วโมงแล้ว");
}

function removeTriggers() {
  ScriptApp.getProjectTriggers().forEach((trigger) => {
    if (trigger.getHandlerFunction() === "syncMirror") {
      ScriptApp.deleteTrigger(trigger);
    }
  });
}

function config_() {
  const url = String(PROPS.getProperty("SUPABASE_URL") || "").replace(/\/+$/, "");
  const secret = String(PROPS.getProperty("MIRROR_SECRET") || "");
  if (!url || !secret) {
    throw new Error("ตั้งค่า SUPABASE_URL และ MIRROR_SECRET ใน Script Properties ก่อน");
  }
  return { endpoint: `${url}/functions/v1/sheets-export`, secret };
}

function spreadsheet_() {
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) {
    PROPS.setProperty("SPREADSHEET_ID", active.getId());
    return active;
  }
  const id = PROPS.getProperty("SPREADSHEET_ID");
  if (!id) throw new Error("ไม่พบ Spreadsheet — เปิดสคริปต์จาก Google Sheet แล้วรัน syncMirror หนึ่งครั้ง");
  return SpreadsheetApp.openById(id);
}

function toDate_(value) {
  if (!value) return "";
  const s = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(`${s}T00:00:00+07:00`);
  const d = new Date(s);
  return isNaN(d.getTime()) ? s : d;
}

function padRow_(row, width) {
  const out = row.slice(0, width);
  while (out.length < width) out.push("");
  return out;
}

function writeTable_(ss, name, headers, rows) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  sheet.clear();

  const headerRange = sheet.getRange(1, 1, 1, headers.length);
  headerRange
    .setValues([headers])
    .setFontWeight("bold")
    .setFontColor("#ffffff")
    .setBackground("#1e3a8a")
    .setHorizontalAlignment("center");

  if (rows.length) {
    sheet
      .getRange(2, 1, rows.length, headers.length)
      .setValues(rows.map((row) => padRow_(row, headers.length)));
  }

  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, Math.max(rows.length + 1, 2), headers.length).setVerticalAlignment("middle");
  sheet.autoResizeColumns(1, headers.length);

  // จำกัดความกว้างไม่ให้กว้างเกินไป
  for (let i = 1; i <= headers.length; i++) {
    const width = sheet.getColumnWidth(i);
    if (width > 320) sheet.setColumnWidth(i, 320);
    if (width < 90) sheet.setColumnWidth(i, 90);
  }
  return sheet;
}

function syncMirror() {
  const { endpoint, secret } = config_();
  const res = UrlFetchApp.fetch(endpoint, {
    method: "get",
    headers: { "x-mirror-secret": secret },
    muteHttpExceptions: true,
  });

  const code = res.getResponseCode();
  const text = res.getContentText();
  if (code !== 200) {
    throw new Error(`Supabase ตอบ ${code}: ${text.slice(0, 300)}`);
  }

  const payload = JSON.parse(text);
  if (!payload.ok) throw new Error("Supabase ตอบ ok=false");

  const data = payload.data || {};
  const ss = spreadsheet_();

  const memberName = new Map((data.members || []).map((m) => [m.id, m.display_name]));
  const familyName = new Map((data.families || []).map((f) => [f.id, f.name]));
  const categoryName = new Map((data.categories || []).map((c) => [c.id, c.name]));
  const name = (map, id) => map.get(id) || "";

  writeTable_(ss, "Families",
    ["id", "ชื่อครอบครัว", "สร้างเมื่อ"],
    (data.families || []).map((f) => [f.id, f.name, toDate_(f.created_at)]));

  writeTable_(ss, "Members",
    ["id", "family_id", "ครอบครัว", "ชื่อที่แสดง", "บทบาท", "สถานะ", "สร้างเมื่อ", "ใช้งานล่าสุด"],
    (data.members || []).map((m) => [
      m.id, m.family_id, name(familyName, m.family_id), m.display_name,
      m.role === "admin" ? "หัวหน้าครอบครัว" : "สมาชิก",
      m.status === "active" ? "ใช้งาน" : "ระงับ",
      toDate_(m.created_at), toDate_(m.last_seen_at),
    ]));

  writeTable_(ss, "Categories",
    ["id", "ชื่อหมวด", "ประเภท", "ไอคอน", "ค่าเริ่มต้น"],
    (data.categories || []).map((c) => [
      c.id, c.name, c.type === "income" ? "รายรับ" : c.type === "expense" ? "รายจ่าย" : "ทั้งสอง", c.icon || "", c.is_default ? "ใช่" : "",
    ]));

  writeTable_(ss, "Debts",
    ["id", "เจ้าหนี้", "ลูกหนี้", "รายการ", "สถานะ", "ยอดคงเหลือ", "ยอดรวมที่เพิ่ม", "ชำระแล้ว", "ครบกำหนด", "สร้างเมื่อ"],
    (data.debt_balances || []).map((d) => [
      d.id, name(memberName, d.creditor_id), name(memberName, d.debtor_id),
      d.title || "", d.status, Number(d.balance || 0), Number(d.total_charges || 0),
      Number(d.total_paid || 0), toDate_(d.due_date), toDate_(d.created_at),
    ]));

  writeTable_(ss, "DebtEntries",
    ["id", "debt_id", "ประเภท", "จำนวน", "สถานะ", "ผู้แจ้ง", "ผู้ยืนยัน", "หมายเหตุ", "เหตุผลที่ปฏิเสธ", "สร้างเมื่อ", "ยืนยันเมื่อ"],
    (data.debt_entries || []).map((e) => [
      e.id, e.debt_id,
      e.kind === "charge" ? "เพิ่มยอด" : "ชำระเงิน",
      Number(e.amount || 0), e.status,
      name(memberName, e.requested_by), name(memberName, e.responded_by),
      e.note || "", e.reject_reason || "",
      toDate_(e.created_at), toDate_(e.responded_at),
    ]));

  writeTable_(ss, "DebtRequests",
    ["id", "debt_id", "ประเภท", "ผู้ขอ", "เหตุผล", "สถานะ", "ผู้ตอบ", "หมายเหตุผล", "สร้างเมื่อ", "ตอบเมื่อ"],
    (data.debt_requests || []).map((r) => [
      r.id, r.debt_id,
      r.kind === "delete" ? "ขอลบ" : "โต้แย้ง",
      name(memberName, r.requested_by), r.reason || "", r.status,
      name(memberName, r.responded_by), r.response_note || "",
      toDate_(r.created_at), toDate_(r.responded_at),
    ]));

  const txRows = (data.transactions || []).filter((t) => !t.deleted_at).map((t) => [
    t.id, name(memberName, t.member_id),
    t.type === "income" ? "รายรับ" : "รายจ่าย",
    Number(t.amount || 0),
    name(categoryName, t.category_id), t.account || "", t.note || "",
    toDate_(t.tx_date), toDate_(t.created_at),
  ]);
  writeTable_(ss, "Transactions",
    ["id", "สมาชิก", "ประเภท", "จำนวน", "หมวด", "ช่องทาง", "หมายเหตุ", "วันที่", "สร้างเมื่อ"],
    txRows);

  // ---- Meta ----
  let meta = ss.getSheetByName("Meta");
  if (!meta) meta = ss.insertSheet("Meta");
  meta.clear();
  meta.getRange(1, 1, 1, 2).setValues([["รายการ", "ค่า"]])
    .setFontWeight("bold").setFontColor("#ffffff").setBackground("#1e3a8a");
  meta.setFrozenRows(1);
  meta.getRange(2, 1, 7, 2).setValues([
    ["ซิงก์ล่าสุด", toDate_(payload.generated_at)],
    ["Families", (data.families || []).length],
    ["Members", (data.members || []).length],
    ["Debts", (data.debt_balances || []).length],
    ["Debt entries", (data.debt_entries || []).length],
    ["Debt requests", (data.debt_requests || []).length],
    ["Transactions", txRows.length],
  ]);
  meta.autoResizeColumns(1, 2);

  SpreadsheetApp.flush();

  const message = `ซิงก์สำเร็จ ${new Date().toLocaleString("th-TH")} · สมาชิก ${(data.members || []).length} · หนี้ ${(data.debt_balances || []).length} · รายการ ${txRows.length}`;
  console.log(message);
  try {
    ss.toast(message, "สมุดบัญชีครอบครัว", 8);
  } catch (e) {
    // toast ใช้ไม่ได้ใน time-driven trigger
  }
  return message;
}
