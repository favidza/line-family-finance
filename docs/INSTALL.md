# คู่มือติดตั้งฉบับจับมือทำ — LINE Family Finance

> **เป้าหมาย:** ติดตั้งระบบสมุดบัญชีครอบครัวบน LINE ให้ใช้งานได้จริง ตั้งแต่ศูนย์จนถึง
> สมาชิก 4 คนบันทึกรายรับ–รายจ่ายและหนี้สองฝั่งได้
>
> **เวลาโดยประมาณ:** 60–120 นาที (ครั้งแรก)
> **เครื่องที่แนะนำ:** คอมพิวเตอร์ Windows + Chrome/Edge
> **ทุกคำสั่งรันจากโฟลเดอร์โปรเจกต์:**
>
> ```powershell
> cd "C:\Users\Wachirawit\OneDrive\Desktop\line-family-finance"
> ```
>
> ถ้าย้ายโฟลเดอร์อีก ให้เปลี่ยน path ตามจริง

---

## อ่านก่อนเริ่ม 3 ข้อ

1. **ห้ามส่ง `service_role key` ให้ใคร และห้ามใส่ในไฟล์ที่ commit**
   ค่านี้ให้ Edge Functions เขียนฐานข้อมูลได้ ถ้าหลุดเท่ากับบ้านทั้งหลังหลุด
2. **โฟลเดอร์นี้อยู่บน OneDrive** ไฟล์ `.env` จะถูกซิงก์ขึ้น cloud โดยอัตโนมัติ
   ถ้าไม่ต้องการ ให้ pause sync ชั่วคราว หรือเก็บโปรเจกต์ไว้นอก OneDrive
3. **ทำตามลำดับ** อย่าข้าม Phase เพราะค่าจาก Phase ก่อนหน้าจะถูกใช้ใน Phase ถัดไป

---

## กระดาษจดค่า (Secret Sheet)

เปิด Notepad ใหม่ แล้วจดค่าต่อไปนี้ทีละรายการระหว่างทำ
ช่อง "ได้จาก" บอกว่าไปเอามาจากไหน

| ตัวแปร | ได้จาก | ตัวอย่าง | ใช้ที่ไหน |
|---|---|---|---|
| `LINE_CHANNEL_SECRET` | Messaging API → Basic settings | `a1b2c3...` | `supabase/.env` |
| `LINE_CHANNEL_ACCESS_TOKEN` | Messaging API → Channel access token | `eyJhbGci...` | `supabase/.env`, `.env` |
| `LIFF_CHANNEL_ID` | LINE Login → Basic settings | `2001234567` | `supabase/.env` |
| `LIFF_ID` | LINE Login → LIFF | `2001234567-AbCdEfGh` | ทั้งสอง `.env` |
| `PROJECT_REF` | Supabase Project URL | `abcdefghijklmnop` | คำสั่ง CLI |
| `SUPABASE_URL` | Supabase → Settings → Data API | `https://abcdefghijklmnop.supabase.co` | `.env` |
| `MIRROR_SECRET` | สุ่มเอง | `64 hex chars` | Supabase + Apps Script |
| `CRON_SECRET` | สุ่มเอง | `64 hex chars` | Supabase + Cron header |
| `invite_code` | รัน `setup-family.sql` | `A1B2C3D4` | แจกสมาชิก |
| GitHub username / repo | GitHub | `myuser/line-family-finance` | URL |
| Pages URL | GitHub Pages | `https://myuser.github.io/line-family-finance/` | LIFF endpoint |

> **เคล็ดลับ:** จดลง Notepad แล้วบันทึกเป็นไฟล์ชื่อ `secrets-ส่วนตัว.txt`
> ไว้ **นอกโฟลเดอร์โปรเจกต์** (เช่น People/Documents ที่ไม่ sync) แล้วลบเมื่อเสร็จ

---

## แผนที่การติดตั้ง

| Phase | ทำอะไร | เวลา | จุดตรวจสอบ |
|---|---|---|---|
| 0 | เตรียมเครื่อง + โปรเจกต์ | 10 นาที | `npm run check` ผ่าน |
| 1 | LINE OA + Messaging API | 15 นาที | ได้ secret + token |
| 2 | LINE Login + LIFF | 15 นาที | ได้ LIFF ID |
| 3 | Supabase + schema | 20 นาที | 4 migrations + invite code |
| 4 | Secrets + Edge Functions | 15 นาที | health check ผ่าน |
| 5 | Webhook + ทดสอบแชท | 10 นาที | บอทตอบ `ช่วย` |
| 6 | LIFF config + GitHub Pages | 20 นาที | เปิด LIFF ได้ |
| 7 | Login ครั้งแรก + สมาชิก | 10 นาที | 4 คนลงทะเบียน |
| 8 | Rich Menu | 10 นาที | เมนู 4 ปุ่มขึ้น |
| 9 | Google Sheets (ตัวเลือก) | 15 นาที | มีแท็บข้อมูล |
| 10 | Cron แจ้งเตือน | 10 นาที | เรียกได้ `sent` |
| 11 | ทดสอบทั้งระบบ | 20 นาที | checklist ผ่าน |

---

# Phase 0 — เตรียมเครื่องและโปรเจกต์

## 0.1 ตรวจเครื่องมือ

เปิด **PowerShell** แล้วรันทีละคำสั่ง:

```powershell
node -v
npm -v
git --version
```

**ต้องเห็น:**

- `node -v` → `v20.x` ขึ้นไป (แนะนำ 22 หรือ 24)
- `npm -v` → `10.x` ขึ้นไป
- `git --version` → `git version 2.x`

### ถ้ายังไม่มี

| เครื่องมือ | ดาวน์โหลด | หมายเหตุ |
|---|---|---|
| Node.js LTS | https://nodejs.org | ติดตั้งแบบ Next → Next → Install |
| Git | https://git-scm.com/download/win | ติดตั้งค่าเริ่มต้นทั้งหมด |

หลังติดตั้ง **ปิด PowerShell แล้วเปิดใหม่** แล้วตรวจซ้ำ

## 0.2 เข้าโฟลเดอร์และติดตั้ง dependencies

```powershell
cd "C:\Users\Wachirawit\OneDrive\Desktop\line-family-finance"
npm install
```

**จะเห็นประมาณนี้:**

```text
added 10 packages, and audited 11 packages in 4s
...
npm warn install-scripts 1 package has install scripts not yet covered by allowScripts:
npm warn install-scripts   sharp@0.33.5 (install: node install/check)
```

> warning เรื่อง `sharp` เป็นเรื่องปกติของ npm เวอร์ชันใหม่
> เรา test แล้วว่าคำสั่งสร้าง Rich Menu ยังทำงานได้

ตรวจว่าไฟล์ครบ:

```powershell
npm run check
```

**ต้องเห็น:**

```text
✅ ผ่านทั้งหมด — JS 10 ไฟล์, HTML 7 ไฟล์, JSON 4 ไฟล์
```

## 0.3 สร้างไฟล์ `.env`

```powershell
copy .env.example .env
copy supabase\.env.example supabase\.env
```

**ต้องเห็น:**

```text
        1 file(s) copied.
        1 file(s) copied.
```

ไฟล์ทั้งสองถูก `.gitignore` ไว้แล้ว แต่ **ไม่ถูกกันจาก OneDrive**
ถ้ากังวลเรื่อง secret ให้ pause OneDrive ระหว่างกรอก หรือย้ายโปรเจกต์ออกนอก OneDrive

## ✅ Checkpoint 0

- [ ] `npm run check` ขึ้น `✅ ผ่านทั้งหมด`
- [ ] มีไฟล์ `.env` และ `supabase\.env`
- [ ] มี Notepad สำหรับจดค่า

## ❌ แก้ปัญหา Phase 0

