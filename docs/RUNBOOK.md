# RUNBOOK — ดูแลระบบและแก้ปัญหา

คู่มือสำหรับผู้ดูแลระบบหลัง go-live
ทุกคำสั่งรันจากโฟลเดอร์ `line-family-finance` เว้นแต่ระบุไว้เป็นอย่างอื่น

> **หลักจำง่าย:** ปัญหาแชท → ดู `line-webhook` · ปัญหาแอป → ดู `api`
> ปัญหายอด → ดู `debt_entries` · ปัญหา Sheets → ดู `sheets-export` + Apps Script

---

## 1. ตำแหน่งตรวจสอบหลัก

| ระบบ | ไปที่ |
|---|---|
| Edge Function logs | Supabase Dashboard → **Edge Functions** → เลือก function → **Logs** |
| Database | Supabase Dashboard → **Table Editor** / **SQL Editor** |
| Webhook สถานะ | LINE Developers → Messaging API channel → Messaging API settings |
| LIFF | LINE Developers → LINE Login channel → LIFF |
| Rich Menu | LINE Official Account Manager → Rich menus |
| GitHub Pages | GitHub repo → **Actions** |
| Sheets sync | Google Sheet → Extensions → Apps Script → **Executions** |
| Cron | Supabase Dashboard → Integrations → Cron |

### Health checks

```powershell
# API ต้องตอบ 401 (แปลว่า function ทำงานและตรวจ auth)
curl.exe -i "https://<PROJECT_REF>.supabase.co/functions/v1/api" -X POST

# Webhook ต้องตอบ "line-webhook ok"
curl.exe "https://<PROJECT_REF>.supabase.co/functions/v1/line-webhook"

# Reminders ต้องตอบ 401 ถ้าไม่ส่ง secret
curl.exe -i "https://<PROJECT_REF>.supabase.co/functions/v1/reminders?job=all"

# Sheets export ต้องตอบ 401 ถ้าไม่ส่ง secret
curl.exe -i "https://<PROJECT_REF>.supabase.co/functions/v1/sheets-export"
```

---

## 2. ปัญหาที่พบบ่อย

### 2.1 Webhook ไม่ตอบ

**อาการ:** พิมพ์ใน LINE แล้วเงียบ ไม่มีการ์ดใด ๆ

**ตรวจตามลำดับ:**

1. LINE Developers → Messaging API → **Webhook URL** ถูกต้องและกด **Verify** ผ่าน
2. **Use webhook** เปิดอยู่
3. **Auto-reply messages** ปิดอยู่ (ไม่เช่นนั้นจะตอบซ้ำ/ทับ)
4. เปิด log ของ `line-webhook` ดู error ล่าสุด
5. ตรวจ secrets:
   ```powershell
   npx supabase@latest secrets list
   ```
   ต้องมี `LINE_CHANNEL_SECRET`, `LINE_CHANNEL_ACCESS_TOKEN`, `LIFF_CHANNEL_ID`, `LIFF_ID`
6. ถ้าเพิ่งเปลี่ยน channel secret ต้อง deploy/ตั้ง secret ใหม่ให้ตรงกัน
7. ถ้า LINE ขึ้น “webhook timeout” ให้ตรวจว่า function ทำงานเร็ว < 3 วินาที
   (การ push หลายคนอาจช้า — ดู log ว่าค้างที่ขั้นตอนใด)

**ทดสอบ signature เอง:**

```powershell
# ใช้ LINE Console → Verify เท่านั้นง่ายสุด
# หรือดู log ว่าขึ้น "invalid signature"
```

### 2.2 LIFF เปิดแล้วจอขาว / วน login

**ตรวจ:**

1. `liff/js/config.js` มี `LIFF_ID` และ `API_URL` ถูกต้อง (รัน `npm run configure` ใหม่)
2. LINE Login channel → LIFF → **Endpoint URL** ตรงกับ GitHub Pages
   และลงท้ายด้วย `/`
3. เปิดผ่าน `https://liff.line.me/<LIFF_ID>/` ไม่ใช่ไฟล์ local
4. LIFF scopes มี `profile` และ **`openid`**
5. GitHub Pages deploy สำเร็จ (Actions เป็นสีเขียว)
6. ถ้าเปิดใน browser ปกติ ต้อง login LINE — บนมือถือควรเปิดในแอป LINE

### 2.3 `INVALID_TOKEN`

