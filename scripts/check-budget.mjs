import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const dist = join(root, "dist");
const BUDGET_BYTES = 120 * 1024;

if (!existsSync(dist) || !statSync(dist).isDirectory()) {
  console.error("dist/ not found — run `npm run build` first.");
  process.exit(1);
}

function attr(tag, name) {
  const match = tag.match(
    new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"),
  );
  return match ? (match[1] ?? match[2] ?? match[3] ?? "") : null;
}

function parsePage(html) {
  const entries = [];
  const preloads = [];

  for (const tag of html.match(/<script\b[^>]*>/gi) ?? []) {
    if ((attr(tag, "type") ?? "").toLowerCase() !== "module") continue;
    const src = attr(tag, "src");
    if (src) entries.push(src);
  }

  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const rel = (attr(tag, "rel") ?? "").toLowerCase().split(/\s+/);
    if (!rel.includes("modulepreload")) continue;
    const href = attr(tag, "href");
    if (href) preloads.push(href);
  }

  return { entries, preloads };
}

function localAssetPath(url) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return null;
  const clean = url.split(/[?#]/)[0].replace(/^\.\//, "").replace(/^\//, "");
  return resolve(dist, clean);
}

const gzipCache = new Map();

function gzipSize(file) {
  if (!gzipCache.has(file)) {
    gzipCache.set(file, gzipSync(readFileSync(file)).length);
  }
  return gzipCache.get(file);
}

function kb(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

const htmlFiles = readdirSync(dist)
  .filter((name) => name.toLowerCase().endsWith(".html"))
  .sort();

if (htmlFiles.length === 0) {
  console.error("No dist/*.html files found — run `npm run build` first.");
  process.exit(1);
}

const failures = [];
let totalRows = 0;

for (const name of htmlFiles) {
  const html = readFileSync(join(dist, name), "utf8");
  const { entries, preloads } = parsePage(html);

  const entryFiles = new Set();
  const sharedFiles = new Set();

  for (const url of entries) {
    const file = localAssetPath(url);
    if (!file) continue;
    if (!existsSync(file)) {
      failures.push(`${name}: module script not found: ${url}`);
      continue;
    }
    entryFiles.add(file);
  }
  for (const url of preloads) {
    const file = localAssetPath(url);
    if (!file) continue;
    if (!existsSync(file)) {
      failures.push(`${name}: modulepreload not found: ${url}`);
      continue;
    }
    if (!entryFiles.has(file)) sharedFiles.add(file);
  }

  if (entryFiles.size === 0) {
    failures.push(`${name}: no module entry script found`);
  }

  const sharedBytes = [...sharedFiles].reduce((sum, file) => sum + gzipSize(file), 0);
  const entryBytes = [...entryFiles].reduce((sum, file) => sum + gzipSize(file), 0);
  const totalBytes = sharedBytes + entryBytes;

  console.log(
    `${name}: shared ${kb(sharedBytes)} + entry ${kb(entryBytes)} = ${kb(totalBytes)} gzip ` +
      `(${totalBytes} / ${BUDGET_BYTES} bytes)`,
  );

  if (totalBytes > BUDGET_BYTES) {
    failures.push(
      `${name}: initial JS ${totalBytes} bytes exceeds budget ${BUDGET_BYTES} bytes (${kb(totalBytes)} > ${kb(BUDGET_BYTES)})`,
    );
  }
  totalRows += 1;
}

const chartPattern = /chart\.(?:js|umd)/i;
const assetsDir = join(dist, "assets");
const jsFiles = existsSync(assetsDir)
  ? readdirSync(assetsDir)
      .filter((name) => name.toLowerCase().endsWith(".js"))
      .map((name) => join(assetsDir, name))
  : [];

const scanned = [
  ...htmlFiles.map((name) => join(dist, name)),
  ...jsFiles,
];

for (const file of scanned) {
  const text = readFileSync(file, "utf8");
  const match = text.match(chartPattern);
  if (match) {
    failures.push(
      `${relative(root, file)}: contains forbidden Chart.js reference (${match[0]})`,
    );
  }
}

console.log(`Checked ${totalRows} pages and ${scanned.length} files for Chart.js references.`);

if (failures.length > 0) {
  console.error("\nBudget check FAILED:");
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log("\nBundle budget OK (≤ 120 KB gzip per page, no Chart.js).");