| อาการ | สาเหตุ | แก้ |
|---|---|---|
| `node` ไม่รู้จัก | ยังไม่ติดตั้ง/ยังไม่ reopen terminal | ติดตั้ง Node LTS แล้วเปิด PowerShell ใหม่ |
| `npm install` ช้า/ค้าง | OneDrive กำลัง sync | pause OneDrive หรือย้ายโปรเจกต์นอก OneDrive |
| `npm run check` ไม่ผ่าน | ไฟล์หาย/แก้ syntax | ดู error บรรทัดแรก แล้วเทียบกับเอกสาร |
| `copy` ไม่รู้จัก | ใช้ shell ที่ไม่ใช่ PowerShell | ใช้ `Copy-Item .env.example .env` |

---

# Phase 1 — สร้าง LINE Official Account + Messaging API

> **สำคัญ:** LINE มี 2 ส่วนที่แยกกัน
> - **LINE Official Account (OA)** = ตัวบอทที่ผู้ใช้แชทด้วย → สร้างที่ manager.line.biz
> - **LINE Developers Console** = ที่เก็บ channel, token, webhook → developers.line.biz

## 1.1 สร้าง LINE Official Account

1. เปิด https://manager.line.biz
2. ล็อกอินด้วยบัญชี LINE ของคุณ
3. กด **Create account** (หรือ **สร้างบัญชี**)
4. กรอก:
   - ชื่อบัญชี: เช่น `บ้านเรา`
   - ประเภท: `อื่นๆ` หรือ `การศึกษา`
   - ประเทศ: ไทย
5. ยอมรับข้อตกลง → สร้าง

**จะเห็น:** หน้า dashboard ของ OA พร้อม QR code

## 1.2 สร้าง Provider และ Messaging API channel

1. เปิด https://developers.line.biz/console/
2. ล็อกอินบัญชี LINE เดียวกัน
3. กด **Create a new provider**
   - ชื่อ provider: เช่น `Family`
4. ใน provider ใหม่ กด **Create a Messaging API channel**
5. กรอกข้อมูลที่จำเป็น:
   - Channel name: เช่น `สมุดบัญชีครอบครัว`
   - Channel description: `บันทึกรายรับ–รายจ่ายและหนี้ครอบครัว`
   - Category: `การศึกษา` หรือ `อื่นๆ`
   - Subcategory: เลือกตามที่มี
   - Email: อีเมลของคุณ
   - Privacy policy URL: เว้นว่างได้
6. ยอมรับข้อตกลง → **Create**

## 1.3 จดค่าแรก: Channel secret

1. ในหน้า channel → แท็บ **Basic settings**
2. หา **Channel secret** → กดคัดลอก
3. วางใน Notepad ช่อง `LINE_CHANNEL_SECRET`

> ❌ อย่าสับสนกับ **Channel ID** — คนละค่า และระบบนี้ไม่ใช้ Channel ID ของ Messaging API

## 1.4 ออก Channel access token

1. แท็บ **Messaging API**
2. เลื่อนหา **Channel access token (long-lived)**
3. กด **Issue**
4. กดคัดลอก → วางใน Notepad ช่อง `LINE_CHANNEL_ACCESS_TOKEN`

> token นี้ใช้ส่งข้อความและสร้าง Rich Menu — ห้ามหลุด

## 1.5 ตั้งค่าการตอบกลับ

ในแท็บ **Messaging API**:

| ตั้งค่า | ค่า | เหตุผล |
|---|---|---|
| **Use webhook** | เปิด (ON) | ให้ Supabase รับ event |
| **Auto-reply messages** | ปิด (OFF) | กันตอบซ้ำกับบอท |
| **Greeting messages** | ปิด (OFF) | กันข้อความต้อนรับซ้ำ |

> ยังไม่ต้องใส่ Webhook URL ตอนนี้ — จะทำใน Phase 5

## 1.6 เพิ่ม OA เป็นเพื่อน

1. ในหน้า Messaging API หา QR code
2. เปิด LINE บนมือถือ → สแกน QR → **Add friend**
3. ทัก OA ด้วยข้อความอะไรก็ได้ (ยังไม่ต้องตอบ)

## ✅ Checkpoint 1

- [ ] มี `LINE_CHANNEL_SECRET`
- [ ] มี `LINE_CHANNEL_ACCESS_TOKEN`
- [ ] OA ปรากฏในรายชื่อเพื่อนใน LINE
- [ ] Auto-reply = OFF, Use webhook = ON

## ❌ แก้ปัญหา Phase 1

| อาการ | สาเหตุ | แก้ |
|---|---|---|
| สร้าง Messaging API channel ไม่ได้ | ยังไม่ยืนยันอีเมล/บัญชี开发者 | ยืนยันอีเมลใน LINE Developers |
| หา Channel secret ไม่เจอ | อยู่ผิดแท็บ | ดูแท็บ **Basic settings** |
| Issue token ไม่ได้ | ยังไม่กรอกข้อมูล channel ครบ | กลับไปเติมข้อมูล Basic settings |
| สแกน QR แล้วไม่เจอ OA | คนละบัญชี LINE | ใช้บัญชีเดียวกับที่สร้าง OA |

---

# Phase 2 — สร้าง LINE Login channel + LIFF app

> **ทำไมต้องแยก channel:** LIFF ต้องอยู่ใต้ **LINE Login channel**
> ไม่ใช่ Messaging API channel — ถ้าสร้างผิดที่ จะขอ ID token ไม่ได้

## 2.1 สร้าง LINE Login channel

1. กลับไป https://developers.line.biz/console/
2. เลือก **Provider เดียวกัน** กับ Phase 1
3. กด **Create a LINE Login channel**
4. กรอก:
   - Channel name: `สมุดบัญชีครอบครัว Login`
   - Channel description: `ใช้เข้าสู่ LIFF`
   - Category: `การศึกษา` หรือ `อื่นๆ`
   - Email: อีเมลของคุณ
5. ยอมรับ → **Create**

## 2.2 จด `LIFF_CHANNEL_ID`

1. ใน LINE Login channel → แท็บ **Basic settings**
2. หา **Channel ID** (ตัวเลข เช่น `2001234567`)
3. คัดลอก → Notepad ช่อง `LIFF_CHANNEL_ID`

## 2.3 สร้าง LIFF app

1. ใน LINE Login channel → แท็บ **LIFF**
2. กด **Add LIFF app**
3. กรอก:

| ช่อง | ค่า |
|---|---|
| LIFF app name | `สมุดบัญชีครอบครัว` |
| Size | `Full` |
| Endpoint URL | `https://example.com/` (ชั่วคราว — แก้ใน Phase 6) |
| Scopes | ติ๊ก `profile` และ **`openid`** |
| Bot link feature | `Off` |
| Scan QR | `Off` |
| Open in external browser | เปิดเฉพาะถ้าต้องการทดสอบนอก LINE |

4. กด **Add**

> **`openid` จำเป็นมาก** — ถ้าไม่ติ๊ก ระบบจะไม่ได้ ID token และขึ้น `INVALID_TOKEN`

## 2.4 จด `LIFF_ID`

1. ในแท็บ LIFF จะเห็นรายการ LIFF app
2. คัดลอก **LIFF ID** รูปแบบ `2001234567-AbCdEfGh`
3. วางใน Notepad ช่อง `LIFF_ID`

## ✅ Checkpoint 2

- [ ] มี `LIFF_CHANNEL_ID` (ตัวเลข)
- [ ] มี `LIFF_ID` (รูปแบบ `ตัวเลข-ตัวอักษร`)
- [ ] Scopes มี `profile` + `openid`

## ❌ แก้ปัญหา Phase 2

| อาการ | สาเหตุ | แก้ |
|---|---|---|
| ปุ่ม Add LIFF app กดไม่ได้ | ยังไม่ยืนยันบัญชี/อีเมล | ยืนยันอีเมลและข้อมูล开发者 |
| ไม่เห็นแท็บ LIFF | สร้าง channel ผิดประเภท | ต้องเป็น **LINE Login** ไม่ใช่ Messaging API |
| Endpoint URL ไม่ผ่าน | ใช้ `http://` หรือไม่มี `/` | ใช้ `https://` และลงท้ายด้วย `/` |
| ภายหลังขึ้น `INVALID_TOKEN` | ลืม scope `openid` | แก้ Scopes ใน LIFF app |

