# LINE Family Finance — Chat Fix + React/TS Rewrite Design

วันที่: 2026-12-12
สถานะ: รออนุมัติ
เจ้าของ: ครอบครัว (ผู้ใช้ LINE OA “Balance.”)

## 1. ทำไมต้องทำ

ผู้ใช้พิมพ์รายการในแชท 1:1 กับ OA แล้ว **ไม่มีอะไรขึ้นเลย** และข้อมูลไม่ถูกบันทึก
ทำให้ต้องเปิดเว็บเพื่อกรอกแทน เป้าหมายคือทำให้พิมพ์ใน LINE แล้วบันทึกได้จริง
พร้อมทำให้เว็บเร็ว/ลื่นขึ้นโดย **หน้าตาเหมือนเดิม**, URL เดิม, Rich Menu ไม่แตะ,
ยัง deploy บน GitHub Pages และใช้ Supabase เป็นฐานข้อมูล

## 2. หลักฐานจากการตรวจสอบ (root cause)

### 2.1 Flex message ถูก LINE ปฏิเสธทั้งใบ

ทดสอบ payload จริงกับ `POST https://api.line.me/v2/bot/message/validate/reply`
(ใช้ token ของ OA “Balance.”) พบว่า Flex ต่อไปนี้ **invalid**:

- `flexReceipt`, `flexConfirmPending`, `flexDebtCreated`, `flexSettlementRequest`,
  `flexDeleteRequest`, `flexDisputeNotice`, `flexSummary`

สาเหตุมี 2 จุดใน `supabase/functions/_shared/flex.ts`:

1. `dashedSeparator()` ใส่ `style: "dashed"` ใน separator
   → LINE response: `unknown field ... /body/contents/N/style`
   (separator ของ LINE รองรับแค่ `margin`, `color`)
2. `chipRow()` ใส่ `spacer` ไว้กลาง horizontal box
   → LINE response: `spacer must be the fist or last element of the box`

เมื่อทดลองลบ `style` ของ separator และเอา spacer ออก แล้ว validate ใหม่
**ทั้ง 17 payload ผ่าน 200 ทั้งหมด** จึงยืนยันว่าเป็นต้นเหตุจริง

ผลที่ผู้ใช้เห็น: พิมพ์ `50 กาแฟ` → สร้าง pending → ส่งการ์ดยืนยัน → LINE reject
→ ไม่มีอะไรขึ้น → กดยืนยันไม่ได้ → ข้อมูลไม่ถูกบันทึก

### 2.2 Parser รับรูปแบบแคบเกินไป

ทดสอบ `parseText()` กับข้อความจริง:

| ข้อความ | ผลปัจจุบัน |
|---|---|
| `50 กาแฟ` | ผ่าน |
| `50กาแฟ` | `null` |
| `กาแฟ 50` | `null` |
| `กินข้าว 50` | `null` |
| `ค่ากาแฟ 50` | `null` |
| `เมื่อวาน 50 กาแฟ` | `null` |

ผู้ใช้ไทยมักพิมพ์ชื่อรายการก่อนจำนวน หรือพิมพ์ติดกัน จึงต้องรองรับทั้งสองแบบ

### 2.3 Webhook ตัดข้อความจากกลุ่ม/ห้องแชท

`line-webhook/index.ts` มีเงื่อนไข `if (ev.source?.type && ev.source.type !== "user") return;`
ทำให้ข้อความในกลุ่มครอบครัวถูกเมิน ทั้งที่ผู้ใช้อาจพิมพ์ในกลุ่ม

### 2.4 Webhook ถึงปลายทางแล้ว แต่ไม่มี reply

- `GET /v2/bot/channel/webhook/endpoint` → endpoint ถูกต้อง, `active: true`
- signed POST เข้า `line-webhook` → 200; signature ผิด → 401
- `POST /v2/bot/channel/webhook/test` → `success: true, statusCode: 200`
- bot info → “Balance.”, `chatMode: chat`
- push delivery stats มี的成功 (เช่น 2026-12-09..11) แต่ reply stats = 0

สรุป: โครงข่าย LINE → Supabase ทำงาน แต่ reply ที่มี Flex invalid จะถูก reject
จึงต้องแก้ Flex และเพิ่ม fallback/Diagnostics เพื่อไม่ให้เงียบอีก

## 3. เป้าหมาย / ไม่ใช่เป้าหมาย

