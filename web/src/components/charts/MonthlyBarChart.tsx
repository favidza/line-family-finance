import type { JSX } from "react";
import { niceMax, shortMonth, type MonthBarRow } from "./chartMath";

const WIDTH = 320;
const HEIGHT = 150;
const LEFT = 36;
const RIGHT = 8;
const TOP = 8;
const BOTTOM = 28;
const PLOT_WIDTH = WIDTH - LEFT - RIGHT;
const PLOT_HEIGHT = HEIGHT - TOP - BOTTOM;
const BASE_Y = TOP + PLOT_HEIGHT;
const INCOME_COLOR = "#16a34a";
const EXPENSE_COLOR = "#dc2626";

function safeAmount(value: number | string): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function MonthlyBarChart({ rows }: { rows: MonthBarRow[] }): JSX.Element {
  const data = rows.map((row) => ({
    month: row.month,
    income: safeAmount(row.income),
    expense: safeAmount(row.expense),
  }));
  const max = niceMax(data.reduce((m, row) => Math.max(m, row.income, row.expense), 0));

  const slotWidth = data.length > 0 ? PLOT_WIDTH / data.length : 0;
  const gap = Math.min(4, slotWidth * 0.1);
  const barWidth = slotWidth > 0 ? Math.min(16, Math.max(0, (slotWidth * 0.8 - gap) / 2)) : 0;
  const barHeight = (value: number) => (value / max) * PLOT_HEIGHT;

  return (
    <>
      <svg
        className="chart-svg"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label="กราฟรายรับรายจ่ายรายเดือน"
      >
        {[0, 1 / 3, 2 / 3, 1].map((level) => {
          const y = TOP + PLOT_HEIGHT * (1 - level);
          const value = max * level;
          return (
            <g key={level}>
              <line
                x1={LEFT}
                y1={y}
                x2={WIDTH - RIGHT}
                y2={y}
                stroke="#f1f5f9"
                strokeWidth="1"
              />
              <text
                x={LEFT - 4}
                y={y}
                fontSize="10"
                fill="#9ca3af"
                textAnchor="end"
                dominantBaseline="middle"
              >
                {Math.round(value).toLocaleString("th-TH")}
              </text>
            </g>
          );
        })}
        {data.map((row, index) => {
          const center = LEFT + index * slotWidth + slotWidth / 2;
          const groupWidth = barWidth * 2 + gap;
          const incomeX = center - groupWidth / 2;
          const expenseX = incomeX + barWidth + gap;
          const incomeHeight = barHeight(row.income);
          const expenseHeight = barHeight(row.expense);
          return (
            <g key={`${row.month}-${index}`}>
              <rect
                x={incomeX}
                y={BASE_Y - incomeHeight}
                width={barWidth}
                height={incomeHeight}
                rx="2"
                fill={INCOME_COLOR}
              />
              <rect
                x={expenseX}
                y={BASE_Y - expenseHeight}
                width={barWidth}
                height={expenseHeight}
                rx="2"
                fill={EXPENSE_COLOR}
              />
              <text
                x={center}
                y={HEIGHT - BOTTOM + 16}
                fontSize="10"
                fill="#6b7280"
                textAnchor="middle"
              >
                {shortMonth(row.month)}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="chart-legend">
        <span>
          <i className="chart-dot" style={{ background: INCOME_COLOR }} />
          รายรับ
        </span>
        <span>
          <i className="chart-dot" style={{ background: EXPENSE_COLOR }} />
          รายจ่าย
        </span>
      </div>
    </>
  );
}
