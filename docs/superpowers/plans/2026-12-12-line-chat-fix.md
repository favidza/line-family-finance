# LINE Chat Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make typing a transaction in LINE 1:1, group, or room save it immediately with a 5-minute undo, and make every Flex card pass LINE validation so the bot never goes silent.

**Architecture:** Fix the two invalid Flex constructs, replace the strict chat parser with a natural Thai parser, insert chat transactions directly (no confirmation card), add group/room routing plus reply→push fallback, and collapse dashboard bootstrap into one `fn_bootstrap` RPC. Runtime stays TypeScript on Supabase Edge Functions; Rust parity tooling is a separate plan.

**Tech Stack:** Deno/TypeScript Edge Functions, Supabase Postgres/PostgREST, Node 24 built-in test runner with `--experimental-strip-types`, LINE Messaging API, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-12-line-chat-react-rewrite-design.md`

## Global Constraints

- Runtime is TypeScript on Supabase Edge Functions. No Rust or WASM at runtime.
- Keep these public page paths unchanged: `index.html`, `tx.html`, `debts.html`, `debt.html`, `onboarding.html`, `settings.html`, `admin.html`.
- Do not modify the Rich Menu, its image, or its URLs.
- Transactions written from chat must use `source = 'chat'`, `amount > 0`, `amount <= 1000000`, and a Bangkok (`Asia/Bangkok`) `tx_date`.
- Do not change existing debt/settlement business rules; debt creation and settlement requests keep the confirmation card.
- Any user message that cannot be handled must get at least one reply or push. Silence is a bug.
- Flex invariants: no `separator` may contain `style`; a `spacer` may only be the first or last child of a box.
- Follow existing code style: 2-space indent, double quotes, named exports, no framework added to Edge Functions.
- Test command for functions: `npm run test:functions` (Node 24 strips TypeScript types; no Deno required).

## Review Focus

- A text with no amount (for example `กาแฟ`) must never insert a transaction; it must reply with help/unknown.
- `กาแฟ 50`, `50กาแฟ`, `๕๐ กาแฟ`, and `เมื่อวาน 50 กาแฟ` must all resolve to the same amount and note the user intended.
- An amount of `0` or above `1,000,000` must be rejected with a message, never inserted.
- A `tx_undo` postback using another member's transaction id must not delete anything.
- A used or expired reply token must fall back to push, so the user still sees a response.

---

### Task 1: Flex validation invariants and hotfix

**Files:**
- Create: `tests/functions/deno-stub.ts`
- Create: `tests/functions/flex.test.ts`
- Create: `scripts/validate-flex.mjs`
- Modify: `supabase/functions/_shared/flex.ts`
- Modify: `package.json`

**Interfaces:**
- Consumes: existing exports from `supabase/functions/_shared/flex.ts`.
- Produces: `flexReceipt(tx, opts?: { undo?: boolean; saveRule?: boolean }): J`; all Flex builders satisfying the two LINE invariants.

- [ ] **Step 1: Add the test harness stub and script**

Create `tests/functions/deno-stub.ts`:

```ts
const values: Record<string, string> = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role",
  LINE_CHANNEL_SECRET: "test-channel-secret",
  LINE_CHANNEL_ACCESS_TOKEN: "test-channel-token",
  LIFF_CHANNEL_ID: "1234567890",
  LIFF_ID: "2012833506-EQHl8NRL",
};

