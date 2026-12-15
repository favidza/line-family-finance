import type { JSX } from "react";

export function FatalPage({ message }: { message: string }): JSX.Element {
  return (
    <main className="page">
      <div className="card" style={{ marginTop: 40 }}>
        <div className="center" style={{ fontSize: 38 }}>⚠️</div>
        <h2 className="center" style={{ fontSize: 18, margin: "10px 0 6px" }}>เปิดแอปไม่สำเร็จ</h2>
        <p className="center muted small">{message}</p>
        <div className="notice info mt">
          ตรวจสอบการตั้งค่า LIFF_ID / API_URL ใน <b>js/config.js</b> และเปิดผ่านลิงก์ LIFF เท่านั้น
        </div>
      </div>
    </main>
  );
}
