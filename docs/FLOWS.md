# กติกาธุรกิจและลำดับเหตุการณ์

เอกสารนี้อธิบาย “กติกาเบื้องหลัง” ของระบบ — ยอดคำนวณจากอะไร
ใครมีสิทธิ์ทำอะไร และแต่ละเหตุการณ์เปลี่ยนสถานะอย่างไร
ใช้คู่กับ [API.md](API.md) (สัญญาเรียกใช้) และ [FLEX.md](FLEX.md) (หน้าตาข้อความ)

---

## 1. หลักการที่ไม่เปลี่ยน (Invariants)

1. **หนี้ 1 รายการ = 1 แถวใน `debts`** มี `creditor_id` (เจ้าหนี้) และ `debtor_id` (ลูกหนี้) ชัดเจน
   ไม่มี “หนี้ลอย” และไม่มีการเก็บยอดค้างแบบแก้ตัวเลขตรง ๆ
2. **ยอดคงเหลือคำนวณใหม่ทุกครั้งจาก ledger** (`debt_entries`) ไม่มีคอลัมน์ balance ที่ถูกเขียนทับ
3. **เฉพาะรายการที่ `status = confirmed` เท่านั้นที่มีผลกับยอด** — คำขอที่รออนุมัติไม่ลด/เพิ่มยอด
4. **ต้องมีคนละคนกดยืนยันการชำระ** ผู้แจ้งชำระยืนยันเองไม่ได้ (แม้เป็น admin)
5. **ไม่มีการลบถาวร** การลบคือเปลี่ยนสถานะเป็น `cancelled` เพื่อรักษาประวัติและ audit
6. **ทุก action ต้องเป็นคู่กรณีของหนี้นั้น** ยกเว้น admin ที่เปิดดู/ตัดสินข้อโต้แย้งได้
7. **รายรับ–รายจ่ายเป็นข้อมูลส่วนตัวของสมาชิกแต่ละคน** ไม่มีหน้าจอให้คนอื่นดูรายการของเรา
8. **เวลาทั้งระบบอ้าง Asia/Bangkok** สำหรับ “วันนี้/เดือนนี้” แต่ timestamps เก็บเป็น `timestamptz` (UTC ภายใน)

---

## 2. ใครเห็นอะไร / ใครทำอะไรได้

### การมองเห็น

| ข้อมูล | เจ้าหนี้ | ลูกหนี้ | admin (ไม่ใช่คู่กรณี) | สมาชิกคนอื่น |
|---|---|---|---|---|
| รายการหนี้ใน `debt.list` | ✅ | ✅ | ❌ (ไม่เห็นในลิสต์) | ❌ |
| รายละเอียดหนี้ทั่วไป (`debt.detail`) | ✅ | ✅ | ✅ | ❌ `FORBIDDEN` |
| รายละเอียดหนี้ที่ถูกโต้แย้ง | ✅ | ✅ | ✅ (เพื่อตัดสิน) | ❌ |
| รายรับ–รายจ่ายของแต่ละคน | เฉพาะของตัวเอง | เฉพาะของตัวเอง | เฉพาะของตัวเอง | เฉพาะของตัวเอง |
| ข้อโต้แย้งทั้งครอบครัว (`admin.disputes`) | — | — | ✅ | ❌ |
| ส่งออกข้อมูลทั้งครอบครัว (`admin.export`) | — | — | ✅ | ❌ |

> admin เห็น “รายละเอียด” ของหนี้ที่ต้องการตรวจได้ แต่ไม่เห็นหนี้ทั้งหมดในลิสต์
> และไม่สามารถกดยืนยันการชำระแทนคู่กรณีได้

### สิทธิ์ในการกระทำ

| action | ผู้สร้างหนี้ | คู่กรณีอีกฝ่าย | admin ที่ไม่ใช่คู่กรณี |
|---|---|---|---|
| สร้างหนี้ / เพิ่มยอด | ✅ | ✅ (เพิ่มยอด) | ❌ |
| แจ้งชำระ | ✅ | ✅ | ❌ |
| ยืนยัน/ปฏิเสธการชำระ | ❌ (ต้องเป็นอีกคน) | ✅ | ❌ |
| ยกเลิกคำขอชำระ | ✅ (เฉพาะที่ตัวเองแจ้ง) | ✅ (เฉพาะที่ตัวเองแจ้ง) | ❌ |
| ลบภายใน 5 นาที | ✅ (เฉพาะผู้สร้าง) | ❌ | ❌ |
| ขอลบหลัง 5 นาที | ✅ | ✅ | ❌ |
| อนุมัติ/ปฏิเสธการลบ | ❌ (ห้ามตอบคำขอตัวเอง) | ✅ | ❌ |
| โต้แย้ง | ✅ | ✅ | ❌ |
| ตัดสินข้อโต้แย้ง | ❌ | ❌ | ✅ (`role = admin`) |

