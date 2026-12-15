import type { JSX } from "react";
import { PALETTE, donutSegments } from "./chartMath";

const RADIUS = 41.5;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function DoughnutChart({
  rows,
}: {
  rows: { name: string; amount: number | string }[];
}): JSX.Element {
  const segments = donutSegments(rows.map((row) => Number(row.amount)));

  return (
    <>
      <svg
        className="chart-svg"
        viewBox="0 0 100 100"
        role="img"
        aria-label="กราฟสัดส่วนรายจ่ายตามหมวด"
      >
        {segments.map((segment, index) => (
          <circle
            key={index}
            cx="50"
            cy="50"
            r={RADIUS}
            fill="none"
            stroke={segment.color}
            strokeWidth="17"
            transform="rotate(-90 50 50)"
            strokeDasharray={`${segment.fraction * CIRCUMFERENCE} ${CIRCUMFERENCE}`}
            strokeDashoffset={-segment.start * CIRCUMFERENCE}
          />
        ))}
      </svg>
      <div className="chart-legend">
        {rows.map((row, index) => (
          <span key={`${row.name}-${index}`}>
            <i
              className="chart-dot"
              style={{ background: PALETTE[index % PALETTE.length] }}
            />
            {row.name}
          </span>
        ))}
      </div>
    </>
  );
}