(globalThis as Record<string, unknown>).Deno = {
  env: { get: (key: string) => values[key] },
};
```

Add to `package.json` scripts:

```json
"test:functions": "node --experimental-strip-types --test \"tests/functions/**/*.test.ts\""
```

- [ ] **Step 2: Write the failing invariant test**

Create `tests/functions/flex.test.ts`. Import `./deno-stub.ts` first, then every Flex builder and `C`. Assert over all payloads: message is `type: "flex"`, `altText.length <= 390`, no `separator` has a `style` key, and every `spacer` is at index `0` or `contents.length - 1` of its box.

Sample data must include every builder: `flexWelcome`, `flexRegisterRequired`, `flexHelp`, `flexUnknown`, `flexSummary`, `flexDebtCreated`, `flexSettlementRequest`, `flexSettlementResult`, `flexDeleteRequest`, `flexDeleteResult`, `flexDisputeNotice`, `flexDisputeResolved`, `flexDueReminder`, `flexDailyNudge`, `flexReceipt` (bare and with `{ undo: true, saveRule: true }`), `flexConfirmPending` for `tx`, `debt_new`, and `settle`, `flexDebtList`, and `flexSimple`.

Use a recursive walker:

```ts
function walk(node: any, path: string, errors: string[]) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    node.forEach((child, i) => {
      if (child?.type === "spacer" && i !== 0 && i !== node.length - 1) {
        errors.push(`${path}[${i}] spacer in the middle of a box`);
      }
      walk(child, `${path}[${i}]`, errors);
    });
    return;
  }
  if (node.type === "separator" && "style" in node) {
    errors.push(`${path} separator has style=${node.style}`);
  }
  for (const [key, value] of Object.entries(node)) walk(value, `${path}.${key}`, errors);
}
```

- [ ] **Step 3: Run the test and confirm it fails**

Run: `npm run test:functions`
Expected: FAIL, reporting `separator has style=dashed` and `spacer in the middle of a box`.

- [ ] **Step 4: Fix `flex.ts`**

Delete `dashedSeparator()` and replace every call with `separator()`.
Change `chipRow` to append only the right text, with `flex: 1` and `align: "end"`, and no `spacer`:

```ts
function chipRow(left: J[], rightText?: string, rightColor = C.muted): J {
  const contents: J[] = [...left];
  if (rightText) {
    contents.push(t(rightText, { size: "xs", color: rightColor, align: "end", flex: 1, weight: "bold" }));
  }
  return { type: "box", layout: "horizontal", contents };
}
```

Extend `flexReceipt` signature to `opts: { undo?: boolean; saveRule?: boolean } = {}`. When `opts.undo`, append `btn("ยกเลิก (5 นาที)", { type: "postback", data: \`act=tx_undo&id=${tx.id}\`, displayText: "ยกเลิกรายการ" }, { style: "link" })` after the footer button box. When `opts.saveRule`, append `btn("จำคำนี้", { type: "postback", data: \`act=rule_save&id=${tx.id}\`, displayText: "จำคำนี้" }, { style: "link" })` in the same footer.

- [ ] **Step 5: Run the test and confirm it passes**

Run: `npm run test:functions`
Expected: PASS for every payload.

- [ ] **Step 6: Add the optional live LINE validator**

Create `scripts/validate-flex.mjs` that reads `.env` (same parsing style as other scripts), imports the builders, builds the same sample payloads, and posts each to `https://api.line.me/v2/bot/message/validate/reply`. Exit non-zero if any response is not 200, printing the LINE error body. Do not print the token.

- [ ] **Step 7: Commit**

```bash
git add package.json tests/functions supabase/functions/_shared/flex.ts scripts/validate-flex.mjs
git commit -m "fix(flex): remove unsupported dashed separator and mid-box spacer"
```

---

### Task 2: Natural Thai transaction parser

**Files:**
- Create: `fixtures/chat-cases.json`
- Create: `tests/functions/parse.test.ts`
- Create: `tests/functions/categorize.test.ts`
- Create: `supabase/functions/_shared/categorize.ts`
- Modify: `supabase/functions/_shared/parse.ts`

**Interfaces:**
- Produces: `parseText(input: string, today?: string): Parsed | null`, where a transaction is `{ kind: "tx"; txType: "income" | "expense"; amount: number; note: string; keyword: string; account: string | null; date: string }`. `parseText` still returns commands, `debt_new`, and `settle` exactly as before.
- Produces: `guessCategoryId(note: string, categories: Array<{ id: string; name: string; type: string }>): string | null`.
- Consumes: `bangkokToday()` from `_shared/util.ts` as the default `today`.

- [ ] **Step 1: Write the shared fixture file**

Create `fixtures/chat-cases.json` as an array of `{ name, input, today, expected }`. Include at least these cases (all with `today: "2026-12-12"`):

| input | expected |
|---|---|
| `50 กาแฟ` | tx expense 50, note `กาแฟ`, keyword `กาแฟ`, account null, date `2026-12-12` |
| `50กาแฟ` | same as above |
| `กาแฟ 50` | same as above |
| `กินข้าว 50` | tx expense 50, note `ข้าว` |
| `ค่ากาแฟ 50` | tx expense 50, note `ค่ากาแฟ` |
| `เมื่อวาน 50 กาแฟ` | tx expense 50, note `กาแฟ`, date `2026-12-11` |
| `เมื่อวานซืน 50 กาแฟ` | date `2026-12-10` |
| `๕๐ กาแฟ` | tx expense 50 |
| `รับ 5000 เงินเดือน` | tx income 5000, note `เงินเดือน` |
| `ขาย 300` | tx income 300, note `""` |
| `+500` | tx income 500, note `""` |
| `-50 กาแฟ` | tx expense 50, note `กาแฟ` |
| `โอน 100 ค่ากาแฟ` | tx expense 100, note `ค่ากาแฟ`, account `พร้อมเพย์` |
| `50 กาแฟ สด` | tx expense 50, note `กาแฟ`, account `เงินสด` |
| `12/12/2026 50 กาแฟ` | date `2026-12-12`, note `กาแฟ` |
| `2026-12-11 50 กาแฟ` | date `2026-12-11`, note `กาแฟ` |
| `กาแฟ` | null |
| `0 กาแฟ` | null |
| `1000001 กาแฟ` | null |
| `สรุป` | command `summary` |
| `หนี้` | command `debts` |
| `ช่วย` | command `help` |
| `ให้ยืม 500 นัท` | debt_new owed_to_me 500 otherName `นัท` |
| `ยืม 1000 นัท` | debt_new i_owe 1000 otherName `นัท` |
| `คืนนัท 500` | settle pay 500 otherName `นัท` |
| `นัทคืน 500` | settle receive 500 otherName `นัท` |
| `ข้าวผัด 2 จาน 120` | tx expense 2 (first number, per spec), note `ข้าวผัด จาน 120` |

- [ ] **Step 2: Write the failing parser test**

`tests/functions/parse.test.ts` imports the fixture JSON and asserts deep equality of `parseText(input, today)` to `expected` for every case. Run each case as its own `test(case.name, ...)` so failures name the input.

- [ ] **Step 3: Write the failing category test**

`tests/functions/categorize.test.ts`:

```ts
const categories = [
  { id: "food", name: "อาหาร", type: "expense" },
  { id: "travel", name: "เดินทาง", type: "expense" },
  { id: "utility", name: "ค่าน้ำค่าไฟ", type: "expense" },
  { id: "health", name: "สุขภาพ", type: "expense" },
  { id: "fun", name: "บันเทิง", type: "expense" },
  { id: "study", name: "การศึกษา", type: "expense" },
  { id: "other", name: "อื่นๆ", type: "expense" },
];
```

Assert `กาแฟ`→`food`, `ข้าวผัด`→`food`, `น้ำมัน`→`travel`, `ค่าไฟ`→`utility`, `ยา`→`health`, `หนัง`→`fun`, `หนังสือ`→`study`, `ของขวัญ`→null (unknown must not silently become `อื่นๆ`).

- [ ] **Step 4: Run the tests and confirm they fail**

Run: `npm run test:functions`
Expected: parser failures for reordered text, Thai digits, dates, and missing `account`/`date`; categorize module not found.

- [ ] **Step 5: Implement the parser**

In `parse.ts`, keep the command, debt, and settlement branches first, then replace the remaining branches with one generic transaction path:

1. Normalize whitespace and convert Thai digits `๐–๙` to ASCII.
2. Extract and remove `เมื่อวานซืน`, `เมื่อวาน`, `วันนี้`, `YYYY-MM-DD`, and `DD/MM/YYYY`; compute the date from `today`, rejecting impossible dates.
3. Find the first amount matching `/(\d[\d,]*(?:\.\d{1,2})?)/`; reject missing, `0`, or `> 1000000`.
4. Remove the amount, a leading `+` or `-` sign, `บาท`, `฿`, and leading action verbs `จ่าย|ใช้|ซื้อ|กิน|เติม|รับ|ได้|ขาย`.
5. Detect account (`บัตร`→`บัตรเครดิต`, `พร้อมเพย์|โอน`→`พร้อมเพย์`, `สด|เงินสด`→`เงินสด`) and remove those words.
6. Set `txType` to income for a leading `+` or any of `รับ|ได้|ขาย|เงินเดือน|โบนัส|รายรับ`; otherwise expense.
7. Collapse the remaining text into `note`; `keyword = note`.
8. Return `null` when no amount was found.

- [ ] **Step 6: Implement `categorize.ts`**

Keyword map to category names: อาหาร: `กาแฟ, ข้าว, อาหาร, กิน, ชา, น้ำ, ขนม, ผลไม้`; เดินทาง: `รถ, น้ำมัน, bts, mrt, แท็กซี่, วิน, ทาง`; ค่าน้ำค่าไฟ: `ค่าน้ำ, ค่าไฟ, ไฟฟ้า, ประปา, อินเทอร์เน็ต`; สุขภาพ: `ยา, หมอ, โรงพยาบาล, คลินิก`; บันเทิง: `หนัง, เกม, เที่ยว, คาเฟ่`; การศึกษา: `หนังสือ, โรงเรียน, คอร์ส, เรียน`. Match category name contained in the note first, then keyword, case-insensitive; return `null` when nothing matches.

- [ ] **Step 7: Run the tests and confirm they pass**

Run: `npm run test:functions`
Expected: PASS for every fixture and category case.

- [ ] **Step 8: Commit**

```bash
git add fixtures tests/functions/parse.test.ts tests/functions/categorize.test.ts supabase/functions/_shared/parse.ts supabase/functions/_shared/categorize.ts
git commit -m "feat(chat): parse natural Thai transactions and guess categories"
```

---

### Task 3: Direct-save chat transactions with 5-minute undo

**Files:**
- Create: `tests/functions/undo.test.ts`
- Modify: `tests/functions/flex.test.ts`
- Modify: `supabase/functions/line-webhook/index.ts`

**Interfaces:**
- Consumes: `parseText`, `guessCategoryId`, `flexReceipt(tx, { undo: true, saveRule: true })`.
- Produces: `canUndo(createdAt: string, now?: number): boolean` exported from `_shared/util.ts` (used by the webhook handler and tested directly).

- [ ] **Step 1: Write the failing undo-window test**

Create `tests/functions/undo.test.ts`:

```ts
import { canUndo } from "../../supabase/functions/_shared/util.ts";

test("allows undo inside five minutes", () => {
  assert.equal(canUndo("2026-12-12T10:00:00.000Z", Date.parse("2026-12-12T10:04:59.000Z")), true);
});
test("blocks undo at five minutes", () => {
  assert.equal(canUndo("2026-12-12T10:00:00.000Z", Date.parse("2026-12-12T10:05:00.000Z")), false);
});
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `npm run test:functions`
Expected: FAIL because `canUndo` is not exported.

- [ ] **Step 3: Pin the receipt button behavior**

Task 1's reviewer found the `flexReceipt` options are not pinned. Extend `tests/functions/flex.test.ts` with a focused assertion: a bare receipt must not contain `act=tx_undo` or `act=rule_save`; a receipt with `{ undo: true, saveRule: true }` must contain postback buttons whose `action.data` is `act=tx_undo&id=<id>` and `act=rule_save&id=<id>`. Run the test and confirm it passes before continuing (it should, because Task 1 already implemented the buttons).

- [ ] **Step 4: Implement `canUndo` and direct save**

Add to `_shared/util.ts`:

```ts
export const UNDO_WINDOW_MS = 5 * 60 * 1000;
export function canUndo(createdAt: string, now = Date.now()): boolean {
  const created = new Date(createdAt).getTime();
  return Number.isFinite(created) && now - created <= UNDO_WINDOW_MS;
}
```

In `line-webhook/index.ts`, replace the `parsed.kind === "tx"` pending branch with a direct insert:

```ts
async function saveChatTx(sb: Sb, member: Member, tx: {
  txType: "income" | "expense";
  amount: number;
  note: string;
  account: string | null;
  date: string;
  categoryId: string | null;
}) { /* insert source:'chat', return row or null */ }
```

Load the family categories once per text event, resolve `categoryId = rule?.category_id ?? guessCategoryId(note, categories)`, then insert. Reply with `flexReceipt({ ...row, category_name, ... }, { undo: true, saveRule: true })`. If insert fails, reply `บันทึกไม่สำเร็จ กรุณาลองใหม่`; never return silently.

Also direct-save the exact-rule shortcut (`default_amount`) with the same receipt + undo, instead of the pending card.

- [ ] **Step 5: Add the `tx_undo` postback**

In `handlePostback`, add:

```ts
if (act === "tx_undo") {
  // select id, created_at where id = p.id, member_id = member.id, deleted_at is null
  // if missing -> "ไม่พบรายการนี้ หรือถูกลบไปแล้ว"
  // if !canUndo(created_at) -> "ยกเลิกได้ภายใน 5 นาทีหลังบันทึกเท่านั้น"
  // else update deleted_at = now() -> "ยกเลิกแล้ว ✅"
}
```

Do not accept a transaction id without also filtering `member_id = member.id`.

- [ ] **Step 6: Add the `rule_save` postback**

The tx confirmation card is gone, so `act=pend_save` alone would make the `rules` table unreachable. Add `act=rule_save`: load the transaction by `id` and `member_id`, then `upsert` a rule with `keyword = tx.note`, `intent = "tx"`, `tx_type`, `category_id`, `account`, and `default_amount = tx.amount` (skip when `note` is empty or longer than 60 chars). Reply `จำคำนี้แล้ว ✅`. Keep `pend_save` working for legacy cards.

- [ ] **Step 7: Run tests and confirm they pass**

Run: `npm run test:functions`
Expected: PASS, including the undo window and receipt-button tests.

- [ ] **Step 8: Commit**

```bash
git add tests/functions/undo.test.ts tests/functions/flex.test.ts supabase/functions/_shared/util.ts supabase/functions/line-webhook/index.ts
git commit -m "feat(chat): save transactions immediately with five-minute undo"
```

---

### Task 4: Group/room support, privacy policy, and reply fallback

**Files:**
- Create: `tests/functions/diag.test.ts`
- Create: `tests/functions/chat-policy.test.ts`
- Create: `supabase/functions/_shared/diag.ts`
- Create: `supabase/functions/_shared/chat-policy.ts`
- Modify: `supabase/functions/_shared/line.ts`
- Modify: `supabase/functions/line-webhook/index.ts`

**Interfaces:**
- Changes: `replyMessage(replyToken: string, messages: unknown[]): Promise<boolean>` (was `Promise<void>`).
- Produces: `respond(replyToken: string, target: string | null, messages: unknown[]): Promise<boolean>` in the webhook module; tries reply, then push when reply fails.
- Produces: `diagAuthorized(header: string | null, secrets: { cron: string; mirror: string }): boolean`.
- Produces: `chatSurface(sourceType: "user" | "group" | "room", parsed: Parsed | null): "reply" | "direct" | "ignore"`.

- [ ] **Step 1: Write the failing diag auth test**

`tests/functions/diag.test.ts`:

```ts
test("accepts cron secret", () => assert.equal(diagAuthorized("abc", { cron: "abc", mirror: "" }), true));
test("accepts mirror secret", () => assert.equal(diagAuthorized("xyz", { cron: "", mirror: "xyz" }), true));
test("rejects empty header", () => assert.equal(diagAuthorized(null, { cron: "abc", mirror: "xyz" }), false));
test("rejects when no secret configured", () => assert.equal(diagAuthorized("", { cron: "", mirror: "" }), false));
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `npm run test:functions`
Expected: FAIL because `diag.ts` does not exist.

- [ ] **Step 3: Implement `diag.ts`**

```ts
export function diagAuthorized(header: string | null, secrets: { cron: string; mirror: string }): boolean {
  if (!header) return false;
  return [secrets.cron, secrets.mirror].some((s) => s.length > 0 && s === header);
}
```

- [ ] **Step 4: Write the failing group-privacy test**

`tests/functions/chat-policy.test.ts` asserts, with `chatSurface`:

| source | parsed | surface |
|---|---|---|
| `user` | tx | `reply` |
| `user` | command `summary` | `reply` |
| `group` | tx | `reply` |
| `group` | command `help` | `reply` |
| `group` | command `summary`, `debts`, or `txs` | `direct` |
| `group` | `debt_new` or `settle` | `direct` |
| `group` | `null` | `ignore` |
| `room` | tx | `reply` |
| `room` | command `summary` | `direct` |
| `room` | `null` | `ignore` |

- [ ] **Step 5: Run it and confirm it fails**

Run: `npm run test:functions`
Expected: FAIL because `chat-policy.ts` does not exist.

- [ ] **Step 6: Implement `chat-policy.ts`**

```ts
import type { Parsed } from "./parse.ts";
export type ChatSurface = "reply" | "direct" | "ignore";
export function chatSurface(sourceType: "user" | "group" | "room", parsed: Parsed | null): ChatSurface {
  if (sourceType === "user") return "reply";
  if (!parsed) return "ignore";
  if (parsed.kind === "tx") return "reply";
  if (parsed.kind === "command" && parsed.command === "help") return "reply";
  return "direct";
}
```

- [ ] **Step 7: Make reply failures observable**

Change `replyMessage` to `return res.ok` (still log the body on failure). No caller needs the old `void` type.

Add `respond` in `line-webhook/index.ts` and replace user-facing `replyMessage(...)` calls in `handleText`, `handlePostback`, and `handleEvent` with:

```ts
await respond(replyToken, target, messages);
```

Compute `target` once per event:

```ts
const target = ev.source?.type === "group"
  ? ev.source.groupId
  : ev.source?.type === "room"
  ? ev.source.roomId
  : ev.source?.userId ?? null;
```

- [ ] **Step 8: Accept group and room events with the privacy policy**

Remove the line `if (ev.source?.type && ev.source.type !== "user") return;`.

Remove the `!lineUserId` early return. For a text message without `userId`, reply with `textMessage("กรุณาทักบอทในแชทส่วนตัวเพื่อผูกบัญชี: " + liffUrl("onboarding.html"))`. For events with a `userId`, look up the member exactly as today.

Pass `sourceType = ev.source?.type ?? "user"` into `handleText`. After parsing (and the exact-rule check), call `chatSurface(sourceType, parsed)`:

- `reply`: send the card in the room as today.
- `direct`: push the card to `member.line_user_id` and reply in the room with `textMessage("ส่งรายละเอียดในแชทส่วนตัวแล้ว")`. This covers `สรุป`, `หนี้`, `รายการ`, debt creation, and settlement creation.
- `ignore`: return without sending anything. In 1:1, an unparsed text still gets `flexUnknown`; in a group or room it is silent to avoid spamming the family.

In the `Deno.serve` catch block, after logging, `await pushMessage(target, [textMessage("ขออภัย ระบบขัดข้อง กรุณาลองพิมพ์ใหม่อีกครั้ง")])` when `target` exists.

- [ ] **Step 9: Run tests and confirm they pass**

Run: `npm run test:functions`
Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add tests/functions/diag.test.ts tests/functions/chat-policy.test.ts supabase/functions/_shared/diag.ts supabase/functions/_shared/chat-policy.ts supabase/functions/_shared/line.ts supabase/functions/line-webhook/index.ts
git commit -m "feat(chat): support groups with privacy policy and reply fallback"
```

---

### Task 5: Diagnostics endpoint

**Files:**
- Modify: `supabase/functions/line-webhook/index.ts`

**Interfaces:**
- Consumes: `diagAuthorized`.
- Produces: `GET /functions/v1/line-webhook?diag=1` returning JSON health data.

- [ ] **Step 1: Implement the diagnostic branch**

Before the `POST` guard:

```ts
const url = new URL(req.url);
if (req.method === "GET" && url.searchParams.get("diag") === "1") {
  const ok = diagAuthorized(req.headers.get("x-diag-secret"), {
    cron: env.cronSecret,
    mirror: env.mirrorSecret,
  });
  if (!ok) return new Response("forbidden", { status: 403 });
  // return JSON only; never include secret values
}
```

Report: booleans for `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `LINE_CHANNEL_SECRET`, `LINE_CHANNEL_ACCESS_TOKEN`, `LIFF_ID`; DB ping (select one family id); LINE bot info (`GET https://api.line.me/v2/bot/info`) with `ok` and `displayName` only; count of `webhook_events` from the last 24 hours.

- [ ] **Step 2: Verify locally**

Run: `npm run test:functions`
Expected: PASS (no test covers network calls).

- [ ] **Step 3: Commit**

```bash
git add supabase/functions/line-webhook/index.ts
git commit -m "feat(webhook): add guarded diagnostics endpoint"
```

---

### Task 6: One-round-trip bootstrap RPC

**Files:**
- Create: `supabase/migrations/20261212000100_bootstrap.sql`
- Modify: `supabase/functions/api/index.ts`

**Interfaces:**
- Produces: `public.fn_bootstrap(p_member uuid) returns jsonb` with keys `member`, `family`, `members`, `categories`, `summary`, `unread`, `notifications` (20), `today`, `recent_transactions` (5).
- Changes: API action `bootstrap` returns that object; on RPC error it falls back to the current multi-query response plus `recent_transactions`.

- [ ] **Step 1: Write the migration**

Use `security definer`, `set search_path = public`, and raise `MEMBER_NOT_FOUND` when the member is missing or not active. Hide `invite_code` unless the member role is `admin`. Add:

```sql
revoke all on function public.fn_bootstrap(uuid) from public, anon, authenticated;
grant execute on function public.fn_bootstrap(uuid) to service_role;
```

`recent_transactions` items contain `id, type, amount, note, tx_date, category_name`, ordered `created_at desc`, limit 5.

- [ ] **Step 2: Call the RPC from the API**

Replace the six parallel queries in `case "bootstrap"` with:

```ts
const boot = await sb.rpc("fn_bootstrap", { p_member: me.id });
if (!boot.error && boot.data) return ok(boot.data);
```

Keep the old queries in a `bootstrapFallback(me)` helper and merge `recent_transactions: []` so the response shape is stable.

- [ ] **Step 3: Update the API test fixture**

No API unit test runner exists; verify with a type check:

Run: `npx tsc --noEmit --allowImportingTsExtensions --module nodenext --moduleResolution nodenext --target es2022 supabase/functions/api/index.ts`
Expected: exit 0, or only errors that already exist on the untouched file (record them before the change).

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/20261212000100_bootstrap.sql supabase/functions/api/index.ts
git commit -m "perf(api): bootstrap in one RPC round trip"
```

---

### Task 7: Deploy and verify against LINE

**Files:**
- Modify: `README.md` (add the deploy/verify commands and `?diag=1` usage)

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Ask the human to authenticate Supabase**

The human runs `npx supabase login` and `npx supabase link --project-ref tytuskieuaktukvgeyfi`. Do not proceed with deploys until it succeeds.

- [ ] **Step 2: Deploy database and functions**

```bash
npx supabase db push --remote
npx supabase functions deploy api line-webhook reminders sheets-export --no-verify-jwt
```

Expected: migration `20261212000100_bootstrap.sql` applied; each function reports a new version.

- [ ] **Step 3: Validate all Flex payloads live**

Run: `node scripts/validate-flex.mjs`
Expected: every payload prints status 200; exit code 0.

- [ ] **Step 4: Check diagnostics**

```bash
curl -s -H "x-diag-secret: $env:CRON_SECRET" "https://tytuskieuaktuvgeyfi.supabase.co/functions/v1/line-webhook?diag=1"
```

Expected: all env booleans true, DB ping ok, LINE bot info ok.

- [ ] **Step 5: Manual LINE acceptance test**

In the bot’s 1:1 chat, send each of: `50 กาแฟ`, `กาแฟ 50`, `๕๐ กาแฟ`, `เมื่อวาน 50 กาแฟ`, `สรุป`, `หนี้`, `ช่วย`.

Expected each time: a visible card, and `50 กาแฟ` creates a row with `source = 'chat'`. Press `ยกเลิก` within 5 minutes; the row disappears from the app and a second press says it cannot be undone.

Add the OA to a test group, send `50 กาแฟ`, and confirm a card appears and the row is saved for the linked member. If LINE returns a group-scoped user id that does not match `members.line_user_id`, record the observed id in the issue and stop; do not guess.

- [ ] **Step 6: Commit docs**

```bash
git add README.md
git commit -m "docs: document chat fix deploy and diagnostics"
```