| สาเหตุ | แก้ |
|---|---|
| `LIFF_CHANNEL_ID` ไม่ใช่ของ LINE Login channel | ใส่ Channel ID ของ LINE Login (ไม่ใช่ Messaging API) |
| ไม่ได้ขอ scope `openid` | แก้ใน LINE Login → LIFF → Scopes |
| Token หมดอายุ | เปิด LIFF ใหม่ (SDK ขอ token ใหม่) |
| เปิด LIFF ด้วย LIFF ID ของ channel อื่น | ตรวจ `LIFF_ID` กับ `LIFF_CHANNEL_ID` ให้ belong กัน |

### 2.4 ขึ้น `NOT_REGISTERED` ตลอด

- ผู้ใช้ยังไม่กรอก onboarding → เปิด `onboarding.html` ผ่านลิงก์ LIFF
- รหัสเชิญผิด → ตรวจ `families.invite_code` ใน SQL Editor
- ครอบครัวเต็ม 12 คน → `FAMILY_FULL`
- ชื่อซ้ำ → `NAME_TAKEN` (unique ต่อครอบครัว)

### 2.5 ไม่ได้รับการแจ้งเตือน

1. ผู้รับเพิ่ม OA เป็นเพื่อนหรือยัง
2. ผู้รับบล็อก OA หรือไม่
3. LINE push quota หมดหรือไม่ (ดูข้อ 6)
4. ตรวจ log `api` ว่ามี `[line] push failed` หรือไม่
5. ตรวจตาราง `notifications` ว่ามีแถวเกิดจริง
6. ถ้าเป็นคำขอที่ต้องกดยืนยัน ให้ดูว่า push ไปหาอีกฝ่ายจริง
   (ระบบไม่ส่งหาผู้กระทำเอง)

### 2.6 LINE push failed / quota

| HTTP | ความหมาย | วิธีแก้ |
|---|---|---|
| 401 | Access token ผิด/หมดอายุ | ออก token ใหม่ + ตั้ง secret + deploy |
| 403 | OA ถูกระงับ/ไม่มีสิทธิ์ | ตรวจสถานะ OA |
| 429 | เกิน rate/quota | รอรอบถัดไป ลดการส่งซ้ำ |
| 400 | ผู้รับไม่ถูกต้อง/บล็อก | ตรวจ `line_user_id` |

> ข้อความตอบกลับ (reply) ไม่นับ quota แบบ push
> แต่ระบบใช้ push สำหรับแจ้งเตือนเหตุการณ์ จึงควรประหยัด

### 2.7 ยอดไม่ตรง

**อันดับแรก: ดูว่าเป็น “ยอดที่รออนุมัติ” หรือไม่**

```sql
-- ดู ledger ของหนี้รายการหนึ่ง
select kind, status, amount, requested_by, responded_by, created_at
from public.debt_entries
where debt_id = '<DEBT_ID>'
order by created_at;
```

- `settlement` สถานะ `pending` **ไม่ลดยอด** — ถูกต้องแล้ว
- `settlement` สถานะ `rejected`/`cancelled` ไม่มีผล
- ถ้ายอดใน view ไม่ตรงกับ ledger ให้รัน:
  ```sql
  select id, total_charges, total_paid, balance
  from public.debt_balances where id = '<DEBT_ID>';
  ```
  แล้วเทียบกับผลรวม entries ด้วยตัวเอง

**สูตร:** `balance = Σ confirmed charge − Σ confirmed settlement`

### 2.8 กดยืนยันการชำระไม่ได้

| error | สาเหตุ |
|---|---|
| `SELF_CONFIRM` | คนแจ้งกดยืนยันเอง — ต้องให้อีกฝ่ายกด |
| `FORBIDDEN` | ไม่ใช่คู่กรณี |
| `DEBT_LOCKED` | หนี้ถูกโต้แย้ง/รอลบ/ปิดแล้ว |
| `ALREADY_HANDLED` | มีคนกดไปแล้ว |
| `ENTRY_NOT_FOUND` | ลิงก์เก่า/ถูกลบ |

### 2.9 คำขอลบ/โต้แย้งค้าง

- ต้องให้ **อีกฝ่าย** อนุมัติ (ผู้ขออนุมัติเองไม่ได้)
- ถ้าอีกฝ่ายไม่ตอบ ให้ติดต่อกันนอกระบบ แล้วเข้ามากดใน LIFF
- ถ้าจำเป็นต้องแก้ที่ฐานข้อมูล ให้บันทึกเหตุผลและใช้ SQL อย่างระมัดระวัง:

