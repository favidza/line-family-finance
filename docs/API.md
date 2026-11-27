# API Reference

Base URL:

```
https://<PROJECT_REF>.supabase.co/functions/v1/api
```

ทุกคำขอเป็น `POST` และต้องแนบ LINE ID token จาก LIFF:

```http
POST /functions/v1/api
Authorization: Bearer <LIFF ID token>
Content-Type: application/json

{ "action": "bootstrap", "payload": {} }
```

- ID token ได้จาก `liff.getIDToken()` (ต้องมี scope `openid`)
- Edge Function ตรวจ token กับ `https://api.line.me/oauth2/v2.1/verify`
  โดยใช้ `LIFF_CHANNEL_ID`
- token ถูก cache 5 นาทีใน memory ของ function instance

---

## Response envelope

สำเร็จ:

```json
{ "ok": true, "data": { ... } }
```

ผิดพลาด:

```json
{ "ok": false, "code": "INVALID_AMOUNT", "message": "จำนวนเงินไม่ถูกต้อง" }
```

| HTTP | ความหมาย |
|---|---|
| 200 | สำเร็จ หรือ `NOT_REGISTERED` ตอน bootstrap |
| 400 | payload/สถานะไม่ถูกต้อง |
| 401 | ไม่มี token / token ผิด / หมดอายุ |
| 403 | ไม่มีสิทธิ์ หรือบัญชีถูกระงับ |
| 404 | ไม่พบข้อมูล |
| 405 | ใช้ method อื่น |
| 500 | ข้อผิดพลาดภายใน |

---

## Bootstrap / onboarding

### `auth.register`
ใช้ได้ก่อนเป็นสมาชิก (เป็น action เดียวที่ทำได้)

```json
{
  "code": "FAMILY68",
  "name": "นัท"
}
```

ตอบ:

```json
{
  "registered": true,
  "member": { "id": "...", "display_name": "นัท", "role": "admin", "...": "..." },
  "family": { "id": "...", "name": "ครอบครัวของเรา" }
}
```

- ถ้า LINE user นี้มีอยู่แล้ว จะคืน `existing: true` พร้อมข้อมูลเดิม
- คนแรกของครอบครัวได้ `role = admin`
- ชื่อซ้ำในครอบครัว → `NAME_TAKEN`
- รหัสผิด → `INVALID_INVITE_CODE`

### `bootstrap`
เรียกทุกครั้งที่เปิด LIFF

```json
{
  "member": { "...": "..." },
  "family": { "id": "...", "name": "...", "invite_code": "..." },
  "members": [ { "id": "...", "display_name": "...", "picture_url": "...", "role": "member", "status": "active" } ],
  "categories": [ { "id": "...", "name": "อาหาร", "type": "expense", "icon": "🍚", "sort_order": 10 } ],
  "summary": { "...": "ดู summary.get" },
  "unread": 3,
  "notifications": [ { "id": "...", "kind": "settle_request", "payload": {}, "read_at": null, "created_at": "..." } ],
  "today": "2026-11-26"
}
```

`invite_code` จะส่งเฉพาะเมื่อผู้ใช้เป็น admin

ถ้ายังไม่ผูกบัญชี จะได้ HTTP 200:

```json
{
  "ok": false,
  "code": "NOT_REGISTERED",
  "message": "ยังไม่ได้ผูกบัญชี",
  "profile": { "name": "LINE Display Name", "picture": "https://..." }
}
```

---

## รายรับ–รายจ่าย (private ต่อสมาชิก)

### `tx.create`

```json
{
  "type": "expense",
  "amount": 50,
  "categoryId": "uuid หรือ null",
  "account": "เงินสด",
  "note": "กาแฟ",
  "date": "2026-11-26",
  "clientRequestId": "uuid"
}
```

- `type`: `income` | `expense`
- `amount`: > 0 และ ≤ 1,000,000
- `clientRequestId` ไม่บังคับ แต่ควรส่งเพื่อกันการกดซ้ำ (idempotent)
- ตอบ `{ transaction, duplicate? }`
- `transaction.category_name` ถูกแนบมาให้

### `tx.list`

```json
{
  "limit": 30,
  "offset": 0,
  "type": "all",
  "from": "2026-11-01",
  "to": "2026-11-30",
  "categoryId": "uuid"
}
```