---

# Phase 3 — สร้าง Supabase project และลง schema

## 3.1 สร้างโปรเจกต์

1. เปิด https://supabase.com/dashboard
2. ล็อกอิน → **New project**
3. กรอก:

| ช่อง | ค่าแนะนำ |
|---|---|
| Name | `line-family-finance` |
| Database Password | ตั้งรหัสยาว ๆ แล้ว **จดไว้** |
| Region | `Southeast Asia (Singapore)` |
| Plan | Free |

### 3.1.1 ตั้งค่า Data access (สำคัญ)

ในหน้าเดียวกันจะมีหัวข้อ **Data access** 3 ตัวเลือก ให้ตั้งแบบนี้:

| ตัวเลือก | ติ๊ก | เหตุผล |
|---|---|---|
| **Enable Data API** | ✅ **เปิด** | Edge Functions ใช้ `supabase-js` ซึ่งเรียกผ่าน PostgREST/Data API — ถ้าปิด ระบบจะใช้งานไม่ได้ |
| **Grant API access to new tables automatically** | ⬜ **ปิด** | เราจะ grant เฉพาะ `service_role` ใน migration เอง (ตามคำแนะนำของ Supabase) |
| **Enable RLS on new tables automatically** | ✅ **เปิด** | เพิ่มความปลอดภัย baseline; migration ของเราก็เปิด RLS ทุกตารางอยู่แล้ว |

> **ทำไมต้องปิดตัวกลาง:** ตั้งแต่ **30 ต.ค. 2026** Supabase ไม่ grant ตารางใหม่ใน `public`
> ให้ Data API อัตโนมัติอีกต่อไป ตารางใหม่จะเข้าถึงไม่ได้จนกว่าจะมี `GRANT` ชัดเจน
> migration `20261126000400_security.sql` ของเราจึงเพิ่ม:
> `grant ... to service_role` + `revoke execute ... from anon, authenticated`
> เพื่อให้ Edge Functions ทำงานได้ แต่ anon/authenticated เข้าถึงไม่ได้เลย
>
> ถ้าเผลอเปิดตัวกลางไว้ก็ไม่พัง เพราะ migration จะ revoke สิทธิ์ anon/authenticated ให้
> แต่การปิดไว้จะตรงกับหลัก least privilege ที่สุด

4. กด **Create new project** → รอ 1–3 นาทีจนสถานะพร้อม

> ถ้าสร้างโปรเจกต์ไปแล้วและลืมตั้งค่า: ไปที่ **Project Settings → API**
> ตรวจว่า **Enable Data API** เปิดอยู่ และตรวจว่า migration 0004 ถูก apply แล้ว

## 3.2 จดค่า Supabase

> **สรุปสั้น:** โปรเจกต์นี้ใช้จาก Supabase แค่ **Project URL** อย่างเดียว
> ถ้าเห็นคีย์เดียวบนหน้าจอ = **ถูกต้องแล้ว ไม่ได้ทำอะไรผิด**

### 3.2.1 ค่าที่ต้องจด (มีค่าเดียว)

ไปที่ **Project Settings → Data API** (หรือ **Settings → API**) แล้วคัดลอก:

| ค่า | หน้าตา | จดเป็น |
|---|---|---|
| **Project URL** | `https://abcdefghijklmnop.supabase.co` | `SUPABASE_URL` + `PROJECT_REF` |

`PROJECT_REF` คือส่วนหน้าก่อน `.supabase.co` ใน Project URL
เช่น `https://abcdefghijklmnop.supabase.co` → ref = `abcdefghijklmnop`

### 3.2.2 คีย์ที่เห็นบนหน้าจอ (ไม่ต้องใช้)

Supabase เปลี่ยนระบบคีย์ใหม่ (ปี 2026) หน้า **Settings → API Keys** จึงแสดงไม่เหมือนคู่มือเก่า:

| สิ่งที่เห็น | ชื่อเดิม | ต้องใช้ในโปรเจกต์นี้ไหม |
|---|---|---|
| **Publishable key** `sb_publishable_...` | แทน `anon` key | ❌ ไม่ใช้ |
| **Secret key** `sb_secret_...` (อยู่ใต้แท็บ Secret keys) | แทน `service_role` key | ❌ ไม่ใช้ |
| **Legacy API keys** (แท็บแยก) → `anon` / `service_role` | ของเก่า | ❌ ไม่ใช้ |

**ทำไมไม่ต้องใช้:**

1. **LIFF ไม่ได้คุยกับ Supabase ตรง ๆ** — LIFF เรียกผ่าน Edge Function `api` ของเราเท่านั้น
   แล้ว Edge Function ตรวจ LINE ID token เอง (ไม่ได้ใช้ Supabase Auth)
