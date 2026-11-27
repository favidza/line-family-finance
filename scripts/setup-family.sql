-- ============================================================
-- สร้างครอบครัวเริ่มต้น 1 ครั้ง หลังรัน migrations
-- เปิด Supabase Dashboard → SQL Editor → วางไฟล์นี้ → Run
-- ============================================================
-- คำเตือน: รันเพียงครั้งเดียวต่อครอบครัว
-- คนแรกที่ผูกบัญชีผ่าน LIFF จะได้สิทธิ์ admin โดยอัตโนมัติ

select public.fn_create_family(
  'ครอบครัวของเรา',                              -- เปลี่ยนชื่อครอบครัวได้
  upper(substr(md5(random()::text), 1, 8))      -- รหัสเชิญสุ่ม 8 ตัว
);

-- ดูรหัสเชิญอีกครั้ง
select name, invite_code, created_at
from public.families
order by created_at desc;
