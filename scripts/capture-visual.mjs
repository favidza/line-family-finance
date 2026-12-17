import { chromium } from "@playwright/test";
import { createReadStream, existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const legacyRoot = join(root, "liff");
const distRoot = join(root, "dist");
const outRoot = join(root, ".temp", "visual");
const legacyOut = join(outRoot, "legacy");
const newOut = join(outRoot, "new");

const LEGACY_ORIGIN = "http://127.0.0.1:5500";
const NEW_ORIGIN = "http://127.0.0.1:5501";
const CLOCK_ISO = "2026-12-15T10:00:00+07:00";
const API_PATTERN = "**/functions/v1/api";
const EXTERNAL_PATTERN =
  /^https?:\/\/(?!127\.0\.0\.1(?::\d+)?(?:\/|$)|localhost(?::\d+)?(?:\/|$))/;

const PAGES = [
  { name: "index", path: "index.html" },
  { name: "tx", path: "tx.html" },
  { name: "debts", path: "debts.html" },
  { name: "debt", path: "debt.html?id=debt-1" },
  { name: "settings", path: "settings.html" },
  { name: "admin", path: "admin.html" },
  { name: "onboarding", path: "onboarding.html" },
];

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

const MASK_STYLE = `
  *, *::before, *::after {
    animation: none !important;
    transition: none !important;
    caret-color: transparent !important;
  }
  .chart-wrap, .chart-wrap * {
    visibility: hidden !important;
  }
`;

const READY_SELECTOR = {
  index: "#recentList .item",
  tx: "#btnSave",
  debts: "#debtList .item",
  debt: "h3.card-title",
  settings: "#btnHelp",
  admin: "#btnCopyCode",
  onboarding: "#obSubmit",
};

const ME_ID = "member-1";
const OTHER_ID = "member-2";
const DEBT_ID = "debt-1";

const fixtures = {
  family: { id: "family-1", name: "ครอบครัวสุขสันต์", invite_code: "FAMILY68" },
  members: [
    {
      id: ME_ID,
      family_id: "family-1",
      display_name: "นัท",
      picture_url: null,
      role: "admin",
      status: "active",
      created_at: "2026-01-01T04:00:00.000Z",
      last_seen_at: "2026-12-15T02:00:00.000Z",
    },
    {
      id: OTHER_ID,
      family_id: "family-1",
      display_name: "สมชาย",
      picture_url: null,
      role: "member",
      status: "active",
      created_at: "2026-02-01T04:00:00.000Z",
      last_seen_at: null,
    },
  ],
  categories: [
    { id: "cat-1", family_id: "family-1", name: "อาหาร", type: "expense", icon: "🍜", sort_order: 1 },
    { id: "cat-2", family_id: "family-1", name: "เดินทาง", type: "expense", icon: "🚌", sort_order: 2 },
    { id: "cat-3", family_id: "family-1", name: "เงินเดือน", type: "income", icon: "💰", sort_order: 3 },
    { id: "cat-4", family_id: "family-1", name: "อื่น ๆ", type: "both", icon: "📦", sort_order: 4 },
  ],
  summary: {
    member_id: ME_ID,
    receivable: 800,
    payable: 300,
    net: 500,
    month: { start: "2026-12-01", income: 25000, expense: 1250, balance: 23750 },
    top_debtors: [{ debt_id: DEBT_ID, name: "สมชาย", amount: 800, due_date: "2026-12-20" }],
    top_creditors: [],
    expense_by_category: [
      { name: "อาหาร", amount: 750 },
      { name: "เดินทาง", amount: 500 },
    ],
    monthly: [
      { month: "2026-07", income: 23000, expense: 11000 },
      { month: "2026-08", income: 23000, expense: 12500 },
      { month: "2026-09", income: 23000, expense: 9800 },
      { month: "2026-10", income: 24000, expense: 13200 },
      { month: "2026-11", income: 24000, expense: 11800 },
      { month: "2026-12", income: 25000, expense: 1250 },
    ],
    pending_confirmations: 1,
    open_debts: 2,
  },
  notifications: [
    {
      id: "noti-1",
      member_id: ME_ID,
      kind: "settle_request",
      payload: {},
      read_at: null,
      created_at: "2026-12-15T02:30:00.000Z",
    },
    {
      id: "noti-2",
      member_id: ME_ID,
      kind: "debt_created",
      payload: {},
      read_at: "2026-12-14T04:00:00.000Z",
      created_at: "2026-12-14T03:00:00.000Z",
    },
  ],
  transactions: [
    {
      id: "tx-1",
      member_id: ME_ID,
      type: "expense",
      amount: 50,
      category_id: "cat-1",
      category_name: "อาหาร",
      account: "เงินสด",
      note: "ข้าวกลางวัน",
      tx_date: "2026-12-15",
      created_at: "2026-12-15T03:00:00.000Z",
    },
    {
      id: "tx-2",
      member_id: ME_ID,
      type: "income",
      amount: 25000,
      category_id: "cat-3",
      category_name: "เงินเดือน",
      account: "บัญชีธนาคาร",
      note: "เงินเดือน ธ.ค.",
      tx_date: "2026-12-10",
      created_at: "2026-12-10T03:00:00.000Z",
    },
    {
      id: "tx-3",
      member_id: ME_ID,
      type: "expense",
      amount: 120,
      category_id: "cat-2",
      category_name: "เดินทาง",
      account: "พร้อมเพย์",
      note: "ค่า BTS",
      tx_date: "2026-12-08",
      created_at: "2026-12-08T03:00:00.000Z",
    },
  ],
  debts: [
    {
      id: DEBT_ID,
      title: "ค่าอาหารทริป",
      status: "active",
      creditor_id: ME_ID,
      debtor_id: OTHER_ID,
      balance: 800,
      due_date: "2026-12-20",
      note: null,
      created_at: "2026-12-01T04:00:00.000Z",
      created_by: ME_ID,
      direction: "receivable",
      counterparty_id: OTHER_ID,
      counterparty_name: "สมชาย",
      counterparty_picture: null,
      is_party: true,
      pending_amount: 0,
    },
    {
      id: "debt-2",
      title: "ค่าตั๋วเครื่องบิน",
      status: "settled",
      creditor_id: OTHER_ID,
      debtor_id: ME_ID,
      balance: 0,
      due_date: null,
      note: null,
      created_at: "2026-11-01T04:00:00.000Z",
      created_by: OTHER_ID,
      direction: "payable",
      counterparty_id: OTHER_ID,
      counterparty_name: "สมชาย",
      counterparty_picture: null,
      is_party: true,
      pending_amount: 0,
    },
  ],
  debtDetail: null,
};

fixtures.debtDetail = {
  debt: fixtures.debts[0],
  creditor: { id: ME_ID, name: "นัท", picture_url: null },
  debtor: { id: OTHER_ID, name: "สมชาย", picture_url: null },
  entries: [],
  requests: [],
};

function ok(data) {
  return { ok: true, data };
}

function respond(action, payload, url) {
  switch (action) {
    case "bootstrap": {
      if (/\/onboarding\.html(?:[?#]|$)/.test(url)) {
        return {
          ok: false,
          code: "NOT_REGISTERED",
          message: "ยังไม่ได้ผูกบัญชีกับครอบครัว",
          profile: { name: "นัท" },
        };
      }
      return ok({
        member: fixtures.members[0],
        family: fixtures.family,
        members: fixtures.members,
        categories: fixtures.categories,
        summary: fixtures.summary,
        unread: 1,
        notifications: fixtures.notifications,
        today: "2026-12-15",
        recent_transactions: fixtures.transactions.slice(0, 5),
      });
    }
    case "tx.list": {
      const offset = Number.isFinite(Number(payload.offset)) ? Number(payload.offset) : 0;
      const limit = Number.isFinite(Number(payload.limit))
        ? Number(payload.limit)
        : fixtures.transactions.length;
      return ok({
        transactions: fixtures.transactions.slice(offset, offset + limit),
        total: fixtures.transactions.length,
      });
    }
    case "summary.get":
      return ok(fixtures.summary);
    case "debt.list":
      return ok({ debts: fixtures.debts });
    case "debt.detail":
      return ok(fixtures.debtDetail);
    case "admin.disputes":
      return ok({ disputes: [] });
    case "notif.list":
      return ok({ notifications: fixtures.notifications });
    case "notif.read":
      return ok({ read: true });
    default:
      return { ok: false, code: "UNKNOWN_ACTION", message: "action ไม่ถูกต้อง" };
  }
}

function startStaticServer(rootDir, port) {
  return new Promise((resolvePromise, rejectPromise) => {
    const server = createServer((req, res) => {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      let pathname;
      try {
        pathname = decodeURIComponent(url.pathname);
      } catch {
        res.writeHead(400).end("bad request");
        return;
      }
      if (pathname === "/") pathname = "/index.html";
      const file = resolve(rootDir, "." + pathname);
      if (file !== rootDir && !file.startsWith(rootDir + sep)) {
        res.writeHead(403).end("forbidden");
        return;
      }
      if (!existsSync(file) || !statSync(file).isFile()) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(`404 not found: ${pathname}`);
        return;
      }
      res.writeHead(200, {
        "Content-Type": MIME[extname(file).toLowerCase()] || "application/octet-stream",
        "Cache-Control": "no-store",
      });
      createReadStream(file).pipe(res);
    });
    server.on("error", rejectPromise);
    server.listen(port, "127.0.0.1", () => resolvePromise(server));
  });
}

function closeServer(server) {
  return new Promise((resolvePromise) => {
    if (!server) {
      resolvePromise();
      return;
    }
    server.close(() => resolvePromise());
  });
}

async function waitForServer(url, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 150));
  }
  throw new Error(`Static server did not respond at ${url}: ${lastError?.message ?? "timeout"}`);
}

