# React + TypeScript Frontend Rewrite Implementation Plan

**Goal:** Replace the seven legacy LIFF pages with a React + TypeScript + Vite multi-page frontend that looks and behaves the same, keeps every URL and Rich Menu link working, loads faster, and deploys from `dist/` to GitHub Pages without touching Supabase data or the backend API.

**Architecture:** Vite multi-page build under `web/`; one HTML entry per legacy path; shared React tree (`AppShell`, `ToastProvider`, `Sheet`, SVG charts) and a typed API client. A 30-second `sessionStorage` bootstrap cache with stale-while-revalidate makes page/tab navigation feel instant. Chart.js is replaced by small SVG charts. The legacy `liff/` folder stays byte-for-byte untouched as the rollback target.

**Tech Stack:** React 19 + TypeScript (strict) + Vite (MPA), Vitest + Testing Library + jsdom, Playwright for E2E/visual checks, Node 24, GitHub Pages, Supabase Edge Functions/Postgres unchanged.

**Spec:** `docs/superpowers/specs/2026-12-12-line-chat-react-rewrite-design.md` §5.1, §7, §8.

**Worktree/branch:** `C:\Users\Wachirawit\.local\share\opencode\worktree\5d63d2\react-frontend`, branch `react-frontend`, based on `line-chat-fix` @ `ee996bf`.

---

## Global Constraints

These bind every task.

1. **Do not modify** `liff/**`, `assets/**`, `scripts/deploy-richmenu.mjs`, `supabase/migrations/**`, `supabase/functions/**`, or any page path. After every task, `git diff --stat ee996bf..HEAD -- liff assets` must be empty.
2. **Preserve exact UI:** same Thai copy, icon order, class names, CSS variables, topbar/tabbar markup, hero/stat/list/chip/sheet/toast structure, and query-string semantics.
3. **No client-side router.** Navigation is `<a href>` or `window.location` to the seven `.html` files. Read query strings with `URLSearchParams`.
4. **Runtime config is public only.** `web/public/js/config.js` exposes `LIFF_ID` and `API_URL`, exactly like `liff/js/config.js`. Never add secrets or service keys.
5. **No Chart.js, no `<canvas>`.** Use the SVG charts from Task 6.
6. **TypeScript strict.** No `any` in exported signatures. API actions are typed through `ApiActions`.
7. **TDD.** Each task starts with a failing test, then implementation, then targeted test + `npm run typecheck`, then commit.
8. **Keep backend green:** `npm run test:functions` stays 56/56 and `npm run check` passes.
9. **Performance budget:** initial JS ≤ 120 KB gzip per page; no `chart.js` in `dist`; dashboard LCP target < 1.5 s on simulated 4G (measured locally).
10. **Visual parity** at 390×844. Charts are the only allowed visual delta; chrome, spacing, typography, and copy must match.
11. **Do not print secrets or tokens** in logs, tests, commits, or the final report.
12. **Legacy stays deployable:** `liff/` is the rollback. Do not delete or rewrite it.

---

## File Map

```
web/
  index.html  tx.html  debts.html  debt.html
  settings.html  admin.html  onboarding.html
  public/
    .nojekyll
    js/config.js                 # window.APP_CONFIG (public values)
  src/
    entries/
      dashboard.tsx  tx.tsx  debts.tsx  debt.tsx
      settings.tsx  admin.tsx  onboarding.tsx
    app/
      mount.tsx  AppShell.tsx  ToastProvider.tsx  Sheet.tsx
      ErrorBoundary.tsx  prefetch.ts
    components/
      Avatar.tsx  Chip.tsx  EmptyState.tsx  FatalPage.tsx
      Field.tsx  Notice.tsx  Skeleton.tsx
      charts/
        chartMath.ts  DoughnutChart.tsx  MonthlyBarChart.tsx
    hooks/
      useBootstrap.ts  useVisibilityRefresh.ts
    lib/
      api.ts  bootstrapCache.ts  clipboard.ts  config.ts
      csv.ts  format.ts  labels.ts  liff.ts  navigation.ts
      types.ts  uuid.ts
    pages/
      DashboardPage.tsx  TxPage.tsx  DebtsPage.tsx  DebtPage.tsx
      SettingsPage.tsx  AdminPage.tsx  OnboardingPage.tsx
      txLogic.ts  debtsLogic.ts  debtLogic.ts  adminLogic.ts
    styles/style.css
    test/
      setup.ts  fixtures.ts  mockLiff.ts
e2e/
  apiMock.ts  fixtures.ts  smoke.spec.ts  tx-flow.spec.ts
scripts/
  capture-visual.mjs  compare-visual.mjs  check-budget.mjs
  configure.mjs  check.mjs  serve-liff.mjs   # last two modified
vite.config.ts
vitest.config.ts
playwright.config.ts
tsconfig.json
package.json
```

---

## Task Index

1. Scaffold Vite + React + TS multi-page app
2. Port design tokens, types, Thai formatting, and labels
3. Typed LIFF + API client
4. Bootstrap cache + `useBootstrap` + visibility refresh
5. Shared shell, toast, sheet, and UI primitives
6. SVG charts (doughnut + monthly bars)
7. Dashboard page
8. Transaction form/list/edit page
9. Debts list + create sheet
10. Debt detail + actions
11. Settings page
12. Admin page + CSV/JSON export
13. Onboarding page
14. Entry wiring, config, skeletons, URL audit, idle prefetch
15. Playwright E2E, visual parity harness, bundle budget
16. Pages workflow, `configure.mjs`, `check.mjs`, README
17. Final verification, review, and merge preparation

---

## Task 1: Scaffold Vite + React + TS multi-page app

**Files:**
- Modify: `package.json`, `package-lock.json`, `.gitignore` (add `dist/`)
- Create: `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `web/src/test/setup.ts`
- Create: `web/index.html`, `web/tx.html`, `web/debts.html`, `web/debt.html`, `web/settings.html`, `web/admin.html`, `web/onboarding.html`
- Create: `web/src/entries/dashboard.tsx`, `tx.tsx`, `debts.tsx`, `debt.tsx`, `settings.tsx`, `admin.tsx`, `onboarding.tsx`
- Create: `web/src/app/mount.tsx`, `web/src/pages/DashboardPage.tsx` … `OnboardingPage.tsx` (temporary “page under construction” components, replaced in Tasks 7–13)

**Interfaces:**
```ts
// web/src/app/mount.tsx
export function mountPage(node: React.ReactNode): void;

// web/src/entries/dashboard.tsx
mountPage(<DashboardPage />);
```

**Step 1 — install dependencies and add scripts**

Run:
```powershell
npm install react react-dom
npm install -D vite @vitejs/plugin-react typescript @types/react @types/react-dom @types/node `
  vitest @testing-library/react @testing-library/jest-dom @testing-library/user-event jsdom `
  @playwright/test pixelmatch pngjs @types/pngjs
```

Add these scripts to `package.json` (keep the existing scripts):
```json
{
  "dev": "vite",
  "build": "vite build",
  "preview:web": "vite preview --port 5501 --strictPort",
  "typecheck": "tsc --noEmit",
  "test:web": "vitest run",
  "test:web:watch": "vitest",
  "test:e2e": "playwright test",
  "test:visual": "node scripts/capture-visual.mjs && node scripts/compare-visual.mjs",
  "check:budget": "node scripts/check-budget.mjs",
  "verify": "npm run check && npm run typecheck && npm run test:web && npm run test:functions && npm run build && npm run check:budget"
}
```

**Step 2 — create the configs**

`tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "isolatedModules": true,
    "resolveJsonModule": true,
    "types": ["vite/client", "node"]
  },
  "include": ["web/src", "web/*.d.ts", "vite.config.ts", "vitest.config.ts", "playwright.config.ts"]
}
```

`vite.config.ts`:
```ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const web = fileURLToPath(new URL("./web", import.meta.url));
const outDir = fileURLToPath(new URL("./dist", import.meta.url));

export default defineConfig({
  root: web,
  base: "./",
  plugins: [react()],
  build: {
    outDir,
    emptyOutDir: true,
    target: "es2020",
    rollupOptions: {
      input: {
        index: resolve(web, "index.html"),
        tx: resolve(web, "tx.html"),
        debts: resolve(web, "debts.html"),
        debt: resolve(web, "debt.html"),
        settings: resolve(web, "settings.html"),
        admin: resolve(web, "admin.html"),
        onboarding: resolve(web, "onboarding.html")
      }
    }
  }
});
```

`vitest.config.ts`:
```ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["web/src/test/setup.ts"],
    include: ["web/src/**/*.test.{ts,tsx}"],
    restoreMocks: true
  }
});
```

`web/src/test/setup.ts`:
```ts
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  sessionStorage.clear();
  localStorage.clear();
});
```

**Step 3 — create the seven HTML entries**

Each file keeps the legacy `<head>` values and skeleton. The React root replaces `<main id="app">` with `<div id="root">`. Example `web/index.html`:
```html
<!doctype html>
<html lang="th">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#f4f6fb">
  <title>สมุดบัญชีครอบครัว</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="preconnect" href="https://static.line-scdn.net">
  <link rel="preconnect" href="https://tytuskieuaktukvgeyfi.supabase.co" crossorigin>
  <link rel="stylesheet" href="/src/styles/style.css">
</head>
<body>
  <div id="root">
    <main class="page">
      <div class="skeleton" style="height:190px;border-radius:26px;margin-top:12px"></div>
      <div class="skeleton" style="height:90px;margin-top:14px"></div>
      <div class="skeleton" style="height:220px;margin-top:14px"></div>
    </main>
  </div>
  <script src="https://static.line-scdn.net/liff/edge/2/sdk.js"></script>
  <script src="js/config.js"></script>
  <script type="module" src="/src/entries/dashboard.tsx"></script>
</body>
</html>
```

Per-page values:

| File | Title | Body / skeleton | Entry |
|---|---|---|---|
| `index.html` | `สมุดบัญชีครอบครัว` | `#f4f6fb`; 190/90/220 skeletons | `dashboard.tsx` |
| `tx.html` | `บันทึกธุรกรรม` | `#f4f6fb`; one 330 skeleton | `tx.tsx` |
| `debts.html` | `หนี้สิน` | `#f4f6fb`; 90/74/74 skeletons | `debts.tsx` |
| `debt.html` | `รายละเอียดหนี้` | `#f4f6fb`; 190 (radius 26)/250 | `debt.tsx` |
| `settings.html` | `ตั้งค่า` | `#f4f6fb`; 120/200 | `settings.tsx` |
| `admin.html` | `จัดการครอบครัว` | `#f4f6fb`; 200/200 | `admin.tsx` |
| `onboarding.html` | `ผูกบัญชีครอบครัว` | body class `onboarding`, `#eef4ff`; 300 (radius 24) | `onboarding.tsx` |

Use the exact skeleton styles from the legacy files. Do not add Chart.js. Keep `js/config.js` before the module entry.

**Step 4 — create mount + temporary pages**

`web/src/app/mount.tsx`:
```tsx
import { createRoot } from "react-dom/client";
import type { ReactNode } from "react";

export function mountPage(node: ReactNode): void {
  const el = document.getElementById("root");
  if (!el) throw new Error("missing #root");
  createRoot(el).render(node);
}
```

Each entry is four lines:
```tsx
import { mountPage } from "../app/mount";
import { DashboardPage } from "../pages/DashboardPage";

mountPage(<DashboardPage />);
```

Temporary page components render `<main className="page"><div className="skeleton" style="height:200px;margin-top:12px" /></main>` and are replaced in Tasks 7–13.

**Step 5 — write the failing smoke test**

`web/src/app/mount.test.tsx`:
```tsx
import { describe, expect, it } from "vitest";
import { mountPage } from "./mount";

describe("mountPage", () => {
  it("renders into #root and replaces the skeleton", () => {
    document.body.innerHTML = '<div id="root"><main class="page">skeleton</main></div>';
    mountPage(<div>hello</div>);
    expect(document.querySelector("#root")?.textContent).toContain("hello");
    expect(document.querySelector("#root")?.textContent).not.toContain("skeleton");
  });
});
```

**Step 6 — run and verify**
```powershell
npm run test:web -- web/src/app/mount.test.tsx   # FAIL: cannot find module
npm run typecheck
npm run build
Get-ChildItem dist/*.html | Select-Object Name
```
Expected after implementation: test passes; `dist/` contains all seven HTML files; typecheck passes.

