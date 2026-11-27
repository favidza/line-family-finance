# คู่มือติดตั้งและเริ่มระบบ

> 🚀 **ต้องการฉบับจับมือทำทีละขั้น (แนะนำสำหรับครั้งแรก):**
> ดู **[INSTALL.md](INSTALL.md)** — มีจุดตรวจสอบ, สิ่งที่ต้องเห็น, และวิธีแก้ปัญหาทุก Phase

คู่มือนี้พาจากศูนย์จนใช้งานจริงบน LINE ใช้เวลาประมาณ 45–90 นาที
ทุกคำสั่งรันจากโฟลเดอร์ `line-family-finance`

> **ภาพรวมลำดับงาน**
> LINE OA + Messaging API → LINE Login + LIFF → Supabase → Edge Functions → Webhook
> → GitHub Pages → LIFF config → Rich Menu → Google Sheets → Cron → ทดสอบ

---

## 0. สิ่งที่ต้องมี

| สิ่งที่ต้องมี | หมายเหตุ |
|---|---|
| Node.js 20+ และ npm | ตรวจด้วย `node -v` |
| Git | ใช้ push ขึ้น GitHub |
| บัญชี LINE Developers | https://developers.line.biz |
| บัญชี Supabase | https://supabase.com (free tier ใช้ได้) |
| บัญชี GitHub | ใช้ host LIFF ด้วย GitHub Pages |
| บัญชี Google | ใช้ Google Sheets + Apps Script |
| LINE Official Account | สร้างฟรีใน LINE OA Manager |

ไม่จำเป็นต้องติดตั้ง Supabase CLI ถาวร — ใช้ `npx supabase@latest` ได้
ไม่ต้องใช้ Docker สำหรับ deploy Edge Functions

---

## 1. เตรียมโปรเจกต์ในเครื่อง

```powershell
cd line-family-finance
npm install
npm run check
```

ติดตั้ง dependencies สำหรับสร้าง Rich Menu (`sharp`) และตรวจว่าไฟล์ครบ

คัดลอกไฟล์ env:

```powershell
copy .env.example .env
copy supabase\.env.example supabase\.env
```

> `.env` ทั้งสองไฟล์ถูก gitignore แล้ว ห้าม commit

---

## 2. สร้าง LINE Official Account + Messaging API

1. ไปที่ https://manager.line.biz สร้าง **LINE Official Account** (ชื่อครอบครัว เช่น “บ้านเรา”)
2. ไปที่ https://developers.line.biz/console/
   - สร้าง Provider (เช่น `Family`)
   - สร้าง channel ประเภท **Messaging API** ภายใต้ provider เดียวกัน
3. ในหน้า channel → **Basic settings** จดค่า:
   - **Channel secret** → ใส่ `LINE_CHANNEL_SECRET`
   - **Channel ID** (ไม่ใช้ในระบบนี้ แต่จดไว้)
4. แท็บ **Messaging API** → **Channel access token (long-lived)**
   - กด Issue แล้วจด → ใส่ `LINE_CHANNEL_ACCESS_TOKEN`
5. แท็บ **Messaging API** ตั้งค่า:
   - **Use webhook** = เปิด (ยังไม่ต้องใส่ URL ตอนนี้)
   - **Auto-reply messages** = ปิด (เพื่อไม่ให้ตอบซ้ำกับบอท)
   - **Greeting messages** = ปิดได้ตามต้องการ
   - เปิด **Allow bot to join group chats** ไม่จำเป็น (ระบบนี้ออกแบบสำหรับ 1:1)
6. เพิ่ม OA เป็นเพื่อนด้วย QR code ในหน้า Messaging API

---

## 3. สร้าง LINE Login channel + LIFF app

LIFF app ต้องอยู่ภายใต้ **LINE Login channel** (ไม่ใช่ Messaging API channel)

1. ใน LINE Developers Console → สร้าง channel ประเภท **LINE Login**
2. แท็บ **Basic settings** จด **Channel ID** → ใส่ `LIFF_CHANNEL_ID`
   (ค่านี้คือ channel ID ของ LINE Login ใช้ตรวจ ID token)