```sql
-- ตัวอย่าง: ดูคำขอที่ค้างทั้งหมด
select r.*, d.status as debt_status, d.title
from public.debt_requests r
join public.debts d on d.id = r.debt_id
where r.status = 'pending'
order by r.created_at;
```

> ไม่แนะนำให้ `update` สถานะตรง ๆ นอกจากกรณีฉุกเฉิน
> เพราะจะข้ามการแจ้งเตือนและ audit

### 2.10 Google Sheets sync ไม่ทำงาน

1. Apps Script → **Project Settings → Script Properties**
   มี `SUPABASE_URL` และ `MIRROR_SECRET`
2. `MIRROR_SECRET` ตรงกับ Supabase secret ทุกตัวอักษร
3. เรียก endpoint ตรงด้วยมือ:
   ```powershell
   curl.exe "https://<PROJECT_REF>.supabase.co/functions/v1/sheets-export" `
     -H "x-mirror-secret: <MIRROR_SECRET>"
   ```
   ต้องได้ JSON `ok: true`
4. Apps Script → **Executions** ดู error ล่าสุด
5. ครั้งแรกต้องอนุญาต scopes (Sheets + external request)
6. Trigger ยังอยู่ไหม → เมนู “ติดตั้งตัวซิงก์ทุก 6 ชั่วโมง”

### 2.11 Cron/reminders ไม่ส่ง

1. ตรวจว่าได้ตั้ง job ใน Supabase Cron และใส่ header `x-cron-secret`
2. เรียกด้วยมือ:
   ```powershell
   curl.exe -X POST "https://<PROJECT_REF>.supabase.co/functions/v1/reminders?job=all" `
     -H "x-cron-secret: <CRON_SECRET>"
   ```
3. ตรวจเงื่อนไข:
   - `due` ส่งเฉพาะหนี้ `active`, balance > 0, มี `due_date` ภายใน 3 วัน
   - ถ้า `last_reminded_on` เป็นวันนี้แล้ว จะข้าม
   - `daily` ส่งเฉพาะคนที่ยังไม่มีรายการ `tx_date = วันนี้`
4. ตรวจว่า Cron ตั้งเวลาเป็น **UTC** (01:00 UTC = 08:00 ไทย)

### 2.12 Rich Menu ไม่ขึ้น

1. ตั้งเป็น **default** แล้วหรือยัง (LINE OA Manager → Rich menus)
2. ปิด-เปิดแอป LINE ใหม่ (แคชเมนู)
3. รูปต้องเป็น PNG/JPEG ขนาด 2500×1686 และ ≤ 1 MB
4. ถ้า deploy ผ่านสคริปต์แล้ว error ให้ดู response จาก LINE
5. ถ้าต้องการปิดเมนูชั่วคราว: LINE OA Manager → ลบ default หรือเปลี่ยนเป็นเมนูอื่น

### 2.13 GitHub Pages 404

1. Settings → Pages → Source = **GitHub Actions**
2. Actions ล่าสุดสำเร็จ และ artifact มาจากโฟลเดอร์ `liff`
3. มีไฟล์ `liff/.nojekyll`
4. URL ต้องเป็น `https://<user>.github.io/<repo>/`
5. ถ้า repo private ต้องมีแพ็กเกจที่รองรับ Pages

### 2.14 ชื่อซ้ำ / เพิ่มสมาชิกไม่ได้

- ชื่อต้องไม่ซ้ำในครอบครัว (unique constraint)
- สูงสุด 12 คน (`FAMILY_FULL`)
- ถ้าสมาชิกเก่าออกแล้วและต้องการใช้ชื่อเดิม ให้เปลี่ยนชื่อเก่าก่อน:
  ```sql
  update public.members
     set display_name = display_name || ' (เก่า)'
   where id = '<MEMBER_ID>';
  ```
  (ระวัง: ชื่อใหม่ต้องไม่ซ้ำ)

---

## 3. งานประจำ