**Step 7 — commit**
```powershell
git add package.json package-lock.json .gitignore tsconfig.json vite.config.ts vitest.config.ts web
git commit -m "chore(web): scaffold Vite React TypeScript multi-page app"
```

**Review focus:** Vite `base: "./"`; all seven entries registered; no Chart.js; `#root` replacement; no changes under `liff/`.

---

## Task 2: Port design tokens, types, Thai formatting, and labels

**Files:**
- Create: `web/src/styles/style.css` (copy of `liff/css/style.css` + chart styles appended)
- Create: `web/src/lib/types.ts`, `web/src/lib/format.ts`, `web/src/lib/labels.ts`
- Create: `web/src/lib/format.test.ts`, `web/src/lib/labels.test.ts`

**Interfaces:**
```ts
// format.ts
export const THAI_MONTHS: readonly string[];
export function money(value: unknown): string;
export function signedMoney(value: unknown): string;
export function bkkParts(value?: string | Date): Record<string, string>;
export function dateThai(value?: string | null): string;
export function dateTimeThai(value?: string | null): string;
export function dateTimeShort(value: string): string; // "15 Dec 14:30"
export function todayISO(): string;
export function initials(name?: string | null): string;
export function monthRange(month: string): { from?: string; to?: string };

// labels.ts
export function typeLabel(type: "income" | "expense"): string;
export function directionLabel(direction: "receivable" | "payable"): string;
export function statusLabel(status: string): string;
export interface StatusChipInfo { label: string; tone: "" | "primary" | "income" | "expense" | "warning" }
export function statusChip(status: string): StatusChipInfo;
```

**Step 1 — copy CSS exactly**

```powershell
Copy-Item liff/css/style.css web/src/styles/style.css
```
Then append only these chart helpers (existing rules unchanged):
```css
.chart-svg { width: 100%; height: 100%; display: block; }
.chart-legend { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px 14px; margin-top: 8px; }
.chart-legend span { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; color: var(--muted); }
.chart-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; flex: none; }
```

**Step 2 — write failing tests**

`format.test.ts` must assert:
- `money(50) === "฿50.00"`, `money("1234.5") === "฿1,234.50"`, `money(null) === "฿0.00"`.
- `signedMoney(1200) === "+฿1,200.00"`, `signedMoney(-300) === "−฿300.00"`, `signedMoney(0) === "฿0.00"`.
- `dateThai("2026-12-05") === "5 ธ.ค. 2569"`, `dateThai(null) === "ไม่ระบุ"`.
- `dateThai("2026-12-04T17:30:00Z") === "5 ธ.ค. 2569"` (Bangkok).
- `dateTimeThai("2026-12-05T07:05:00Z") === "5 ธ.ค. 2569 · 14:05"`.
- `dateTimeShort("2026-12-05T07:05:00Z") === "05 Dec 14:05"`.
- `todayISO()` with `vi.setSystemTime(new Date("2026-12-31T17:30:00Z"))` returns `"2027-01-01"`.
- `initials("นัท") === "น"` (Thai slice; do not uppercase), `initials("") === "?"`.
- `monthRange("2026-02")` → `{ from: "2026-02-01", to: "2026-02-28" }`; `monthRange("2028-02")` → `2028-02-29`; `monthRange("")` → `{}`.

`labels.test.ts` asserts `typeLabel("income") === "รายรับ"`, `statusLabel("pending_delete") === "ขอลบ"`, `directionLabel("payable") === "เราติดเขา"`, and unknown statuses return the raw status.

**Step 3 — implement**

Copy the exact legacy logic from `liff/js/ui.js` for `money`, `signedMoney`, `bkkParts`, `dateThai`, `dateTimeThai`, `todayISO`, `initials`, and from `liff/js/dashboard.js` for `dateTimeShort`. Preserve the `−` (U+2212) sign and Thai Buddhist year `+543`. `dateThai` must check the **end-anchored** regex `^(\d{4})-(\d{2})-(\d{2})$` before parsing as a Date, so date-only strings do not shift timezone and timestamp strings use Bangkok conversion (the legacy unanchored regex misread timestamps as date-only; anchoring is the intended behavior).

`types.ts` defines at minimum:
```ts
export type Role = "admin" | "member";
export type MemberStatus = "active" | "suspended";
export type TxType = "income" | "expense";
export type DebtStatus = "active" | "settled" | "disputed" | "pending_delete" | "cancelled";
export type DebtDirection = "receivable" | "payable";

export interface Member { id: string; family_id: string; display_name: string; picture_url: string | null; role: Role; status: MemberStatus; created_at: string; last_seen_at: string | null; }
export interface Family { id: string; name: string; invite_code?: string; }
export interface Category { id: string; family_id: string; name: string; type: TxType | "both"; icon: string | null; sort_order: number; }
export interface MonthTotals { start: string; income: number | string; expense: number | string; balance: number | string; }
export interface Summary { member_id: string; receivable: number | string; payable: number | string; net: number | string; month: MonthTotals; prev_month?: MonthTotals; top_debtors: TopDebtor[]; top_creditors: TopDebtor[]; expense_by_category: { name: string; amount: number | string }[]; monthly: { month: string; income: number | string; expense: number | string }[]; pending_confirmations: number | string; open_debts: number | string; }
export interface TopDebtor { debt_id: string; name: string; amount: number | string; due_date: string | null; }
export interface Notification { id: string; member_id?: string; kind: string; payload?: unknown; read_at: string | null; created_at: string; }
export interface Transaction { id: string; member_id: string; type: TxType; amount: number | string; category_id: string | null; category_name?: string | null; account: string | null; note: string | null; tx_date: string; source?: string; created_at: string; }
export interface Bootstrap { member: Member; family: Family; members: Member[]; categories: Category[]; summary: Summary; unread: number; notifications: Notification[]; today: string; recent_transactions?: Transaction[]; }
export interface Debt { id: string; title: string | null; status: DebtStatus; creditor_id: string; debtor_id: string; balance: number | string; due_date: string | null; note?: string | null; created_at: string; created_by: string; direction?: DebtDirection; counterparty_id?: string; counterparty_name?: string; counterparty_picture?: string | null; is_party?: boolean; pending_amount?: number | string; }
export interface DebtEntry { id: string; kind: "charge" | "settlement"; amount: number | string; status: "pending" | "confirmed" | "rejected" | "cancelled" | string; requested_by: string; requested_by_name?: string; responded_by?: string | null; responded_by_name?: string | null; note?: string | null; reject_reason?: string | null; created_at: string; }
export interface DebtRequest { id: string; kind: "delete" | "dispute"; status: "pending" | "approved" | "rejected" | string; requested_by: string; requested_by_name?: string; reason?: string | null; response_note?: string | null; created_at: string; }
export interface DebtDetail { debt: Debt; creditor: { id: string; name: string; picture_url?: string | null }; debtor: { id: string; name: string; picture_url?: string | null }; entries: DebtEntry[]; requests: DebtRequest[]; }
```

`ApiActions` is added in Task 3.

**Step 4 — run and commit**
```powershell
npm run test:web -- web/src/lib/format.test.ts web/src/lib/labels.test.ts
npm run typecheck
git add web/src/styles web/src/lib
git commit -m "feat(web): port design tokens, types, and Thai formatting"
```

**Review focus:** `dateThai` date-only regex; `−` vs `-`; Buddhist year; CSS byte-parity for existing rules; no `liff/` edits.

---

## Task 3: Typed LIFF + API client

**Files:**
- Create: `web/src/global.d.ts`, `web/src/lib/config.ts`, `web/src/lib/liff.ts`, `web/src/lib/api.ts`, `web/src/lib/navigation.ts`, `web/src/lib/uuid.ts`
- Modify: `web/src/lib/types.ts` (add payloads + `ApiActions` + response types)
- Create: `web/src/lib/api.test.ts`, `web/src/lib/liff.test.ts`, `web/src/lib/navigation.test.ts`
- Create: `web/src/test/mockLiff.ts`

**Interfaces:**
```ts
// config.ts
export function configReady(): boolean;

// liff.ts
export function liffReady(): boolean;
export function initLiff(): Promise<void>;
export function getProfile(): Promise<{ userId: string; displayName: string; pictureUrl?: string } | null>;
export function logoutLiff(): void;

// api.ts
export class ApiError extends Error { readonly code: string; }
export interface Envelope<T> { ok: boolean; data?: T; code?: string; message?: string; profile?: { name?: string; picture?: string } }
export function callRaw<T = unknown>(action: string, payload?: unknown): Promise<Envelope<T>>;
export function call<A extends keyof ApiActions>(action: A, payload?: ApiActions[A]["payload"]): Promise<ApiActions[A]["result"]>;
export function fetchBootstrap(): Promise<Bootstrap | null>;

// navigation.ts
export function go(url: string): void;
export function replace(url: string): void;
export function goAfter(url: string, ms: number): void;

// uuid.ts
export function uuid(): string;
```

**Step 1 — add API payload/result types**

In `types.ts` add:
```ts
export interface TxCreatePayload { type: TxType; amount: number; categoryId: string | null; account: string | null; note: string | null; date: string; clientRequestId: string; }
export interface TxUpdatePayload { id: string; type?: TxType; amount?: number; categoryId?: string | null; account?: string | null; note?: string | null; date?: string; }
export interface TxListPayload { limit?: number; offset?: number; type?: "all" | TxType; from?: string; to?: string; categoryId?: string; }
export interface TxListResult { transactions: Transaction[]; total: number; }
export interface DebtCreatePayload { otherMemberId: string; direction: "owed_to_me" | "i_owe"; amount: number; title: string | null; note: string | null; dueDate: string | null; }
export interface DebtListPayload { tab: "all" | "owed_to_me" | "i_owe" | "pending" | "settled"; }
export interface AdminExportData { debts: Record<string, unknown>[]; entries: Record<string, unknown>[]; transactions: Record<string, unknown>[]; members: { id: string; display_name: string }[]; }

export interface ApiActions {
  bootstrap: { payload: Record<string, never>; result: Bootstrap };
  "auth.register": { payload: { code: string; name: string }; result: { registered: boolean; member: Member; family: Family; existing?: boolean } };
  "tx.create": { payload: TxCreatePayload; result: { transaction: Transaction; duplicate?: boolean } };
  "tx.list": { payload: TxListPayload; result: TxListResult };
  "tx.get": { payload: { id: string }; result: { transaction: Transaction } };
  "tx.update": { payload: TxUpdatePayload; result: { transaction: Transaction } };
  "tx.delete": { payload: { id: string }; result: { deleted: true } };
  "debt.create": { payload: DebtCreatePayload; result: { debt: { debt_id: string; balance: number | string; creditor_id: string; debtor_id: string; direction_for_actor: string } } };
  "debt.list": { payload: DebtListPayload; result: { debts: Debt[] } };
  "debt.detail": { payload: { id: string }; result: DebtDetail };
  "debt.addCharge": { payload: { debtId: string; amount: number; note: string | null }; result: { balance: number | string } };
  "debt.requestDelete": { payload: { debtId: string; reason: string | null }; result: { instant: boolean; debt_id?: string; request_id?: string } };
  "debt.respondDelete": { payload: { requestId: string; approve: boolean; reason?: string | null }; result: Record<string, unknown> };
  "debt.dispute": { payload: { debtId: string; reason: string | null }; result: Record<string, unknown> };
  "debt.resolveDispute": { payload: { requestId: string; decision: "keep" | "cancel" }; result: Record<string, unknown> };
  "settle.request": { payload: { debtId: string; amount: number; note: string | null; clientRequestId: string }; result: Record<string, unknown> };
  "settle.respond": { payload: { entryId: string; approve: boolean; reason?: string }; result: Record<string, unknown> };
  "settle.cancel": { payload: { entryId: string }; result: Record<string, unknown> };
  "summary.get": { payload: Record<string, never>; result: Summary };
  "notif.list": { payload: Record<string, never>; result: { notifications: Notification[] } };
  "notif.read": { payload: Record<string, never>; result: { read: true } };
  "admin.members": { payload: Record<string, never>; result: { members: Member[] } };
  "admin.suspend": { payload: { memberId: string; status: "active" | "suspended" }; result: Record<string, unknown> };
  "admin.disputes": { payload: Record<string, never>; result: { disputes: (DebtRequest & { debt_id: string; debt: Debt })[] } };
  "admin.export": { payload: Record<string, never>; result: AdminExportData };
}
```

**Step 2 — write failing tests**

