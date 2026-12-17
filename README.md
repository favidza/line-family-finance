# สมุดบัญชีครอบครัว — LINE Family Finance

ระบบบันทึกรายรับ–รายจ่าย และ **หนี้สองฝั่ง** (ใครติดใคร) สำหรับครอบครัวเล็ก ๆ
ใช้งานผ่าน **LINE** เป็นหลัก ทั้ง Rich Menu, LIFF และแชท พร้อมยืนยันการชำระเงินสองฝ่าย
ข้อมูลหลักเก็บใน **Supabase (Postgres)** และสำรองแบบอ่านอย่างเดียวไป **Google Sheets**

> ออกแบบสำหรับครอบครัว 4 คน (รองรับสูงสุด 12 คน) — ชื่อแสดงผลไม่ซ้ำกัน
> ข้อมูลรายรับ–รายจ่ายเป็นส่วนตัวของแต่ละคน ส่วนรายการหนี้เห็นเฉพาะคู่กรณี
> (หัวหน้าครอบครัวเข้าถึงรายการที่ถูกโต้แย้งได้จากหน้าตรวจสอบ)

---

## ฟีเจอร์หลัก

| หมวด | รายละเอียด |
|---|---|
| รายรับ–รายจ่าย | บันทึกผ่าน LIFF form หรือพิมพ์ในแชท เช่น `50 กาแฟ`, `+5000 เงินเดือน` |
| หนี้สองฝั่ง | 1 รายการมีเจ้าหนี้/ลูกหนี้ชัดเจน ทั้งสองฝ่ายเห็นยอดตรงกัน |
| ยืนยันการชำระ | ลูกหนี้แจ้งชำระ → เจ้าหนี้กด “ได้รับแล้ว” → ยอดจึงลด |
| ลบรายการ | ผู้สร้างลบได้ทันทีภายใน 5 นาที หลังจากนั้นต้องให้อีกฝ่ายอนุมัติ |
| โต้แย้ง | คู่กรณีโต้แย้งได้ รายการถูกพักและหัวหน้าครอบครัวตัดสิน |
| แจ้งเตือน | Flex message 1:1 กับคู่กรณี + กล่องแจ้งเตือนใน LIFF |
| สรุปยอด | ยอดสุทธิ, เขาติดเรา, เราติดเขา, กราฟ 6 เดือน, หมวดรายจ่าย |
| Google Sheets | mirror ทุก 6 ชั่วโมง (อ่านอย่างเดียว) เปิดดู/ทำ pivot ได้ |
| Admin | จัดการสมาชิก ระงับบัญชี ตรวจข้อโต้แย้ง ส่งออก CSV/JSON |

---

## สถาปัตยกรรม

```
┌──────────────────────────── LINE ────────────────────────────┐
│  Rich Menu 4 ปุ่ม · แชทคำสั่ง · Flex การ์ดยืนยัน              │
└───────────────┬──────────────────────────────┬───────────────┘
                │ LIFF (ID token)               │ Webhook (HMAC)
                ▼                               ▼
        GitHub Pages (LIFF static)      Supabase Edge Functions
                │  HTTPS + Bearer token          │ api / line-webhook
                └──────────────► Edge Function ──┼─ reminders
                                   “api”         │  sheets-export
                                                 ▼
                                       Postgres (source of truth)
                                                 │ one-way
                                                 ▼
                                        Google Sheets mirror
                                        (Apps Script ทุก 6 ชม.)
```

**ทำไมไม่ใช้ Google Sheets เป็นฐานข้อมูล:** การยืนยันสองฝ่ายต้องล็อกแถวและอัปเดตแบบ atomic
Apps Script ทำงาน 1–4 วินาทีและไม่มี transaction ทำให้เสี่ยงยอดเพี้ยนเมื่อมีคนกดพร้อมกัน
จึงใช้ Postgres เป็นแหล่งความจริง แล้ว mirror ไป Sheets เพื่อดู/สำรอง

---

## โครงสร้างโปรเจกต์