2. **Edge Functions ได้ค่าเหล่านี้ฟรี** — ตอน deploy Supabase จะ inject ให้อัตโนมัติ:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY` (ค่าเดียวกับ Secret key ในระบบใหม่)
3. **`service_role` / Secret key ห้ามเอาไปวางที่ไหนเด็ดขาด** — เก็บไว้ใน Supabase ฝั่งเดียว

> ถ้าคุณหา `anon` / `service_role` ไม่เจอ **ไม่ต้องตามหา**
> Supabase กำลังเลิกใช้สองตัวนี้ (deprecate ต้นปี 2027) และโปรเจกต์เราออกแบบมาไม่ต้องใช้ตั้งแต่แรก

### 3.2.3 ผลลัพธ์หลังขั้นนี้

ใน Notepad ของคุณควรมีแค่:

```text
SUPABASE_URL  = https://abcdefghijklmnop.supabase.co
PROJECT_REF   = abcdefghijklmnop
```

ช่อง `SUPABASE_ANON_KEY` และ `SUPABASE_SERVICE_ROLE_KEY` ใน `.env` **เว้นว่างได้เลย**

## 3.3 ผูกโปรเจกต์และ push schema

### 3.3.0 เข้าโฟลเดอร์โปรเจกต์ก่อน (สำคัญ)

PowerShell ที่เปิดใหม่จะเริ่มที่ `C:\Users\Wachirawit` ไม่ใช่โฟลเดอร์โปรเจกต์
ต้อง `cd` เข้าไปก่อน ไม่อย่างนั้น `link` / `db push` จะหาโฟลเดอร์ `supabase` ไม่เจอ:

```powershell
cd "C:\Users\Wachirawit\OneDrive\Desktop\line-family-finance"
```

ตรวจว่าอยู่ถูกที่ (ต้องเห็นชื่อโฟลเดอร์นี้ และมี `supabase` อยู่ข้างใน):

```powershell
Get-Location
Test-Path .\supabase\config.toml
```

**ต้องเห็น:**

```text
Path
----
C:\Users\Wachirawit\OneDrive\Desktop\line-family-finance
True
```

> ถ้าได้ `False` แปลว่าอยู่ผิดโฟลเดอร์ → `cd` ใหม่
> ทุกคำสั่งในคู่มือนี้ให้รันจาก **root ของโปรเจกต์** เสมอ

### 3.3.1 login

```powershell
npx supabase@latest login
```

- เบราว์เซอร์จะเปิด → กด **Authorize**
- กลับมาที่ PowerShell จะขึ้น `Finished supabase login.`

> `login` เป็นการล็อกอินบัญชี Supabase ทั้งเครื่อง ทำครั้งเดียว
> ถ้าสลับโปรเจกต์/เครื่องใหม่ต้องทำใหม่ แต่ไม่ต้อง `cd` ก็ได้ (แต่ทำเลยก็ไม่เสียหาย)

### 3.3.2 link โปรเจกต์

```powershell
npx supabase@latest link --project-ref <PROJECT_REF>
```

- แทน `<PROJECT_REF>` ด้วยค่าจริง (ไม่ต้องใส่ `< >`)
- ถ้าถาม Database password ให้ใส่รหัสจากข้อ 3.1

> คำสั่งนี้เขียนค่าไว้ใน `supabase\.temp\project-ref` ของโปรเจกต์
> จึง **ต้องรันในโฟลเดอร์โปรเจกต์**

### 3.3.3 push schema ขึ้น Supabase จริง

```powershell
npx supabase@latest db push --remote
```

> **ต้องมี `--remote`** — Supabase CLI เวอร์ชันใหม่ (2026) เปลี่ยน `db push` ให้พุ่งไปที่
> **local stack** (`127.0.0.1:54322`, ต้องมี Docker) เป็นค่าเริ่มต้น
> โปรเจกต์เราใช้ฐานข้อมูลบน cloud จึงต้องสั่ง `--remote` ทุกครั้ง
>
> ถ้าไม่ใส่ จะเจอ error แบบนี้:
> ```text
> Target: local stack (127.0.0.1:54322) · default; pass --remote for <ชื่อโปรเจกต์>
> failed to connect to postgres: ... ECONNREFUSED 127.0.0.1:54322
> Make sure Docker is running, then run: supabase start
> ```
> **ไม่ต้องติดตั้ง Docker และไม่ต้องรัน `supabase start`** — แค่เติม `--remote`

ถ้าถาม Database password ให้ใส่รหัสจากข้อ 3.1 (หรือใส่ `-p <รหัส>` ต่อท้าย)

> คำสั่งนี้อ่านไฟล์ใน `supabase\migrations\` จึง **ต้องรันในโฟลเดอร์โปรเจกต์**

**ต้องเห็นประมาณนี้:**

```text
Applying migration 20261126000100_init.sql...
Applying migration 20261126000200_views.sql...
Applying migration 20261126000300_functions.sql...
Applying migration 20261126000400_security.sql...
Finished supabase db push.
```

> ถ้าถูกถามยืนยัน ให้พิมพ์ `y` แล้ว Enter
> หรือเติม `--yes` ท้ายคำสั่งเพื่อตอบยืนยันอัตโนมัติ:
> `npx supabase@latest db push --remote --yes`

## 3.4 สร้างครอบครัวและรหัสเชิญ

> **สำคัญ:** ไฟล์นี้มีทั้ง `insert` (สร้างครอบครัว) และ `select` (ดูผล)
> ถ้ากด Run ซ้ำ **จะสร้างครอบครัวที่ 2** (รหัสเชิญใหม่ คนละอัน) — รันครั้งเดียวเท่านั้น

1. Supabase Dashboard → **SQL Editor** → **New query**
2. เปิดไฟล์ `scripts/setup-family.sql` ในโปรเจกต์
3. คัดลอกทั้งไฟล์มาวาง → กด **Run** (ครั้งเดียว)
4. ผลลัพธ์จะเป็น JSON มี `invite_code` เช่น:

```json
{
  "family_id": "....",
  "name": "ครอบครัวของเรา",
  "invite_code": "A1B2C3D4"
}
```

5. **จดรหัสเชิญนี้** ไว้แจกสมาชิก

### ตรวจอีกรอบ — ต้องล้างโค้ดเก่าก่อน

**ต้องล้างก่อนครับ** แต่เป็นการล้าง **หน้า editor เท่านั้น ไม่กระทบฐานข้อมูล**

กด `Ctrl + A` แล้ว `Delete` (หรือกด **+ New query** เปิดแท็บใหม่) ให้ editor ว่างก่อน
แล้วค่อยวางคำสั่งตรวจนี้:

```sql
select name, invite_code, created_at
from public.families
order by created_at desc;
```

**ทำไมต้องล้าง:**

| ถ้าไม่ล้าง | ผล |
|---|---|
| กด Run ทั้งที่ยังมี `select public.fn_create_family(...)` อยู่ | **สร้างครอบครัวที่ 2** ทันที (ไม่มี guard กันซ้ำ) |
| มี `insert` ค้างและเผลอ Run | ข้อมูลซ้ำ ต้องมานั่งลบ |
| ล้างแล้วเหลือแค่ `select` | อ่านอย่างเดียว ปลอดภัย กดกี่ครั้งก็ได้ |

> SQL Editor เก็บข้อความล่าสุดไว้ในแท็บ แต่ **ไม่รันเอง** — จะรันเมื่อคุณกด Run
> ถ้าเลือกข้อความค้างไว้ (highlight) กด Run จะรันเฉพาะส่วนที่เลือก
> วิธีปลอดภัยที่สุด: `Ctrl + A` → `Delete` → วางคำสั่งใหม่

**ต้องเห็น:** 1 แถวเท่านั้น

```text
name              | invite_code | created_at
------------------+-------------+----------------------------
ครอบครัวของเรา     | A1B2C3D4    | 2026-11-27 10:00:00+00
```

ถ้าเห็น **2 แถวขึ้นไป** = เผลอรันซ้ำ → ดูวิธีแก้ในตารางด้านล่าง (Phase 3)

## 3.5 ตรวจว่า schema ครบ

รันใน SQL Editor:

```sql
select table_name
from information_schema.tables
where table_schema = 'public'
order by 1;
```

**ต้องเห็นตารางเหล่านี้:**

```text
audit_log
categories
debt_entries
debt_requests
debts
families
members
notifications
pending_actions
rules
transactions
webhook_events
```

และ view:

```sql
select table_name
from information_schema.views
where table_schema = 'public';
```

ต้องมี `debt_balances`

## ✅ Checkpoint 3

- [ ] `db push` ขึ้น `Finished`
- [ ] มี `invite_code` 8 ตัว
- [ ] ตารางครบ 12 ตาราง + view `debt_balances`

## ❌ แก้ปัญหา Phase 3

| อาการ | สาเหตุ | แก้ |
|---|---|---|
| `Make sure Docker is running` / `ECONNREFUSED 127.0.0.1:54322` | CLI ใหม่ default ไป local stack | เติม `--remote`: `npx supabase@latest db push --remote` (ไม่ต้องมี Docker) |
| `Cannot find project ref` / `supabase/config.toml` ไม่เจอ | ไม่ได้ `cd` เข้าโฟลเดอร์โปรเจกต์ | `cd "C:\Users\Wachirawit\OneDrive\Desktop\line-family-finance"` แล้ว `Test-Path .\supabase\config.toml` ต้องได้ `True` |
| `link` ไม่ผ่าน | ref ผิด/รหัส DB ผิด | คัดลอก ref จาก Project URL ใหม่ |
| `db push` ไม่มี migration | รันผิดโฟลเดอร์ | `cd` เข้าโฟลเดอร์ที่มี `supabase/migrations` |
| `relation already exists` | เคยรัน migration แล้ว | ปกติ ถ้าเป็นโปรเจกต์เดิม; อย่ารัน `setup-family.sql` ซ้ำ |
| `invite_code` ซ้ำ | unique violation | ครอบครัวนี้มีอยู่แล้ว → ดูรหัสเดิมด้วย `select` |
| ตาราง `families` มี 2 แถว | เผลอรัน `setup-family.sql` ซ้ำ | ดูข้อความด้านล่าง |

### ถ้าเผลอรัน `setup-family.sql` ซ้ำ (มีครอบครัวเกิน 1)

1. ดูว่าครอบครัวไหนมีสมาชิกแล้ว:

```sql
select f.id, f.name, f.invite_code, f.created_at,
       (select count(*) from public.members m where m.family_id = f.id) as members
from public.families f
order by f.created_at;
```

2. เก็บแถวที่ **มีสมาชิก** (หรือแถวแรกที่คุณแจก invite code ไปแล้ว)
3. ลบแถวเปล่าที่เกินมา — **เฉพาะแถวที่ `members = 0`**:

```sql
delete from public.families
where id = '<family_id ที่จะลบ>'
  and not exists (
    select 1 from public.members m where m.family_id = families.id
  );
