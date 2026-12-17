import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const errors = [];
let jsCount = 0;
let htmlCount = 0;
let jsonCount = 0;
let webSourceCount = 0;

const skippedDirs = new Set([
  "node_modules",
  ".git",
  ".temp",
  "dist",
  "playwright-report",
  "test-results",
]);

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (skippedDirs.has(name)) continue;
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

// ---- Web HTML asset references ----
// Leading `/` resolves from `web/`; relative refs resolve beside the HTML file first,
// then from `web/public/` (Vite publishes public files at the site root).
const webRoot = join(root, "web");
const webPublicRoot = join(webRoot, "public");
const webHtmlFiles = walk(webRoot).filter((f) => f.endsWith(".html"));
for (const file of webHtmlFiles) {
  htmlCount++;
  const html = readFileSync(file, "utf8");
  const refs = [...html.matchAll(/(?:src|href)\s*=\s*["']([^"']+)["']/g)].map((m) => m[1]);
  for (const ref of refs) {
    if (/^(https?:|\/\/|data:|mailto:|#|javascript:)/i.test(ref)) continue;
    const clean = ref.split(/[?#]/)[0];
    if (!clean || clean.endsWith("/")) continue;
    let target;
    if (clean.startsWith("/")) {
      target = resolve(webRoot, `.${clean}`);
    } else {
      const beside = resolve(dirname(file), clean);
      target = existsSync(beside) ? beside : resolve(webPublicRoot, clean);
    }
    if (target !== webRoot && !target.startsWith(webRoot + sep)) {
      errors.push(`WEB HTML: ${rel(file)} references outside web/: ${ref}`);
    } else if (!existsSync(target)) {
      errors.push(`WEB HTML: ${rel(file)} missing asset: ${ref}`);
    }
  }
}

// ---- Web sources: no legacy or Chart.js references ----
const webSrcRoot = join(webRoot, "src");
const webSources = walk(webSrcRoot).filter((f) => /\.(ts|tsx)$/.test(f));
webSourceCount = webSources.length;
if (webSourceCount === 0) {
  errors.push("WEB: ไม่พบไฟล์ web/src/**/*.{ts,tsx}");
}

function isLiffReference(spec, file) {
  const clean = spec.trim().split(/[?#]/)[0];
  if (!clean) return false;
  if (/^liff\//.test(clean) || /^\/liff\//.test(clean)) return true;
  if (/^\.{1,2}\//.test(clean)) {
    const target = resolve(dirname(file), clean);
    return target === liffRoot || target.startsWith(liffRoot + sep);
  }
  return false;
}

function isLiffPathLiteral(value) {
  if (/^(?:https?:)?\/\//i.test(value)) return false;
  return /(?:^|[./\\])liff\//.test(value);
}

const importPattern = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|^\s*import\s*)["']([^"']+)["']/gm;
const newUrlPattern = /new\s+URL\(\s*["']([^"']+)["']/g;
const assetAttrPattern = /\b(?:src|href|poster)\s*=\s*["'`]([^"'`]*)/g;

for (const file of webSources) {
  const source = readFileSync(file, "utf8");

  for (const match of source.matchAll(importPattern)) {
    const spec = match[1];
    if (isLiffReference(spec, file)) {
      errors.push(`WEB: ${rel(file)} references legacy liff/: ${spec}`);
    }
    if (/(?:^|\/)chart\.(?:js|umd)(?:\.min)?(?:\.js)?(?:\/|$)/i.test(spec)) {
      errors.push(`WEB: ${rel(file)} imports Chart.js: ${spec}`);
    }
  }

  for (const match of source.matchAll(newUrlPattern)) {
    if (isLiffPathLiteral(match[1])) {
      errors.push(`WEB: ${rel(file)} resolves asset from legacy liff/: ${match[1]}`);
    }
  }

  for (const match of source.matchAll(assetAttrPattern)) {
    if (isLiffPathLiteral(match[1])) {
      errors.push(`WEB: ${rel(file)} uses asset from legacy liff/: ${match[1]}`);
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
const webPages = ["index", "tx", "debts", "debt", "settings", "admin", "onboarding"];
const webEntries = [
  "dashboard",
  "tx",
  "debts",
  "debt",
  "settings",
  "admin",
  "onboarding",
];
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
  "web/public/js/config.js",
  "vite.config.ts",
  "vitest.config.ts",
  "playwright.config.ts",
  ...webPages.map((page) => `web/${page}.html`),
  ...webEntries.map((entry) => `web/src/entries/${entry}.tsx`),
];
for (const file of required) {
  if (!existsSync(join(root, file))) errors.push(`MISSING: ${file}`);
}

if (errors.length) {
  console.error("❌ ตรวจสอบไม่ผ่าน\n");
  for (const error of errors) console.error(error + "\n");
  process.exit(1);
}

console.log(
  `✅ ผ่านทั้งหมด — JS ${jsCount} ไฟล์, HTML ${htmlCount} ไฟล์, JSON ${jsonCount} ไฟล์, web/src ${webSourceCount} ไฟล์`
);