```
line-family-finance/
├─ liff/                      # เว็บแอป LIFF (deploy ขึ้น GitHub Pages)
│  ├─ index.html              # Dashboard
│  ├─ tx.html                 # บันทึก/แก้ไข/รายการรายรับ–รายจ่าย
│  ├─ debts.html              # รายการหนี้ + สร้างหนี้ใหม่
│  ├─ debt.html               # รายละเอียดหนี้ + ยืนยัน/โต้แย้ง/ขอลบ
│  ├─ onboarding.html         # ผูกบัญชีด้วยรหัสเชิญ
│  ├─ settings.html           # โปรไฟล์ ครอบครัว รหัสเชิญ
│  ├─ admin.html              # จัดการสมาชิก/ข้อโต้แย้ง/ส่งออก
│  ├─ css/style.css
│  └─ js/*.js
├─ supabase/
│  ├─ migrations/             # schema, views, RPC, security
│  ├─ functions/
│  │  ├─ api/                 # LIFF API (verify LINE ID token)
│  │  ├─ line-webhook/        # รับ event จาก LINE
│  │  ├─ reminders/           # แจ้งเตือนกำหนดชำระ + nudge
│  │  ├─ sheets-export/       # JSON สำหรับ Sheets mirror
│  │  └─ _shared/             # flex, parse, db, line, util
│  └─ config.toml
├─ appsscript/                # Google Apps Script mirror
├─ assets/richmenu.svg        # ต้นแบบ Rich Menu 2500×1686
├─ scripts/                   # configure, serve, richmenu, check, setup SQL
├─ docs/                      # SETUP, API, FLOWS, RUNBOOK, FLEX
└─ .github/workflows/pages.yml
```

---

## เริ่มต้นอย่างเร็ว

> 🚀 **มือใหม่เริ่มที่นี่:** **[docs/INSTALL.md](docs/INSTALL.md)** — คู่มือติดตั้งฉบับจับมือทำ ทีละคลิก พร้อมจุดตรวจสอบทุกขั้น
>
> 📖 ฉบับอ้างอิงเร็ว: **[docs/SETUP.md](docs/SETUP.md)**

```powershell
# 1) ติดตั้ง dependencies (ใช้สร้าง Rich Menu PNG)
npm install

# 2) สร้างโปรเจกต์ Supabase แล้วผูก + push schema
npx supabase@latest login
npx supabase@latest link --project-ref <PROJECT_REF>
npx supabase@latest db push --remote

# 3) รัน scripts/setup-family.sql ใน Supabase SQL Editor หนึ่งครั้ง
#    จด invite_code ที่ได้

# 4) ตั้ง secrets ของ Edge Functions
copy supabase\.env.example supabase\.env
#    แก้ค่าใน supabase\.env ให้ครบ
npx supabase@latest secrets set --env-file supabase/.env
npx supabase@latest functions deploy

# 5) ตั้งค่า LIFF
copy .env.example .env
#    ใส่ LIFF_ID, SUPABASE_URL, LINE_CHANNEL_ACCESS_TOKEN
npm run configure

# 6) push ขึ้น GitHub → เปิด Pages (Source: GitHub Actions)
#    workflow จะ build จาก web/ แล้ว deploy โฟลเดอร์ dist/ ให้อัตโนมัติ

# 7) สร้าง Rich Menu (หรืออัปโหลด assets/richmenu.png ผ่าน OA Manager)
npm run richmenu
```

หลัง deploy:

1. ตั้ง **Webhook URL** ใน LINE Messaging API เป็น
   `https://<PROJECT_REF>.supabase.co/functions/v1/line-webhook`