```

> ถ้าลบไม่ได้เพราะมี foreign key = ครอบครัวนั้นมีข้อมูลผูกอยู่แล้ว **ห้ามลบ**
> ให้ใช้แถวนั้นแทน (รหัสเชิญที่ถูกคือรหัสของแถวที่มีคนใช้จริง)
> ถ้ายังไม่มีใครลงทะเบียนเลย ลบแถวที่เกินได้ทั้งหมด เหลือไว้ 1 แถว

---

# Phase 4 — ตั้ง secrets และ deploy Edge Functions

## 4.1 สร้าง secret สุ่ม 2 ตัว

รันคำสั่งนี้ **สองครั้ง**:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

- ครั้งที่ 1 → `MIRROR_SECRET`
- ครั้งที่ 2 → `CRON_SECRET`

## 4.2 กรอก `supabase/.env`

เปิด `supabase\.env` แล้วทำให้เป็นแบบนี้ (ไม่มีเครื่องหมายคำพูด):

```ini
LINE_CHANNEL_SECRET=...
LINE_CHANNEL_ACCESS_TOKEN=...
LIFF_CHANNEL_ID=...
LIFF_ID=...
MIRROR_SECRET=...
CRON_SECRET=...
```

> `SUPABASE_URL` และ `SUPABASE_SERVICE_ROLE_KEY` ถูก inject อัตโนมัติ
> เมื่อ deploy บน Supabase — ไม่ต้องใส่ในไฟล์นี้

## 4.3 อัปโหลด secrets

```powershell
npx supabase@latest secrets set --env-file supabase/.env
```

ตรวจ:

```powershell
npx supabase@latest secrets list
```

**ต้องเห็นชื่อเหล่านี้:**

```text
LINE_CHANNEL_SECRET
LINE_CHANNEL_ACCESS_TOKEN
LIFF_CHANNEL_ID
LIFF_ID
MIRROR_SECRET
CRON_SECRET
```

## 4.4 Deploy Edge Functions

```powershell
npx supabase@latest functions deploy --use-api
```

> **`--use-api` จำเป็นถ้าเครื่องไม่มี Docker** — CLI จะให้ Supabase bundle โค้ดบน cloud ให้
> แทนการ bundle ในเครื่อง (ถ้ามี Docker อยู่แล้วจะไม่ใส่ก็ได้)
>
> `functions deploy` พุ่งไปโปรเจกต์ที่ link ไว้ให้อัตโนมัติ ไม่ต้องใส่ `--remote`

**ต้องเห็นว่ามี 4 functions:**

```text
api
line-webhook
reminders
sheets-export
```

> ถ้าถามให้เลือก project ให้เลือกโปรเจกต์ที่ link ไว้

## 4.5 ทดสอบ health check

แทน `<PROJECT_REF>` ด้วยค่าจริง:

```powershell
curl.exe -i "https://<PROJECT_REF>.supabase.co/functions/v1/api" -X POST
```

**ต้องได้:**

```text
HTTP/1.1 401
{"ok":false,"code":"UNAUTHORIZED","message":"ไม่พบ token",...}
```

```powershell
curl.exe "https://<PROJECT_REF>.supabase.co/functions/v1/line-webhook"
```

**ต้องได้:**

```text
line-webhook ok
```

```powershell
curl.exe -i "https://<PROJECT_REF>.supabase.co/functions/v1/reminders?job=all"
```

**ต้องได้ 401** (เพราะไม่ได้ส่ง `x-cron-secret`)

## ✅ Checkpoint 4

- [ ] `secrets list` ครบ 6 ตัว
- [ ] deploy ครบ 4 functions
- [ ] `api` ตอบ 401
- [ ] `line-webhook` ตอบ `ok`
- [ ] `reminders` ตอบ 401 เมื่อไม่มี secret

## ❌ แก้ปัญหา Phase 4

| อาการ | สาเหตุ | แก้ |
|---|---|---|
| 404 จาก function | ยังไม่ deploy/ref ผิด | ตรวจ `functions list` และ URL |
| 500 `Missing environment variable` | secret ไม่ครบ | ตั้ง secrets ใหม่ แล้ว deploy ซ้ำ |
| `JWT` error | ยังใช้ config เก่า | ตรวจ `supabase/config.toml` ว่า `verify_jwt = false` ทุก function |
| `secrets set` อ่านไฟล์ไม่ได้ | path ผิด | รันจาก root โปรเจกต์ หรือใช้ `supabase\.env` |

---

# Phase 5 — ตั้ง Webhook และทดสอบบอท

## 5.1 ใส่ Webhook URL

1. LINE Developers Console → **Messaging API channel**
2. แท็บ **Messaging API**
3. **Webhook URL** ใส่:

```text
https://<PROJECT_REF>.supabase.co/functions/v1/line-webhook
```

4. กด **Verify**

**ต้องเห็น:** `Success`

5. ตรวจว่า **Use webhook = ON**

## 5.2 ทดสอบในแชท

1. เปิด LINE → แชทกับ OA
2. พิมพ์:

```text
ช่วย
```

**ต้องได้:** การ์ดวิธีใช้ หรือการ์ด "ยังไม่ได้ผูกบัญชี" พร้อมปุ่มเปิด LIFF

3. พิมพ์:

```text
สวัสดี
```

**ต้องได้:** ข้อความบอกว่าไม่เข้าใจ พร้อมวิธีใช้ (ไม่เงียบ)

## ✅ Checkpoint 5

- [ ] Verify webhook ขึ้น Success
- [ ] พิมพ์ `ช่วย` แล้วมีการ์ดตอบกลับ
- [ ] ไม่มี auto-reply ซ้ำซ้อน

## ❌ แก้ปัญหา Phase 5

| อาการ | สาเหตุ | แก้ |
|---|---|---|
| Verify ไม่ผ่าน | function ยังไม่ deploy / URL ผิด | เปิด URL ใน browser ต้องเห็น `line-webhook ok` |
| พิมพ์แล้วเงียบ | Use webhook ปิด / auto-reply ทับ | เปิด Use webhook, ปิด auto-reply |
| 401 invalid signature | secret ไม่ตรง | คัดลอก Channel secret ใหม่ แล้ว `secrets set` + deploy |
| Timeout | function ช้า/เย็น | กด Verify ซ้ำ; ดู log ที่ Edge Functions → Logs |

---

# Phase 6 — ตั้งค่า LIFF, GitHub Pages และผูก Endpoint

## 6.1 กรอก root `.env`

เปิด `.env` แล้วกรอก:

```ini
LINE_CHANNEL_ACCESS_TOKEN=...
LINE_CHANNEL_SECRET=...
LIFF_ID=...
LIFF_CHANNEL_ID=...
SUPABASE_URL=https://<PROJECT_REF>.supabase.co
PROJECT_REF=<PROJECT_REF>
```

> ไม่ต้องใส่ `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` — สคริปต์ในเครื่องไม่ได้ใช้
> (Edge Functions ได้ค่าจาก Supabase อัตโนมัติตอน deploy)
>
> ไฟล์นี้ใช้เฉพาะสคริปต์ในเครื่อง (`configure`, `richmenu`)
> ไม่ถูกส่งขึ้น GitHub เพราะอยู่ใน `.gitignore`

## 6.2 เขียน `liff/js/config.js` และ `web/public/js/config.js`

```powershell
npm run configure
```

**ต้องเห็น:**

```text
✅ เขียน config ครบทั้งสองไฟล์แล้ว
   - liff/js/config.js
   - web/public/js/config.js
   LIFF_ID : 2001234567-AbCdEfGh
   API_URL : https://abcdefghijklmnop.supabase.co/functions/v1/api
   LIFF URL: https://liff.line.me/2001234567-AbCdEfGh/
```

## 6.3 พรีวิว UI ในเครื่อง (ไม่บังคับ)

```powershell
npm run serve
```

เปิด `http://localhost:5500/`

> หน้านี้อาจค้างที่หน้า login เพราะ LIFF SDK ต้องเปิดผ่าน LINE/HTTPS
> ใช้ตรวจ layout เบื้องต้นเท่านั้น กด `Ctrl + C` เพื่อหยุด

## 6.4 เตรียม Git และตรวจว่าไม่มี secret หลุด

```powershell
git init
git add .
git status --short
```

**ต้องไม่เห็น** `.env` หรือ `supabase/.env` ในรายการ

ถ้าเห็น ให้ตรวจ `.gitignore` ก่อน แล้ว `git rm --cached .env` (ถ้าเผลอ add)