ตอบ `{ transactions: [...], total: 123 }`
เรียงตาม `tx_date desc, created_at desc` และไม่รวมรายการที่ลบแล้ว

### `tx.get`

```json
{ "id": "uuid" }
```

ตอบ `{ transaction }`

### `tx.update`

```json
{
  "id": "uuid",
  "amount": 60,
  "note": "กาแฟ + ขนม",
  "categoryId": "...",
  "account": "...",
  "date": "2026-11-26",
  "type": "expense"
}
```

ส่งเฉพาะฟิลด์ที่ต้องการแก้ได้ ตอบ `{ transaction }`
แก้ได้เฉพาะรายการของตัวเอง

### `tx.delete`

```json
{ "id": "uuid" }
```

soft delete (`deleted_at`) ตอบ `{ deleted: true }`

---

## หนี้สิน

### `debt.create`

```json
{
  "otherMemberId": "uuid",
  "direction": "owed_to_me",
  "amount": 500,
  "title": "ค่าข้าว",
  "note": "มื้อเที่ยง",
  "dueDate": "2026-12-05"
}
```

- `direction`:
  - `owed_to_me` = **เขามาติดเรา** (ผู้สร้างเป็นเจ้าหนี้)
  - `i_owe` = **เราไปติดเขา** (ผู้สร้างเป็นลูกหนี้)
- `title` / `note` / `dueDate` ไม่บังคับ
- รายการมีผลทันที; คู่กรณีได้ Flex + notification
- ตอบ:

```json
{
  "debt": {
    "debt_id": "uuid",
    "balance": 500,
    "creditor_id": "uuid",
    "debtor_id": "uuid",
    "direction_for_actor": "owed_to_me"
  }
}
```

### `debt.list`

```json
{ "tab": "all" }
```

`tab`: `all` | `owed_to_me` | `i_owe` | `pending` | `settled`

แต่ละรายการถูก enrich ด้วย:

```json
{
  "direction": "receivable",
  "counterparty_id": "uuid",
  "counterparty_name": "นัท",
  "counterparty_picture": null,
  "is_party": true,
  "...debt_balances fields": "..."
}
```

`pending` รวมรายการที่มีคำขอชำระค้าง, `pending_delete` หรือ `disputed`
`settled` แสดงเฉพาะที่ปิดยอดแล้ว

> `debt.list` คืนเฉพาะหนี้ที่ผู้เรียกเป็นเจ้าหนี้หรือลูกหนี้เท่านั้น
> admin ไม่เห็นหนี้ของคนอื่นในลิสต์ แต่เปิด `debt.detail` ของหนี้ที่ถูกโต้แย้งเพื่อตรวจสอบได้

### `debt.detail`

```json
{ "id": "uuid" }
```

ตอบ:

```json
{
  "debt": { "...debt_balances": "..." },
  "creditor": { "id": "...", "name": "...", "picture_url": "..." },
  "debtor": { "id": "...", "name": "...", "picture_url": "..." },
  "entries": [
    {
      "id": "...",
      "kind": "charge",
      "amount": 500,
      "status": "confirmed",
      "requested_by": "...",
      "requested_by_name": "...",
      "responded_by": null,
      "responded_by_name": null,
      "note": "...",
      "reject_reason": null,
      "created_at": "..."
    }
  ],
  "requests": [
    {
      "id": "...",
      "kind": "delete",
      "status": "pending",
      "requested_by": "...",
      "requested_by_name": "...",
      "reason": "...",
      "response_note": null,
      "created_at": "..."
    }
  ]
}
```

### `debt.addCharge`
เพิ่มยอดให้รายการที่ยัง active (ทั้งสองฝ่ายทำได้)

```json
{ "debtId": "uuid", "amount": 100, "note": "ค่าอาหารเพิ่ม" }
```

ตอบ `{ balance }`; คู่กรณีได้รับแจ้งเตือน (ไม่มีขั้นตอนยืนยัน)

### `debt.requestDelete`

```json
{ "debtId": "uuid", "reason": "บันทึกผิด" }
```

- ถ้าผู้สร้างกดภายใน 5 นาทีจาก `created_at` → ยกเลิกทันที
  ตอบ `{ instant: true, debt_id }`
- หลังจากนั้น → สร้างคำขอ, สถานะ `pending_delete`
  ตอบ `{ instant: false, request_id, debt_id }`
