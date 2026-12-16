import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const liffId = String(process.env.LIFF_ID || "").trim();
const supabaseUrl = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
const explicitApi = String(process.env.API_URL || "").trim().replace(/\/+$/, "");

if (!liffId || liffId.startsWith("REPLACE")) {
  console.error("❌ ต้องตั้งค่า LIFF_ID ใน .env ก่อน");
  process.exit(1);
}

const apiUrl = explicitApi || (supabaseUrl ? `${supabaseUrl}/functions/v1/api` : "");
if (!apiUrl || apiUrl.includes("REPLACE")) {
  console.error("❌ ต้องตั้งค่า SUPABASE_URL หรือ API_URL ใน .env ก่อน");
  process.exit(1);
}
if (!/^\d{10}-[A-Za-z0-9]+$/.test(liffId)) {
  console.warn(`⚠️  LIFF_ID รูปแบบดูไม่ปกติ: ${liffId} (ปกติเป็น 1234567890-AbCdEfGh)`);
}

const targets = [
  fileURLToPath(new URL("../liff/js/config.js", import.meta.url)),
  fileURLToPath(new URL("../web/public/js/config.js", import.meta.url)),
];

const content = `// ============================================================
// สร้างโดย scripts/configure.mjs — ห้ามใส่ secret ในไฟล์นี้
// LIFF ID และ API URL เป็นข้อมูลสาธารณะ
// ============================================================
window.APP_CONFIG = {
  LIFF_ID: ${JSON.stringify(liffId)},
  API_URL: ${JSON.stringify(apiUrl)},
};
`;

for (const target of targets) {
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content, "utf8");
}

console.log("✅ เขียน config ครบทั้งสองไฟล์แล้ว");
for (const target of targets) {
  console.log("   -", relative(root, target).replace(/\\/g, "/"));
}
console.log("   LIFF_ID :", liffId);
console.log("   API_URL :", apiUrl);
console.log("   LIFF URL:", `https://liff.line.me/${liffId}/`);
