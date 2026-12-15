import type { JSX, ReactNode } from "react";

export function EmptyState({
  icon,
  title,
  sub,
  action,
}: {
  icon: string;
  title: string;
  sub?: string;
  action?: ReactNode;
}): JSX.Element {
  return (
    <div className="empty">
      <span className="ico">{icon}</span>
      <p className="bold">{title}</p>
      {sub ? <p>{sub}</p> : null}
      {action}
    </div>
  );
}