### เป้าหมาย
- พิมพ์ใน LINE 1:1 หรือกลุ่ม แล้ว **บันทึกรายรับ–รายจ่ายได้ทันที** พร้อมปุ่มยกเลิก 5 นาที
- Parser รับภาษาพิมพ์จริง (ชื่อก่อน/หลังจำนวน, ตัวเลขไทย, “บาท”, เมื่อวาน ฯลฯ)
- Flex ทุกใบผ่าน LINE validator และมี regression test
- เว็บ React + TypeScript หน้าตาเหมือนเดิม, URL เดิมทุกหน้า, Rich Menu ใช้ต่อได้
- เว็บลื่นขึ้นจริง: bootstrap เหลือ 1 round trip, ไม่โหลด Chart.js, มี cache/skeleton
- Rust ถูกใช้เป็นเครื่องมือพัฒนา (ข้อ B) โดยไม่เพิ่มภาระ runtime
- deploy GitHub Pages + Supabase เหมือนเดิม

### ไม่ใช่เป้าหมาย
- ไม่แตะ Rich Menu, รูป, หรือข้อความใน Rich Menu
- ไม่เปลี่ยนธีมสี/ฟอนต์/เลย์เอาต์ที่ผู้ใช้เห็น
- ไม่ย้ายไปเซิร์ฟเวอร์ Rust แยก, ไม่ใช้ WebAssembly ใน runtime
- ไม่เพิ่มระบบสลิป/แนบรูป, ไม่ทำ multi-family UI
- ไม่แก้กฎธุรกิจหนี้/การยืนยันสองฝ่าย

### Anti-goals (ถือว่าล้มเหลวถ้าเกิด)
- หน้าตาเว็บเปลี่ยนจนผู้ใช้รู้สึกว่าเป็นคนละแอป
- URL เดิมใช้ไม่ได้ (Rich Menu/LIFF links พัง)
- พิมพ์ใน LINE แล้วยังเงียบหรือต้องเปิดเว็บกรอก
- ข้อมูลการเงินถูกบันทึกซ้ำ/ผิดเพราะ auto-save โดยไม่มี undo

## 4. ทางเลือกสถาปัตยกรรม

| ทาง | ข้อดี | ข้อเสีย |
|---|---|---|
| A. Rust → WASM ใช้ร่วม browser + Edge | ได้ Rust ใน runtime | build ซับซ้อน, startup ช้าขึ้น, Edge Function โหลด wasm ยาก |
| **B. Rust เป็นเครื่องมือพัฒนา (เลือก)** | runtime เบาที่สุด, เสี่ยงน้อย, ยังได้ Rust | Rust ไม่ได้รันตอนผู้ใช้ใช้ |
| C. แยก Rust API server | ได้ Rust เต็ม | ต้องมี hosting เพิ่ม, ขัด “Pages + Supabase อย่างเดียว” |

**เลือก B**: Rust ใช้ทำ parser CLI + fixture parity tests ใน CI
runtime ทั้งหมดเป็น React + TypeScript + Supabase Edge Functions (Deno/TS)

## 5. สถาปัตยกรรมที่เลือก

### 5.1 Frontend — React + TypeScript + Vite (multi-page)

คงไฟล์ URL เดิมทุกหน้า เพื่อให้ Rich Menu และ LIFF links ไม่พัง:

```
index.html      dashboard
tx.html         บันทึก/แก้ไข/รายการ
debts.html      รายการหนี้
debt.html       รายละเอียดหนี้
onboarding.html ผูกบัญชี
settings.html   ตั้งค่า
admin.html      admin
```

แต่ละ HTML เป็น entry ของ Vite ที่ mount React root เดียวกัน
ใช้ CSS เดิม (`liff/css/style.css`) และโครง class เดิมให้มากที่สุด
แทนที่ `innerHTML` ด้วย component ที่ render โครงเดิม
ไม่ใช้ client-side router ที่ทำให้ URL เปลี่ยน; อ่าน query string ด้วย `URLSearchParams`

**องค์ประกอบร่วม**
- `AppShell` (topbar + tabbar) แทน `mountChrome`
- `ToastProvider`, `Sheet`, `Button`, `Card`, `ListRow`, `Skeleton`, `EmptyState`
- `useBootstrap()` — cache 30 วินาทีใน memory + `sessionStorage`, stale-while-revalidate
- `useApi()` — typed actions, AbortController, error envelope
- `Money`, `ThaiDate` helpers (ย้ายจาก `ui.js`)
- กราฟ SVG เบา ๆ แทน Chart.js (doughnut + bar) สีและตำแหน่งเดิม
- ฟอนต์: self-host Noto Sans Thai subset (400/500/600/700) + `font-display: swap`
  และ preload weight 400; ถ้า self-host ไม่คุ้มให้คง Google Fonts แต่เพิ่ม preconnect