- มีคำขอชำระค้าง → `PENDING_SETTLEMENT`
- มีคำขอลบซ้ำ → `ALREADY_REQUESTED`

### `debt.respondDelete`

```json
{ "requestId": "uuid", "approve": true, "reason": null }
```

- ต้องเป็นคู่กรณี และไม่ใช่ผู้ขอ — ผู้ขออนุมัติคำขอตัวเองไม่ได้ แม้เป็น admin
- อนุมัติ → สถานะ `cancelled`
- ไม่อนุมัติ → กลับไปสถานะก่อนขอลบ (`active` หรือ `settled`)

### `debt.dispute`

```json
{ "debtId": "uuid", "reason": "จำนวนเงินไม่ถูกต้อง" }
```

- ต้องเป็นคู่กรณี, รายการต้อง active
- ยกเลิกคำขอชำระที่ค้างอยู่
- สถานะ → `disputed`; แจ้งคู่กรณีและ admin
- ซ้ำ → `ALREADY_DISPUTED`

### `debt.resolveDispute` (admin)

```json
{ "requestId": "uuid", "decision": "keep" }
```

`decision`: `keep` (กลับเป็น active) | `cancel` (เป็น cancelled)
แจ้งคู่กรณีทั้งสองฝ่าย

---

## การชำระเงิน

### `settle.request`

```json
{
  "debtId": "uuid",
  "amount": 200,
  "note": "โอนพร้อมเพย์",
  "slipPath": null,
  "clientRequestId": "uuid"
}
```

- เป็นได้ทั้งลูกหนี้แจ้งจ่าย หรือเจ้าหนี้แจ้งรับ (ระบบเดียวกัน)
- ยอดต้อง ≤ balance
- หนึ่งรายการมีคำขอ pending ได้ทีละใบ (`PENDING_EXISTS`)
- ยอด **ยังไม่ลด** จนกว่าอีกฝ่ายจะยืนยัน
- ตอบ:

```json
{
  "entry_id": "uuid",
  "balance": 500,
  "balance_after": 300,
  "debt_id": "uuid"
}
```

### `settle.respond`

```json
{ "entryId": "uuid", "approve": true, "reason": null }
```

- ต้องเป็นคู่กรณีของหนี้ และหนี้ต้องยัง `active`
- **ห้ามเป็นคนเดียวกับผู้ขอ** → `SELF_CONFIRM`
- อนุมัติ → entry เป็น `confirmed`, ยอดลด; ถ้าเหลือ 0 → debt `settled`
- ไม่อนุมัติ → entry เป็น `rejected`, `reject_reason` ถูกบันทึก
- ตอบ `{ entry_id, debt_id, approved, amount, requested_by, balance, debt_status }`

### `settle.cancel`

```json
{ "entryId": "uuid" }
```

ยกเลิกคำขอที่ยัง pending — เฉพาะผู้ขอ

---

## สรุป / การแจ้งเตือน

### `summary.get`

ตอบ:

```json
{
  "member_id": "uuid",
  "receivable": 1200,
  "payable": 300,
  "net": 900,
  "month":   { "start": "2026-11-01", "income": 5000, "expense": 2300, "balance": 2700 },
  "prev_month": { "start": "2026-10-01", "income": 0, "expense": 0, "balance": 0 },
  "top_debtors": [ { "debt_id": "...", "name": "...", "amount": 500, "due_date": null } ],
  "top_creditors": [ { "...": "..." } ],
  "expense_by_category": [ { "name": "อาหาร", "amount": 1200 } ],
  "monthly": [ { "month": "2026-11", "income": 5000, "expense": 2300 } ],
  "pending_confirmations": 1,
  "open_debts": 3
}
```

- `receivable` = ยอดที่คนอื่นติดเรา (สถานะ active, disputed หรือ pending_delete และ balance > 0)
- `payable` = ยอดที่เราติดคนอื่น (สถานะเดียวกัน)
- `monthly` = 6 เดือนล่าสุด
- ตัวเลขอาจมาเป็น number หรือ string ตาม driver — ฝั่ง client ใช้ `Number()`

### `notif.list`

ตอบ `{ notifications: [...] }` สูงสุด 50 รายการล่าสุด

### `notif.read`

ทำเครื่องหมายอ่านทั้งหมด `{ read: true }`

---

## Admin

ทุก action ต้องมี `role = admin`