```powershell
git commit -m "LINE family finance v1"
git branch -M main
```

## 6.5 สร้าง GitHub repo และ push

1. เปิด https://github.com/new
2. Repository name: `line-family-finance`
3. เลือก **Public** (ถ้าใช้ฟรีและต้องการ GitHub Pages)
4. **ไม่ต้อง**ติ๊ก Add README / .gitignore / license
5. กด **Create repository**

กลับมา PowerShell:

```powershell
git remote add origin https://github.com/<USERNAME>/<REPO>.git
git push -u origin main
```

- ถ้าขอ login ให้ใช้ browser / Personal Access Token
- ถ้า repo ไม่ว่าง ให้ใช้ `git push -u origin main --force` (ระวัง: เขียนทับ)

## 6.6 เปิด GitHub Pages

1. ไปที่ repo → **Settings → Pages**
2. **Build and deployment → Source:** `GitHub Actions`
3. ไปที่แท็บ **Actions**
4. รอ workflow **Deploy LIFF to GitHub Pages** เป็นสีเขียว
5. คัดลอก URL:

```text
https://<USERNAME>.github.io/<REPO>/
```

> workflow deploy เฉพาะโฟลเดอร์ `liff/` ทุกครั้งที่ push `main`
> ถ้า repo เป็น private ต้องมีแพ็กเกจ GitHub ที่รองรับ Pages หรือเปลี่ยนเป็น public

## 6.7 ผูก LIFF Endpoint URL

1. LINE Developers Console → **LINE Login channel** → แท็บ **LIFF**
2. แก้ LIFF app → **Endpoint URL** เป็น:

```text
https://<USERNAME>.github.io/<REPO>/
```

3. ต้องลงท้ายด้วย `/` → **Update**

## 6.8 เปิด LIFF ครั้งแรก

เปิดในแอป LINE:

```text
https://liff.line.me/<LIFF_ID>/
```

**ต้องเห็น:** หน้า onboarding หรือ dashboard (ถ้ายังไม่ login จะพา login LINE)

## ✅ Checkpoint 6

- [ ] `liff/js/config.js` และ `web/public/js/config.js` มี LIFF ID + API URL จริง
- [ ] GitHub Actions ขึ้นเขียว
- [ ] เปิด Pages URL ได้
- [ ] LIFF Endpoint URL ตรงกับ Pages URL และลงท้าย `/`
- [ ] เปิด `https://liff.line.me/<LIFF_ID>/` ได้

## ❌ แก้ปัญหา Phase 6

| อาการ | สาเหตุ | แก้ |
|---|---|---|
| Pages 404 | ยังไม่ตั้ง Source = GitHub Actions | Settings → Pages → Source |
| Actions แดง | workflow ผิด/path ไม่มี | ดู log; ตรวจ `.github/workflows/pages.yml` |
| จอขาว | `config.js` ยังเป็น placeholder | รัน `npm run configure` แล้ว push ใหม่ |
| `INVALID_TOKEN` | `LIFF_CHANNEL_ID` ผิด หรือขาด `openid` | แก้ secret + scopes แล้ว deploy |
| เปิดใน LINE แล้ววน login | Endpoint URL ไม่ตรง Pages | แก้ Endpoint URL ให้ตรงทุกตัวอักษร |

---

# Phase 7 — Login ครั้งแรกและเชิญสมาชิก

## 7.1 คนแรก (admin)

1. เปิด `https://liff.line.me/<LIFF_ID>/` ในแอป LINE
2. กรอก:
   - ชื่อที่แสดง: เช่น `นัท`
   - รหัสเชิญ: `A1B2C3D4`
3. กดยืนยัน

**ต้องได้:** เข้า dashboard และบทบาทเป็น **admin** อัตโนมัติ

4. ไปที่หน้าตั้งค่า → เห็นชื่อครอบครัวและรหัสเชิญ

## 7.2 สมาชิกคนที่เหลือ

ส่งลิงก์ `https://liff.line.me/<LIFF_ID>/` ให้สมาชิกแต่ละคน:

1. เปิดในแอป LINE
2. กรอกชื่อ **ไม่ซ้ำกับคนอื่น**
3. กรอกรหัสเชิญเดียวกัน
4. กดยืนยัน

> ชื่อซ้ำจะขึ้น `NAME_TAKEN` — ให้เติมชื่อเล่น/ชื่อจริงให้ต่างกัน

## 7.3 ทดสอบเร็ว ๆ 3 อย่าง

1. **รายจ่าย:** หน้า tx → เพิ่ม 50 บาท หมวดอาหาร → บันทึก → dashboard เปลี่ยน
2. **หนี้:** หน้า debts → สร้าง "ให้ยืม 100" กับสมาชิกอีกคน → อีกคนได้ Flex
3. **แชท:** พิมพ์ `50 กาแฟ` → การ์ดยืนยัน → กดยืนยัน → ได้ใบเสร็จ

## ✅ Checkpoint 7

- [ ] คนแรกเป็น admin
- [ ] สมาชิก 2–4 คนลงทะเบียนได้
- [ ] ชื่อซ้ำถูกปฏิเสธ
- [ ] บันทึกรายจ่ายแล้ว dashboard อัปเดต
- [ ] สร้างหนี้แล้วอีกฝ่ายได้ Flex

## ❌ แก้ปัญหา Phase 7

| อาการ | สาเหตุ | แก้ |
|---|---|---|
| `NOT_REGISTERED` | ยังไม่กรอก onboarding | เปิด LIFF แล้วกรอกชื่อ + รหัสเชิญ |
| `INVITE_CODE_INVALID` | รหัสผิด/มีช่องว่าง | คัดลอกจาก `families.invite_code` |
| `NAME_TAKEN` | ชื่อซ้ำในครอบครัว | เปลี่ยนชื่อให้ต่าง |
| `FAMILY_FULL` | ครบ 12 คน | ลบ/ระงับสมาชิกเก่าหรือใช้ครอบครัวใหม่ |

---

# Phase 8 — สร้าง Rich Menu

## 8.1 ตรวจ `.env`

ต้องมี:

```ini
LINE_CHANNEL_ACCESS_TOKEN=...
LIFF_ID=...
```

## 8.2 ทดลองก่อน (ไม่แตะ LINE)

```powershell
npm run richmenu -- --dry-run
```

**ต้องเห็น:**

```text
• แปลง SVG → PNG 2500×1686 ...
• เขียน assets/richmenu.png (347 KB) และ assets/richmenu.json
✅ dry-run เสร็จสิ้น — ยังไม่ได้สร้าง Rich Menu บน LINE
```

## 8.3 สร้างจริง

```powershell
npm run richmenu
```

**ต้องเห็น:**

```text
✅ สร้าง Rich Menu สำเร็จ
   richMenuId: richmenu-xxxxxxxx
```

## 8.4 ตรวจใน LINE

1. ปิด-เปิดแอป LINE ใหม่ (ล้าง cache เมนู)
2. เปิดแชทกับ OA → ควรเห็นเมนู 4 ช่องด้านล่าง
3. กดทดสอบ:

| ปุ่ม | ต้องเปิด |
|---|---|
| บันทึกธุรกรรม | `tx.html` |
| หนี้สิน | `debts.html` |
| สรุปยอดหนี้ | Flex สรุปในแชท |
| Dashboard | `index.html` |

## ✅ Checkpoint 8

- [ ] dry-run สร้าง PNG 347 KB
- [ ] สร้างจริงได้ `richMenuId`
- [ ] เมนูขึ้นใน LINE และ 4 ปุ่มทำงาน

## ❌ แก้ปัญหา Phase 8

| อาการ | สาเหตุ | แก้ |
|---|---|---|
| `ต้องตั้งค่า LIFF_ID` | `.env` ว่าง | กรอกแล้วรันใหม่ |
| 401 | token ผิด/หมดอายุ | ออก token ใหม่ → แก้ `.env` + Supabase secret |
| เมนูไม่ขึ้น | ยังไม่ตั้ง default/แคช | ปิดเปิด LINE; ตรวจว่า script ตั้ง default แล้ว |
| รูปเกิน 1 MB | SVG ซับซ้อนเกิน | ลดรายละเอียดใน `assets/richmenu.svg` |