**Performance**
- Vite code-splitting ต่อ entry; shared chunk เล็ก
- `<link rel="preconnect">` ไป Supabase และ LINE CDN
- ลบ Chart.js (~200KB) ออกจากทุกหน้า
- Skeleton แสดงทันที; ห้าม block first paint ด้วย JS ใหญ่
-  optimistic update สำหรับ tx create/update/delete
- refresh เงียบ ๆ เมื่อกลับเข้า tab (visibilitychange) แทน reload ทั้งหน้า
- เป้า: initial JS < 120KB gzip/หน้า, dashboard LCP < 1.5s บน 4G จำลอง

**UI ที่ต้องเหมือนเดิม**
- ใช้ CSS variables/สี/radius/shadow เดิม
- คง topbar, tabbar, hero, stat-grid, list, chip, sheet, toast
- คงข้อความ/ไอคอน/ลำดับองค์ประกอบเดิม
- ใช้ visual snapshot 390×844 เทียบก่อน/หลัง

### 5.2 Backend — TypeScript Edge Functions

#### A. แก้ Flex ที่ทำให้ LINE reject (hotfix ก่อน)
- `dashedSeparator()`: ลบ `style: "dashed"` ออก (ใช้เส้น solid สีเดิม)
- `chipRow()`: ลบ `spacer` กลาง box; ให้ text ฝั่งขวา `flex: 1` + `align: "end"`
- เพิ่ม test ที่ validate ทุก Flex กับ LINE validator (optional เมื่อมี token)
  และ test invariant แบบ offline: separator ห้ามมี `style`, spacer ห้ามอยู่กลาง box

#### B. Chat pipeline ใหม่
1. **รับ event ได้ทั้ง 1:1 และกลุ่ม/ห้อง**
   - `source.type` = `user` | `group` | `room`
   - หา member จาก `source.userId`
   - ถ้าไม่มี `userId` (บางกลุ่ม) → ตอบข้อความให้ทัก 1:1
   - reply ไปที่ replyToken ของห้องนั้น; push แจ้งคู่กรณีเป็น 1:1 เหมือนเดิม
2. **Parser ใหม่** (`_shared/parse.ts`)
   - ตัวเลขไทย ๐–๙, comma, ทศนิยม, คำว่า “บาท”
   - จำนวนอยู่ตำแหน่งไหนก็ได้; ถ้ามีหลายจำนวนใช้จำนวนแรก
   - คำบอกประเภท: `รับ/ได้/ขาย/เงินเดือน/โบนัส` → income; นอกนั้น expense
   - `+/-` นำหน้า
   - วันที่: `วันนี้`, `เมื่อวาน`, `เมื่อวานซืน`, `DD/MM/YYYY`, `YYYY-MM-DD`
   - ตัดคำที่ไม่ใช่ note ออก (จำนวน, บาท, คำบอกประเภท, คำวันที่)
   - หมวดหมู่: ใช้ rule ที่บันทึกไว้ก่อน; ถ้าไม่มี เดาจากคำในชื่อหมวด
     (อาหาร, เดินทาง, ของใช้, ค่าน้ำค่าไฟ, สุขภาพ, บันเทิง, การศึกษา, อื่นๆ)
   - ช่องทาง: `สด` → เงินสด, `พร้อมเพย์/โอน` → พร้อมเพย์, `บัตร` → บัตรเครดิต
   - คงคำสั่งเดิม: สรุป, หนี้, รายการ, ช่วย
3. **บันทึกทันที (transactions)**
   - พิมพ์ `50 กาแฟ` → insert `transactions` (`source='chat'`) แล้ว reply receipt
   - receipt มีปุ่ม `ยกเลิก` (postback `act=tx_undo&id=<id>`) ใช้ได้ 5 นาที
   - `tx_undo` ตรวจว่าเป็นรายการของผู้ใช้และอายุ ≤ 5 นาที → soft delete
   - ไม่ต้องกดยืนยันก่อนบันทึก (ลดขั้นตอนที่ทำให้ดูเหมือน “ไม่ทำงาน”)
   - หนี้/แจ้งชำระยังใช้การ์ดยืนยันเหมือนเดิม เพราะกระทบคู่กรณี