### `admin.members`
ตอบ `{ members }` ทุกคนในครอบครัว

### `admin.suspend`

```json
{ "memberId": "uuid", "status": "suspended" }
```

`status`: `suspended` | `active`
ระงับตัวเองไม่ได้

### `admin.disputes`

ตอบ:

```json
{
  "disputes": [
    {
      "id": "request uuid",
      "debt_id": "...",
      "kind": "dispute",
      "requested_by": "...",
      "requested_by_name": "นัท",
      "reason": "...",
      "status": "pending",
      "created_at": "...",
      "debt": { "...debt_balances ของครอบครัว": "..." }
    }
  ]
}
```

### `admin.export`

ตอบข้อมูลสำหรับ CSV/JSON:

```json
{
  "debts": [ "...debt_balances..." ],
  "entries": [ "...debt_entries ของหนี้ในครอบครัว..." ],
  "transactions": [ "...transactions ที่ไม่ถูกลบ..." ],
  "members": [ { "id": "...", "display_name": "..." } ]
}
```

---

## Error codes ที่พบบ่อย

| code | ความหมาย |
|---|---|
| `NOT_REGISTERED` | ยังไม่ผูกบัญชี (พาไป onboarding) |
| `INVALID_TOKEN` | ID token ผิด/หมดอายุ หรือ LIFF_CHANNEL_ID ไม่ตรง |
| `SUSPENDED` | บัญชีถูกระงับ |
| `MEMBER_NOT_FOUND` | ไม่พบสมาชิก/ถูกระงับ |
| `FORBIDDEN` | ไม่ใช่คู่กรณี/ไม่ใช่ admin |
| `DEBT_NOT_FOUND` | ไม่พบรายการหนี้ |
| `DEBT_LOCKED` | รายการถูกพัก/ปิด/รออนุมัติลบ |
| `DEBT_SETTLED` | ปิดยอดแล้ว |
| `INVALID_AMOUNT` / `AMOUNT_TOO_LARGE` | จำนวนเงินผิด |
| `AMOUNT_EXCEEDS_BALANCE` | เกินยอดคงเหลือ |
| `PENDING_EXISTS` | มีคำขอชำระรออยู่แล้ว |
| `PENDING_SETTLEMENT` | มีคำขอชำระค้าง ต้องเคลียร์ก่อนลบ |
| `SELF_CONFIRM` / `SELF_RESPONSE` | ต้องให้อีกฝ่ายตอบ |
| `ALREADY_HANDLED` | คำขอถูกดำเนินการแล้ว |
| `ALREADY_REQUESTED` / `ALREADY_DISPUTED` | มีคำขอค้างอยู่ |
| `INVITE_CODE_REQUIRED` / `INVALID_INVITE_CODE` | รหัสเชิญ |
| `NAME_TAKEN` | ชื่อซ้ำในครอบครัว |
| `FAMILY_FULL` | ครบ 12 คน |
| `UNKNOWN_ACTION` | action ไม่ถูกต้อง |

---

## LINE Webhook

URL: `https://<ref>.supabase.co/functions/v1/line-webhook`

- ตรวจ `x-line-signature` (HMAC-SHA256 ของ raw body ด้วย channel secret)
- เก็บ `webhookEventId` ใน `webhook_events` เพื่อกัน LINE retry ซ้ำ
- รองรับ event: `follow`, `join`, `message.text`, `postback`
- ตอบ HTTP 200 เสมอหลังประมวลผล (LINE ไม่ retry ถ้า 200)

### คำสั่งแชท

| ข้อความ | ผล |
|---|---|
| `50 กาแฟ` | รายจ่าย 50 บาท (แสดงการ์ดยืนยัน) |
| `-50 กาแฟ` | รายจ่าย 50 บาท |
| `+5000 เงินเดือน` | รายรับ 5,000 บาท |
| `จ่าย 120 ค่ารถ` / `ซื้อ 80 ขนม` | รายจ่าย |
| `รับ 5000 เงินเดือน` / `ขาย 300` | รายรับ |
| `ให้ยืม 500 นัท` | สร้างหนี้: **นัทติดเรา** 500 |
| `ยืม 1000 นัท` | สร้างหนี้: **เราติดนัท** 1,000 |
| `นัทคืน 500` | แจ้งว่านัทคืนเงินเรา (ต้องรอเรายืนยัน) |
| `คืนนัท 500` | แจ้งว่าเราคืนเงินนัท (ต้องรอนัท ยืนยัน) |
| `สรุป` / `summary` / `ยอด` | Flex สรุปยอด |
| `หนี้` / `ใครติด` | Flex รายการหนี้ที่ยังเปิด |
| `รายการ` / `tx` | ข้อความรายการล่าสุด 8 รายการ |
| `ช่วย` / `help` / `?` | Flex วิธีใช้ |
| คำที่บันทึกไว้ เช่น `กาแฟ` | ใช้ยอด/หมวดที่จำไว้ |