`liff.test.ts`:
- `initLiff` without `window.liff` rejects `"โหลด LIFF SDK ไม่สำเร็จ"`.
- `initLiff` with `configReady() === false` rejects `"ยังไม่ได้ตั้งค่า liff/js/config.js (LIFF_ID / API_URL)"`.
- `liff.isLoggedIn() === false` → `liff.login({ redirectUri: location.href })` called and rejects `"LOGIN_REQUIRED"`.

`api.test.ts` (install `window.liff` with `getIDToken: () => "id-token"`):
- request is `POST` to `API_URL` with `content-type: application/json` and `authorization: Bearer id-token`, body `{ action: "tx.list", payload: { limit: 5 } }`.
- `call("tx.list", { limit: 5 })` returns `data`.
- `{ ok: false, code: "INVALID_AMOUNT", message: "จำนวนเงินไม่ถูกต้อง" }` rejects `ApiError` with that code/message.
- missing token → `liff.login` called; rejects code `LOGIN_REQUIRED`.
- HTTP 401 + `{ code: "INVALID_TOKEN" }` → `liff.login` called; rejects `LOGIN_REQUIRED`.
- non-JSON body → rejects `"เซิร์ฟเวอร์ตอบกลับผิดรูปแบบ"`.
- `fetchBootstrap` with `NOT_REGISTERED` calls `replace("onboarding.html")` and resolves `null`; with other error rejects `ApiError`.
- network failure rejects code `NETWORK`; 20 s timeout rejects code `TIMEOUT` (fake timers).

`navigation.test.ts`: `go` sets `location.href` (spy on `window.location.assign` if used), `replace` calls `window.location.replace`, `goAfter` uses the requested delay.

**Step 3 — implement**

`global.d.ts`:
```ts
interface LiffProfile { userId: string; displayName: string; pictureUrl?: string; }
interface LiffSdk {
  init(config: { liffId: string }): Promise<void>;
  isLoggedIn(): boolean;
  login(config?: { redirectUri?: string }): void;
  logout(): void;
  getIDToken(): string | null;
  getProfile(): Promise<LiffProfile>;
}
interface Window {
  liff?: LiffSdk;
  APP_CONFIG?: { LIFF_ID?: string; API_URL?: string };
}
```

`config.ts` reads `window.APP_CONFIG`; `configReady()` requires `LIFF_ID` not starting with `REPLACE` and `API_URL` not containing `REPLACE_PROJECT`.

`liff.ts` keeps a module-level `initPromise` so `liff.init` runs once per page. `logoutLiff()` calls `clearBootstrapCache()` (Task 4) **before** `liff.logout()`; to avoid a circular import in Task 3, implement `logoutLiff` with `window.sessionStorage.removeItem("lff.bootstrap.v1")` now and switch to the helper in Task 4.

`api.ts`:
- `callRaw` gets the token, redirects to login if missing, uses `AbortController` with a 20 s timer, fetches, parses JSON, handles 401/`INVALID_TOKEN`, and returns the envelope.
- Wrap network errors in `ApiError("NETWORK", "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ")`; aborts in `ApiError("TIMEOUT", "การเชื่อมต่อใช้เวลานานเกินไป")`.
- `call` throws on `ok === false` using `message || "ทำรายการไม่สำเร็จ"` and `code || "UNKNOWN"`.
- `fetchBootstrap` calls `callRaw<Bootstrap>("bootstrap")`; on `NOT_REGISTERED` calls `replace("onboarding.html")` and returns `null`; otherwise throws `ApiError`.

`navigation.ts` uses `window.location.assign(url)`, `window.location.replace(url)`, and `setTimeout` for `goAfter`. Tests can spy on these methods.

`uuid.ts` uses `crypto.randomUUID()` when available and the legacy fallback otherwise.

**Step 4 — run and commit**
```powershell
npm run test:web -- web/src/lib/liff.test.ts web/src/lib/api.test.ts web/src/lib/navigation.test.ts
npm run typecheck
git add web/src/global.d.ts web/src/lib web/src/test/mockLiff.ts
git commit -m "feat(web): add typed LIFF and API client"
```

**Review focus:** exact request body/headers; `INVALID_TOKEN` → login; `NOT_REGISTERED` → onboarding; no secrets in config; abort timer cleared; tests do not hit the real network.

---

## Task 4: Bootstrap cache + `useBootstrap` + visibility refresh

**Files:**
- Create: `web/src/lib/bootstrapCache.ts`, `web/src/hooks/useBootstrap.ts`, `web/src/hooks/useVisibilityRefresh.ts`
- Create: `web/src/lib/bootstrapCache.test.ts`, `web/src/hooks/useBootstrap.test.tsx`, `web/src/hooks/useVisibilityRefresh.test.ts`
- Modify: `web/src/lib/liff.ts` (use `clearBootstrapCache`)

**Interfaces:**
```ts
// bootstrapCache.ts
export const BOOTSTRAP_CACHE_KEY = "lff.bootstrap.v1";
export const BOOTSTRAP_TTL_MS = 30_000;
export const BOOTSTRAP_MAX_STALE_MS = 5 * 60_000;
export interface BootstrapCacheEntry { at: number; data: Bootstrap }
export function readBootstrapCache(now?: number): BootstrapCacheEntry | null;
export function isFresh(entry: BootstrapCacheEntry, now?: number): boolean;
export function writeBootstrapCache(data: Bootstrap, now?: number): void;
export function clearBootstrapCache(): void;

// useBootstrap.ts
export type BootstrapStatus = "loading" | "ready" | "error" | "redirecting";
export interface UseBootstrapResult {
  boot: Bootstrap | null;
  status: BootstrapStatus;
  error: string | null;
  isFresh: boolean;
  refresh: (options?: { silent?: boolean }) => Promise<void>;
  update: (updater: (prev: Bootstrap) => Bootstrap) => void;
  invalidate: () => void;
}
export function useBootstrap(): UseBootstrapResult;

// useVisibilityRefresh.ts
export function useVisibilityRefresh(callback: () => void | Promise<void>, minIntervalMs?: number): void;
```

**Step 1 — write failing cache tests**

`bootstrapCache.test.ts`:
- `writeBootstrapCache(data, 1000)` then `readBootstrapCache(1000)` returns `{ at: 1000, data }`.
- `readBootstrapCache(1000 + 30_000)` is still readable (stale-while-revalidate) but `isFresh(entry, 31_001)` is false.
- `readBootstrapCache(1000 + 5 * 60_000 + 1)` returns `null`.
- corrupted JSON → `null`, no throw.
- wrong shape (`{}` or missing `member`) → `null`.
- `sessionStorage.setItem` throwing falls back to an in-memory entry; `clearBootstrapCache` clears both.
- `BOOTSTRAP_CACHE_KEY` is exactly `lff.bootstrap.v1`.

**Step 2 — write failing hook tests**

Use `renderHook` from `@testing-library/react`, mock `../lib/api`:
- `initLiff` resolves; fresh cache exists → first render returns cached `boot`, later `fetchBootstrap` resolves and replaces it.
- no cache → `status` starts `"loading"`, becomes `"ready"` after fetch.
- fetch rejects with no cache → `status === "error"`, `error` is the message.
- fetch rejects with cache → cached `boot` remains, `status === "ready"`, `error` set (SWR keeps UI).
- `LOGIN_REQUIRED` → `status === "redirecting"`, `error === null`, cache cleared.
- `NOT_REGISTERED` is handled by `fetchBootstrap` (returns null); hook stays `"redirecting"`.
- `update(fn)` changes state and writes the new value to sessionStorage.
- `invalidate()` clears storage and triggers a refetch.
- two overlapping `refresh()` calls result in one `fetchBootstrap` invocation.

`useVisibilityRefresh.test.ts`:
- visible after `minIntervalMs` calls the callback once; before it does not.
- multiple visibility events inside the interval do not call again.
- listener removed on unmount.

**Step 3 — implement**

Cache: module-level `memoryEntry` fallback; `readBootstrapCache` validates `data.member?.id` and `data.summary`, and rejects entries older than `BOOTSTRAP_MAX_STALE_MS`. `writeBootstrapCache` writes `{ at: now, data }` to sessionStorage inside try/catch and always updates memory.

`useBootstrap`:
- initial state reads `readBootstrapCache()` synchronously (instant paint from the same tab session). When `initLiff` rejects `LOGIN_REQUIRED`, clear cache and set `redirecting`.
- `refresh` dedupes with a ref-held promise; calls `fetchBootstrap`; on success writes cache and sets ready; on error keeps cached data (if any) and sets `error`; with no data sets `error`.
- `update` writes the new boot to cache and state.
- `invalidate` calls `clearBootstrapCache()` and `refresh({ silent: true })`.
- `isFresh` comes from the cache entry timestamp.

`useVisibilityRefresh` uses a ref for the latest callback, a `lastRun` ref, and a `visibilitychange` listener.

Modify `liff.ts` to import and call `clearBootstrapCache()` in `logoutLiff`, removing the temporary `sessionStorage` line.

**Step 4 — run and commit**
```powershell
npm run test:web -- web/src/lib/bootstrapCache.test.ts web/src/hooks
npm run typecheck
git add web/src/lib/bootstrapCache.ts web/src/hooks web/src/lib/liff.ts
git commit -m "perf(web): cache bootstrap with stale-while-revalidate"
```

**Review focus:** sessionStorage failures never break the app; cache never outlives 5 minutes; no request storms; logout clears cache; `LOGIN_REQUIRED` never renders a fatal card.

---

## Task 5: Shared shell, toast, sheet, and UI primitives

**Files:**
- Create: `web/src/app/AppShell.tsx`, `ToastProvider.tsx`, `Sheet.tsx`, `ErrorBoundary.tsx`
- Create: `web/src/components/Avatar.tsx`, `Chip.tsx`, `EmptyState.tsx`, `FatalPage.tsx`, `Field.tsx`, `Notice.tsx`, `Skeleton.tsx`
- Modify: `web/src/app/mount.tsx` (wrap every page in `ErrorBoundary` + `ToastProvider`)
- Create: `web/src/app/ui.test.tsx`, `web/src/components/components.test.tsx`

**Interfaces:**
```tsx
// AppShell.tsx
export type ActiveTab = "" | "home" | "debts" | "tx" | "settings";
export interface AppShellProps {
  title: string;
  back?: boolean;
  active?: ActiveTab;
  action?: React.ReactNode;
  children: React.ReactNode;
}
export function AppShell(props: AppShellProps): JSX.Element;
export function TabBar({ active }: { active?: ActiveTab }): JSX.Element;

// ToastProvider.tsx
export type ToastType = "ok" | "error";
export function ToastProvider({ children }: { children: React.ReactNode }): JSX.Element;
export function useToast(): (message: string, type?: ToastType) => void;

// Sheet.tsx
export interface SheetProps { title: string; onClose: () => void; children: React.ReactNode; }
export function Sheet(props: SheetProps): JSX.Element;

// ErrorBoundary.tsx
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {}

// components
export function Avatar({ name, picture, size }: { name: string; picture?: string | null; size?: number }): JSX.Element;
export function Chip({ tone, children }: { tone?: "" | "primary" | "income" | "expense" | "warning" | "receivable" | "payable"; children: React.ReactNode }): JSX.Element;
export function EmptyState({ icon, title, sub, action }: { icon: string; title: string; sub?: string; action?: React.ReactNode }): JSX.Element;
export function FatalPage({ message }: { message: string }): JSX.Element;
export function Field({ label, htmlFor, hint, children }: { label: string; htmlFor?: string; hint?: React.ReactNode; children: React.ReactNode }): JSX.Element;
export function Notice({ tone, children }: { tone?: "" | "info" | "danger"; children: React.ReactNode }): JSX.Element;
export function Skeleton({ height, radius, marginTop, marginBottom }: { height: number | string; radius?: number; marginTop?: number; marginBottom?: number }): JSX.Element;
export function SkeletonList({ count }: { count?: number }): JSX.Element;
```

**Step 1 — write failing tests**

`ui.test.tsx`:
- `AppShell title="ตั้งค่า" active="settings"` renders `.topbar h1` with `ตั้งค่า`, a `.tabbar`, five `.tab` links in this exact order/href:
  `index.html` (หน้าหลัก), `debts.html` (หนี้สิน), `tx.html` (＋), `tx.html?view=list` (รายการ), `settings.html` (ตั้งค่า).