---

# Phase 9 — Google Sheets mirror (ตัวเลือก)

> ข้ามได้ถ้ายังไม่ต้องการดูข้อมูลใน Sheets
> ระบบหลักทำงานครบโดยไม่ต้องมี Sheets

## 9.1 สร้าง Sheet และเปิด Apps Script

1. เปิด https://sheets.new สร้างสเปรดชีตใหม่
2. ตั้งชื่อ: `สมุดบัญชีครอบครัว`
3. เมนู **Extensions → Apps Script**

## 9.2 วางโค้ด

1. ลบเนื้อหาใน `Code.gs` แล้ววางจากไฟล์ `appsscript/Code.gs`
2. เปิด **Project Settings** → ติ๊ก **Show "appsscript.json" manifest file**
3. เปิดไฟล์ `appsscript.json` แล้ววางทับจากโปรเจกต์
4. กด **Save** (ไอคอน disk)

## 9.3 ตั้งค่า Properties

1. **Project Settings → Script Properties → Add script property**
2. เพิ่ม 2 ค่า:

| Property | Value |
|---|---|
| `SUPABASE_URL` | `https://<PROJECT_REF>.supabase.co` |
| `MIRROR_SECRET` | ค่าเดียวกับใน `supabase/.env` |

## 9.4 ทดสอบซิงก์ครั้งแรก

1. เลือกฟังก์ชัน `syncMirror` จาก dropdown
2. กด **Run**
3. อนุญาตสิทธิ์ (Sheets + external request)
4. กลับไปดู Sheet → ต้องมีแท็บ:

```text
Families, Members, Categories, Debts, DebtEntries,
DebtRequests, Transactions, Meta
```

5. แท็บ `Meta` ต้องมี `ซิงก์ล่าสุด` เป็นเวลาปัจจุบัน

## 9.5 ตั้ง trigger ทุก 6 ชั่วโมง

1. รีเฟรช Google Sheet
2. เมนู **สมุดบัญชีครอบครัว → ติดตั้งตัวซิงก์ทุก 6 ชั่วโมง**
3. ตรวจที่ Apps Script → **Triggers** ว่ามี `syncMirror` ทุก 6 ชั่วโมง

## ✅ Checkpoint 9

- [ ] `syncMirror` รันสำเร็จ
- [ ] มีแท็บข้อมูลครบ
- [ ] `Meta` แสดงเวลาซิงก์
- [ ] trigger ถูกติดตั้ง

## ❌ แก้ปัญหา Phase 9

| อาการ | สาเหตุ | แก้ |
|---|---|---|
| 401 | `MIRROR_SECRET` ไม่ตรง | คัดลอกค่าใหม่ทั้งสองฝั่ง |
| `ตั้งค่า SUPABASE_URL...` | ยังไม่ใส่ Properties | ใส่ให้ครบแล้ว Save |
| Authorization required | ยังไม่อนุญาต scope | รัน `syncMirror` แล้วกด Allow |
| ข้อมูลไม่ครบ | ยังไม่มีข้อมูลใน Supabase | บันทึกรายการก่อนแล้วซิงก์ใหม่ |

---

# Phase 10 — ตั้งเวลาแจ้งเตือน (Cron)

## 10.1 สร้าง Cron job

1. Supabase Dashboard → **Integrations → Cron**
   (หรือ **Edge Functions → Schedules** ตาม UI)
2. สร้าง 2 job:

| Job | URL | Schedule (UTC) | เวลาไทย |
|---|---|---|---|
| due | `https://<PROJECT_REF>.supabase.co/functions/v1/reminders?job=due` | `0 1 * * *` | 08:00 |
| daily | `https://<PROJECT_REF>.supabase.co/functions/v1/reminders?job=daily` | `0 13 * * *` | 20:00 |

3. Method: `POST`
4. Header:

```text
x-cron-secret: <CRON_SECRET>
```

## 10.2 ทดสอบด้วยมือ

```powershell
curl.exe -X POST "https://<PROJECT_REF>.supabase.co/functions/v1/reminders?job=all" `
  -H "x-cron-secret: <CRON_SECRET>"