---

## 3. สูตรคำนวณยอด

```
total_charges = Σ amount ของ debt_entries ที่ kind = 'charge'     และ status = 'confirmed'
total_paid    = Σ amount ของ debt_entries ที่ kind = 'settlement' และ status = 'confirmed'
balance       = total_charges − total_paid
pending_amount = Σ amount ของ settlement ที่ status = 'pending'   (แสดงแยก ไม่หักยอด)
```

- เก็บเป็น `numeric(12,2)` และปัดเศษระดับสตางค์
- ระบบถือว่า “ปิดยอด” เมื่อ `balance <= 0.005` แล้วตั้งสถานะ `settled` และแสดงยอดเป็น 0
- 1 รายการเพิ่มได้ครั้งละไม่เกิน **1,000,000 บาท** และต้องมากกว่า 0
- ยอดที่แจ้งชำระต้องไม่เกิน `balance + 0.005`

### ตัวอย่าง

| เหตุการณ์ | charge | settlement confirmed | balance |
|---|---:|---:|---:|
| สร้างหนี้ 500 | 500 | 0 | 500 |
| แจ้งชำระ 200 (pending) | 500 | 0 | **500** (ยังไม่ลด) |
| อีกฝ่ายกด “ได้รับแล้ว” | 500 | 200 | 300 |
| เพิ่มยอด 100 | 600 | 200 | 400 |
| แจ้งชำระ 400 → ยืนยัน | 600 | 600 | **0 → settled** |

---

## 4. สถานะของหนี้ (State machine)

| status | ความหมาย | ผลกับยอดสรุป |
|---|---|---|
| `active` | ใช้งานปกติ | นับ |
| `disputed` | ถูกโต้แย้ง รอ admin ตัดสิน | **นับ** (ตรึงไว้จนมีคำตัดสิน) |
| `pending_delete` | มีคำขอลบ รออีกฝ่ายอนุมัติ | **นับ** (ยังไม่ถูกยกเลิก) |
| `settled` | ชำระครบแล้ว | ไม่นับ (balance = 0) |
| `cancelled` | ถูกยกเลิก/ลบอย่างเป็นทางการ | ไม่นับ |

```mermaid
stateDiagram-v2
    [*] --> active: สร้างหนี้
    active --> settled: ยืนยันชำระจนยอดเหลือ 0
    active --> cancelled: ผู้สร้างลบภายใน 5 นาที
    active --> pending_delete: ขอลบหลัง 5 นาที
    settled --> pending_delete: ขอลบรายการที่ปิดแล้ว
    pending_delete --> cancelled: อีกฝ่ายอนุมัติลบ
    pending_delete --> active: ไม่อนุมัติ (เดิม active)
    pending_delete --> settled: ไม่อนุมัติ (เดิม settled)
    active --> disputed: คู่กรณีโต้แย้ง
    disputed --> active: admin คงรายการ
    disputed --> cancelled: admin ยกเลิกหนี้
    cancelled --> [*]
    settled --> [*]
```

> สถานะ `disputed` และ `pending_delete` **ยังถูกนับในยอดสรุป**
> เพื่อไม่ให้การโต้แย้งหรือการขอลบกลายเป็นช่องทางซ่อนหนี้
> ยอดจะหายจากสรุปก็ต่อเมื่อสถานะเป็น `cancelled` จริงเท่านั้น

---

## 5. สร้างหนี้ (Debt created)

**ผู้ทำ:** สมาชิกที่ active คนใดก็ได้ (ต้องมีคู่กรณีอีกคนในครอบครัวเดียวกัน)

**ช่องทาง:** LIFF `debts.html` → ปุ่ม ＋ / แชท `ให้ยืม 500 นัท` หรือ `ยืม 1000 นัท`