- only the settings tab has `.active`.
- `back` renders `.back-btn` with `aria-label="ย้อนกลับ"` and calls `history.back()`.
- `action` renders inside the topbar after the title.
- Toast: calling `toast("บันทึกแล้ว ✅")` shows `#appToast` with classes `toast show`; after 2800 ms classes are `toast`; error adds `error`; a second toast resets the timer.
- Sheet: renders `.modal .sheet`, title, children; clicking `.sheet-close` calls `onClose`; clicking the backdrop calls `onClose`; clicking inside `.sheet` does not.
- `ErrorBoundary` renders `FatalPage` when a child throws.

`components.test.tsx`:
- Avatar with picture renders `<img class="avatar">` with width/height; without picture renders initials in a `.avatar`.
- Chip tone maps to `chip primary`, `chip income`, etc.
- EmptyState renders icon/title/sub/action.
- FatalPage contains “เปิดแอปไม่สำเร็จ” and the message.
- Field renders `<label htmlFor>` and hint.
- SkeletonList(3) renders three `.skeleton` elements.

**Step 2 — implement exact markup**

`AppShell` renders a fragment:
```tsx
<header className="topbar">
  {back && <button className="back-btn" aria-label="ย้อนกลับ" onClick={() => history.back()}>‹</button>}
  <h1>{title}</h1>
  {action}
</header>
<main className="page">{children}</main>
<TabBar active={active} />
```
`TabBar`:
```tsx
<nav className="tabbar">
  <a className={tab("home")} href="index.html"><span className="ico">🏠</span>หน้าหลัก</a>
  <a className={tab("debts")} href="debts.html"><span className="ico">🤝</span>หนี้สิน</a>
  <a className="tab" href="tx.html"><span className="tab-plus">＋</span></a>
  <a className={tab("tx")} href="tx.html?view=list"><span className="ico">📋</span>รายการ</a>
  <a className={tab("settings")} href="settings.html"><span className="ico">⚙️</span>ตั้งค่า</a>
</nav>
```

`ToastProvider` renders `<div id="appToast" className={...} aria-live="polite">` and uses a 2800 ms timer. `useToast` throws if used outside the provider.

`Sheet` uses `createPortal(..., document.body)` and the exact legacy markup: `.modal > .sheet[role=dialog][aria-modal=true] > .sheet-head > .sheet-title + <button class="sheet-close" type="button" aria-label="ปิด">✕</button>`, then `.sheet-body`. Backdrop closes only when `event.target === event.currentTarget`.

`mount.tsx` becomes:
```tsx
createRoot(el).render(
  <ErrorBoundary>
    <ToastProvider>{node}</ToastProvider>
  </ErrorBoundary>
);
```
The Task 1 mount test still passes because the rendered text remains under `#root`.

`FatalPage` includes `<main className="page">` and the legacy card copy, with the config hint changed to `js/config.js` (no `liff/` prefix).

`Avatar` uses `initials()` and the existing `.avatar` class; size defaults to 38.

**Step 3 — run and commit**
```powershell
npm run test:web -- web/src/app/ui.test.tsx web/src/components/components.test.tsx
npm run typecheck
git add web/src/app web/src/components
git commit -m "feat(web): add shared shell and UI primitives"
```

**Review focus:** tab hrefs/order/active classes; toast duration 2800 ms; sheet closes on backdrop only; aria labels; no extra wrapper that changes CSS.

---

## Task 6: SVG charts (doughnut + monthly bars)

**Files:**
- Create: `web/src/components/charts/chartMath.ts`, `DoughnutChart.tsx`, `MonthlyBarChart.tsx`
- Create: `web/src/components/charts/charts.test.tsx`
- Modify: `web/src/styles/style.css` (chart helpers already appended in Task 2)

**Interfaces:**
```ts
// chartMath.ts
export const PALETTE: readonly string[]; // #2563eb #f59e0b #16a34a #dc2626 #8b5cf6 #0891b2 #ea580c #64748b
export interface DonutSegment { value: number; fraction: number; start: number; end: number; color: string; }
export function donutSegments(values: number[], colors?: readonly string[]): DonutSegment[];
export function niceMax(value: number): number;
export interface MonthBarRow { month: string; income: number; expense: number; }
export function shortMonth(month: string): string; // "2026-01" -> "ม.ค."

// DoughnutChart.tsx
export function DoughnutChart({ rows }: { rows: { name: string; amount: number | string }[] }): JSX.Element;

// MonthlyBarChart.tsx
export function MonthlyBarChart({ rows }: { rows: MonthBarRow[] }): JSX.Element;
```

**Step 1 — write failing tests**

`charts.test.tsx`:
- `donutSegments([50, 50])` → fractions `[0.5, 0.5]`, starts `[0, 0.5]`, ends `[0.5, 1]`, colors from `PALETTE`.
- `donutSegments([1, 2, 3])` sums fractions to 1 and offsets are cumulative.
- `donutSegments([])` → `[]`; `donutSegments([0, 0])` → `[]` (no NaN).
- `niceMax(0)` returns a positive number (e.g. `1`), `niceMax(900)` returns a round number ≥ 900, `niceMax(1200)` ≥ 1200.
- `shortMonth("2026-01") === "ม.ค."`, invalid input returns the raw string.
- `DoughnutChart` with two rows renders one `<svg role="img">`, two segment circles/paths, legend text `อาหาร` and `เดินทาง`, and **no `<canvas>`**.
- `MonthlyBarChart` with two rows renders month labels `พ.ย.`, `ธ.ค.`, legend `รายรับ`/`รายจ่าย`, and 4 bars; all-zero rows do not produce NaN attributes.

**Step 2 — implement**

Doughnut: `viewBox="0 0 100 100"`, `<circle cx=50 cy=50 r=41.5 fill="none" strokeWidth=17>` per segment, `transform="rotate(-90 50 50)"`, `strokeDasharray={`${fraction * C} ${C}`}`, `strokeDashoffset={-start * C}` where `C = 2 * Math.PI * 41.5`. Run the segments in source order; no animation. Legend below using `.chart-legend` and `.chart-dot` (labels only, like Chart.js).

Monthly bars: `viewBox="0 0 320 150"`, left gutter 36, right 8, top 8, bottom 28. `max = niceMax(max(income, expense))`; 4 horizontal grid lines at 0/⅓/⅔/max with `#f1f5f9`; y labels 10px `#9ca3af`; x labels Thai short months 10px `#6b7280`; grouped bars (income green `#16a34a`, expense red `#dc2626`) with `rx=2`, max width 16. Legend below: green/red dots + `รายรับ`/`รายจ่าย`. Use `role="img"` and a Thai `aria-label`.

Both charts fill the existing `.chart-wrap` / `.chart-wrap.sm` boxes via `.chart-svg { width:100%; height:100% }`.

**Step 3 — run and commit**
```powershell
npm run test:web -- web/src/components/charts/charts.test.tsx
npm run typecheck
git add web/src/components/charts web/src/styles/style.css
git commit -m "feat(web): replace Chart.js with lightweight SVG charts"
```

**Review focus:** no NaN for zero data; legend/colors match Chart.js; no `<canvas>`; chart height matches `.chart-wrap`; only chart rules appended to CSS.

---

## Task 7: Dashboard page

**Files:**
- Replace: `web/src/pages/DashboardPage.tsx`
- Modify: `web/src/entries/dashboard.tsx`, `web/index.html`
- Create: `web/src/pages/DashboardPage.test.tsx`, `web/src/test/fixtures.ts` (`makeBoot`, `makeTransaction`, `makeDebtDetail`; reused by Tasks 8–13)

**Required behavior (legacy source: `liff/js/dashboard.js`):**
- While `boot` is null and status is loading, render the HTML skeleton only (no topbar/tabbar), matching the legacy first paint.
- Once ready: `AppShell title="สมุดบัญชีครอบครัว" active="home"` with a `🔔` topbar action.
- Greeting block: avatar 42, `สวัสดี`, `{display_name} 👋`.
- Pending notice: if `summary.pending_confirmations > 0`, link `debts.html?tab=pending` with `🔔 มี <b>N</b> คำขอชำระที่รอคุณยืนยัน — แตะเพื่อตรวจสอบ`.
- Hero: label `ยอดสุทธิ (เขาติดเรา − เราติดเขา)`, `signedMoney(net)`, `อัปเดต {dateThai(new Date().toISOString())}`, mini cards `เขาติดเรา` / `เราติดเขา`.
- Stat grids: `รายรับเดือนนี้`, `รายจ่ายเดือนนี้`; quick links to `tx.html` (`💸 เร็ว ๆ` / `บันทึกรายจ่าย`) and `tx.html?type=income` (`💰 เร็ว ๆ` / `บันทึกรายรับ`).
- `รายจ่ายตามหมวด`: if `summary.expense_by_category.length`, `<DoughnutChart>` inside `.chart-wrap.sm`; else `EmptyState("🧾", "ยังไม่มีรายจ่ายเดือนนี้", "เริ่มบันทึกรายการแรกได้เลย")`. Section link `ดูรายการ` → `tx.html?view=list`.
- `รายรับ–รายจ่าย 6 เดือน`: `<MonthlyBarChart rows={summary.monthly}>` inside `.chart-wrap`.
- `เขาติดเรา`: only if `top_debtors.length`; rows link `debt.html?id={debt_id}`, icon `🤝 receivable`, sub `ครบกำหนด {dateThai}` or `ไม่กำหนดวัน`, amount `money`.
- `รายการล่าสุด`: use `boot.recent_transactions` when the key is present; otherwise call `tx.list { limit: 5 }` once. Empty state `📋 ยังไม่มีรายการ` with `บันทึกรายการแรก` button to `tx.html`.
- `การแจ้งเตือน`: preview first 3; `🔔` icon; `NOTI_TEXT` mapping (copy all 13 legacy kinds); `dateTimeShort`; `ใหม่` chip if unread. `อ่านทั้งหมด` button and topbar bell open a `Sheet("การแจ้งเตือน")` with all notifications. Opening calls `notif.read` (ignore errors), sets local `notiRead` true, removes `ใหม่` chips, changes the bottom button to `อ่านทั้งหมดแล้ว`, and `update`s cached `unread` to 0.
- Visibility refresh after 30 s calls `refresh()`; errors show a toast, not a fatal page.

**Step 1 — write failing tests**

`DashboardPage.test.tsx` with mocked `useBootstrap` or mocked API:
- renders greeting, net, receivable, payable, month totals.
- pending notice appears only when pending > 0 and links to `debts.html?tab=pending`.
- recent list uses `boot.recent_transactions` and does **not** call `tx.list` when the key exists (including an empty array); calls `tx.list` with `{limit:5}` when the key is absent.
- recent empty state links to `tx.html`.
- top debtors render name/due/amount and link to the detail page.
- category chart renders an SVG, not a canvas; empty category shows the exact empty state.
- notification preview shows 3, unread chips; clicking `อ่านทั้งหมด` opens the sheet, calls `notif.read`, and the bottom button becomes `อ่านทั้งหมดแล้ว`.
- API failure with no boot renders `FatalPage`; failure with cached boot keeps the page and shows a toast.

**Step 2 — implement**

Use `useBootstrap()`, `useVisibilityRefresh(refresh, 30_000)`, `useToast()`, and local `recent` state. The `tx.list` fallback effect must not refetch on every render; depend on `boot.member.id` and `boot.recent_transactions`. Prefer pure render helpers for `NOTI_TEXT` and notification rows. Use `Number(...)` for all summary values.

**Step 3 — run and commit**
```powershell
npm run test:web -- web/src/pages/DashboardPage.test.tsx
npm run typecheck
git add web/src/pages/DashboardPage.tsx web/src/pages/DashboardPage.test.tsx web/src/entries/dashboard.tsx web/index.html web/src/test/fixtures.ts
git commit -m "feat(web): rebuild dashboard page"
```

**Review focus:** exact copy/links; one `tx.list` fallback max; no Chart.js; notification read mutation cached; skeleton before boot.

---

## Task 8: Transaction form/list/edit page

**Files:**
- Replace: `web/src/pages/TxPage.tsx`
- Create: `web/src/pages/txLogic.ts`, `web/src/pages/TxPage.test.tsx`, `web/src/pages/txLogic.test.ts`
- Modify: `web/src/entries/tx.tsx`, `web/tx.html`