3. แท็บ **LIFF** → **Add LIFF app**
   - **LIFF app name:** `สมุดบัญชีครอบครัว`
   - **Size:** Full
   - **Endpoint URL:** ใส่ URL ของ GitHub Pages ที่จะได้ในขั้นตอนที่ 7
     เช่น `https://myuser.github.io/line-family-finance/`
     (แก้ภายหลังได้ถ้ายังไม่มี)
   - **Scopes:** เลือก `profile` และ `openid` (จำเป็นสำหรับ ID token)
   - **Bot link feature:** Off
   - **Scan QR:** Off
   - **Open in external browser:** เปิดเฉพาะถ้าต้องการทดสอบนอก LINE
4. จด **LIFF ID** (รูปแบบ `1234567890-AbCdEfGh`) → ใส่ `LIFF_ID`

> **สำคัญ:** `LIFF_CHANNEL_ID` คือ ID ของ LINE Login channel
> ส่วน `LINE_CHANNEL_SECRET` / `LINE_CHANNEL_ACCESS_TOKEN` มาจาก Messaging API channel

---

## 4. สร้าง Supabase project และลง schema

1. https://supabase.com/dashboard → **New project**
   - Region: Singapore (ใกล้ไทยที่สุด)
   - ตั้ง Database password และจดไว้
   - **Data access:** เปิด **Enable Data API** และ **Enable RLS on new tables automatically**
     แต่ปิด **Grant API access to new tables automatically**
     (migration 0004 จะ grant เฉพาะ `service_role` เอง)
2. ไปที่ **Project Settings → Data API** จด:
   - **Project URL** → `SUPABASE_URL` (ใน `.env`) และ `PROJECT_REF`
   - ไม่ต้องใช้คีย์จากแท็บ **API Keys** เลย:
     - **Publishable key** (`sb_publishable_...`) = แทน `anon` เดิม → LIFF ไม่ได้ใช้
     - **Secret key** (`sb_secret_...`) = แทน `service_role` เดิม → Edge Functions ได้รับอัตโนมัติ
     - `anon` / `service_role` แบบเก่าอยู่ใต้แท็บ **Legacy API keys** ถ้าต้องการดู
   - เห็นคีย์เดียวบนหน้าจอเป็นเรื่องปกติ ไม่ได้ตั้งค่าผิด
3. ผูกโปรเจกต์และ push migrations (รันจาก **root ของโปรเจกต์**):

```powershell
cd "C:\Users\Wachirawit\OneDrive\Desktop\line-family-finance"
npx supabase@latest login
npx supabase@latest link --project-ref <PROJECT_REF>
npx supabase@latest db push --remote
```

> ถ้าไม่ `cd` เข้าโฟลเดอร์โปรเจกต์ก่อน `link`/`db push` จะหา `supabase/` ไม่เจอ
> และต้องมี `--remote` เพราะ CLI ใหม่ default ไป local stack (`127.0.0.1:54322`, ต้องมี Docker)

`PROJECT_REF` คือส่วน `<ref>` ใน URL `https://<ref>.supabase.co`

4. เปิด **SQL Editor** แล้วรันไฟล์ `scripts/setup-family.sql`
   - จะได้ผลลัพธ์เป็น JSON มี `invite_code`
   - **จดรหัสเชิญนี้** ไว้แจกสมาชิก
   - **รันครั้งเดียวต่อครอบครัว** — ไฟล์นี้มีทั้ง `insert` และ `select`
   - ก่อนรันคำสั่งตรวจครั้งถัดไป ให้ `Ctrl + A` → `Delete` ล้าง editor ก่อน
     (ล้างแค่หน้า editor ไม่กระทบฐานข้อมูล) ไม่งั้นอาจสร้างครอบครัวซ้ำ

5. ตรวจสอบว่ามีตารางครบ:

```sql
select table_name from information_schema.tables
where table_schema = 'public' order by 1;
```