**ลำดับ:**

```mermaid
sequenceDiagram
    actor A as ผู้สร้าง (A)
    participant API as Edge Function api
    participant DB as Postgres
    actor B as คู่กรณี (B)
    A->>API: debt.create {other, direction, amount, ...}
    API->>DB: fn_create_debt(...)  [transaction]
    DB->>DB: insert debts (creditor/debtor ตาม direction)
    DB->>DB: insert debt_entries kind=charge status=confirmed
    DB-->>API: {debt_id, balance, ...}
    API->>DB: insert notification ให้ B
    API-->>B: LINE push Flex “มีรายการหนี้ใหม่”
    API-->>A: ok(data)
```

- **มีผลทันที**: charge entry ถูกบันทึกเป็น `confirmed` ตั้งแต่แรก
- `direction = owed_to_me` → ผู้สร้างเป็นเจ้าหนี้ (`เขามาติดเรา`)
- `direction = i_owe` → ผู้สร้างเป็นลูกหนี้ (`เราไปติดเขา`)
- ทั้งสองฝ่ายเห็นยอดเดียวกัน แต่ “ทิศทางที่แสดง” กลับกันตามผู้ดู
- ถ้าคู่กรณีไม่เห็นด้วย → กด `โต้แย้ง` (ดูข้อ 9)

---

## 6. เพิ่มยอด (Add charge)

**ผู้ทำ:** คู่กรณีทั้งสองฝ่าย

- บันทึกเป็น charge entry `confirmed` ทันที (ไม่มีขั้นอนุมัติ)
- อีกฝ่ายได้ notification + Flex แจ้งยอดใหม่
- ทำได้เฉพาะหนี้ที่ยัง `active` และมียอดคงเหลือ > 0
- ถ้าต้องการเพิ่มยอดหลังปิดยอดแล้ว ต้องสร้างรายการใหม่ (เพื่อรักษาประวัติการปิดยอด)

---

## 7. แจ้งชำระ → ยืนยัน (Settlement)

### กติกา

- คำขอชำระเป็น `debt_entries.kind = 'settlement'` สถานะเริ่มต้น `pending`
- **หนึ่งหนี้มีคำขอ pending ได้ทีละใบ** (partial unique index)
- คำขอ pending **ไม่ลดยอด** จนกว่าอีกฝ่ายจะกดยืนยัน
- ผู้แจ้งและผู้ยืนยันต้องคนละคน — SQL ตรวจ `p_actor = requested_by` → `SELF_CONFIRM`
- ถ้าไม่มีใครทำอะไร คำขอจะค้างจนกว่าจะถูกยกเลิก/ปฏิเสธ (ไม่มี auto-expire ใน v1)
- ถ้าจ่ายบางส่วนได้ ไม่ต้องจ่ายเต็มจำนวน — ใส่ยอดที่จ่ายจริงได้
- การแจ้งชำระทำได้ทั้ง “ลูกหนี้แจ้งว่าจ่ายแล้ว” และ “เจ้าหนี้แจ้งว่าได้รับแล้ว”
  แต่ไม่ว่าจะเริ่มจากฝั่งไหน **อีกฝ่ายต้องยืนยันเสมอ**

### ลำดับปกติ

```mermaid
sequenceDiagram
    actor D as ลูกหนี้
    participant API as api
    participant DB as Postgres
    actor C as เจ้าหนี้
    D->>API: settle.request {debtId, amount, note}
    API->>DB: fn_request_settlement(...)
    DB->>DB: ตรวจสถานะ active + ยอดไม่เกิน balance + ไม่มี pending
    DB->>DB: insert settlement (status=pending)
    API-->>C: push Flex “รอคุณยืนยัน”
    C->>C: ตรวจสอบว่ามีเงินเข้าจริง
    alt ได้รับเงิน
        C->>API: settle.respond {approve: true}
        API->>DB: fn_respond_settlement(...)
        DB->>DB: entry → confirmed, responded_by = C
        DB->>DB: คำนวณ balance ใหม่; ถ้าเหลือ 0 → debts.status = settled
        API-->>D: push Flex “ยืนยันการชำระแล้ว”
    else ยังไม่ได้รับ
        C->>API: settle.respond {approve: false, reason}
        API->>DB: fn_respond_settlement(...)
        DB->>DB: entry → rejected + reject_reason
        API-->>D: push Flex “คำขอชำระถูกปฏิเสธ”
    end
```