**Interfaces:**
```ts
// txLogic.ts
export interface TxRoute { editId: string | null; mode: "form" | "list"; initialType: TxType; }
export function parseTxRoute(search: string): TxRoute;
export function categoriesFor(categories: Category[], type: TxType): Category[];
export function validateAmount(raw: string): string | null;
export function buildTxPayload(input: { type: TxType; amount: string; categoryId: string; account: string; note: string; date: string; clientRequestId: string }): TxCreatePayload;
export function buildListPayload(input: { filterType: "all" | TxType; month: string; offset: number }): Required<Pick<TxListPayload, "limit" | "offset" | "type">> & Pick<TxListPayload, "from" | "to">;
```

**Required behavior (legacy source: `liff/js/tx.js`):**
- `?id=` → edit form; `?view=list` → list; `?type=income` → income form. Otherwise expense form.
- Form card: segmented `💸 รายจ่าย` / `💰 รายรับ`; amount input with `฿` prefix (`inputmode="decimal"`, `min=0`, `step=0.01`, placeholder `0.00`); category select (type or `both`, first option `ไม่ระบุ`); account input with datalist `เงินสด`, `พร้อมเพย์`, `บัญชีธนาคาร`, `บัตรเครดิต`, `TrueMoney`; date input default `todayISO()`; note max 200; privacy notice; save button `บันทึกทันที` (or `บันทึกการแก้ไข`); delete button only in edit.
- On type switch, selected category resets to empty.
- Save validation: finite, > 0, ≤ 1,000,000; messages exactly `กรอกจำนวนเงินให้ถูกต้อง` and `จำนวนเงินเกิน 1,000,000 บาท`; focus amount on the first.
- Create payload exactly `{ type, amount, categoryId: value || null, account: trimmed || null, note: trimmed || null, date, clientRequestId: uuid() }`; call `tx.create`; `toast("บันทึกแล้ว ✅")`; clear bootstrap cache; after 550 ms `go("index.html")`.
- Edit: `tx.get` on mount; prefill all fields; update with `{ id, ...payload }` (no `clientRequestId`); toast; after 550 ms `go("tx.html?view=list")`.
- Delete: `window.confirm("ลบรายการนี้ใช่ไหม? การลบไม่สามารถย้อนกลับได้")`; `tx.delete`; toast `ลบรายการแล้ว`; after 450 ms `go("tx.html?view=list")`.
- Busy state disables the button and changes text (`กำลังบันทึก...`, `กำลังลบ...`); on error re-enable.
- Focus amount after 250 ms.
- List: tabs `ทั้งหมด` / `รายรับ` / `รายจ่าย`; month filter `<input type="month">` + `ทั้งหมด` clear button; PAGE_SIZE 30; `tx.list` with `type`, `from`, `to`, `limit`, `offset`; load more appends and shows `โหลดเพิ่ม (n/total)`; footer `แสดงครบ N รายการแล้ว`; empty copy depends on filters; item links to `tx.html?id=`.
- Error loading list: toast + `EmptyState("⚠️", "โหลดรายการไม่สำเร็จ", message)`.

**Step 1 — write failing tests**

`txLogic.test.ts`:
- `parseTxRoute("?id=abc")` → `{editId:"abc",mode:"form",initialType:"expense"}`; `?view=list&type=income` → list/income; invalid type falls back to expense.
- `categoriesFor` filters `both`; preserves order.
- `validateAmount("50")` → null; `"0"`, `"-1"`, `"abc"`, `"1000001"` → exact messages.
- `buildTxPayload` trims and converts empty strings to null; rejects nothing itself.
- `buildListPayload({filterType:"all",month:"2026-02",offset:30})` → `{limit:30,offset:30,type:"all",from:"2026-02-01",to:"2026-02-28"}`; empty month omits from/to.

`TxPage.test.tsx`:
- default form type/date; switching type changes category options.
- invalid save shows toast and does not call `tx.create`.
- valid create payload exact (UUID mocked), toast, navigation after 550 ms (fake timers), cache cleared.
- edit mode loads `tx.get`, prefills, update payload includes `id`, navigates to list; delete confirm + call + navigation.
- list mode initial call, tabs, month change, load more, footer, empty states.
- API error during list renders the error empty state.

**Step 2 — implement**

Use `parseTxRoute(window.location.search)` once (module constant is fine because each page load is fresh). Use controlled form state. Use `useToast`, `go`, `goAfter`, `uuid`, `clearBootstrapCache`. Reuse `Field`, `Notice`, `EmptyState`, `SkeletonList`, `AppShell`, `FatalPage`.

**Step 3 — run and commit**
```powershell
npm run test:web -- web/src/pages/txLogic.test.ts web/src/pages/TxPage.test.tsx
npm run typecheck
git add web/src/pages/TxPage.tsx web/src/pages/TxPage.test.tsx web/src/pages/txLogic.ts web/src/pages/txLogic.test.ts web/src/entries/tx.tsx web/tx.html
git commit -m "feat(web): rebuild transaction form and list"
```

**Review focus:** exact payload keys/null handling; `clientRequestId` only on create; amount limits; list filter payload; navigation delays; no route change behavior.

---

## Task 9: Debts list + create sheet

**Files:**
- Replace: `web/src/pages/DebtsPage.tsx`
- Create: `web/src/pages/debtsLogic.ts`, `web/src/pages/DebtsPage.test.tsx`, `web/src/pages/debtsLogic.test.ts`
- Modify: `web/src/entries/debts.tsx`, `web/debts.html`

**Interfaces:**
```ts
// debtsLogic.ts
export const DEBT_TABS: readonly { key: "all" | "owed_to_me" | "i_owe" | "pending" | "settled"; label: string }[];
export function initialDebtTab(search: string): DebtsTab;
export function tabCount(summary: Summary, key: DebtsTab): number;
export function emptyCopy(tab: DebtsTab): { icon: string; title: string; sub: string };
export function buildDebtCreatePayload(input: { otherMemberId: string; direction: "owed_to_me" | "i_owe"; amount: string; title: string; note: string; dueDate: string }): DebtCreatePayload;
```

**Required behavior (legacy source: `liff/js/debts.js`):**
- `AppShell title="หนี้สิน" active="debts"` with topbar action `＋ สร้าง`.
- Hero identical to dashboard hero (`ยอดสุทธิ…`, `อัปเดต`, mini cards), wrapped in `#heroWrap` equivalent.
- Tabs `ทั้งหมด` / `เขาติดเรา` / `เราติดเขา` / `รอยืนยัน` / `ปิดแล้ว`; `pending` suffix ` (N)` when N > 0. Initial tab from `?tab=` only if valid, else `all`.
- Switching tab updates active class, calls `history.replaceState(null,"", tab === "all" ? "debts.html" : "debts.html?tab=...")`, and loads `debt.list`.
- Debt item: link `debt.html?id={id}`, icon `🤝 receivable` or `💳 payable`, title counterparty name or `ไม่ทราบชื่อ`, sub `title || "ไม่ระบุ"` + ` · ครบกำหนด {dateThai}` when due, chips for `disputed` (`โต้แย้ง`), `pending_delete` (`ขอลบ`), `settled` (`ปิดยอด`), `pending_amount > 0` (`รอยืนยัน {money}`); right amount `money(balance)` colored receivable/payable unless settled; sub `directionLabel`.
- Empty states exactly:
  - all: `🤝 ยังไม่มีรายการหนี้` / `สร้างรายการแรกเพื่อเริ่มติดตาม` + `สร้างรายการหนี้` button.
  - owed_to_me: `🫱 ยังไม่มีใครติดเรา` / `เมื่อมีคนยืมเงิน เราจะแสดงที่นี่`.
  - i_owe: `💳 เราไม่ติดใครอยู่` / `ดีมาก! ไม่มีหนี้ค้างในฝั่งนี้`.
  - pending: `✅ ไม่มีรายการรอยืนยัน` / `เมื่อมีคำขอชำระหรือคำขอลบ จะแสดงที่นี่`.
  - settled: `🎉 ยังไม่มีรายการที่ปิดแล้ว` / `รายการที่ชำระครบจะย้ายมาอยู่ที่นี่`.
- FAB `＋` fixed bottom, `aria-label="สร้างรายการหนี้"`.
- Create sheet (`Sheet("สร้างรายการหนี้")`):
  - no other active members → warning `ยังไม่มีสมาชิกคนอื่นในครอบครัว` + `ให้สมาชิกคนอื่นผูกบัญชีด้วยรหัสเชิญก่อน แล้วจึงสร้างรายการหนี้ได้`.
  - direction segmented `เขามาติดเรา` / `เราไปติดเขา`, hint swaps between `อีกฝ่ายจะเป็นหนี้คุณ — คุณคือฝ่ายที่ต้องได้รับเงิน` and `คุณจะเป็นหนี้อีกฝ่าย — คุณคือฝ่ายที่ต้องจ่ายคืน`.
  - fields: counterparty select, amount, title, due date, note.
  - warning `⚡ รายการมีผลทันที และคู่กรณีจะได้รับการแจ้งเตือนทางแชท หากข้อมูลไม่ถูกต้องอีกฝ่ายสามารถกด “โต้แย้ง” ได้`.
  - validation `กรอกจำนวนเงินให้ถูกต้อง`; busy `กำลังสร้าง...`.
  - `debt.create` payload `{ otherMemberId, direction, amount, title: trim || null, note: trim || null, dueDate: value || null }`; close, toast `สร้างรายการแล้ว ✅`, navigate to `debt.html?id={debt_id}` after 400 ms (fallback `debts.html`).
- On mount: initial `debt.list`; `summary.get` refresh best-effort (update hero); visibility refresh after 20 s calls both.
- API errors show toast and empty list.

**Step 1 — write failing tests**

`debtsLogic.test.ts`: tab parsing, tab counts (`pending` → pending_confirmations, `all` → open_debts, others 0), exact empty copy, payload trimming/null conversion, amount validation (reuse `validateAmount` from `txLogic` or duplicate with same messages).

`DebtsPage.test.tsx`:
- renders hero/tabs/count; initial `debt.list {tab:"all"}`.
- `?tab=pending` starts on pending.
- click `รอยืนยัน` calls `debt.list {tab:"pending"}` and `history.replaceState` with `debts.html?tab=pending`.
- items show direction, status chips, due date, amount.
- each empty tab shows exact copy; only `all` shows the create button.
- no-other-members sheet warning; with members, direction hint swaps; invalid amount blocks; valid create payload exact; navigation after 400 ms.
- FAB and topbar action both open the sheet.
- `summary.get` updates the hero; failure is ignored.
- initial `debt.list` failure → toast + empty list.

**Step 2 — implement**

Use `useBootstrap`, `useVisibilityRefresh`, `useToast`, `Sheet`, `Field`, `Notice`, `EmptyState`, `SkeletonList`, `AppShell`, `FatalPage`. Keep a local `tab` state, `debts`, `loading`, `sheetOpen`, `direction`, and `summary` override. Use `Number()` for counts and amounts.

**Step 3 — run and commit**
```powershell
npm run test:web -- web/src/pages/debtsLogic.test.ts web/src/pages/DebtsPage.test.tsx
npm run typecheck
git add web/src/pages/DebtsPage.tsx web/src/pages/DebtsPage.test.tsx web/src/pages/debtsLogic.ts web/src/pages/debtsLogic.test.ts web/src/entries/debts.tsx web/debts.html
git commit -m "feat(web): rebuild debts list and create sheet"
```

**Review focus:** exact tab labels/counts/copy; URL replace on tab switch; `debt.create` payload; no other-member guard; direction hint; visibility refresh interval.

---

## Task 10: Debt detail + actions

**Files:**
- Replace: `web/src/pages/DebtPage.tsx`
- Create: `web/src/pages/debtLogic.ts`, `web/src/pages/DebtPage.test.tsx`, `web/src/pages/debtLogic.test.ts`
- Modify: `web/src/entries/debt.tsx`, `web/debt.html`

**Interfaces:**
```ts
// debtLogic.ts
export interface DebtContext {
  boot: Bootstrap; detail: DebtDetail; debt: Debt; me: Member;
  receivable: boolean; other: { id: string; name: string; picture_url?: string | null };
  isParty: boolean; entries: DebtEntry[]; requests: DebtRequest[];
  pendingSettle: DebtEntry | null; pendingDelete: DebtRequest | null; pendingDispute: DebtRequest | null;
}
export function debtContext(boot: Bootstrap, detail: DebtDetail): DebtContext;
export type DebtActionKey =
  | "settle" | "charge" | "delete" | "dispute"
  | "settle-approve" | "settle-reject" | "settle-cancel"
  | "delete-approve" | "delete-reject" | "resolve-keep" | "resolve-cancel";
export interface DebtActionModel { notice: React.ReactNode | null; buttons: DebtActionKey[]; }
export function debtActions(ctx: DebtContext): DebtActionModel;
export function heroStyle(debt: Debt, receivable: boolean): string;
export function timelineRows(detail: DebtDetail, members: Member[]): { at: string; kind: string; title: string; meta: string; amount?: string; extra?: string }[];
```