4. **กันข้อความเงียบ**
   - `replyOrPush()`: ลอง reply ก่อน; ถ้า LINE ตอบ non-2xx ให้ push ไปที่
     `source.userId` (หรือ groupId/roomId) แทน แล้ว log error
   - ทุก error ต้องมีข้อความ fallback อย่างน้อย 1 ข้อความ
   - log structured: event type, source type, member id, action, error
5. **Diagnostics**
   - `GET /functions/v1/line-webhook?diag=1` + header `x-diag-secret`
     (ใช้ `MIRROR_SECRET` หรือ `CRON_SECRET`)
   - คืน boolean/env presence, DB ping, LINE bot info ping, จำนวน event ล่าสุด
   - ไม่คืน secret ใด ๆ

#### C. Bootstrap เร็วขึ้น
เพิ่ม migration ใหม่ `fn_bootstrap(p_member uuid)` (security definer, grant service_role)
คืน jsonb ครั้งเดียว:
```
member, family, members, categories, summary, unread,
notifications (20), today, recent_transactions (5)
```
API action `bootstrap` เรียก RPC นี้ครั้งเดียวแทน 6 queries + `tx.list`
ถ้า RPC ยังไม่ถูก deploy ให้ fallback ไปโค้ดเดิมชั่วคราว

### 5.3 Rust (ข้อ B)

สร้าง `tools/chat-parser/` เป็น Cargo crate:
- `parse(text) -> Parsed` logic แบบเดียวกับ TS
- `fixtures/chat-cases.json` เป็นชุดทดสอบร่วม (input → expected)
- `cargo test` ตรวจ parser
- CLI `cargo run -- --json < fixtures/chat-cases.json` สำหรับเทียบผลกับ TS
- CI job `rust-parser` รัน `cargo test` + parity script กับ TS
- ไม่ผูกกับ runtime; ไม่มี WASM; ไม่เพิ่มขนาดเว็บ

## 6. การเปลี่ยนฐานข้อมูล

- เพิ่ม `supabase/migrations/20261212000100_bootstrap.sql`
  - `fn_bootstrap(p_member uuid) returns jsonb`
  - `security definer`, `set search_path = public`
  - ตรวจว่า member active; ถ้าไม่พบ raise `MEMBER_NOT_FOUND`
  - ใช้ `fn_summary` ภายใน; ดึงข้อมูลที่ต้องการ
  - `revoke all ... from public, anon, authenticated`
  - `grant execute ... to service_role`
- ไม่แก้ตาราง/กฎธุรกิจเดิม
- ลำดับ deploy: migration → functions → frontend

## 7. แผนทดสอบ (TDD)

### Unit / component
- Rust: `cargo test` กับ `fixtures/chat-cases.json`
- TS parser: Vitest ใช้ fixture ชุดเดียวกัน (parity)
- Flex: Vitest ตรวจ invariant + (optional) LINE validate API
  - separator ต้องไม่มี `style`
  - spacer ต้องเป็นตัวแรก/สุดท้ายของ box เท่านั้น
  - ทุก payload ต้อง serialize ได้และมี `type: "flex"`
- React: Testing Library สำหรับ form validation, optimistic update, empty/error states
- API client: mock fetch, ทดสอบ error envelope, 401 → login, retry/abort
- Date/money: Thai digits, พ.ศ., timezone Asia/Bangkok

### E2E
- Playwright (mock API ด้วย MSW) เปิดทุกหน้าใน 390×844
- ตรวจหน้าตา/ข้อความสำคัญ + visual snapshot
- ทดสอบ flow: บันทึกรายจ่าย → เห็นในรายการ → แก้ไข → ลบ
- ทดสอบ dashboard โหลดโดยไม่เรียก Chart.js

### Manual E2E (ต้องมี LINE/Supabase)
- พิมพ์ `50 กาแฟ` ใน 1:1 → ได้ receipt + ข้อมูลเข้า DB
- พิมพ์ `กาแฟ 50`, `๕๐ กาแฟ`, `เมื่อวาน 50 กาแฟ` → ได้ผลถูก
- พิมพ์ในกลุ่ม → ได้ผล (ถ้า OA อยู่ในกลุ่ม)
- `สรุป`, `หนี้`, `ช่วย` → Flex แสดง
- กดยกเลิกใน receipt → รายการหายภายใน 5 นาที
- ตรวจ `?diag=1` ว่า env/DB/LINE ok

