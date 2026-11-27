import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const assetsDir = fileURLToPath(new URL("../assets/", import.meta.url));
const token = String(process.env.LINE_CHANNEL_ACCESS_TOKEN || "").trim();
let liffId = String(process.env.LIFF_ID || "").trim();
const dryRun = process.argv.includes("--dry-run");

if (!liffId || liffId.startsWith("REPLACE")) {
  if (!dryRun) {
    console.error("❌ ต้องตั้งค่า LIFF_ID ใน .env ก่อน");
    process.exit(1);
  }
  liffId = "0000000000-DRYRUN";
  console.warn("⚠️  dry-run: ใช้ LIFF_ID ตัวอย่าง (ลิงก์ใน richmenu.json จะยังใช้จริงไม่ได้)");
}
if (!dryRun && !token) {
  console.error("❌ ต้องตั้งค่า LINE_CHANNEL_ACCESS_TOKEN ใน .env ก่อน");
  process.exit(1);
}

let sharp;
try {
  sharp = (await import("sharp")).default;
} catch {
  console.error("❌ ยังไม่ได้ติดตั้ง sharp — รัน `npm install` ก่อน");
  process.exit(1);
}

const base = `https://liff.line.me/${liffId}`;

const menu = {
  size: { width: 2500, height: 1686 },
  selected: true,
  name: "Family Finance Menu",
  chatBarText: "เมนูครอบครัว",
  areas: [
    {
      bounds: { x: 0, y: 0, width: 1250, height: 843 },
      action: { type: "uri", label: "บันทึกธุรกรรม", uri: `${base}/tx.html` },
    },
    {
      bounds: { x: 1250, y: 0, width: 1250, height: 843 },
      action: { type: "uri", label: "หนี้สิน", uri: `${base}/debts.html` },
    },
    {
      bounds: { x: 0, y: 843, width: 1250, height: 843 },
      action: {
        type: "postback",
        label: "สรุปยอดหนี้",
        data: "act=summary",
        displayText: "สรุปยอดหนี้",
      },
    },
    {
      bounds: { x: 1250, y: 843, width: 1250, height: 843 },
      action: { type: "uri", label: "Dashboard", uri: `${base}/index.html` },
    },
  ],
};

const menuPath = join(assetsDir, "richmenu.json");
const pngPath = join(assetsDir, "richmenu.png");
const svgPath = join(assetsDir, "richmenu.svg");

console.log("• แปลง SVG → PNG 2500×1686 ...");
const svg = await readFile(svgPath);
const png = await sharp(svg, { density: 144 })
  .resize(2500, 1686, { fit: "fill" })
  .png({ compressionLevel: 9 })
  .toBuffer();

if (png.length > 1024 * 1024) {
  console.error(`❌ PNG ใหญ่เกิน 1 MB (${(png.length / 1024 / 1024).toFixed(2)} MB) — ลดรายละเอียดรูป`);
  process.exit(1);
}

await writeFile(pngPath, png);
await writeFile(menuPath, JSON.stringify(menu, null, 2) + "\n", "utf8");
console.log(`• เขียน assets/richmenu.png (${(png.length / 1024).toFixed(0)} KB) และ assets/richmenu.json`);

if (dryRun) {
  console.log("✅ dry-run เสร็จสิ้น — ยังไม่ได้สร้าง Rich Menu บน LINE");
  process.exit(0);
}

async function lineFetch(url, init = {}) {
  const res = await fetch(url, init);
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${init.method || "GET"} ${url} → ${res.status}\n${text}`);
  }
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

console.log("• สร้าง Rich Menu ...");
const created = await lineFetch("https://api.line.me/v2/bot/richmenu", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify(menu),
});
const richMenuId = created?.richMenuId;
if (!richMenuId) throw new Error("LINE ไม่ได้คืน richMenuId");

console.log("• อัปโหลดรูป ...");
const uploadRes = await fetch(`https://api-data.line.me/v2/bot/richmenu/${richMenuId}/content`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${token}`,
    "Content-Type": "image/png",
  },
  body: png,
});
if (!uploadRes.ok) {
  throw new Error(`อัปโหลดรูปไม่สำเร็จ → ${uploadRes.status}\n${await uploadRes.text()}`);
}

console.log("• ตั้งเป็นเมนูเริ่มต้นสำหรับทุกคน ...");
await lineFetch(`https://api.line.me/v2/bot/user/all/richmenu/${richMenuId}`, {
  method: "POST",
  headers: { Authorization: `Bearer ${token}` },
});

console.log("\n✅ สร้าง Rich Menu สำเร็จ");
console.log("   richMenuId:", richMenuId);
console.log("   ตรวจสอบ/แก้ไขได้ที่ LINE Official Account Manager → Rich menus");