**Required behavior (legacy source: `liff/js/debt.js`):**
- No `?id=` → `AppShell title="รายละเอียดหนี้" back active="debts"` + `EmptyState("⚠️","ไม่พบรายการ","ลิงก์อาจไม่ถูกต้อง", link debts.html)`.
- Fetch `debt.detail`; on error render `EmptyState("⚠️","เปิดรายการไม่สำเร็จ",message, link debts.html)`.
- Hero background:
  - cancelled `linear-gradient(135deg,#9ca3af,#4b5563)`
  - settled `linear-gradient(135deg,#34d399,#047857)`
  - disputed/pending_delete `linear-gradient(135deg,#f87171,#b91c1c)`
  - receivable `linear-gradient(135deg,#3b82f6 0%,#2563eb 48%,#1e40af 100%)`
  - payable `linear-gradient(135deg,#fb923c 0%,#ea580c 48%,#9a3412 100%)`
- Hero text: direction label, status chip, `money(balance)`, meta (`ไม่มี Outstanding`, `{other} ต้องจ่ายคุณ`, `คุณต้องจ่าย {other}`), mini cards `คู่กรณี` / `ครบกำหนด`.
- Pending boxes: settlement (mine vs other), delete request (reason), dispute (requester/reason).
- Action matrix exactly as legacy:
  - not party → info `👀 คุณไม่ได้เป็นคู่กรณีของรายการนี้ จึงดูได้อย่างเดียว`.
  - cancelled → `รายการนี้ถูกยกเลิกแล้ว ไม่มีผลกับยอดรวม`.
  - pending dispute: admin sees `ในฐานะหัวหน้าครอบครัว คุณต้องตัดสินข้อโต้แย้งนี้` + `คงรายการไว้`/`ยกเลิกหนี้นี้`; non-admin sees no buttons.
  - pending_delete: other party sees `ไม่อนุมัติ`/`อนุมัติลบ`; requester sees none.
  - pending settlement: requester sees `ยกเลิกคำขอชำระ`; other sees `ยังไม่ได้รับ`/`ได้รับแล้ว`.
  - active + balance > 0: `แจ้งชำระเงิน`, `＋ เพิ่มยอด`, `โต้แย้ง`, then `ขอลบรายการ`.
  - settled: `🎉 รายการนี้ชำระครบแล้ว ยอดคงเหลือเป็นศูนย์` + `ขอลบรายการ`.
- Sheets:
  - settle: info text, amount default balance, note textarea, `ส่งคำขอชำระ`; validation `กรอกจำนวนเงินให้ถูกต้อง`, `จำนวนเงินเกินยอดคงเหลือ`; `settle.request` with `clientRequestId`; toast `ส่งคำขอแล้ว รออีกฝ่ายยืนยัน ✅`; reload.
  - charge: warning, amount, note; `debt.addCharge`; toast `เพิ่มยอดแล้ว`; reload.
  - delete: warning, reason, `ยืนยันขอลบ`; `debt.requestDelete`; if `instant` → toast `ลบรายการแล้ว` + `go("debts.html")` after 450 ms; else toast `ส่งคำขอลบแล้ว รออีกฝ่ายอนุมัติ` + reload.
  - dispute: warning, reason, `ส่งข้อโต้แย้ง`; `debt.dispute`; toast `ส่งข้อโต้แย้งแล้ว`; reload.
- Confirm/prompt exact copy:
  - settle approve `ยืนยันว่าได้รับเงิน {money} แล้วใช่ไหม?`
  - settle reject prompt `เหตุผลที่ยังไม่ได้รับเงิน` default `ยังไม่ได้รับเงิน`
  - settle cancel `ยกเลิกคำขอชำระนี้ใช่ไหม?`
  - delete approve `อนุมัติลบรายการนี้ใช่ไหม? รายการจะถูกซ่อนจากยอดรวม`
  - delete reject prompt `เหตุผลที่ไม่อนุมัติการลบ` default `รายการนี้ถูกต้อง`
  - resolve keep `ยืนยันคงรายการหนี้ไว้? รายการจะกลับมาใช้งานตามปกติ`
  - resolve cancel `ยืนยันยกเลิกหนี้รายการนี้? รายการจะถูกยกเลิกและไม่นับในยอดรวม`
- Info card: `รายละเอียด`, รายการ, เจ้าหนี้, ลูกหนี้, สร้างโดย, สร้างเมื่อ, ครบกำหนด, note; creator from boot members or `ไม่ทราบ`.
- Timeline: merge entries + requests, newest first, limit 40; exact titles/dots/amounts from legacy (`เพิ่มยอดหนี้`, `แจ้งชำระ · รอยืนยัน`, `ชำระแล้ว · ยืนยันโดยอีกฝ่าย`, `คำขอชำระถูกปฏิเสธ`, `คำขอชำระถูกยกเลิก`, `คำขอลบรายการ`, `ข้อโต้แย้ง`, suffixes `· อนุมัติแล้ว`, `· ตรวจสอบแล้ว`, `· ไม่อนุมัติ`, `· รอดำเนินการ`).
- `รายการนี้มีผลกับทั้งสองฝ่ายทันทีเมื่อสร้าง` only for parties.
- Visibility refresh re-fetches detail on visible; errors ignored.

**Step 1 — write failing tests**

`debtLogic.test.ts`:
- `debtContext` identifies receivable/other/pending records and `isParty`.
- `debtActions` matrix for every state above (including admin vs non-admin, requester vs other, settled, active zero balance).
- `heroStyle` exact gradients.
- `timelineRows` labels, amounts (`+`/`−`), dots, sorting desc, limit 40, request suffixes.

`DebtPage.test.tsx`:
- no id → empty state; fetch error → error empty state.
- hero renders amounts/status/due; pending boxes.
- settle sheet validation/payload/reload; charge payload; delete instant vs request; dispute payload.
- approve/reject/cancel/delete approve/reject/resolve actions call the right API with exact payloads and confirm/prompt copy.
- not-party and cancelled notices.
- timeline renders; visibility refresh re-fetches.

**Step 2 — implement**

Extract the action matrix into `debtActions()` returning notice + button keys; render buttons from the keys with a `runAction(key)` switch. Keep sheets controlled by `sheet: null | "settle" | "charge" | "delete" | "dispute"`. Use `window.confirm/prompt` exactly. On every successful action call `reload()`.

**Step 3 — run and commit**
```powershell
npm run test:web -- web/src/pages/debtLogic.test.ts web/src/pages/DebtPage.test.tsx
npm run typecheck
git add web/src/pages/DebtPage.tsx web/src/pages/DebtPage.test.tsx web/src/pages/debtLogic.ts web/src/pages/debtLogic.test.ts web/src/entries/debt.tsx web/debt.html
git commit -m "feat(web): rebuild debt detail and actions"
```

**Review focus:** action matrix completeness; exact API payloads; confirm/prompt copy; instant delete vs request; timeline cap/order; no action for non-parties.

---

## Task 11: Settings page

**Files:**
- Replace: `web/src/pages/SettingsPage.tsx`
- Create: `web/src/lib/clipboard.ts`, `web/src/pages/SettingsPage.test.tsx`
- Modify: `web/src/entries/settings.tsx`, `web/settings.html`

**Interfaces:**
```ts
// clipboard.ts
export function copyText(text: string): Promise<void>; // Clipboard API + textarea/execCommand fallback
```

**Required behavior (legacy source: `liff/js/settings.js`):**
- `AppShell title="ตั้งค่า" active="settings"`.
- Profile card: avatar 56, display name, role chip (`หัวหน้าครอบครัว` primary / `สมาชิก`), chip `ใช้งานตั้งแต่ {dateThai(created_at)}`.
- Family card: family name or `ครอบครัว`, chip `{active member count} สมาชิก`.
- Admin with `family.invite_code`: label `รหัสเชิญสำหรับสมาชิกใหม่`, readonly input, `คัดลอก` button, hint `ส่งรหัสนี้ให้สมาชิกในครอบครัวเพื่อผูกบัญชี (สูงสุด 12 คน)`.
- Non-admin or missing code: notice `รหัสเชิญดูแลโดยหัวหน้าครอบครัว — สอบถามได้จากเจ้าของบัญชี`.
- Admin: link `จัดการครอบครัว` → `admin.html`.
- Members card: rows with avatar 38, name + ` (คุณ)`, sub role + ` · ถูกระงับ` when suspended, chip `ระงับ` (expense) or `ใช้งาน` (income).
- Help block: `วิธีใช้ผ่านแชท` / `พิมพ์คำสั่งสั้น ๆ ใน LINE`; opens `Sheet("วิธีใช้ผ่านแชท")` with the exact 10 rows:
  `50 กาแฟ`→`บันทึกรายจ่าย 50 บาท`, `+5000 เงินเดือน`→`บันทึกรายรับ 5,000 บาท`, `ให้ยืม 500 นัท`→`นัทติดเรา 500 บาท`, `ยืม 1000 นัท`→`เราติดนัท 1,000 บาท`, `นัทคืน 500`→`นัทแจ้งคืนเงินเรา`, `คืนนัท 500`→`เราแจ้งคืนเงินนัท`, `สรุป`→`สรุปยอดรวม`, `หนี้`→`รายการหนี้ที่ยังเปิดอยู่`, `รายการ`→`รายการล่าสุดของคุณ`, `ช่วย`→`แสดงวิธีใช้ทั้งหมด`.
  Notice text: `พิมพ์ข้อความเหล่านี้ในแชทกับ LINE Official Account ได้เลย ระบบจะแสดงการ์ดยืนยันก่อนบันทึกทุกครั้ง`; footnote `หลังพิมพ์คำสั่ง ระบบจะสร้างการ์ด “ตรวจสอบก่อนบันทึก” ให้กดยืนยัน และสามารถกด “จำคำนี้” เพื่อใช้คำสั่งเดิมครั้งต่อไปได้`.
- `รายการหนี้ทั้งหมด` link → `debts.html`.
- Logout: confirm `ออกจากระบบ LINE ใช่ไหม?`; calls `logoutLiff()`.
- Footer: `LINE Family Finance · v1.0.0` + `ข้อมูลหลักเก็บใน Supabase และสำรองไป Google Sheets`.
- Copy success `คัดลอกรหัสเชิญแล้ว ✅`; failure `คัดลอกไม่สำเร็จ กรุณากดค้างเพื่อคัดลอก`.

**Step 1 — write failing tests**

`clipboard.test.ts`: uses `navigator.clipboard.writeText` when available; falls back to textarea + `document.execCommand("copy")`; rejects when both fail.

`SettingsPage.test.tsx`:
- admin sees invite code/copy/admin link and active member count; member sees notice and no admin link.
- member rows show role/status/`(คุณ)`.
- copy success/failure toasts.
- help sheet opens with 10 exact command rows.
- logout confirm calls `logoutLiff`; cancel does not.
- footer copy.

**Step 2 — implement**

Use `useBootstrap`, `AppShell`, `Avatar`, `Chip`, `Sheet`, `useToast`, `copyText`, `logoutLiff`, `dateThai`. Keep all class names/structures from legacy.

**Step 3 — run and commit**
```powershell
npm run test:web -- web/src/lib/clipboard.test.ts web/src/pages/SettingsPage.test.tsx
npm run typecheck
git add web/src/lib/clipboard.ts web/src/lib/clipboard.test.ts web/src/pages/SettingsPage.tsx web/src/pages/SettingsPage.test.tsx web/src/entries/settings.tsx web/settings.html
git commit -m "feat(web): rebuild settings page"
```

**Review focus:** admin-only invite code; exact help rows; logout flow; copy fallback; active member count.

---

## Task 12: Admin page + CSV/JSON export

**Files:**
- Replace: `web/src/pages/AdminPage.tsx`
- Create: `web/src/lib/csv.ts`, `web/src/pages/adminLogic.ts`, `web/src/pages/AdminPage.test.tsx`, `web/src/lib/csv.test.ts`, `web/src/pages/adminLogic.test.ts`
- Modify: `web/src/entries/admin.tsx`, `web/admin.html`