### การยกเลิกคำขอ

- ผู้แจ้งเท่านั้นที่ยกเลิกได้ (`settle.cancel`)
- entry → `cancelled`; ยอดไม่เปลี่ยน
- อีกฝ่ายได้รับ notification “คำขอชำระถูกยกเลิก”

### กรณีพิเศษ

| สถานการณ์ | ผล |
|---|---|
| แจ้งชำระเกินยอดคงเหลือ | `AMOUNT_EXCEEDS_BALANCE` |
| มีคำขอ pending อยู่แล้ว | `PENDING_EXISTS` |
| หนี้ไม่ใช่ `active` | `DEBT_LOCKED` |
| ผู้แจ้งกดยืนยันเอง | `SELF_CONFIRM` |
| คำขอถูกจัดการไปแล้ว | `ALREADY_HANDLED` |
| ยืนยันจนยอดเหลือ 0 | หนี้เป็น `settled` อัตโนมัติ |

> **ทำไมต้องยืนยันสองชั้น:** กันการแจ้งชำระเท็จ/กดผิด
> ยอดจะขยับเมื่อเจ้าหนี้ (หรืออีกฝ่าย) เห็นเงินจริงเท่านั้น

---

## 8. การลบ (Delete)

### เส้นทางที่ 1 — ผู้สร้างลบเองภายใน 5 นาที

- เงื่อนไข: `created_by = ผู้ขอ` **และ** `now() − created_at <= 5 minutes`
- หนี้ → `cancelled` ทันที
- คู่กรณีได้ notification “รายการถูกยกเลิก”
- ใช้เวลาจากฐานข้อมูล ไม่ใช่เวลาจากมือถือ

### เส้นทางที่ 2 — ขอลบหลัง 5 นาที (หรือคู่กรณีเป็นผู้ขอ)

```mermaid
sequenceDiagram
    actor R as ผู้ขอลบ
    participant API as api
    participant DB as Postgres
    actor O as อีกฝ่าย
    R->>API: debt.requestDelete {debtId, reason}
    API->>DB: fn_request_delete(...)
    DB->>DB: ตรวจว่าไม่มี settlement pending
    DB->>DB: insert debt_requests kind=delete, prev_status=เดิม
    DB->>DB: debts.status = pending_delete
    API-->>O: push Flex “ขออนุมัติลบ”
    alt อนุมัติ
        O->>API: debt.respondDelete {approve: true}
        API->>DB: fn_respond_delete(...)
        DB->>DB: debts.status = cancelled
        API-->>R: push Flex “อนุมัติการลบ”
    else ไม่อนุมัติ
        O->>API: debt.respondDelete {approve: false, reason}
        API->>DB: fn_respond_delete(...)
        DB->>DB: debts.status = prev_status (active หรือ settled)
        API-->>R: push Flex “ไม่อนุมัติ”
    end
```

### กติกาการลบ

- **ห้ามผู้ขออนุมัติคำขอตัวเอง** รวมถึง admin (`SELF_RESPONSE`)
- ถ้ามีคำขอชำระ pending → ต้องเคลียร์ก่อน (`PENDING_SETTLEMENT`)
- ถ้ามีคำขอลบซ้ำ → `ALREADY_REQUESTED`
- การอนุมัติลบไม่ได้ลบข้อมูลจริง — เป็น `cancelled` และไม่นับในยอด
- ประวัติ entries/requests ยังเปิดดูได้ในหน้ารายละเอียด

---

## 9. การโต้แย้ง (Dispute)

**ผู้ทำ:** คู่กรณีทั้งสองฝ่าย (หนี้ต้องอยู่สถานะ `active`)