การบันทึกทุกครั้งจะสร้าง `pending_actions` อายุ 10 นาที
และส่งการ์ดยืนยันก่อนเขียนจริง

### Postback actions

| data | ความหมาย |
|---|---|
| `act=summary` | สรุปยอด (ใช้กับ Rich Menu) |
| `act=help` | วิธีใช้ |
| `act=pend_ok&id=<pending_id>` | ยืนยันรายการที่รอ |
| `act=pend_save&id=<pending_id>` | ยืนยัน + จำคำนี้เป็น rule |
| `act=pend_no&id=<pending_id>` | ยกเลิก |
| `act=settle_approve&id=<entry_id>` | ยืนยันได้รับเงิน |
| `act=settle_reject&id=<entry_id>` | แจ้งว่าไม่ได้รับ |
| `act=delete_approve&id=<request_id>` | อนุมัติลบ |
| `act=delete_reject&id=<request_id>` | ไม่อนุมัติลบ |
| `act=debt_dispute&id=<debt_id>` | โต้แย้งจากปุ่มแจ้งเตือน |
| `act=view&id=<debt_id>` | ตอบลิงก์เปิดรายละเอียด |

> ปุ่มยืนยันการชำระต้องกดโดยอีกฝ่ายเสมอ — ระบบจะตอบ error ถ้าคนเดิมกดเอง

---

## Endpoint อื่น

### `reminders`
```
POST /functions/v1/reminders?job=all|due|daily
x-cron-secret: <CRON_SECRET>
```
- `due`: หนี้ที่ครบกำหนดภายใน 3 วัน หรือเลยกำหนด (ส่งวันละครั้งต่อรายการ)
- `daily`: เตือนสมาชิกที่ยังไม่บันทึกรายรับ–รายจ่ายวันนี้
- `all`: ทำทั้งสองอย่าง

### `sheets-export`
```
GET /functions/v1/sheets-export
x-mirror-secret: <MIRROR_SECRET>
```
คืน JSON: `families, members, categories, debts, debt_balances, debt_entries,
debt_requests, transactions` พร้อม `generated_at`

ใช้โดย Apps Script เท่านั้น ไม่ควรเรียกจาก client

---

## Database functions (RPC)

Edge Function เรียกผ่าน service_role เท่านั้น (revoke จาก public แล้ว):

| ฟังก์ชัน | ใช้ทำอะไร |
|---|---|
| `fn_create_family(name, code)` | สร้างครอบครัว + หมวดเริ่มต้น (setup ครั้งเดียว) |
| `fn_register(...)` | ลงทะเบียน/คืนข้อมูลสมาชิก |
| `fn_get_member(line_user)` | ค้นสมาชิกจาก LINE user |
| `fn_create_debt(...)` | สร้างหนี้ + charge entry |
| `fn_add_charge(...)` | เพิ่มยอด |
| `fn_request_settlement(...)` | สร้างคำขอชำระ pending |
| `fn_respond_settlement(...)` | อนุมัติ/ปฏิเสธ + เปลี่ยนสถานะหนี้ |
| `fn_cancel_settlement(...)` | ยกเลิกคำขอ |
| `fn_request_delete(...)` | ลบทันที 5 นาที หรือสร้างคำขอ |
| `fn_respond_delete(...)` | อนุมัติ/ปฏิเสธการลบ |
| `fn_dispute_debt(...)` | โต้แย้ง + พักรายการ |
| `fn_resolve_dispute(...)` | admin ตัดสิน |
| `fn_debt_detail(...)` | รายละเอียด + ประวัติ |
| `fn_summary(...)` | สรุปยอดทั้งหมด |

ดู SQL จริงที่ `supabase/migrations/20261126000300_functions.sql`