**Interfaces:**
```ts
// csv.ts
export function csvCell(value: unknown): string;
export function toCsv(columns: ExportColumn[], rows: Record<string, unknown>[]): string;
export function download(filename: string, content: string, type?: string): void;

// adminLogic.ts
export type ExportKind = "debts" | "entries" | "transactions" | "members";
export interface ExportColumn { key: string; label: string; map?: (row: Record<string, unknown>) => unknown; }
export function exportColumns(kind: ExportKind): ExportColumn[];
export function exportFilename(kind: ExportKind, today: string): string;
export function buildBackupPayload(boot: Bootstrap, data: AdminExportData): Record<string, unknown>;
export function activeMemberCount(members: Member[]): number;
```

**Required behavior (legacy source: `liff/js/admin.js`):**
- Non-admin: card with `EmptyState("🔒","เฉพาะหัวหน้าครอบครัว","คุณไม่มีสิทธิ์เข้าหน้านี้", link settings.html)`; make no admin API calls.
- Admin `AppShell title="จัดการครอบครัว" back active="settings"`.
- Family card: `ครอบครัว`, family name, `คัดลอกรหัสเชิญ` when code exists, notice `รหัสเชิญ: <b>{code}</b>`.
- Stats: `สมาชิกที่ใช้งาน` `{n} / 12`; `ข้อโต้แย้งค้าง` (red when >0, green otherwise); `หนี้ที่เปิดอยู่`; `รอยืนยันการชำระ`.
- Members card: `สมาชิกในครอบครัว`, chip `{n} คน`; rows avatar 40, name + `(คุณ)`, sub role + ` · ถูกระงับ`/` · ใช้งาน`; self chip `บัญชีของคุณ`; others `ระงับ` (danger) or `เปิดใช้งาน` (ghost). Confirm messages:
  `ระงับบัญชีของ {name}? สมาชิกคนนี้จะใช้งานไม่ได้จนกว่าจะเปิดอีกครั้ง`
  `เปิดใช้งานบัญชีของ {name} อีกครั้ง?`
  `admin.suspend {memberId,status}`, local status update, toast `ระงับบัญชีแล้ว`/`เปิดใช้งานแล้ว`.
- Disputes section: heading `ข้อโต้แย้ง`, `รีเฟรช`; skeleton before load; empty `✅ ไม่มีข้อโต้แย้งค้าง` / `ทุกอย่างเรียบร้อยดี`; cards with debt title, `โต้แย้ง` chip, balance, creditor/debtor names, requester, `dateTimeThai`, reason notice, buttons `คงรายการไว้`/`ยกเลิกหนี้`, link `เปิดรายละเอียด` → `debt.html?id={debt_id}`. Resolve via `debt.resolveDispute {requestId,decision}`, remove locally, toast `ยกเลิกหนี้แล้ว`/`คงรายการไว้แล้ว`.
- Export card: title `ส่งออกข้อมูล`, copy `ดาวน์โหลดข้อมูลครอบครัวเป็น CSV (เปิดได้ใน Excel) หรือ JSON สำหรับสำรอง`; buttons `หนี้สิน.csv`, `รายการเดินบัญชี.csv`, `รายรับรายจ่าย.csv`, `สมาชิก.csv`, `สำรองข้อมูลทั้งหมด (JSON)`; hint `ดึงข้อมูลล่าสุดจาก Supabase ก่อนสร้างไฟล์`.
- CSV columns exactly as legacy:
  - debts: id,title,status,creditor,debtor,balance,total_charges,total_paid,due_date,created_at
  - entries: id,debt_id,kind,amount,status,requested_by,responded_by,note,reject_reason,created_at,responded_at
  - transactions: id,member,type,amount,category,account,note,tx_date,created_at
  - members: id,display_name,role,status,created_at,last_seen_at
  - map IDs to member/category names; empty for unknown category.
- Filenames: `หนี้สิน-{today}.csv`, `รายการเดินบัญชี-{today}.csv`, `รายรับรายจ่าย-{today}.csv`, `สมาชิก-{today}.csv`, `สำรองข้อมูล-{today}.json`.
- CSV uses UTF-8 BOM, CRLF, quoted cells with `"` doubled. JSON backup `{ generated_at, family, members, categories, ...data }` pretty-printed.
- `admin.export` fetched once and cached; busy labels `กำลังดึง...`/`กำลังสำรอง...`; toast `สร้างไฟล์แล้ว ✅`/`สำรองข้อมูลแล้ว ✅`.
- Copy invite code uses `copyText`; success `คัดลอกรหัสเชิญแล้ว ✅`, failure `คัดลอกไม่สำเร็จ`.

**Step 1 — write failing tests**

`csv.test.ts`: `csvCell('a"b') === '"a""b"'`; header + rows CRLF; null/undefined → empty; BOM added by `download` for CSV; JSON has no BOM; filename and anchor click/revoke timer.

`adminLogic.test.ts`: column keys/labels/maps; filenames; backup payload keys; active count.

`AdminPage.test.tsx`:
- non-admin lock state; no `admin.disputes`/`admin.export`.
- admin stats/family/members; suspend/activate confirm/payload/local update.
- disputes skeleton → cards → resolve keep/cancel removes; refresh calls API.
- export each button: `admin.export` called once for two exports; exact CSV header/filename; JSON shape; busy resets.
- copy code.

**Step 2 — implement**

Use `useBootstrap`, `AppShell`, `Avatar`, `Chip`, `EmptyState`, `Notice`, `Skeleton`, `useToast`, `dateTimeThai`, `todayISO`, `copyText`, `download`, `toCsv`. Keep `exportData` in a ref/state. Use `exportColumns` + `toCsv` for all four files.

**Step 3 — run and commit**
```powershell
npm run test:web -- web/src/lib/csv.test.ts web/src/pages/adminLogic.test.ts web/src/pages/AdminPage.test.tsx
npm run typecheck
git add web/src/lib/csv.ts web/src/lib/csv.test.ts web/src/pages/AdminPage.tsx web/src/pages/AdminPage.test.tsx web/src/pages/adminLogic.ts web/src/pages/adminLogic.test.ts web/src/entries/admin.tsx web/admin.html
git commit -m "feat(web): rebuild admin page and exports"
```

**Review focus:** admin guard; exact CSV columns/BOM/filenames; `admin.export` cached; dispute resolve payload; no member self-suspend UI.

---

## Task 13: Onboarding page

**Files:**
- Replace: `web/src/pages/OnboardingPage.tsx`
- Create: `web/src/pages/OnboardingPage.test.tsx`
- Modify: `web/src/entries/onboarding.tsx`, `web/onboarding.html`

**Required behavior (legacy source: `liff/js/onboarding.js`):**
- Body class `onboarding`; no AppShell.
- `initLiff`; on failure render fatal page with `เปิดแอปไม่สำเร็จ` and the legacy config notice (use `js/config.js`).
- `callRaw("bootstrap")`; if `ok` → `replace("index.html")`.
- If code !== `NOT_REGISTERED` → fatal page with message or `ไม่สามารถตรวจสอบบัญชีได้`.
- On `NOT_REGISTERED`: `getProfile()` or `res.profile`; render:
  - logo `🏠`, heading `สมุดบัญชีครอบครัว`, sub `จดรายรับ–รายจ่าย และหนี้สองฝั่ง<br>ในที่เดียว สำหรับคนในครอบครัว` (two lines).
  - card: `ผูกบัญชีกับครอบครัว`, chip `ครั้งแรกครั้งเดียว`; name field (max 40, placeholder `เช่น นัท`, prefilled displayName, hint `ชื่อนี้ต้องไม่ซ้ำกับสมาชิกคนอื่น`); code field (max 32, placeholder `เช่น FAMILY68`, uppercase, letter-spacing, hint `ขอรหัสได้จากหัวหน้าครอบครัว (คนแรกที่ผูกบัญชี)`); hidden danger error; button `ผูกบัญชีและเริ่มใช้งาน`.
  - details `ยังไม่มีรหัสเชิญ / เพิ่งติดตั้งครั้งแรก?` with the 4 setup steps.
- Empty code → error `กรุณากรอกรหัสเชิญของครอบครัว`.
- Submit `auth.register { name, code }`; busy `กำลังผูกบัญชี...`.
- Error envelope → show message, re-enable.
- Success → success screen `🎉`, `ยินดีต้อนรับ!`, `{member.display_name}` / `{family.name || "ครอบครัวของคุณ"}`, notice `ผูกบัญชีสำเร็จ กำลังพาเข้าแอป...`; `replace("index.html")` after 900 ms.
- Enter in code field submits; focus code after mount (legacy 300 ms).

**Step 1 — write failing tests**

`OnboardingPage.test.tsx`:
- bootstrap ok → `replace("index.html")`, no form.
- bootstrap error non-NOT_REGISTERED → fatal page.
- NOT_REGISTERED → form prefilled with profile displayName; focus code after timer.
- empty code → exact error, no API call.
- valid submit → `auth.register` payload; success screen; redirect after 900 ms.
- error envelope → message shown, button re-enabled.
- Enter submits.

**Step 2 — implement**

Use `initLiff`, `callRaw`, `getProfile`, `replace`, `useToast` (or inline error), `FatalPage`/`Notice`. Keep the `body.onboarding` class in HTML; render a `div` with inline `width:100%` inside it.

**Step 3 — run and commit**
```powershell
npm run test:web -- web/src/pages/OnboardingPage.test.tsx
npm run typecheck
git add web/src/pages/OnboardingPage.tsx web/src/pages/OnboardingPage.test.tsx web/src/entries/onboarding.tsx web/onboarding.html
git commit -m "feat(web): rebuild onboarding page"
```

**Review focus:** NOT_REGISTERED detection; profile fallback; exact error copy; redirect timing; no AppShell/onboarding chrome.

---

## Task 14: Entry wiring, config, skeletons, URL audit, idle prefetch

**Files:**
- Create: `web/public/js/config.js`, `web/public/.nojekyll`
- Create: `web/src/app/prefetch.ts`, `web/src/app/prefetch.test.ts`
- Modify: all seven `web/*.html`, all `web/src/entries/*.tsx`
- Modify: `scripts/check.mjs` (web checks; full replacement in Task 16 is also acceptable)

**Interfaces:**
```ts
// prefetch.ts
export const PAGE_PATHS: readonly string[]; // index.html tx.html debts.html debt.html settings.html admin.html onboarding.html
export function siblingPages(current: string): string[];
export function installPrefetch(current: string): () => void;
```

**Step 1 — finalize entry + HTML wiring**

- Every HTML uses `<div id="root">`, the exact title/theme color/skeleton from Task 1, `js/config.js`, and its matching entry.
- `web/public/js/config.js` must contain the same public values as `liff/js/config.js`:
```js
window.APP_CONFIG = {
  LIFF_ID: "2012833506-EQHl8NRL",
  API_URL: "https://tytuskieuaktukvgeyfi.supabase.co/functions/v1/api",
};
```
- Keep the LIFF SDK script and config script in the same order as legacy.
- `web/public/.nojekyll` is empty.
- Add `installPrefetch(location.pathname)` to `mount.tsx`; on `requestIdleCallback` (fallback `setTimeout(..., 1500)`), insert `<link rel="prefetch" href="sibling.html">` for the other six pages. Do not prerender and do not prefetch API responses.
- Do not add a service worker.

**Step 2 — write failing prefetch tests**

`prefetch.test.ts`:
- `siblingPages("/tx.html")` returns six paths in the legacy order, excluding `tx.html`.
- `siblingPages("/")` treats the current page as `index.html`.
- `installPrefetch` inserts one `<link rel="prefetch">` per sibling, dedupes existing links, and returns a cleanup that removes them.
- no DOM insertion before the idle callback fires (fake timers).

**Step 3 — URL/link audit**

Add a script-level check (Task 16 will run it in `check.mjs`):
- every internal `href`/`src` in `web/*.html` resolves under `web/`, under `web/public/`, or is external;
- every `href` to a page is one of the seven allowed paths (plus query strings);
- no `web/**` file references `liff/` or `chart.js`.

Run:
```powershell
npm run test:web -- web/src/app/prefetch.test.ts
npm run typecheck
npm run build
Get-ChildItem dist/*.html | Select-Object Name
Select-String -Path dist/*.html -Pattern "chart.js|cdn.jsdelivr"   # expect no matches
```
Open each `dist/*.html` and confirm the seven titles and `js/config.js` references.

**Step 4 — commit**
```powershell
git add web scripts/check.mjs
git commit -m "feat(web): wire entries, config, skeletons, and idle prefetch"
```