```mermaid
sequenceDiagram
    actor P as ผู้โต้แย้ง
    participant API as api
    participant DB as Postgres
    actor O as คู่กรณี
    actor AD as admin
    P->>API: debt.dispute {debtId, reason}
    API->>DB: fn_dispute_debt(...)
    DB->>DB: ยกเลิก settlement ที่ pending ทั้งหมด
    DB->>DB: insert debt_requests kind=dispute
    DB->>DB: debts.status = disputed
    API-->>O: push Flex “ถูกโต้แย้ง”
    API-->>AD: push Flex “ต้องตรวจสอบ”
    AD->>AD: เปิด admin.html หรือ debt.html เพื่อดูหลักฐาน
    alt คงรายการ
        AD->>API: debt.resolveDispute {decision: keep}
        API->>DB: fn_resolve_dispute(...)
        DB->>DB: debts.status = active
    else ยกเลิกหนี้
        AD->>API: debt.resolveDispute {decision: cancel}
        API->>DB: fn_resolve_dispute(...)
        DB->>DB: debts.status = cancelled
    end
    API-->>O: push Flex ผลคำตัดสิน
    API-->>P: push Flex ผลคำตัดสิน
```

- การโต้แย้ง **ตรึง** รายการ: เพิ่มยอด/แจ้งชำระ/ขอลบทำไม่ได้จน admin ตัดสิน
- settlement ที่ค้างอยู่ถูกยกเลิกอัตโนมัติ (ไม่นำมาคิดยอด)
- ระหว่าง `disputed` ยอดยังถูกนับในสรุป (ดูข้อ 4)
- โต้แย้งซ้ำ → `ALREADY_DISPUTED`
- admin คนเดียวตัดสินได้; ระบบบันทึก `responded_by` และ `response_note` ใน `debt_requests`

---

## 10. ตารางการแจ้งเตือน

ทุกเหตุการณ์เขียนลงตาราง `notifications` (สำหรับกระดิ่งใน LIFF)
และส่ง LINE push แบบ 1:1 ให้ผู้ที่เกี่ยวข้อง

| เหตุการณ์ | ผู้รับ | kind | Flex |
|---|---|---|---|
| สร้างหนี้ | คู่กรณีอีกฝ่าย | `debt_created` | D01 มีรายการหนี้ใหม่ |
| เพิ่มยอด | คู่กรณีอีกฝ่าย | `charge_added` | ข้อความยอดใหม่ |
| แจ้งชำระ | คู่กรณีอีกฝ่าย | `settle_request` | S01 รอยืนยัน |
| ยืนยันการชำระ | ผู้แจ้ง | `settle_approved` | ผลยืนยัน |
| ปฏิเสธการชำระ | ผู้แจ้ง | `settle_rejected` | ผลปฏิเสธ + เหตุผล |
| ยกเลิกคำขอชำระ | คู่กรณีอีกฝ่าย | `settle_cancelled` | ข้อความแจ้ง |
| ลบทันที (5 นาที) | คู่กรณีอีกฝ่าย | `debt_deleted_instant` | ข้อความแจ้ง |
| ขอลบ | คู่กรณีอีกฝ่าย | `delete_request` | ปุ่มอนุมัติ/ไม่อนุมัติ |
| ผลการขอลบ | ผู้ขอ | `delete_approved` / `delete_rejected` | ผลคำขอ |
| โต้แย้ง | คู่กรณี + admin | `dispute_notice` | รายละเอียดข้อโต้แย้ง |
| admin ตัดสิน | คู่กรณีทั้งสอง | `dispute_resolved` | ผลคำตัดสิน |

> ระบบ **ไม่ส่ง** ข้อความไปหาสมาชิกคนอื่นที่ไม่เกี่ยวข้อง
> และไม่ส่งซ้ำในกรณีที่ LINE retry webhook (dedupe ด้วย `webhook_events`)

---

## 11. วันที่ เวลา และเขตเวลา

- `now()` ของ Postgres เป็น UTC; การตัด “วันนี้/เดือนนี้” ใช้ `now() at time zone 'Asia/Bangkok'`
- `tx_date` และ `due_date` เป็น `date` (ไม่มีเวลา) — ผู้ใช้กรอกตามปฏิทินไทย
- `created_at`, `responded_at` เป็น `timestamptz` — แสดงผลฝั่ง LIFF ด้วย `toLocaleString('th-TH')`
- กติกา 5 นาทีใช้ `now() - created_at` จากฐานข้อมูล เพื่อไม่ขึ้นกับนาฬิกาเครื่องผู้ใช้
- การเตือนครบกำหนดทำงานตามเวลา UTC ที่ตั้งใน Cron (01:00 UTC = 08:00 ไทย)

---

## 12. Idempotency และ concurrency

### กันกดซ้ำ