### Performance
- Lighthouse (mobile) ก่อน/หลัง: LCP, TBT, JS bytes
- เป้า: ไม่มี Chart.js, initial JS < 120KB gzip/หน้า, LCP < 1.5s (4G simulated)
- วัด bootstrap latency ก่อน/หลัง (ควรลดจาก ~6 round trips เหลือ 1)

## 8. Deployment / Rollout

- GitHub Actions `pages.yml`:
  - `npm ci`
  - `npm run build` (Vite → `dist/`)
  - upload `dist` (แทน `liff`)
  - คง `.nojekyll`
- Supabase:
  - `supabase db push --remote`
  - `supabase functions deploy api line-webhook reminders sheets-export --no-verify-jwt`
  - secrets เดิม; ไม่เปลี่ยนชื่อ
- Rich Menu: ไม่แตะ; URL เดิมยังชี้ `index.html` ฯลฯ
- Rollback: revert commit; Pages deploy จาก commit ก่อน; Supabase migration เป็น additive
- ถ้า React ยังไม่พร้อม: hotfix Flex + parser บนโค้ดเดิมก่อน แล้วค่อยสลับ frontend

## 9. ความเสี่ยงและการรับมือ

| ความเสี่ยง | รับมือ |
|---|---|
| React ทำให้หน้าตาเพี้ยน | ใช้ CSS/โครงเดิม + visual snapshot |
| LIFF login/redirect เปลี่ยน | คง flow `liff.init`/`liff.login` และ URL |
| GitHub Pages base path ผิด | Vite `base: "./"` + test build บน subpath |
| Auto-save บันทึกผิด | receipt + undo 5 นาที + audit log |
| กลุ่มไม่มี userId | ตอบข้อความให้ทัก 1:1 |
| Supabase cold start | `fn_bootstrap` 1 RPC, token cache, preconnect |
| Rust toolchain ใน CI | job แยก; local ไม่บังคับถ้าไม่ได้แก้ parser |
| Deploy ต้องใช้สิทธิ์ Supabase | ผู้ใช้รัน `npx supabase login` ก่อน deploy |

## 10. สิ่งที่ตัดสินใจแทนผู้ใช้ (แก้ได้)

- ใช้ **B**: Rust เป็น tooling ไม่ใช่ runtime
- Transaction จากแชท **บันทึกทันที** + ปุ่มยกเลิก 5 นาที
- หนี้/แจ้งชำระยังคงมีการ์ดยืนยัน
- เปลี่ยน dashed separator เป็น solid (LINE ไม่รองรับ dashed)
- เอา Chart.js ออก ใช้ SVG กราฟแทน
- คง URL เดิมทุกหน้า; ไม่ทำ SPA router

## 11. ลำดับงาน

1. **Phase 0 — Hotfix**: แก้ Flex 2 จุด + test + deploy; ยืนยันว่าพิมพ์ใน LINE มีการ์ดขึ้น
2. **Phase 1 — Parser + Chat**: parser ใหม่, กลุ่ม/ห้อง, direct save + undo, reply fallback, diag
3. **Phase 2 — Bootstrap/API**: `fn_bootstrap`, typed client, cache
4. **Phase 3 — React UI**: แปลงทีละหน้า, คงหน้าตา, ลบ Chart.js, visual tests
5. **Phase 4 — Rust tooling**: crate + fixtures + CI parity
6. **Phase 5 — Deploy/Verify**: Pages + Supabase + manual E2E + performance check

## 12. เกณฑ์ยอมรับ

- [ ] พิมพ์ `50 กาแฟ` ใน LINE 1:1 แล้วข้อมูลเข้า DB และมี receipt ขึ้น
- [ ] `กาแฟ 50`, `50กาแฟ`, `๕๐ กาแฟ`, `เมื่อวาน 50 กาแฟ` ได้ผลถูก
- [ ] พิมพ์ในกลุ่มได้ (เมื่อ OA อยู่ในกลุ่ม)
- [ ] Flex ทุกใบผ่าน LINE validate (หรือ invariant test ผ่าน)
- [ ] `สรุป`, `หนี้`, `ช่วย` แสดงผล ไม่เงียบ
- [ ] เว็บทั้ง 7 หน้าหน้าตาเหมือนเดิม, URL เดิม, Rich Menu ใช้ได้
- [ ] ไม่มี Chart.js; initial JS < 120KB gzip/หน้า; LCP < 1.5s (4G)
- [ ] `npm run check`, unit tests, Playwright, `cargo test` ผ่าน
- [ ] deploy Pages + Supabase สำเร็จ; มี `?diag=1` ตรวจสุขภาพ