async function installRoutes(page) {
  await page.route(EXTERNAL_PATTERN, async (route) => {
    const request = route.request();
    const url = request.url();
    if (url.includes("/functions/v1/")) {
      await route.fulfill({
        status: 404,
        contentType: "application/json; charset=utf-8",
        body: JSON.stringify({ ok: false, code: "UNKNOWN_ACTION" }),
      });
      return;
    }
    const type = request.resourceType();
    if (type === "script") {
      const body = /chart/i.test(url)
        ? "window.Chart = function Chart() { return { destroy: function () {} }; };"
        : "/* external script stubbed for visual parity */";
      await route.fulfill({
        status: 200,
        contentType: "application/javascript; charset=utf-8",
        body,
      });
      return;
    }
    if (type === "stylesheet") {
      await route.fulfill({ status: 200, contentType: "text/css; charset=utf-8", body: "" });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/octet-stream", body: "" });
  });

  await page.route(API_PATTERN, async (route) => {
    const request = route.request();
    let body = null;
    try {
      body = request.postDataJSON();
    } catch {
      body = null;
    }
    const record = body && typeof body === "object" ? body : {};
    const action = typeof record.action === "string" ? record.action : "";
    const payload =
      record.payload && typeof record.payload === "object" && !Array.isArray(record.payload)
        ? record.payload
        : {};
    let frameUrl = "";
    try {
      frameUrl = request.frame()?.url() ?? "";
    } catch {
      frameUrl = "";
    }
    const envelope = respond(action, payload, frameUrl);
    await route.fulfill({
      status: 200,
      contentType: "application/json; charset=utf-8",
      body: JSON.stringify(envelope),
    });
  });
}

async function capturePage(browser, spec, source) {
  const origin = source === "legacy" ? LEGACY_ORIGIN : NEW_ORIGIN;
  const dir = source === "legacy" ? legacyOut : newOut;
  const url = `${origin}/${spec.path}`;
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "th-TH",
    timezoneId: "Asia/Bangkok",
    deviceScaleFactor: 1,
    colorScheme: "light",
    reducedMotion: "reduce",
  });

  try {
    await context.addInitScript(() => {
      const profile = {
        userId: "U_TEST_USER",
        displayName: "นัท",
        pictureUrl: "",
        statusMessage: "",
      };
      window.liff = {
        init: () => Promise.resolve(),
        isLoggedIn: () => true,
        getIDToken: () => "test-token",
        getProfile: () => Promise.resolve(profile),
        login: () => undefined,
        logout: () => undefined,
      };
    });

    const page = await context.newPage();
    const chartRequests = [];
    page.on("request", (request) => {
      if (/chart\.(?:js|umd)/i.test(request.url())) chartRequests.push(request.url());
    });
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await installRoutes(page);
    await page.clock.setFixedTime(new Date(CLOCK_ISO));

    await page.goto(url, { waitUntil: "load", timeout: 30_000 });
    await page.waitForSelector(READY_SELECTOR[spec.name], { state: "visible", timeout: 20_000 });
    await page.waitForLoadState("networkidle", { timeout: 20_000 });
    await page.evaluate(async () => {
      try {
        await document.fonts.ready;
      } catch {
        // fonts API unavailable; continue with the system fallback
      }
    });
    await page.addStyleTag({ content: MASK_STYLE });
    await page.evaluate(
      () => new Promise((resolvePromise) => requestAnimationFrame(() => resolvePromise())),
    );

    if (source === "new" && chartRequests.length > 0) {
      throw new Error(`${spec.name}: new page requested Chart.js (${chartRequests.join(", ")})`);
    }

    await page.screenshot({
      path: join(dir, `${spec.name}.png`),
      fullPage: true,
      animations: "disabled",
      caret: "hide",
    });
    console.log(`captured ${source} ${spec.name}${pageErrors.length ? ` (page errors: ${pageErrors.join("; ")})` : ""}`);
  } finally {
    await context.close();
  }
}

async function main() {
  if (!existsSync(join(distRoot, "index.html"))) {
    throw new Error("dist/ is missing — run `npm run build` before `npm run test:visual`.");
  }

  rmSync(outRoot, { recursive: true, force: true });
  mkdirSync(legacyOut, { recursive: true });
  mkdirSync(newOut, { recursive: true });

  let legacyServer = null;
  let newServer = null;
  let browser = null;

  try {
    legacyServer = await startStaticServer(legacyRoot, 5500);
    newServer = await startStaticServer(distRoot, 5501);
    await Promise.all([
      waitForServer(`${LEGACY_ORIGIN}/index.html`),
      waitForServer(`${NEW_ORIGIN}/index.html`),
    ]);

    browser = await chromium.launch();
    for (const spec of PAGES) {
      await capturePage(browser, spec, "legacy");
      await capturePage(browser, spec, "new");
    }
  } finally {
    if (browser) await browser.close();
    await Promise.all([closeServer(legacyServer), closeServer(newServer)]);
  }

  console.log(`Captured ${PAGES.length} legacy and ${PAGES.length} new screenshots in .temp/visual.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