| จุด | กลไก |
|---|---|
| สร้างรายการรายรับ–รายจ่าย | `clientRequestId` + unique index `transactions_client_req` |
| แจ้งชำระ | `clientRequestId` + unique index `debt_entries_client_req` (scope debt + requester) |
| คำขอ pending | partial unique index ต่อ `(debt_id, kind)` |
| LINE webhook retry | `webhook_events.webhook_event_id` unique |

### กันยอดเพี้ยนเมื่อกดพร้อมกัน

ทุก RPC ที่เปลี่ยนสถานะหนี้ใช้ `select ... for update` ล็อกแถว `debts`
ก่อนตรวจเงื่อนไขและเขียน ledger ทำให้:

- กดยืนยันสองครั้งพร้อมกัน → สำเร็จครั้งเดียว อีกครั้งได้ `ALREADY_HANDLED`
- แจ้งชำระสองใบพร้อมกัน → ใบที่สองได้ `PENDING_EXISTS`
- ลบ/โต้แย้งระหว่างมีคำขอชำระ → ตรวจเจอและปฏิเสธตามกติกา

---

## 13. Pending actions ในแชท (10 นาที)

เมื่อพิมพ์คำสั่งในแชท ระบบ **ยังไม่บันทึกทันที** แต่สร้าง `pending_actions`:

1. parse ข้อความเป็นรายการที่เข้าใจได้
2. เก็บใน `pending_actions` พร้อม `expires_at = now() + 10 minutes`
3. ส่งการ์ด “ตรวจสอบก่อนบันทึก” พร้อมปุ่ม
   - `act=pend_ok&id=...` → บันทึก
   - `act=pend_save&id=...` → บันทึก + จำ keyword เป็น rule
   - `act=pend_no&id=...` → ยกเลิก
4. ถ้าหมดอายุ → `EXPIRED` และต้องพิมพ์ใหม่

การบันทึกจาก LIFF ไม่ผ่าน pending actions — เขียนตรงผ่าน API

---

## 14. กรณีขอบที่ตั้งใจจัดการ

| กรณี | พฤติกรรม |
|---|---|
| ชื่อสมาชิกซ้ำ | `NAME_TAKEN` (unique ต่อครอบครัว) |
| ครอบครัวครบ 12 คน | `FAMILY_FULL` |
| บัญชีถูกระงับ | action ทั้งหมดได้ `SUSPENDED`/`MEMBER_NOT_FOUND` |
| หนี้ของคนอื่น | `FORBIDDEN` ทั้ง list/detail |
| admin เปิดหนี้ที่ไม่เกี่ยวข้อง | ดูได้เฉพาะเมื่อต้องตัดสิน (`debt.detail`) แต่ไม่เห็นใน list |
| ผู้สร้างลบหลัง 5 นาที | ต้องรออีกฝ่ายอนุมัติ |
| คู่กรณีลบภายใน 5 นาที | ไม่ได้ลบทันที เพราะไม่ใช่ผู้สร้าง → เข้าสู่คำขอ |
| คำขอชำระค้างแล้วจะลบ | `PENDING_SETTLEMENT` |
| จ่ายเกินยอด | `AMOUNT_EXCEEDS_BALANCE` |
| ยืนยันแล้วยอดติดลบ | ไม่เกิด — ตรวจ amount ตั้งแต่ต้น และปัดเป็น 0 เมื่อใกล้ศูนย์ |
| หนี้ถูกโต้แย้งระหว่างมีคำขอชำระ | คำขอชำระถูกยกเลิกอัตโนมัติ |
| หนี้ถูกขอลบระหว่างมีคำขอชำระ | ปฏิเสธการขอลบ จนกว่าคำขอชำระจะจบ |
| LINE ส่ง event ซ้ำ | ข้ามด้วย `webhook_events` |

---

## 15. สิ่งที่ยังไม่ทำใน v1

- แนบสลิป/รูปภาพ (มี `slip_path` ใน schema แต่ยังไม่มี upload)
- Auto-expire คำขอชำระ/คำขอลบ
- แจ้งเตือนซ้ำอัตโนมัติเมื่อคำขอค้างเกิน N วัน
- Realtime push ไปยัง LIFF (ใช้ refresh เมื่อกลับเข้าหน้า)
- หลายครอบครัวต่อการติดตั้ง (schema รองรับ แต่ยังไม่มี UI สร้างครอบครัว)