**Review focus:** all seven paths; config values public and identical; no Chart.js; prefetch does not break LIFF; skeletons match legacy heights; `liff/` untouched.

---

## Task 15: Playwright E2E, visual parity harness, bundle budget

**Files:**
- Create: `playwright.config.ts`, `e2e/fixtures.ts`, `e2e/apiMock.ts`, `e2e/smoke.spec.ts`, `e2e/tx-flow.spec.ts`
- Create: `scripts/capture-visual.mjs`, `scripts/compare-visual.mjs`, `scripts/check-budget.mjs`
- Modify: `.gitignore` (`dist/`, `.temp/`, `playwright-report/`, `test-results/`)

**Playwright config:**
- `testDir: "e2e"`, `fullyParallel: false`, `reporter: "list"`.
- `use: { viewport: { width: 390, height: 844 }, locale: "th-TH", timezoneId: "Asia/Bangkok", baseURL: "http://127.0.0.1:5501" }`.
- `webServer`:
  - `{ command: "node scripts/serve-liff.mjs", port: 5500, reuseExistingServer: true }`
  - `{ command: "npm run build && npm run preview:web", port: 5501, reuseExistingServer: true }`
- Project `chromium` only.
- In `page.addInitScript`, define a stub `window.liff` (logged in, `getIDToken` returns `"test-token"`, profile `นัท`); abort external LIFF SDK requests so tests are deterministic.
- In `beforeEach`, `page.route("**/functions/v1/api", handler)`, `page.clock.setFixedTime(new Date("2026-12-15T10:00:00+07:00"))`.

**API mock (`e2e/apiMock.ts`):**
- Parse `{action,payload}` and return `{ok:true,data:...}`.
- Stateful transactions array for the flow test.
- Fixtures for bootstrap, summary, debts, debt detail, notifications, admin disputes/export, register.
- Unknown action → `{ok:false,code:"UNKNOWN_ACTION",message:"action ไม่ถูกต้อง"}`.

**E2E tests:**
- `smoke.spec.ts`: for each of the seven pages, assert title, `h1` topbar (except onboarding), key text, no page errors, and no request URL containing `chart.js`. Assert tabbar has five links and the correct active tab.
- `smoke.spec.ts` also clicks `รายการ` from the dashboard and asserts URL ends with `/tx.html?view=list` and the list heading appears.
- `tx-flow.spec.ts`: open `tx.html`, save `50` baht note `กาแฟ`, assert mock received `tx.create` with `amount:50`, then open `tx.html?view=list`, edit the transaction to `60`, assert `tx.update`, delete it, assert `tx.delete` and empty state.
- No console errors (`page.on("pageerror")`, `page.on("console", msg => msg.type() === "error")`).

**Visual harness:**
- `capture-visual.mjs`: starts its own static servers for `liff/` (port 5500) and `dist/` (port 5501), waits until both respond, then launches Chromium at 390×844, locale `th-TH`, timezone `Asia/Bangkok`, fixed clock; stub LIFF; route-mock API with the same fixtures; for each page, capture legacy (`http://127.0.0.1:5500/<page>`) and new (`http://127.0.0.1:5501/<page>`) full-page screenshots to `.temp/visual/legacy/<name>.png` and `.temp/visual/new/<name>.png`; shut the servers down at the end so `npm run test:visual` is self-contained.
- Inject `* { animation: none !important; transition: none !important; }` and `visibility: hidden !important` on `.chart-wrap` before capture, so charts are masked and layout is preserved. Wait for `document.fonts.ready` and a stable network idle.
- `compare-visual.mjs`: use `pixelmatch` + `pngjs`; write diff images to `.temp/visual/diff/<name>.png`; print per-page mismatch %. Fail if any non-dashboard page > 1%; dashboard > 1% after chart masking must be inspected manually. This script is local-only (not CI) because font rendering varies.
- Do not commit screenshots; `.temp/` is ignored.

**Bundle budget (`check-budget.mjs`):**
- Read each `dist/*.html`; collect unique `<script type="module" src>` and `<link rel="modulepreload" href>` JS files.
- Gzip each file with `zlib.gzipSync`; sum per page.
- Fail if any page > 120 × 1024 bytes; print `page: shared + entry = total gzip`.
- Fail if any `dist/assets/*.js` or `dist/*.html` contains `chart.js`/`chart.umd`.
- Optionally measure LCP with CDP 4G throttling and print it; do not fail CI on LCP (document the < 1.5 s target and measure locally with Lighthouse).

**Run:**
```powershell
npm run build
npm run check:budget
npm run test:e2e
npm run test:visual   # after both servers are available; inspect .temp/visual/diff
```
Fix any layout/text mismatches before committing.

**Commit:**
```powershell
git add playwright.config.ts e2e scripts/capture-visual.mjs scripts/compare-visual.mjs scripts/check-budget.mjs .gitignore
git commit -m "test(web): add E2E, visual parity, and bundle budget"
```

**Review focus:** deterministic mocks/time; no external LIFF dependency; dashboard chart diff isolated; budget counts shared chunks; E2E flow truly round-trips through the mock.

---

## Task 16: Pages workflow, configure, check, README

**Files:**
- Modify: `.github/workflows/pages.yml`
- Modify: `scripts/configure.mjs` (write both config files)
- Modify: `scripts/check.mjs` (web checks + required files + skip `dist`/reports)
- Modify: `README.md`
- Modify: `.gitignore`

**Step 1 — Pages workflow**

Replace the upload path and add verification:
```yaml
name: Deploy LIFF to GitHub Pages

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  deploy:
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run check
      - run: npm run typecheck
      - run: npm run test:web
      - run: npm run test:functions
      - run: npm run build
      - run: npm run check:budget
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
      - id: deployment
        uses: actions/deploy-pages@v4
```
Do not run Playwright in the deploy workflow (keep it fast); document `npm run test:e2e` as the local/CI-optional gate.

**Step 2 — `configure.mjs`**

Write identical content to both:
- `liff/js/config.js`
- `web/public/js/config.js`
Use `mkdirSync(dirname(target), {recursive:true})`. Keep the validation/messages and the public-only comment. Log both paths.

**Step 3 — `check.mjs`**

Extend without removing legacy checks:
- skip `dist`, `playwright-report`, `test-results`, `.temp` in `walk`;
- check `web/**/*.html` asset refs: `/src/...` under `web/`, `js/config.js` under `web/public/js/config.js`, external skipped; no path outside `web/`;
- count `web/src/**/*.{ts,tsx}` and fail if zero;
- required: all seven `web/*.html`, all seven entries, `web/public/js/config.js`, `vite.config.ts`, `vitest.config.ts`, `playwright.config.ts`;
- fail if any `web/src/**` imports `chart.js`/`chart.umd` (including `chart.umd.js`) or has a module/asset reference into `liff/` (`from`, dynamic `import(`, `require(`, `new URL(`, asset attrs); do not match user-facing copy strings such as the legacy-parity `liff/js/config.js` text in `lib/liff.ts`/tests;
- JSON parse all JSON (except skipped dirs);
- keep the legacy `liff` checks and 56-test suite untouched.

**Step 4 — README**

Add a section `## เว็บใหม่ (React + TypeScript)` with:
- dev/build/preview commands;
- `npm run verify`, `npm run test:e2e`, `npm run test:visual`, `npm run check:budget`;
- `npm run configure` writes both `liff/js/config.js` and `web/public/js/config.js`;
- Pages deploys `dist/` from `main`; `liff/` is the rollback;
- URL list unchanged (`index.html`, `tx.html`, `debts.html`, `debt.html`, `onboarding.html`, `settings.html`, `admin.html`);
- performance budget and how to measure LCP;
- rollback: revert the workflow path to `liff` and re-run Pages, or revert the React commits;
- manual acceptance checklist from the design §7 (LINE 1:1/group, receipt undo, `?diag=1`);
- note charts are SVG now and are the only intentional visual delta.

**Step 5 — run and commit**
```powershell
npm run check
npm run verify
git add .github/workflows/pages.yml scripts/configure.mjs scripts/check.mjs README.md .gitignore
git commit -m "ci: build and deploy React frontend from dist"
```

**Review focus:** workflow uploads `dist` only; Node 24; no secrets; `liff/` still deployable; configure writes both; check catches missing web entries; README rollback accurate.

---

## Task 17: Final verification, review, and merge preparation

**Step 1 — full local verification**
```powershell
npm run verify
npm run test:e2e
npm run test:visual
git status --short
git log --oneline ee996bf..HEAD
git diff --stat ee996bf..HEAD -- liff assets
```
Expected:
- `check` passes (legacy + web);
- `typecheck` clean;
- web tests pass;
- 56/56 function tests;
- build produces seven HTML files;
- budget under 120 KB gzip/page;
- E2E passes;
- visual diffs reviewed (charts masked; only expected deltas);
- `liff`/`assets` diff empty.

**Step 2 — manual acceptance**
- Open `dist/index.html` via the LIFF URL or `npm run preview:web` in a browser with a mocked/real LIFF session.
- Verify all seven pages and tab navigation.
- In LINE: type `50 กาแฟ` 1:1, undo within 5 minutes, `สรุป`, `หนี้`, `ช่วย`; repeat in a group if available. Record the exact group behavior (including any group-scoped user ID) instead of guessing.
- Verify `?diag=1` still reports `db.ok`/`line.ok`.

**Step 3 — review**
- Run `requesting-code-review` on the branch diff against `ee996bf`.
- Address findings with `receiving-code-review`; do not blindly implement unclear feedback.
- Re-run `npm run verify` after fixes.

**Step 4 — finish the branch**
- Run `finishing-a-development-branch`.
- Because production backend is already deployed from `line-chat-fix`, merging `react-frontend` into `main` includes Plan 1 + Plan 2. Confirm with the user before pushing/merging.
- Pages deploys automatically on push to `main`; verify the live site and Rich Menu links.
- Rollback: revert the merge commit (or the workflow path change) and re-run Pages; `liff/` still exists. Supabase schema/functions are unchanged by this plan.

**Commit any final fixes:**
```powershell
git add -A
git commit -m "chore(web): final parity and verification fixes"
```

---

## Execution Notes

- Recommended execution: **subagent-driven** (one task per subagent, review after each). If provider quota blocks subagents, the main session implements the same tasks inline.
- Do not start Task 7 before Tasks 1–6 are green; pages depend on the shell, cache, API, and charts.
- Keep commits scoped to one task. Do not mix CSS/backend/workflow changes into page tasks.
- When a legacy behavior is ambiguous, the legacy file named in the task is the source of truth; do not redesign.
- Never print `LINE_CHANNEL_ACCESS_TOKEN`, `CRON_SECRET`, `MIRROR_SECRET`, or Supabase service keys.
- After each task, check `git diff --stat ee996bf..HEAD -- liff assets` is empty.
- If a test reveals a genuine legacy bug (not a parity requirement), stop and record it in the task report; fix it only with user approval.

### Final review record (2026-12-17)

- Task reviews for Tasks 1–16 approved with parked minors; Task 17 verification passed `npm run verify`, E2E 9/9, visual parity 6×0.000% + dashboard 0.005% (text anti-aliasing), budget 71.5–78.4 KB gzip/page, `liff/`+`assets/` diff empty.
- LCP on the dashboard (mocked API, local preview, Playwright Chromium): 4G-only median 988 ms; 4G+4×CPU median 1672 ms; unthrottled 204 ms. Target <1.5 s is met on network-only 4G; the stricter Lighthouse-style CPU condition misses by ~170 ms. Accepted and documented, not a merge blocker.
- Final review hardening fixes: `fetchBootstrap` rejects `ok` envelopes with no data; config error copy points to `js/config.js`; clipboard fallback textarea is readonly and restores focus; prefetch dedupes at insertion time and ignores non-page prefetches; admin export falls back to empty rows; settings removes dead `Partial` fallbacks and restores confirm spies; onboarding uses the profile `name` fallback; `check-budget` fails pages with no module entry and anchors attribute matching; `check.mjs` catches `chart.umd.js`, protocol-relative/single-quoted web refs, resolves relative refs beside the page first; E2E/visual external handler no longer falls back to the network; smoke asserts the `NOT_REGISTERED` bootstrap call and prefilled name.
- Remaining deferred (not blocking): DebtPage layout heuristic/DRY minors, admin busy-state scoping and notice wrapper, visual/E2E mock fixture dedupe, optional CDP LCP script, manual LINE 1:1/group acceptance (requires the user in LINE).