| รอบ | งาน |
|---|---|
| ทุกวัน | ดู LIFF/แชทมี error ผิดปกติ, ตรวจว่า reminder ส่ง |
| ทุกสัปดาห์ | เปิด admin.html ดูข้อโต้แย้ง/คำขอค้าง, ตรวจ Sheets sync ล่าสุด |
| ทุกเดือน | ส่งออก CSV/JSON เก็บสำรอง, ตรวจ LINE quota, ตรวจ Supabase usage |
| ทุกไตรมาส | หมุน `MIRROR_SECRET`/`CRON_SECRET`, ทดสอบ restore, อัปเดต dependencies |

---

## 4. การหมุน secret (Rotation)

### 4.1 LINE Channel Access Token

1. LINE Developers → Messaging API → ออก token ใหม่ (Issue)
2. อัปเดต `supabase/.env` และ root `.env`
3. อัปเดต Supabase secret:
   ```powershell
   npx supabase@latest secrets set LINE_CHANNEL_ACCESS_TOKEN=<NEW_TOKEN>
   ```
4. Deploy ใหม่ (หรือรอ function reload):
   ```powershell
   npx supabase@latest functions deploy
   ```
5. ทดสอบส่งข้อความ
6. Revoke token เก่าใน LINE Console

### 4.2 LINE Channel Secret

1. LINE Developers → Basic settings → ออก secret ใหม่ (ถ้ามี)
2. อัปเดต `LINE_CHANNEL_SECRET` ใน Supabase Secrets
3. กด Verify webhook ใหม่
4. ทดสอบพิมพ์ในแชท

### 4.3 MIRROR_SECRET

1. สุ่มค่าใหม่:
   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. `npx supabase@latest secrets set MIRROR_SECRET=<NEW>`
3. อัปเดต Apps Script → Script Properties → `MIRROR_SECRET`
4. รัน `syncMirror` ทดสอบ

### 4.4 CRON_SECRET

1. สุ่มค่าใหม่
2. `npx supabase@latest secrets set CRON_SECRET=<NEW>`
3. แก้ header ใน Supabase Cron ทุก job
4. ทดสอบเรียกด้วยมือ

### 4.5 หลังหมุน secret ทุกครั้ง

- [ ] อัปเดต `.env` ในเครื่อง (ถ้าใช้สคริปต์)
- [ ] Deploy function ที่เกี่ยวข้อง
- [ ] ทดสอบ health checks (ข้อ 1)
- [ ] อย่า commit `.env`

---

## 5. Backup และ Restore

### 5.1 แหล่งสำรอง

| วิธี | ครอบคลุม | ความถี่ |
|---|---|---|
| Supabase automatic backups | ทั้งฐานข้อมูล | ตามแพ็กเกจ (free อาจไม่มี/สั้น) |
| Admin → CSV/JSON | หนี้, ledger, รายรับ–รายจ่าย, สมาชิก | ทำเองรายเดือน |
| Google Sheets mirror | ข้อมูลเกือบทั้งหมด (อ่านอย่างเดียว) | ทุก 6 ชั่วโมง |
| `pg_dump` | ทั้งฐานข้อมูล | ก่อน migration สำคัญ |

### 5.2 สำรองด้วย pg_dump (ถ้าต้องการ)

หา connection string ที่ Supabase → Project Settings → Database
แล้วรัน (ต้องมี `pg_dump` ในเครื่อง):

```powershell
pg_dump "<CONNECTION_STRING>" --no-owner --no-privileges -f backup-2026-11-26.sql
```

> เก็บไฟล์ backup นอกเครื่อง และเข้ารหัสถ้ามีข้อมูลอ่อนไหว

### 5.3 Restore

1. สร้าง Supabase project ใหม่
2. `npx supabase@latest link --project-ref <NEW_REF>`
3. `npx supabase@latest db push --remote` (สร้าง schema)
4. นำเข้าข้อมูล:
   - จาก `pg_dump`: `psql "<NEW_CONNECTION>" -f backup.sql`
   - หรือจาก JSON ที่ admin export (ต้องเขียน import script เอง — ยังไม่มีใน v1)
