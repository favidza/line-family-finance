import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const errors = [];
let jsCount = 0;
let htmlCount = 0;
let jsonCount = 0;

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".git" || name === ".temp") continue;
    const full = join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function rel(file) {
  return file.slice(root.length).replace(/^[/\\]/, "");
}

// ---- JavaScript syntax ----
const jsFiles = walk(join(root, "liff", "js")).filter((f) => f.endsWith(".js"));
for (const file of jsFiles) {
  jsCount++;
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) {
    errors.push(`JS: ${rel(file)}\n${result.stderr.trim()}`);
  }
}

// ---- HTML asset references ----
const liffRoot = join(root, "liff");
const htmlFiles = walk(liffRoot).filter((f) => f.endsWith(".html"));
for (const file of htmlFiles) {
  htmlCount++;
  const html = readFileSync(file, "utf8");
  const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  for (const ref of refs) {
    if (/^(https?:|data:|mailto:|#|javascript:)/i.test(ref)) continue;
    const clean = ref.split(/[?#]/)[0];
    if (!clean || clean.endsWith("/")) continue;
    const target = resolve(join(file, ".."), clean);
    if (!target.startsWith(liffRoot + sep) && target !== liffRoot) {
      errors.push(`HTML: ${rel(file)} references outside liff/: ${ref}`);
    } else if (!existsSync(target)) {
      errors.push(`HTML: ${rel(file)} missing asset: ${ref}`);
    }
  }
}

// ---- JSON files ----
const jsonFiles = walk(root).filter((f) => f.endsWith(".json"));
for (const file of jsonFiles) {
  jsonCount++;
  try {
    JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    errors.push(`JSON: ${rel(file)} — ${e.message}`);
  }
}

// ---- required project files ----
const required = [
  "liff/index.html",
  "liff/js/config.js",
  "supabase/config.toml",
  "supabase/migrations/20261126000100_init.sql",
  "supabase/migrations/20261126000200_views.sql",
  "supabase/migrations/20261126000300_functions.sql",
  "supabase/migrations/20261126000400_security.sql",
  "supabase/functions/api/index.ts",
  "supabase/functions/line-webhook/index.ts",
  "assets/richmenu.svg",
  "scripts/setup-family.sql",
];
for (const file of required) {
  if (!existsSync(join(root, file))) errors.push(`MISSING: ${file}`);
}

if (errors.length) {
  console.error("❌ ตรวจสอบไม่ผ่าน\n");
  for (const error of errors) console.error(error + "\n");
  process.exit(1);
}

console.log(`✅ ผ่านทั้งหมด — JS ${jsCount} ไฟล์, HTML ${htmlCount} ไฟล์, JSON ${jsonCount} ไฟล์`);