ควรเห็น `families, members, categories, debts, debt_entries, debt_requests,
transactions, rules, pending_actions, notifications, webhook_events, audit_log`
และ view `debt_balances`

---

## 5. ตั้ง secrets และ deploy Edge Functions

แก้ไฟล์ `supabase/.env` ให้ครบ:

```ini
LINE_CHANNEL_SECRET=...
LINE_CHANNEL_ACCESS_TOKEN=...
LIFF_CHANNEL_ID=...
LIFF_ID=...
MIRROR_SECRET=...
CRON_SECRET=...
```

สร้าง secret สุ่ม (รันใน PowerShell หรือ terminal ใดก็ได้):

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

รันสองครั้งเพื่อได้ค่า `MIRROR_SECRET` และ `CRON_SECRET`

อัปโหลด secrets และ deploy:

```powershell
npx supabase@latest secrets set --env-file supabase/.env
npx supabase@latest functions deploy
```

`supabase/config.toml` ตั้ง `verify_jwt = false` ไว้แล้ว เพราะเราตรวจ LINE ID token
และ webhook signature เองในโค้ด (ไม่ใช้ Supabase JWT)

ทดสอบว่า function ตอบ:

```powershell
curl.exe -i "https://<PROJECT_REF>.supabase.co/functions/v1/api" -X POST
# ควรได้ 401 พร้อม {"ok":false,"code":"UNAUTHORIZED",...}

curl.exe "https://<PROJECT_REF>.supabase.co/functions/v1/line-webhook"
# ควรได้ "line-webhook ok"
```

---

## 6. ตั้ง Webhook ใน LINE และทดสอบบอท

1. LINE Developers Console → Messaging API channel → **Messaging API settings**
2. **Webhook URL** ใส่:

```
https://<PROJECT_REF>.supabase.co/functions/v1/line-webhook
```