```

**ต้องได้:**

```json
{"ok":true,"job":"all","due":{"sent":0},"daily":{"sent":0}}
```

> `sent: 0` เป็นปกติถ้ายังไม่มีหนี้ใกล้ครบกำหนด/ยังไม่มีคนขี้เกียจบันทึก

## ✅ Checkpoint 10

- [ ] มี Cron 2 job
- [ ] เรียกด้วยมือได้ `ok: true`
- [ ] ไม่มี 401 (secret ตรง)

## ❌ แก้ปัญหา Phase 10

| อาการ | สาเหตุ | แก้ |
|---|---|---|
| 401 | header ไม่ตรง/ไม่มี | ใส่ `x-cron-secret` ให้ตรง |
| `sent: 0` ตลอด | ไม่มีเงื่อนไขเข้า | สร้างหนี้มี `due_date` ภายใน 3 วัน |
| ส่งซ้ำ | `last_reminded_on` ไม่ถูกอัปเดต | ตรวจ log/ฐานข้อมูล |

---

# Phase 11 — ทดสอบทั้งระบบ (Acceptance)

> ทำหลังสมาชิกอย่างน้อย 2 คนลงทะเบียนแล้ว
> ใช้เวลา ~20 นาที

## 11.1 สมาชิกและสิทธิ์

| ขั้น | ทำอะไร | ต้องเห็น |
|---|---|---|
| 1 | คนแรกเปิด LIFF | dashboard + role admin |
| 2 | คนที่ 2 กรอกชื่อซ้ำ | error `NAME_TAKEN` |
| 3 | คนที่ 2 เปลี่ยนชื่อ | ลงทะเบียนสำเร็จ |
| 4 | กรอกรหัสเชิญผิด | `INVITE_CODE_INVALID` |

## 11.2 รายรับ–รายจ่าย

| ขั้น | ทำอะไร | ต้องเห็น |
|---|---|---|
| 1 | LIFF → บันทึกรายจ่าย 50 | ยอดใน dashboard เปลี่ยน |
| 2 | แก้ไขรายการเป็น 60 | ยอดเปลี่ยนตาม |
| 3 | ลบรายการ | ยอดกลับ |
| 4 | แชท `50 กาแฟ` | การ์ดยืนยัน |
| 5 | กดยืนยัน | ใบเสร็จ Flex |
| 6 | แชท `+5000 เงินเดือน` | รายรับ 5,000 |
| 7 | พิมพ์ `กาแฟ` หลังจำคำ | ใช้ยอด/หมวดเดิม |

## 11.3 หนี้สองฝั่ง

| ขั้น | ทำอะไร | ต้องเห็น |
|---|---|---|
| 1 | A สร้าง "ให้ยืม 500 B" | B ได้ Flex, ทั้งคู่เห็น 500 |
| 2 | B สร้าง "ยืม 300 A" | A ได้ Flex |
| 3 | ดู summary | receivable/payable ถูกต้อง |
| 4 | B กดโต้แย้ง | สถานะ `disputed` |
| 5 | admin เปิด admin.html | เห็นข้อโต้แย้ง |
| 6 | admin กดคงรายการ | กลับ `active` |
| 7 | admin กดยกเลิก | `cancelled`, ไม่นับยอด |

## 11.4 การชำระเงิน

| ขั้น | ทำอะไร | ต้องเห็น |
|---|---|---|
| 1 | B แจ้งชำระ 200 | A ได้ Flex "รอคุณยืนยัน" |
| 2 | B กดยืนยันเอง | ถูกบล็อก `SELF_CONFIRM` |
| 3 | A กด "ยังไม่ได้รับ" | ยอดไม่ลด, B ได้แจ้งผล |
| 4 | A กด "ได้รับแล้ว" | ยอดลด 200 |
| 5 | ชำระครบ | สถานะ `settled` |

## 11.5 การลบ

| ขั้น | ทำอะไร | ต้องเห็น |
|---|---|---|
| 1 | สร้างใหม่ → ลบภายใน 5 นาที | หายทันที |
| 2 | สร้างใหม่ → รอ 5 นาที → ขอลบ | อีกฝ่ายได้ Flex อนุมัติ |
| 3 | ไม่อนุมัติ | กลับสถานะเดิม |
| 4 | อนุมัติ | `cancelled` |

## 11.6 Rich Menu / LIFF

| ขั้น | ทำอะไร | ต้องเห็น |
|---|---|---|
| 1 | กด 4 ปุ่ม | เปิดหน้าถูกต้อง |
| 2 | ปุ่มสรุปยอด | Flex สรุปในแชท |
| 3 | เปิดบนมือถือ | ไม่มี scroll แนวนอน |
| 4 | แชร์ `debt.html?id=...` | คู่กรณีเปิดได้ |

## 11.7 Admin / Sheets / Cron

| ขั้น | ทำอะไร | ต้องเห็น |
|---|---|---|
| 1 | admin ระงับสมาชิก | สมาชิกใช้ LIFF ไม่ได้ |
| 2 | admin export CSV | เปิด Excel ไทยได้ |
| 3 | admin export JSON | ไฟล์ถูกต้อง |
| 4 | `syncMirror` | ตัวเลขตรง LIFF |
| 5 | เรียก reminders | `sent` ตามเงื่อนไข |

## ✅ Checkpoint 11

ถ้าทุกตารางผ่าน แปลว่าระบบพร้อมใช้จริง 🎉

---

# Phase 12 — Go-live และการดูแลต่อ

## 12.1 Checklist ก่อนส่งให้ครอบครัวใช้

- [ ] เปลี่ยน `MIRROR_SECRET` / `CRON_SECRET` จากค่าทดสอบ
- [ ] อัปเดต Apps Script ให้ตรงกับ secret ใหม่
- [ ] ตรวจว่าไม่มี secret ใน git:

```powershell
git log -p | findstr "service_role"
```

ต้องไม่เจอ

- [ ] LINE Auto-reply = OFF
- [ ] LIFF scopes มี `openid`
- [ ] Rich Menu เป็น default
- [ ] Cron ครบ 2 job
- [ ] Sheets trigger ทุก 6 ชั่วโมง
- [ ] ทดสอบกับสมาชิกครบ 4 คน
- [ ] Export CSV/JSON เก็บสำรอง 1 ครั้ง

## 12.2 Backup

| วิธี | ครอบคลุม | ความถี่ |
|---|---|---|
| Supabase automatic backup | ทั้งฐานข้อมูล | ตามแพ็กเกจ |
| Admin → CSV/JSON | หนี้ + ledger + รายรับ–รายจ่าย | รายเดือน |
| Google Sheets mirror | เกือบทั้งหมด (อ่านอย่างเดียว) | ทุก 6 ชั่วโมง |
| `pg_dump` | ทั้งฐานข้อมูล | ก่อน migration สำคัญ |

## 12.3 อัปเดตระบบภายหลัง

```powershell
git pull
npm install
npm run check
npx supabase@latest db push --remote
npx supabase@latest functions deploy --use-api
npm run configure
git add .
git commit -m "update"
git push
```

> ก่อน `db push` ควรสำรองฐานข้อมูลก่อนทุกครั้ง
> (`--remote` = ขึ้น cloud, `--use-api` = ไม่ต้องใช้ Docker)

## 12.4 ถ้ามีปัญหา

- ดู **[RUNBOOK.md](RUNBOOK.md)** — แก้ปัญหา, หมุน secret, emergency stop
- ดู log: Supabase Dashboard → **Edge Functions → เลือก function → Logs**
- ดู **[FLOWS.md](FLOWS.md)** — กติกาธุรกิจและสูตรยอด
- ดู **[API.md](API.md)** — action และ error code

---

# ภาคผนวก A — Secret Sheet (พิมพ์แล้วจด)

```text
LINE_CHANNEL_SECRET        = ________________________________
LINE_CHANNEL_ACCESS_TOKEN  = ________________________________
LIFF_CHANNEL_ID            = ________________________________
LIFF_ID                    = ________________________________
PROJECT_REF                = ________________________________
SUPABASE_URL               = ________________________________
MIRROR_SECRET              = ________________________________
CRON_SECRET                = ________________________________
invite_code                = ________________________________
GitHub repo                = ________________________________
Pages URL                  = ________________________________
Rich Menu ID               = ________________________________
```

---

# ภาคผนวก B — คำสั่งที่ใช้บ่อย

| คำสั่ง | ทำอะไร |
|---|---|
| `npm run check` | ตรวจ syntax/ไฟล์ |
| `npm run serve` | พรีวิว LIFF ที่ `http://localhost:5500` |
| `npm run configure` | เขียน `liff/js/config.js` และ `web/public/js/config.js` จาก `.env` |
| `npm run richmenu -- --dry-run` | สร้าง PNG/JSON โดยไม่แตะ LINE |
| `npm run richmenu` | สร้าง Rich Menu จริง + ตั้ง default |
| `npx supabase@latest db push --remote` | apply migrations ขึ้น cloud (ต้องมี `--remote`) |
| `npx supabase@latest functions deploy --use-api` | deploy Edge Functions (ไม่ต้องใช้ Docker) |
| `npx supabase@latest secrets list` | ดู secrets |
| `npx supabase@latest functions list` | ดู functions |

---

# ภาคผนวก C — URL Map

| บริการ | URL |
|---|---|
| LINE OA Manager | https://manager.line.biz |
| LINE Developers | https://developers.line.biz/console/ |
| Supabase Dashboard | https://supabase.com/dashboard |
| GitHub | https://github.com |
| Google Sheets | https://sheets.new |
| Flex Simulator | https://developers.line.biz/flex-simulator/ |
| LIFF (ของเรา) | `https://liff.line.me/<LIFF_ID>/` |
| Webhook | `https://<PROJECT_REF>.supabase.co/functions/v1/line-webhook` |
| API | `https://<PROJECT_REF>.supabase.co/functions/v1/api` |
| Sheets export | `https://<PROJECT_REF>.supabase.co/functions/v1/sheets-export` |
| Reminders | `https://<PROJECT_REF>.supabase.co/functions/v1/reminders` |

---

# ภาคผนวก D — Error ด่วน

| Error / อาการ | ความหมาย | ไปที่ |
|---|---|---|
| `UNAUTHORIZED` | ไม่มี token | Phase 6 / LIFF login |
| `INVALID_TOKEN` | token ไม่ผ่าน | `LIFF_CHANNEL_ID` + scope `openid` |
| `NOT_REGISTERED` | ยังไม่ผูกบัญชี | Phase 7 onboarding |
| `NAME_TAKEN` | ชื่อซ้ำ | เปลี่ยนชื่อ |
| `INVITE_CODE_INVALID` | รหัสเชิญผิด | ดู `families.invite_code` |
| `FORBIDDEN` | ไม่ใช่คู่กรณี | ตรวจสิทธิ์ |
| `SELF_CONFIRM` | ผู้แจ้งกดยืนยันเอง | ให้อีกฝ่ายกด |
| `PENDING_EXISTS` | มีคำขอชำระค้าง | เคลียร์คำขอเดิม |
| `DEBT_LOCKED` | หนี้ถูกพัก/ปิด | ดูสถานะ |
| `ALREADY_HANDLED` | คำขอถูกจัดการแล้ว | รีเฟรช |
| 401 จาก `reminders` | secret ผิด | `CRON_SECRET` |
| 401 จาก `sheets-export` | secret ผิด | `MIRROR_SECRET` |
| จอขาว LIFF | config/endpoint ผิด | Phase 6 |
| เมนูไม่ขึ้น | ยังไม่ default/แคช | Phase 8 |

---

**จบคู่มือ** — ถ้าติดขั้นตอนไหน ให้จดชื่อ Phase + ข้อความ error แล้วดูตารางด้านบน
หรือเปิด [RUNBOOK.md](RUNBOOK.md) ประกอบครับ