5. ตั้ง secrets ใหม่ทั้งหมด
6. `npx supabase@latest functions deploy --use-api`
7. อัปเดต `SUPABASE_URL` ใน `.env` แล้ว `npm run configure`
8. Push GitHub → Pages deploy
9. อัปเดต Webhook URL และ LIFF endpoint
10. อัปเดต `SUPABASE_URL` ใน Apps Script
11. ทดสอบ acceptance checklist ใน [SETUP.md](SETUP.md#11-ทดสอบทั้งระบบ-acceptance-checklist)

> Google Sheets **ไม่ใช่แหล่ง restore** — เป็น mirror ทางเดียว

---

## 6. Quotas และข้อจำกัด

### LINE

| รายการ | หมายเหตุ |
|---|---|
| Push messages | ขึ้นกับแพ็กเกจ OA (free มีโควตารายเดือน) |
| Reply messages | ไม่จำกัดเท่า push แต่ต้องตอบภายในเวลาที่ LINE กำหนด |
| Rich Menu | จำกัดจำนวนเมนูตามแพ็กเกจ |
| ขนาดรูป Rich Menu | ≤ 1 MB, 2500×1686 |

ระบบส่ง push เฉพาะเหตุการณ์สำคัญ (สร้างหนี้, แจ้งชำระ, คำขอ, เตือนกำหนด)
ไม่ส่ง broadcast — จึงควรพอสำหรับครอบครัว 4 คน

### Supabase (free tier)

| รายการ | หมายเหตุ |
|---|---|
| Edge Function invocations | จำกัดต่อเดือน |
| Database size | 500 MB (free) |
| Egress | จำกัด |
| Project pause | free project อาจ pause เมื่อไม่มีกิจกรรม — ควรมี cron เรียกเป็นระยะ |

> ถ้า project ถูก pause ให้เข้า Dashboard กด Restore ก่อนใช้งาน

### Google Apps Script

- Trigger ทุก 6 ชั่วโมง = 4 ครั้ง/วัน
- ใช้ `UrlFetchApp` ต้องอนุญาต external request
- Execution time จำกัด — ข้อมูลใหญ่เกินอาจ timeout (ปัจจุบัน limit 20k แถว)

---

## 7. Emergency stop

ถ้าพบปัญหาหรือข้อมูลรั่วไหล:

1. **หยุดบอท:** LINE Developers → Messaging API → ปิด **Use webhook**
2. **หยุด LIFF:** เปลี่ยน Endpoint URL เป็นหน้า maintenance
   หรือเอา LIFF app ออกชั่วคราว
3. **หยุด Rich Menu:** ลบ default menu ใน OA Manager
4. **หยุด Cron:** ปิด job ใน Supabase Cron
5. **หยุด Sheets:** ลบ trigger ใน Apps Script
6. **ตัดสิทธิ์สมาชิก:** admin.html → ระงับบัญชี
7. **หมุน secret:** ทำตามข้อ 4 (เริ่มจาก access token และ channel secret)
8. **ตรวจ log:** หา action ผิดปกติใน `audit_log` และ `notifications`

```sql
-- ดู audit log ล่าสุด
select created_at, action, actor_id, target_type, target_id
from public.audit_log
order by created_at desc
limit 100;
```

---

## 8. SQL ช่วยวินิจฉัย

> รันใน Supabase SQL Editor — ระวังอย่าแก้ข้อมูลโดยไม่จำเป็น

### สมาชิกและสิทธิ์

```sql
select id, display_name, role, status, created_at, last_seen_at
from public.members
order by created_at;
```

### หนี้ทั้งหมดพร้อมยอด

```sql
select b.id, c.display_name as creditor, d.display_name as debtor,
       b.status, b.total_charges, b.total_paid, b.balance, b.pending_amount
from public.debt_balances b
join public.members c on c.id = b.creditor_id
join public.members d on d.id = b.debtor_id
order by b.updated_at desc;
```

### คำขอชำระที่ค้าง

```sql
select e.id, e.debt_id, e.amount, e.requested_by, e.created_at
from public.debt_entries e
where e.kind = 'settlement' and e.status = 'pending'
order by e.created_at;
```

### คำขอลบ/โต้แย้งที่ค้าง

```sql
select r.id, r.debt_id, r.kind, r.status, r.requested_by, r.reason, r.created_at
from public.debt_requests r
where r.status = 'pending'
order by r.created_at;
```

### ตรวจ ledger ว่ามี charge ต้นทางครบ

```sql
select d.id, count(e.id) filter (where e.kind = 'charge') as charges
from public.debts d
left join public.debt_entries e on e.debt_id = d.id
group by d.id
having count(e.id) filter (where e.kind = 'charge') = 0;
```

> ถ้าเจอหนี้ที่ไม่มี charge เลย แปลว่าข้อมูลผิดปกติ — ควรตรวจ audit log

### Webhook ที่เข้ามาล่าสุด

```sql
select event_id, event_type, created_at
from public.webhook_events
order by created_at desc
limit 20;
```

### ข้อความแจ้งเตือนล่าสุด

```sql
select n.created_at, m.display_name, n.kind, n.read_at
from public.notifications n
join public.members m on m.id = n.member_id
order by n.created_at desc
limit 50;
```

---

## 9. กรณี admin ล็อกตัวเองออก / ต้องการเปลี่ยน admin

ยังไม่มี UI เปลี่ยนบทบาท (v1) ใช้ SQL:

```sql
-- ตั้งสมาชิกคนหนึ่งเป็น admin
update public.members
   set role = 'admin'
 where id = '<MEMBER_ID>';

-- ถ้าต้องการให้เหลือ admin คนเดียว
update public.members
   set role = 'member'
 where id = '<OLD_ADMIN_ID>';
```

> ระบบรองรับ admin หลายคน แต่ `admin.disputes` จะแสดงข้อโต้แย้งทั้งหมด
> ควรมี admin 1–2 คน

---

## 10. การลบสมาชิกออกจากครอบครัว

v1 **ไม่มี** hard delete เพราะ foreign keys อ้างถึงประวัติการเงิน
ทางที่ปลอดภัยคือ **ระงับบัญชี**:

1. admin.html → ระงับ
2. สมาชิกคนนั้นใช้ LIFF/แชทไม่ได้ (`SUSPENDED`)
3. ประวัติยังอยู่ครบ

ถ้าจำเป็นต้องลบจริง (ไม่แนะนำ):

```sql
-- ตรวจก่อนว่ามีข้อมูลอ้างอิงหรือไม่
select
  (select count(*) from public.transactions where member_id = '<ID>') as tx,
  (select count(*) from public.debts where creditor_id = '<ID>' or debtor_id = '<ID>') as debts,
  (select count(*) from public.debt_entries where requested_by = '<ID>') as entries;
```

ถ้าทุกค่าเป็น 0 จึงลบได้ แต่ควรสำรองก่อน

---

## 11. Checklist เมื่อมีคนรายงานปัญหา

เก็บข้อมูลเหล่านี้เพื่อตรวจเร็ว:

- LINE display name / ชื่อในระบบ
- เวลาโดยประมาณ (ไทย) และหน้าที่เกิดเหตุ
- action ที่ทำ (เช่น กดยืนยัน, สร้างหนี้)
- ข้อความ error ที่เห็น
- ภาพหน้าจอ (ถ้ามี)
- `debt_id` หรือ `entry_id` ถ้าเกี่ยวกับหนี้
- Log จาก Supabase Edge Functions (ช่วงเวลาเดียวกัน)

---

## 12. เมื่อต้องอัปเดตระบบ

```powershell
# 1) ดึงโค้ดล่าสุด
git pull

# 2) ติดตั้ง/อัปเดต dependencies
npm install

# 3) ตรวจ syntax/asset
npm run check

# 4) apply migration ใหม่ (ถ้ามี) — ต้องมี --remote ไม่งั้นจะไป local stack
npx supabase@latest db push --remote

# 5) deploy functions (--use-api = ไม่ต้องมี Docker)
npx supabase@latest functions deploy --use-api

# 6) อัปเดต LIFF config (ถ้า LIFF_ID/API_URL เปลี่ยน)
npm run configure

# 7) commit + push (GitHub Pages จะ deploy เอง)
git add .
git commit -m "update"
git push
```

> ก่อน `db push` ควรสำรองฐานข้อมูลและทดสอบบน project สำรองถ้าเป็นไปได้

---

## 13. ตัวเลขที่ควรจำ

| ค่า | ความหมาย |
|---|---|
| 5 นาที | ช่วงที่ผู้สร้างลบหนี้ได้ทันที |
| 10 นาที | อายุ pending action ในแชท |
| 3 วัน | หน้าต่างแจ้งเตือนหนี้ใกล้ครบกำหนด |
| 6 ชั่วโมง | รอบซิงก์ Google Sheets |
| 08:00 / 20:00 | เวลาไทยของ reminder (01:00 / 13:00 UTC) |
| 12 คน | จำนวนสมาชิกสูงสุดต่อครอบครัว |
| 1,000,000 บาท | ยอดสูงสุดต่อ 1 รายการ |
