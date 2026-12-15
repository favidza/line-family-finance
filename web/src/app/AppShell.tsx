import type { JSX, ReactNode } from "react";

export type ActiveTab = "" | "home" | "debts" | "tx" | "settings";

export interface AppShellProps {
  title: string;
  back?: boolean;
  active?: ActiveTab;
  action?: ReactNode;
  children: ReactNode;
}

function tabClass(active: ActiveTab | undefined, name: Exclude<ActiveTab, "">): string {
  return active === name ? "tab active" : "tab";
}

export function TabBar({ active }: { active?: ActiveTab }): JSX.Element {
  return (
    <nav className="tabbar">
      <a className={tabClass(active, "home")} href="index.html"><span className="ico">🏠</span>หน้าหลัก</a>
      <a className={tabClass(active, "debts")} href="debts.html"><span className="ico">🤝</span>หนี้สิน</a>
      <a className="tab" href="tx.html"><span className="tab-plus">＋</span></a>
      <a className={tabClass(active, "tx")} href="tx.html?view=list"><span className="ico">📋</span>รายการ</a>
      <a className={tabClass(active, "settings")} href="settings.html"><span className="ico">⚙️</span>ตั้งค่า</a>
    </nav>
  );
}

export function AppShell({ title, back = false, active, action, children }: AppShellProps): JSX.Element {
  return (
    <>
      <header className="topbar">
        {back && <button className="back-btn" aria-label="ย้อนกลับ" onClick={() => history.back()}>‹</button>}
        <h1>{title}</h1>
        {action}
      </header>
      <main className="page">{children}</main>
      <TabBar active={active} />
    </>
  );
}