2. ตั้ง **LIFF Endpoint URL** เป็น `https://<username>.github.io/<repo>/`
3. เปิด `https://liff.line.me/<LIFF_ID>/` ใน LINE
4. คนแรกกรอกรหัสเชิญ → เป็น admin, สมาชิกคนที่เหลือกรอกรหัสเดียวกัน
5. ตั้ง Supabase Cron เรียก `reminders` (ดู [SETUP](docs/SETUP.md#8-ตั้งเวลาแจ้งเตือน))

---

## คำสั่งที่ใช้บ่อย

| คำสั่ง | ทำอะไร |
|---|---|
| `npm run serve` | พรีวิว LIFF ที่ `http://localhost:5500` (ตรวจ UI เท่านั้น) |
| `npm run configure` | เขียน `liff/js/config.js` และ `web/public/js/config.js` จาก `.env` |
| `npm run richmenu` | แปลง SVG → PNG และสร้าง Rich Menu ผ่าน LINE API |
| `npm run richmenu -- --dry-run` | แค่สร้างไฟล์ PNG/JSON ไม่แตะ LINE |
| `npm run check` | ตรวจ syntax JS เดิม + asset ใน HTML (`liff/` และ `web/`) + import ใน `web/src/` + JSON + ไฟล์จำเป็น |
| `npx supabase@latest db push --remote` | apply migrations ขึ้น cloud (ต้องมี `--remote`) |
| `npx supabase@latest functions deploy --use-api` | deploy Edge Functions ทั้งหมด (ไม่ต้องใช้ Docker) |

---

## เว็บใหม่ (React + TypeScript)

หน้า LIFF ทั้งเจ็ดถูกเขียนใหม่ด้วย **React 19 + TypeScript (strict) + Vite** แบบ multi-page
โดยคง URL, ข้อความ, และหน้าตาเดิมไว้ทั้งหมด — `liff/` เดิมยังอยู่ครบและเป็นตัว rollback

```powershell
npm run dev          # Vite dev server (root = web/)
npm run build        # สร้าง dist/ สำหรับ GitHub Pages
npm run preview:web  # พรีวิว dist/ ที่ http://localhost:5501
```

| คำสั่ง | ตรวจอะไร |
|---|---|
| `npm run verify` | `check` + `typecheck` + unit tests + functions tests + `build` + `check:budget` |
| `npm run test:e2e` | Playwright E2E (mock API, 390×844) — ไม่รันใน deploy workflow |
| `npm run test:visual` | เทียบภาพกับ `liff/` เดิม (ต่างได้เฉพาะกราฟ) |
| `npm run check:budget` | JS เริ่มต้น ≤ 120 KB gzip ต่อหน้า และต้องไม่มี Chart.js |

- `npm run configure` เขียนไฟล์เดียวกันสองที่จาก `.env`: `liff/js/config.js` และ
  `web/public/js/config.js` (เฉพาะค่า public `LIFF_ID` / `API_URL`)
  — บน Windows ถ้า `liff/js/config.js` ใช้ CRLF อาจเห็น diff บรรทัดขึ้นมาทั้งที่เนื้อหาเดิม;
  `git checkout -- liff/js/config.js` คืนค่าได้
- GitHub Pages deploy จาก `main` โดย build แล้วอัปโหลด **`dist/` เท่านั้น**
  (ขั้นตอน: `npm ci` → `check` → `typecheck` → `test:web` → `test:functions` → `build` → `check:budget`)
- URL เดิมไม่เปลี่ยน: `index.html`, `tx.html`, `debts.html`, `debt.html`,
  `onboarding.html`, `settings.html`, `admin.html` — Rich Menu และ LIFF Endpoint URL เดิมใช้ได้ทันที

### Performance budget

- initial JS ≤ 120 KB gzip ต่อหน้า, ไม่มี `chart.js` ใน `dist/`
- วัด LCP: `npm run build` แล้ว `npm run preview:web` เปิด Chrome DevTools → Lighthouse
  (Mobile, 4G) หรือรันใน console:

  ```js
  new PerformanceObserver((l) => console.log(l.getEntries().at(-1)))
    .observe({ type: "largest-contentful-paint", buffered: true });
  ```

- เป้า dashboard LCP < 1.5 s (4G simulated)

### Rollback

1. เร็วสุด: แก้ `.github/workflows/pages.yml` ให้ `upload-pages-artifact` ใช้ `path: liff`
   แล้ว re-run workflow — เว็บเดิมกลับมาทันที
2. หรือ revert commit ของ React frontend ทั้งชุดแล้ว push ขึ้น `main`
3. `liff/`, `assets/`, และ `supabase/` ไม่ถูกแก้ในงานนี้ จึง rollback ได้โดยไม่ต้อง migrate ข้อมูล

### Checklist รับงานด้วยมือ (ต้องมี LINE + Supabase จริง)

- [ ] พิมพ์ `50 กาแฟ` ในแชท 1:1 → ได้ receipt และข้อมูลเข้า DB
- [ ] `กาแฟ 50`, `50กาแฟ`, `๕๐ กาแฟ`, `เมื่อวาน 50 กาแฟ` → ผลถูกต้อง
- [ ] พิมพ์ในกลุ่ม (ที่ OA อยู่) → บันทึกได้
- [ ] `สรุป`, `หนี้`, `ช่วย` → Flex แสดงผล
- [ ] กดยกเลิกใน receipt ภายใน 5 นาที → รายการหาย
- [ ] เปิด `?diag=1` → env/DB/LINE ok
- [ ] เปิดทั้งเจ็ดหน้าใน LINE → หน้าตาเหมือนเดิม, Rich Menu ใช้ได้

กราฟใน dashboard เปลี่ยนจาก Chart.js เป็น SVG — เป็นความต่างด้านภาพเดียวที่ตั้งใจไว้

---

## แชท LINE: บันทึกทันทีและตรวจสอบระบบ

พิมพ์รายการในแชทกับ OA ได้ทั้ง 1:1, กลุ่ม และห้อง เช่น `50 กาแฟ`, `กาแฟ 50`,
`๕๐ กาแฟ`, `เมื่อวาน 50 กาแฟ` — ระบบจะบันทึกทันที (`source = 'chat'`) แล้วตอบกลับ
การ์ดพร้อมปุ่ม **ยกเลิก** (ภายใน 5 นาที) และ **จำคำนี้**

- คำสั่ง `สรุป`, `หนี้`, `รายการ`, การสร้างหนี้ และการแจ้งชำระในกลุ่ม/ห้อง
  จะส่งการ์ดแบบ 1:1 พร้อมข้อความสั้น ๆ ในห้อง
- ข้อความที่ระบบอ่านไม่ออกในกลุ่ม/ห้องจะไม่ตอบ เพื่อลด noise แต่ 1:1 จะได้การ์ดช่วยเหลือ

```powershell
# deploy migration + Edge Functions
npx supabase@latest login
npx supabase@latest link --project-ref tytuskieuaktukvgeyfi
npx supabase@latest db push --remote
npx supabase@latest functions deploy api line-webhook reminders sheets-export --no-verify-jwt --use-api

# ตรวจ Flex ทุก payload กับ LINE จริง (ต้องมี LINE_CHANNEL_ACCESS_TOKEN)
node scripts/validate-flex.mjs

# ตรวจสุขภาพระบบ (ต้องมี CRON_SECRET หรือ MIRROR_SECRET)
curl.exe -s -H "x-diag-secret: $env:CRON_SECRET" "https://tytuskieuaktukvgeyfi.supabase.co/functions/v1/line-webhook?diag=1"
```

ผลที่ต้องการจาก `?diag=1`: `env` เป็น `true` ครบ, `db.ok: true`, `line.ok: true`
และ `webhookEvents24h` เป็นตัวเลข (ไม่ส่งค่า secret กลับมา)

---

## ความปลอดภัย

- Edge Functions ใช้ **service_role key** ฝั่งเซิร์ฟเวอร์เท่านั้น ไม่ส่งไป LIFF
- LIFF ทุกคำขอแนบ **LINE ID token** ซึ่งตรวจกับ LINE (`/oauth2/v2.1/verify`) ทุกครั้ง
- เปิด RLS ทุกตารางและ **ไม่อนุญาต anon/authenticated** — LIFF ไม่คุย PostgREST ตรง
- การเงินทุกจุดใช้ RPC แบบ atomic: ล็อกแถว debt, ตรวจสิทธิ์, ตรวจสถานะใน transaction เดียว
- ต้องมีคนละคนกดยืนยันการชำระ (`responded_by <> requested_by`) — ป้องกัน self-confirm
- Secrets อยู่ใน Supabase Secrets / Script Properties / `.env` ที่ถูก gitignore

---

## เอกสาร

- **[docs/INSTALL.md](docs/INSTALL.md)** — คู่มือติดตั้งฉบับจับมือทำ (เริ่มที่นี่ถ้าเป็นครั้งแรก)
- [docs/SETUP.md](docs/SETUP.md) — ติดตั้ง LINE, Supabase, LIFF, GitHub Pages, Rich Menu, Sheets, Cron
- [docs/API.md](docs/API.md) — API actions, payloads, error codes, webhook commands
- [docs/FLOWS.md](docs/FLOWS.md) — กติกาธุรกิจ, state machine, การคำนวณยอด
- [docs/FLEX.md](docs/FLEX.md) — โทนสี, โครงสร้าง Flex, รายการ template
- [docs/RUNBOOK.md](docs/RUNBOOK.md) — ดูแลระบบ, แก้ปัญหา, หมุน secret, backup

---

## ข้อจำกัดที่ตั้งใจไว้ (v1)

- ไม่ใช้ Supabase Realtime — ใช้ refresh เมื่อกลับเข้าหน้า/กดโหลด เพื่อลดความซับซ้อนของ auth
- ยังไม่มีระบบแนบสลิปอัปโหลด (schema มี `slip_path` เตรียมไว้)
- ไม่มี push แบบ custom (ใช้ LINE push quota ของ OA)
- Google Sheets เป็น mirror ทางเดียว ไม่สามารถแก้ข้อมูลจาก Sheets ได้
- รองรับครอบครัวเดียวต่อการติดตั้ง (multi-family ใน schema แต่ยังไม่มี UI สร้างครอบครัว)