3. กด **Verify** — ต้องขึ้น Success
4. เปิด **Use webhook**
5. แชทกับ OA แล้วพิมพ์ `ช่วย`
   - ถ้ายังไม่ผูกบัญชี จะได้การ์ด “ยังไม่ได้ผูกบัญชี” พร้อมปุ่มเปิด LIFF
   - ถ้า webhook ผิดจะไม่มีการตอบกลับ → ดู [RUNBOOK](RUNBOOK.md#webhook-ไม่ตอบ)

> Follow event จะส่งการ์ดต้อนรับ และข้อความจากคนที่ยังไม่ register
> จะถูกพาไปหน้า onboarding

---

## 7. ตั้งค่า LIFF และ deploy GitHub Pages

### 7.1 ตั้งค่า LIFF config

แก้ `.env` (root):

```ini
LIFF_ID=1234567890-AbCdEfGh
SUPABASE_URL=https://<PROJECT_REF>.supabase.co
LINE_CHANNEL_ACCESS_TOKEN=...
```

รัน:

```powershell
npm run configure
```

ไฟล์ `liff/js/config.js` จะถูกเขียนด้วย LIFF ID และ API URL
(ข้อมูลนี้เป็นสาธารณะ ไม่มี secret)

### 7.2 Push ขึ้น GitHub

```powershell
git init
git add .
git commit -m "LINE family finance v1"
git branch -M main
git remote add origin https://github.com/<username>/<repo>.git
git push -u origin main
```

> ถ้า repo เป็น private ต้องมีแพ็กเกจ GitHub ที่รองรับ Pages
> หรือเปลี่ยนเป็น public

### 7.3 เปิด GitHub Pages

1. GitHub repo → **Settings → Pages**
2. **Build and deployment → Source:** `GitHub Actions`
3. ไปที่แท็บ **Actions** รอ workflow `Deploy LIFF to GitHub Pages` ทำงานเสร็จ
4. URL ที่ได้: `https://<username>.github.io/<repo>/`

Workflow `.github/workflows/pages.yml` จะ deploy เฉพาะโฟลเดอร์ `liff/`
ทุกครั้งที่ push `main`

### 7.4 ผูก LIFF endpoint

1. กลับไป LINE Developers Console → LINE Login channel → LIFF
2. แก้ **Endpoint URL** เป็น `https://<username>.github.io/<repo>/`
   (ต้องลงท้ายด้วย `/`)
3. เปิด `https://liff.line.me/<LIFF_ID>/` **ในแอป LINE**
4. คนแรกกรอกชื่อ + รหัสเชิญ → กลายเป็น admin อัตโนมัติ
5. สมาชิกคนอื่นกรอกรหัสเดียวกัน (ชื่อต้องไม่ซ้ำ)

> ถ้าเปิดใน browser ปกติแล้วเจอให้ login LINE ก็ปกติ
> แต่ควรทดสอบฟีเจอร์เต็มในแอป LINE

---

## 8. สร้าง Rich Menu

### วิธีอัตโนมัติ

`.env` ต้องมี `LINE_CHANNEL_ACCESS_TOKEN` และ `LIFF_ID` แล้ว:

```powershell
# ดูตัวอย่างก่อน (สร้าง assets/richmenu.png โดยไม่แตะ LINE)
npm run richmenu -- --dry-run

# สร้างจริง + ตั้งเป็นเมนูเริ่มต้น
npm run richmenu
```

สคริปต์จะ:
- แปลง `assets/richmenu.svg` → `assets/richmenu.png` ขนาด 2500×1686
- สร้าง Rich Menu 4 ช่อง (บันทึกธุรกรรม / หนี้สิน / สรุปยอดหนี้ / Dashboard)
- อัปโหลดรูปและตั้งเป็น default ให้ทุกคน

### วิธี manual ผ่าน OA Manager

1. เปิด `assets/richmenu.png` (หรือแก้ SVG แล้ว export ใหม่)
2. LINE Official Account Manager → **Rich menus → Create**
3. ขนาด 2500×1686, ตั้งชื่อ, วาง 4 ช่องตามภาพ
4. ใส่ action:
   - ซ้ายบน: URL `https://liff.line.me/<LIFF_ID>/tx.html`
   - ขวาบน: URL `https://liff.line.me/<LIFF_ID>/debts.html`
   - ซ้ายล่าง: Postback `act=summary`
   - ขวาล่าง: URL `https://liff.line.me/<LIFF_ID>/index.html`
5. ตั้งเป็น default

> แก้ข้อความ/สีใน `assets/richmenu.svg` ได้ตามต้องการ
> แต่ต้องคงขนาด 2500×1686 และไฟล์ PNG ต้องไม่เกิน 1 MB

---

## 9. Google Sheets mirror (อ่านอย่างเดียว)

1. สร้าง Google Sheet ใหม่ ตั้งชื่อ เช่น `สมุดบัญชีครอบครัว`
2. **Extensions → Apps Script**
3. วางเนื้อหาจาก:
   - `appsscript/Code.gs` → ไฟล์ `Code.gs`
   - `appsscript/appsscript.json` → เปิด **Project Settings → Show appsscript.json** แล้ววางทับ
4. **Project Settings → Script Properties** เพิ่ม:
   - `SUPABASE_URL` = `https://<PROJECT_REF>.supabase.co`
   - `MIRROR_SECRET` = ค่าเดียวกับ secret ของ Edge Function
5. บันทึก → เลือกฟังก์ชัน `syncMirror` → **Run**
   - ครั้งแรกจะขออนุญาตเข้าถึง Sheets และ external request
   - กลับไปดู Sheet จะมีแท็บ `Families, Members, Categories, Debts, Debt_entries, Debt_requests, Transactions, Meta`
6. ติดตั้ง trigger ทุก 6 ชั่วโมง:
   - ใน Apps Script เลือกฟังก์ชัน `installTrigger` → Run
   - หรือเปิดเมนู `สมุดบัญชีครอบครัว → ติดตั้งตัวซิงก์ทุก 6 ชั่วโมง`
7. ตรวจสอบว่า `MIRROR_SECRET` ตรงกัน — ถ้าไม่ตรงจะได้ 401

> Sheets เป็น **mirror ทางเดียว** ห้ามแก้ข้อมูลในชีตแล้วหวังว่ามันจะกลับไป Supabase
> ใช้เพื่อดู/วิเคราะห์/สำรองเท่านั้น

---

## 10. ตั้งเวลาแจ้งเตือน (Cron)

Edge Function `reminders` ต้องเรียกด้วย header `x-cron-secret`

### ทางเลือก A: Supabase Cron (แนะนำ)

1. Supabase Dashboard → **Integrations → Cron** (หรือ **Edge Functions → Schedules**)
2. สร้าง job 2 รายการ:

| งาน | URL | เวลา UTC | เวลาไทย |
|---|---|---|---|
| แจ้งเตือนครบกำหนด | `https://<ref>.supabase.co/functions/v1/reminders?job=due` | `0 1 * * *` | 08:00 |
| เตือนบันทึกรายวัน | `https://<ref>.supabase.co/functions/v1/reminders?job=daily` | `0 13 * * *` | 20:00 |

3. ตั้ง HTTP method = `POST`
4. เพิ่ม header `x-cron-secret: <CRON_SECRET>`

### ทางเลือก B: ทดสอบด้วยมือ

```powershell
curl.exe -X POST "https://<ref>.supabase.co/functions/v1/reminders?job=all" `
  -H "x-cron-secret: <CRON_SECRET>"
```

ผลลัพธ์ตัวอย่าง: `{"ok":true,"job":"all","due":{"sent":2},"daily":{"sent":1}}`

> reminders จะส่งเฉพาะรายการที่ยัง active, มียอดคงเหลือ, มี due_date
> และยังไม่เคยเตือนในวันนั้น (กันส่งซ้ำ)

---

## 11. ทดสอบทั้งระบบ (Acceptance checklist)

### สมาชิกและสิทธิ์
- [ ] คนแรก register → role = admin, เห็นรหัสเชิญในหน้าตั้งค่า
- [ ] สมาชิกคนที่ 2–4 register ด้วยรหัสเดียวกัน
- [ ] ตั้งชื่อซ้ำ → ขึ้น “ชื่อนี้ถูกใช้แล้ว”
- [ ] รหัสเชิญผิด → ขึ้น “รหัสเชิญไม่ถูกต้อง”

### รายรับ–รายจ่าย
- [ ] LIFF: บันทึกรายจ่าย 50 บาท → dashboard อัปเดต
- [ ] LIFF: แก้ไข/ลบรายการ → ยอดเปลี่ยน
- [ ] แชท: `50 กาแฟ` → การ์ดยืนยัน → กดยืนยัน → ได้ใบเสร็จ Flex
- [ ] แชท: `+5000 เงินเดือน` → รายรับ
- [ ] แชท: พิมพ์ `กาแฟ` ซ้ำหลังกด “จำคำนี้” → ใช้ยอดเดิม

### หนี้สองฝั่ง
- [ ] A สร้าง “ให้ยืม 500 B” → B ได้รับ Flex แจ้งหนี้, ทั้งคู่เห็น 500
- [ ] B สร้าง “ยืม 300 A” → A ได้รับ Flex, ยอดสุทธิถูกต้อง
- [ ] B กดโต้แย้ง → รายการเป็น `disputed`, admin เห็นในหน้า admin
- [ ] admin กด “คงรายการไว้” → กลับเป็น active
- [ ] admin กด “ยกเลิกหนี้” → เป็น cancelled และไม่นับยอด

### การชำระเงิน
- [ ] B กดแจ้งชำระ 200 → A ได้รับ Flex “รอคุณยืนยัน”
- [ ] B พยายามกดยืนยันเอง → ระบบบล็อก (SELF_CONFIRM)
- [ ] A กด “ยังไม่ได้รับ” → ยอดไม่ลด, B ได้รับแจ้งผล
- [ ] A กด “ได้รับแล้ว” → ยอดลด 200, ทั้งคู่เห็นตรงกัน
- [ ] ชำระครบ → สถานะ settled, ขึ้น “ปิดยอดแล้ว”

### การลบ
- [ ] สร้างรายการใหม่แล้วลบภายใน 5 นาที → หายทันที
- [ ] หลัง 5 นาที กดขอลบ → อีกฝ่ายได้ Flex อนุมัติ/ไม่อนุมัติ
- [ ] ไม่อนุมัติ → รายการกลับมา active (หรือ settled ตามเดิม)

### Rich Menu / LIFF
- [ ] 4 ปุ่มเปิดหน้าถูกต้อง
- [ ] ปุ่มสรุปยอด (postback) ตอบ Flex สรุป
- [ ] เปิดจากมือถือ ไม่มี scroll แนวนอน / ปุ่มถูกบัง
- [ ] แชร์ลิงก์ `debt.html?id=...` ให้คู่กรณีเปิดได้

### Sheets / Cron / Admin
- [ ] `syncMirror` สำเร็จและตัวเลขตรงกับ LIFF
- [ ] เรียก reminders ด้วยมือได้ `sent > 0` เมื่อมีหนี้ใกล้ครบกำหนด
- [ ] admin ระงับสมาชิก → สมาชิกคนนั้นใช้ LIFF ไม่ได้
- [ ] admin ส่งออก CSV เปิดใน Excel ได้ภาษาไทย
- [ ] admin สำรอง JSON ได้

---

## 12. Go-live checklist

- [ ] เปลี่ยน `MIRROR_SECRET` / `CRON_SECRET` จากค่าตัวอย่าง และอัปเดต Apps Script
- [ ] ตรวจว่าไม่มี secret ใน git (`git log -p | findstr "service_role"` ต้องไม่เจอ)
- [ ] ตั้ง LINE auto-reply = off
- [ ] ตรวจ LIFF scope มี `openid` (ไม่งั้น ID token null)
- [ ] ตั้ง Rich Menu เป็น default
- [ ] ตั้ง Cron ครบ 2 งาน
- [ ] ตั้ง trigger Sheets ทุก 6 ชั่วโมง
- [ ] ทดสอบกับสมาชิกครบ 4 คน
- [ ] เปิด Supabase backups (ตามแพ็กเกจ) และ export CSV เก็บไว้บ้าง
- [ ] อ่าน [RUNBOOK](RUNBOOK.md) เพื่อรู้วิธีแก้ปัญหา

---

## ภาคผนวก: ค่า secret ทั้งหมด

| ชื่อ | อยู่ที่ไหน | ใช้ทำอะไร |
|---|---|---|
| `LINE_CHANNEL_SECRET` | Supabase Secrets | ตรวจ signature ของ webhook |
| `LINE_CHANNEL_ACCESS_TOKEN` | Supabase Secrets, `.env` | ส่งข้อความ, สร้าง Rich Menu |
| `LIFF_CHANNEL_ID` | Supabase Secrets | ตรวจ LINE ID token |
| `LIFF_ID` | Supabase Secrets, `.env`, `liff/js/config.js` | สร้างลิงก์ LIFF |
| `MIRROR_SECRET` | Supabase Secrets, Apps Script | ป้องกัน endpoint sheets-export |
| `CRON_SECRET` | Supabase Secrets, Cron header | ป้องกัน endpoint reminders |

`SUPABASE_URL` และ `SUPABASE_SERVICE_ROLE_KEY` ถูก inject ให้ Edge Functions
โดยอัตโนมัติเมื่อ deploy บน Supabase — ไม่ต้องตั้งเอง และไม่ต้องจดลง `.env`
(`SERVICE_ROLE_KEY` ในระบบคีย์ใหม่ของ Supabase คือ **Secret key** `sb_secret_...`
ซึ่ง Edge Functions ได้รับให้อัตโนมัติเช่นกัน)

---

ถ้าติดปัญหา ดู **[RUNBOOK.md](RUNBOOK.md)** หรือตรวจ log ที่
Supabase Dashboard → Edge Functions → เลือก function → Logs
