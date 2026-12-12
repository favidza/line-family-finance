import type { DebtBalance, PendingPayload, Summary } from "./types.ts";
import { formatThaiDate, money, signedMoney, truncated } from "./util.ts";
import { liffUrl } from "./env.ts";

type J = Record<string, unknown>;

export const C = {
  primary: "#2563EB",
  primaryTint: "#EFF6FF",
  primarySoft: "#DBEAFE",
  primaryChip: "#1D4ED8",
  income: "#16A34A",
  incomeTint: "#F0FDF4",
  incomeSoft: "#DCFCE7",
  incomeChip: "#15803D",
  expense: "#DC2626",
  expenseTint: "#FEF2F2",
  expenseSoft: "#FECACA",
  expenseChip: "#B91C1C",
  receivable: "#2563EB",
  receivableTint: "#EFF6FF",
  receivableSoft: "#DBEAFE",
  receivableChip: "#1D4ED8",
  payable: "#EA580C",
  payableTint: "#FFF7ED",
  payableSoft: "#FFEDD5",
  payableChip: "#C2410C",
  warning: "#D97706",
  warningTint: "#FFFBEB",
  warningSoft: "#FDE68A",
  warningChip: "#B45309",
  neutral: "#6B7280",
  neutralTint: "#F9FAFB",
  neutralSoft: "#E5E7EB",
  neutralChip: "#4B5563",
  ink: "#111827",
  muted: "#6B7280",
  line: "#E5E7EB",
  white: "#FFFFFF",
};

// ------------------------------------------------------------
// primitives
// ------------------------------------------------------------
function t(text: string, extra: J = {}): J {
  return { type: "text", text: String(text ?? ""), ...extra };
}

function row(label: string, value: string, extra: J = {}): J {
  return {
    type: "box",
    layout: "horizontal",
    contents: [
      t(label, { size: "sm", color: C.muted, flex: 2 }),
      t(value, { size: "sm", color: C.ink, flex: 5, align: "end", wrap: true, ...extra }),
    ],
  };
}

function separator(): J {
  return { type: "separator", margin: "md", color: C.line };
}

function chip(text: string, bg: string, color = C.white, outline?: string): J {
  const box: J = {
    type: "box",
    layout: "vertical",
    backgroundColor: outline ? C.white : bg,
    cornerRadius: "xl",
    paddingTop: "4px",
    paddingBottom: "4px",
    paddingStart: "8px",
    paddingEnd: "8px",
    contents: [t(text, { size: "xs", color: outline ?? color, weight: "bold" })],
  };
  if (outline) {
    box.borderWidth = "1px";
    box.borderColor = outline;
  }
  return box;
}

function chipRow(left: J[], rightText?: string, rightColor = C.muted): J {
  const contents: J[] = [...left];
  if (rightText) {
    contents.push(t(rightText, { size: "xs", color: rightColor, align: "end", flex: 1, weight: "bold" }));
  }
  return { type: "box", layout: "horizontal", contents };
}

function btn(
  label: string,
  action: J,
  opts: { style?: string; color?: string; height?: string; flex?: number } = {},
): J {
  const button: J = {
    type: "button",
    action: { label, ...action },
    style: opts.style ?? "primary",
    height: opts.height ?? "sm",
  };
  if (opts.color) button.color = opts.color;
  if (opts.flex) button.flex = opts.flex;
  return button;
}

function vbox(contents: J[], paddingAll = "20px", spacing = "md"): J {
  return { type: "box", layout: "vertical", paddingAll, spacing, contents };
}

export function flexMessage(altText: string, contents: J): J {
  return { type: "flex", altText: truncated(altText, 390), contents };
}

function shell(opts: {
  headerBg: string;
  footerBg?: string;
  header: J[];
  body: J[];
  footer?: J[];
}): J {
  const bubble: J = {
    type: "bubble",
    size: "giga",
    styles: { header: { backgroundColor: opts.headerBg } },
    header: vbox(opts.header, "20px", "xs"),
    body: vbox(opts.body, "20px", "md"),
  };
  if (opts.footer && opts.footer.length) {
    bubble.footer = vbox(opts.footer, "12px", "md");
    if (opts.footerBg) {
      (bubble.styles as Record<string, unknown>).footer = { backgroundColor: opts.footerBg };
    }
  }
  return bubble;
}

function feature(icon: string, label: string): J {
  return {
    type: "box",
    layout: "horizontal",
    spacing: "md",
    contents: [
      t(icon, { size: "sm", flex: 0 }),
      t(label, { size: "sm", color: C.ink, flex: 1, wrap: true }),
    ],
  };
}

// ------------------------------------------------------------
// onboarding / help
// ------------------------------------------------------------
export function flexWelcome(name: string, registered: boolean, familyName?: string): J {
  return flexMessage(
    registered ? `ยินดีต้อนรับ ${name}` : "ผูกบัญชีกับสมุดบัญชีครอบครัว",
    shell({
      headerBg: C.primary,
      footerBg: C.primaryTint,
      header: [
        t(registered ? (familyName ?? "สมุดบัญชีครอบครัว") : "สมุดบัญชีครอบครัว", {
          size: "xs",
          color: C.primarySoft,
          weight: "bold",
        }),
        t(`สวัสดี ${name}`, { size: "xl", color: C.white, weight: "bold", wrap: true }),
        t("จดรายรับ–รายจ่าย และหนี้สองฝั่งในที่เดียว", {
          size: "xs",
          color: C.primarySoft,
          wrap: true,
        }),
      ],
      body: [
        feature("💸", "บันทึกรายรับ–รายจ่าย"),
        feature("🤝", "จดหนี้ว่าใครติดใคร"),
        feature("✅", "ยืนยันการชำระสองฝ่าย"),
        feature("📊", "สรุปยอดและประวัติย้อนหลัง"),
        separator(),
        t("พิมพ์ “ช่วย” เพื่อดูคำสั่งทั้งหมด", { size: "xs", color: C.muted, wrap: true }),
      ],
      footer: [
        btn(registered ? "เปิดแอป" : "ผูกบัญชี", {
          type: "uri",
          uri: liffUrl(registered ? "index.html" : "onboarding.html"),
        }, { color: C.primary }),
        btn("วิธีใช้", { type: "postback", data: "act=help", displayText: "ดูวิธีใช้" }, {
          style: "secondary",
        }),
      ],
    }),
  );
}

export function flexRegisterRequired(): J {
  return flexMessage(
    "ยังไม่ได้ผูกบัญชี",
    shell({
      headerBg: C.warning,
      footerBg: C.warningTint,
      header: [
        t("ยังไม่ได้ผูกบัญชี", { size: "xs", color: C.warningSoft, weight: "bold" }),
        t("อีกขั้นเดียวก็เริ่มได้", { size: "lg", color: C.white, weight: "bold" }),
      ],
      body: [
        t("กรอกรหัสเชิญของครอบครัวในแอปเพื่อเข้าใช้งาน", {
          size: "sm",
          color: C.ink,
          wrap: true,
        }),
        row("ต้องใช้", "รหัสเชิญจากหัวหน้าครอบครัว"),
      ],
      footer: [
        btn("ผูกบัญชี", { type: "uri", uri: liffUrl("onboarding.html") }, { color: C.warning }),
      ],
    }),
  );
}

export function flexHelp(): J {
  return flexMessage(
    "วิธีใช้สมุดบัญชีครอบครัว",
    shell({
      headerBg: C.neutral,
      footerBg: C.neutralTint,
      header: [t("วิธีใช้", { size: "xs", color: C.neutralSoft, weight: "bold" }), t("พิมพ์อะไรได้บ้าง", { size: "lg", color: C.white, weight: "bold" })],
      body: [
        row("50 กาแฟ", "รายจ่าย 50 บาท"),
        row("+5000 เงินเดือน", "รายรับ 5,000 บาท"),
        row("ให้ยืม 500 นัท", "นัทติดเรา 500 บาท"),
        row("ยืม 1000 นัท", "เราติดนัท 1,000 บาท"),
        row("นัทคืน 500", "นัทแจ้งคืนเงินเรา"),
        row("คืนนัท 500", "เราแจ้งคืนเงินนัท"),
        separator(),
        row("สรุป", "สรุปยอดรวม"),
        row("หนี้", "รายการหนี้ทั้งหมด"),
        row("รายการ", "รายการล่าสุด"),
      ],
      footer: [
        btn("เปิดแอป", { type: "uri", uri: liffUrl("index.html") }, { color: C.neutral }),
      ],
    }),
  );
}

export function flexUnknown(text: string): J {
  return flexMessage(
    "ไม่เข้าใจข้อความ",
    shell({
      headerBg: C.neutral,
      footerBg: C.neutralTint,
      header: [t("ไม่เข้าใจข้อความ", { size: "lg", color: C.white, weight: "bold" })],
      body: [
        t(`“${truncated(text, 80)}”`, { size: "sm", color: C.muted, wrap: true }),
        t("ลองพิมพ์แบบนี้", { size: "sm", color: C.ink, weight: "bold" }),
        row("50 กาแฟ", "รายจ่าย"),
        row("+5000 เงินเดือน", "รายรับ"),
        row("ให้ยืม 500 นัท", "เขาติดเรา"),
        row("ยืม 1000 นัท", "เราติดเขา"),
        t("หรือกดปุ่มด้านล่างเพื่อเปิดฟอร์ม", { size: "xs", color: C.muted, wrap: true }),
      ],
      footer: [
        btn("เปิดแอป", { type: "uri", uri: liffUrl("index.html") }, { color: C.neutral }),
        btn("ดูคำสั่งทั้งหมด", { type: "postback", data: "act=help", displayText: "ดูคำสั่ง" }, {
          style: "secondary",
        }),
      ],
    }),
  );
}

// ------------------------------------------------------------
// summary
// ------------------------------------------------------------
export function flexSummary(s: Summary, name?: string): J {
  const net = Number(s.net);
  const netColor = net >= 0 ? C.income : C.expense;
  const body: J[] = [
    {
      type: "box",
      layout: "horizontal",
      spacing: "lg",
      contents: [
        {
          type: "box",
          layout: "vertical",
          flex: 1,
          spacing: "xs",
          contents: [
            t("เขาติดเรา", { size: "xs", color: C.muted }),
            t(money(s.receivable), { size: "lg", color: C.receivable, weight: "bold", wrap: true }),
          ],
        },
        {
          type: "box",
          layout: "vertical",
          flex: 1,
          spacing: "xs",
          contents: [
            t("เราติดเขา", { size: "xs", color: C.muted }),
            t(money(s.payable), { size: "lg", color: C.payable, weight: "bold", wrap: true }),
          ],
        },
      ],
    },
    separator(),
    {
      type: "box",
      layout: "horizontal",
      contents: [
        t("สุทธิ", { size: "sm", color: C.muted, flex: 2 }),
        t(signedMoney(net), { size: "xl", color: netColor, weight: "bold", align: "end", flex: 5 }),
      ],
    },
    separator(),
    t("เดือนนี้", { size: "xs", color: C.muted, weight: "bold" }),
    row("รายรับ", money(s.month.income), { color: C.income }),
    row("รายจ่าย", money(s.month.expense), { color: C.expense }),
    row("คงเหลือ", signedMoney(s.month.balance), { weight: "bold" }),
  ];

  const top = s.top_debtors.slice(0, 3);
  if (top.length) {
    body.push(separator());
    body.push(t("เขาติดเรา (ใกล้ชำระ)", { size: "xs", color: C.muted, weight: "bold" }));
    for (const item of top) {
      body.push({
        type: "box",
        layout: "horizontal",
        contents: [
          t(`• ${truncated(item.name, 18)}`, { size: "sm", color: C.ink, flex: 3, wrap: true }),
          t(money(item.amount), { size: "sm", color: C.receivable, weight: "bold", flex: 2, align: "end" }),
        ],
      });
    }
  }

  if ((s.pending_confirmations ?? 0) > 0) {
    body.push(separator());
    body.push({
      type: "box",
      layout: "horizontal",
      contents: [
        t("รอคุณยืนยัน", { size: "sm", color: C.warningChip, weight: "bold", flex: 3 }),
        t(`${s.pending_confirmations} รายการ`, { size: "sm", color: C.warningChip, flex: 2, align: "end" }),
      ],
    });
  }

  return flexMessage(
    `สรุปยอด: เขาติดเรา ${money(s.receivable)} เราติดเขา ${money(s.payable)}`,
    shell({
      headerBg: C.primary,
      footerBg: C.primaryTint,
      header: [
        t("สรุปยอดรวม", { size: "xs", color: C.primarySoft, weight: "bold" }),
        t(name ? `ของคุณ ${name}` : "ภาพรวมทั้งหมด", { size: "lg", color: C.white, weight: "bold" }),
        t(formatThaiDate(new Date(), true), { size: "xs", color: C.primarySoft }),
      ],
      body,
      footer: [
        {
          type: "box",
          layout: "horizontal",
          spacing: "sm",
          contents: [
            btn("ดูทั้งหมด", { type: "uri", uri: liffUrl("debts.html") }, { color: C.primary, flex: 1 }),
            btn("บันทึกรายการ", { type: "uri", uri: liffUrl("tx.html") }, {
              style: "secondary",
              flex: 1,
            }),
          ],
        },
      ],
    }),
  );
}

// ------------------------------------------------------------
// debt lifecycle
// ------------------------------------------------------------
export function flexDebtCreated(opts: {
  actorName: string;
  viewerIsDebtor: boolean;
  amount: number;
  title: string;
  dueDate: string | null;
  totalWithActor: number;
  debtId: string;
}): J {
  const color = opts.viewerIsDebtor ? C.payable : C.receivable;
  const tint = opts.viewerIsDebtor ? C.payableTint : C.receivableTint;
  const soft = opts.viewerIsDebtor ? C.payableSoft : C.receivableSoft;
  const directionLabel = opts.viewerIsDebtor ? "เราติดเขา" : "เขาติดเรา";
  const subtitle = opts.viewerIsDebtor
    ? `คุณติด ${opts.actorName}`
    : `${opts.actorName} ติดคุณ`;

  return flexMessage(
    `${opts.actorName} แจ้งรายการหนี้ใหม่ ${money(opts.amount)}`,
    shell({
      headerBg: color,
      footerBg: tint,
      header: [
        t("มีรายการหนี้ใหม่", { size: "xs", color: soft, weight: "bold" }),
        t(money(opts.amount), { size: "xxl", color: C.white, weight: "bold" }),
        t(subtitle, { size: "sm", color: soft }),
      ],
      body: [
        row("รายการ", opts.title || "ไม่ระบุ"),
        row("ครบกำหนด", opts.dueDate ? formatThaiDate(opts.dueDate) : "ไม่กำหนด"),
        row("ยอดรวมกับ " + opts.actorName, money(opts.totalWithActor), { weight: "bold" }),
        separator(),
        t("หากไม่ใช่รายการนี้ กดโต้แย้งเพื่อแจ้งคู่กรณีได้เลย", {
          size: "xs",
          color: C.muted,
          wrap: true,
        }),
      ],
      footer: [
        chipRow(
          [chip(directionLabel, color), chip("มีผลทันที", C.white, C.muted, C.line)],
          "รายการใหม่",
          color,
        ),
        {
          type: "box",
          layout: "horizontal",
          spacing: "sm",
          contents: [
            btn("โต้แย้ง", {
              type: "postback",
              data: `act=debt_dispute&id=${opts.debtId}`,
              displayText: "โต้แย้งรายการนี้",
            }, { style: "secondary", flex: 1 }),
            btn("ดูรายละเอียด", { type: "uri", uri: liffUrl(`debt.html?id=${opts.debtId}`) }, {
              color,
              flex: 1,
            }),
          ],
        },
      ],
    }),
  );
}

export function flexSettlementRequest(opts: {
  actorName: string;
  amount: number;
  balance: number;
  balanceAfter: number;
  title: string;
  note: string | null;
  entryId: string;
  debtId: string;
  createdAt?: string;
}): J {
  return flexMessage(
    `${opts.actorName} แจ้งชำระ ${money(opts.amount)} กรุณายืนยัน`,
    shell({
      headerBg: C.warning,
      footerBg: C.warningTint,
      header: [
        t("มีคำขอชำระเงิน", { size: "xs", color: C.warningSoft, weight: "bold" }),
        t(money(opts.amount), { size: "xxl", color: C.white, weight: "bold" }),
        t(`จาก ${opts.actorName} · ${formatThaiDate(opts.createdAt ?? new Date(), true)}`, {
          size: "xs",
          color: C.warningSoft,
          wrap: true,
        }),
      ],
      body: [
        t(`${opts.actorName} แจ้งว่าชำระ ${money(opts.amount)} ให้คุณแล้ว`, {
          size: "sm",
          color: C.ink,
          wrap: true,
        }),
        row("คงเหลือตอนนี้", money(opts.balance)),
        row("หลังยืนยัน", money(opts.balanceAfter), { color: C.income, weight: "bold" }),
        separator(),
        row("รายการ", opts.title || "ไม่ระบุ"),
        ...(opts.note ? [t(`หมายเหตุ: ${truncated(opts.note, 120)}`, { size: "xs", color: C.muted, wrap: true })] : []),
      ],
      footer: [
        chipRow(
          [chip("รอคุณยืนยัน", C.warning)],
          "ยอดยังไม่ลด",
          C.warningChip,
        ),
        {
          type: "box",
          layout: "horizontal",
          spacing: "sm",
          contents: [
            btn("ยังไม่ได้รับ", {
              type: "postback",
              data: `act=settle_reject&id=${opts.entryId}`,
              displayText: "แจ้งว่าไม่ได้รับเงิน",
            }, { style: "secondary", flex: 1 }),
            btn("ได้รับแล้ว", {
              type: "postback",
              data: `act=settle_approve&id=${opts.entryId}`,
              displayText: "ยืนยันว่าได้รับเงินแล้ว",
            }, { color: C.income, flex: 1 }),
          ],
        },
        btn("ดูรายละเอียด", { type: "uri", uri: liffUrl(`debt.html?id=${opts.debtId}`) }, {
          style: "link",
          height: "sm",
        }),
      ],
    }),
  );
}

export function flexSettlementResult(opts: {
  approved: boolean;
  actorName: string;
  amount: number;
  balance: number;
  debtStatus: string;
  debtId: string;
}): J {
  const closed = opts.debtStatus === "settled" || Number(opts.balance) <= 0;
  const color = opts.approved ? (closed ? C.income : C.income) : C.expense;
  const tint = opts.approved ? C.incomeTint : C.expenseTint;
  const soft = opts.approved ? C.incomeSoft : C.expenseSoft;
  const title = opts.approved
    ? closed ? "ปิดยอดแล้ว" : "ยืนยันการชำระแล้ว"
    : "ยังไม่ได้รับการยืนยัน";

  return flexMessage(
    opts.approved ? `ยืนยันรับ ${money(opts.amount)} แล้ว` : `ยังไม่ได้รับเงิน ${money(opts.amount)}`,
    shell({
      headerBg: color,
      footerBg: tint,
      header: [
        t("ผลการยืนยัน", { size: "xs", color: soft, weight: "bold" }),
        t(title, { size: "lg", color: C.white, weight: "bold" }),
        t(`${opts.actorName} · ${money(opts.amount)}`, { size: "xs", color: soft }),
      ],
      body: [
        ...(opts.approved
          ? [
            row("ยืนยันโดย", opts.actorName),
            row("ยอดที่ชำระ", money(opts.amount), { color: C.income, weight: "bold" }),
            row("คงเหลือ", money(opts.balance), { weight: "bold" }),
            ...(closed ? [t("🎉 ปิดสัญญานี้เรียบร้อยแล้ว", { size: "sm", color: C.income, weight: "bold", wrap: true })] : []),
          ]
          : [
            row("ผู้ตอบ", opts.actorName),
            row("ยอดที่แจ้ง", money(opts.amount)),
            row("คงเหลือ", money(opts.balance), { weight: "bold" }),
            t("รายการยังไม่ถูกหัก ลองตรวจสอบสลิปหรือแจ้งใหม่ได้", {
              size: "xs",
              color: C.muted,
              wrap: true,
            }),
          ]),
      ],
      footer: [
        chipRow([chip(opts.approved ? (closed ? "ปิดยอด" : "ยืนยันแล้ว") : "ต้องแก้ไข", color)]),
        btn("ดูรายละเอียด", { type: "uri", uri: liffUrl(`debt.html?id=${opts.debtId}`) }, {
          style: "secondary",
        }),
      ],
    }),
  );
}

export function flexDeleteRequest(opts: {
  actorName: string;
  amount: number;
  title: string;
  reason: string | null;
  requestId: string;
  debtId: string;
}): J {
  return flexMessage(
    `${opts.actorName} ขอลบรายการ ${money(opts.amount)}`,
    shell({
      headerBg: C.expenseChip,
      footerBg: C.expenseTint,
      header: [
        t("คำขอลบรายการ", { size: "xs", color: C.expenseSoft, weight: "bold" }),
        t(money(opts.amount), { size: "xxl", color: C.white, weight: "bold" }),
        t(opts.title || "ไม่ระบุ", { size: "sm", color: C.expenseSoft, wrap: true }),
      ],
      body: [
        row("ผู้ขอ", opts.actorName),
        row("เหตุผล", opts.reason || "ไม่ระบุ"),
        separator(),
        t("อนุมัติแล้วรายการจะถูกซ่อนจากยอดรวม แต่ยังเก็บในประวัติเพื่อตรวจย้อนหลัง", {
          size: "xs",
          color: C.muted,
          wrap: true,
        }),
      ],
      footer: [
        chipRow([chip("รออนุมัติลบ", C.expenseChip)]),
        {
          type: "box",
          layout: "horizontal",
          spacing: "sm",
          contents: [
            btn("ไม่อนุมัติ", {
              type: "postback",
              data: `act=delete_reject&id=${opts.requestId}`,
              displayText: "ไม่อนุมัติการลบ",
            }, { style: "secondary", flex: 1 }),
            btn("อนุมัติลบ", {
              type: "postback",
              data: `act=delete_approve&id=${opts.requestId}`,
              displayText: "อนุมัติการลบ",
            }, { color: C.expense, flex: 1 }),
          ],
        },
        btn("ดูรายละเอียด", { type: "uri", uri: liffUrl(`debt.html?id=${opts.debtId}`) }, {
          style: "link",
        }),
      ],
    }),
  );
}

export function flexDeleteResult(opts: {
  approved: boolean;
  actorName: string;
  amount: number;
  title: string;
  debtId: string;
}): J {
  const color = opts.approved ? C.neutral : C.expense;
  return flexMessage(
    opts.approved ? "ลบรายการแล้ว" : "ไม่อนุมัติการลบ",
    shell({
      headerBg: color,
      footerBg: opts.approved ? C.neutralTint : C.expenseTint,
      header: [
        t("ผลการขอลบ", { size: "xs", color: opts.approved ? C.neutralSoft : C.expenseSoft, weight: "bold" }),
        t(opts.approved ? "ลบรายการแล้ว" : "ไม่อนุมัติการลบ", { size: "lg", color: C.white, weight: "bold" }),
        t(opts.title || "ไม่ระบุ", { size: "xs", color: opts.approved ? C.neutralSoft : C.expenseSoft }),
      ],
      body: [
        row("ผู้ตอบ", opts.actorName),
        row("ยอด", money(opts.amount)),
        t(opts.approved ? "รายการถูกซ่อนจากยอดรวมแล้ว" : "รายการยังคงอยู่และกลับไปใช้งานตามปกติ", {
          size: "xs",
          color: C.muted,
          wrap: true,
        }),
      ],
      footer: [
        btn("ดูรายละเอียด", { type: "uri", uri: liffUrl(`debt.html?id=${opts.debtId}`) }, {
          style: "secondary",
        }),
      ],
    }),
  );
}

export function flexDisputeNotice(opts: {
  actorName: string;
  amount: number;
  title: string;
  reason: string | null;
  debtId: string;
}): J {
  return flexMessage(
    `${opts.actorName} โต้แย้งรายการ ${money(opts.amount)}`,
    shell({
      headerBg: C.expense,
      footerBg: C.expenseTint,
      header: [
        t("มีข้อโต้แย้ง", { size: "xs", color: C.expenseSoft, weight: "bold" }),
        t(money(opts.amount), { size: "xxl", color: C.white, weight: "bold" }),
        t(opts.title || "ไม่ระบุ", { size: "sm", color: C.expenseSoft }),
      ],
      body: [
        row("ผู้โต้แย้ง", opts.actorName),
        row("เหตุผล", opts.reason || "ไม่ระบุ"),
        separator(),
        t("รายการนี้ถูกพักไว้ชั่วคราว หัวหน้าครอบครัวจะเข้ามาตรวจสอบ", {
          size: "xs",
          color: C.muted,
          wrap: true,
        }),
      ],
      footer: [
        chipRow([chip("โต้แย้ง", C.expense)]),
        btn("ดูรายละเอียด", { type: "uri", uri: liffUrl(`debt.html?id=${opts.debtId}`) }, {
          style: "secondary",
        }),
      ],
    }),
  );
}

export function flexDisputeResolved(opts: {
  decision: "keep" | "cancel";
  title: string;
  amount: number;
  adminName: string;
  debtId: string;
}): J {
  const canceled = opts.decision === "cancel";
  return flexMessage(
    canceled ? "หัวหน้าครอบครัวยกเลิกรายการ" : "หัวหน้าครอบครัวยืนยันรายการ",
    shell({
      headerBg: canceled ? C.neutral : C.income,
      footerBg: canceled ? C.neutralTint : C.incomeTint,
      header: [
        t("ผลการตรวจสอบข้อโต้แย้ง", { size: "xs", color: canceled ? C.neutralSoft : C.incomeSoft, weight: "bold" }),
        t(canceled ? "ยกเลิกรายการ" : "คงรายการไว้", { size: "lg", color: C.white, weight: "bold" }),
        t(opts.title || "ไม่ระบุ", { size: "xs", color: canceled ? C.neutralSoft : C.incomeSoft }),
      ],
      body: [
        row("ยอด", money(opts.amount)),
        row("ผู้ตัดสิน", opts.adminName),
        t(canceled ? "รายการนี้ถูกยกเลิกและไม่นับในยอดรวม" : "รายการกลับมาใช้งานตามปกติ", {
          size: "xs",
          color: C.muted,
          wrap: true,
        }),
      ],
      footer: [
        btn("ดูรายละเอียด", { type: "uri", uri: liffUrl(`debt.html?id=${opts.debtId}`) }, {
          style: "secondary",
        }),
      ],
    }),
  );
}

// ------------------------------------------------------------
// reminders
// ------------------------------------------------------------
export function flexDueReminder(opts: {
  title: string;
  amount: number;
  otherName: string;
  dueDate: string;
  daysLeft: number;
  direction: "receivable" | "payable";
  debtId: string;
}): J {
  const overdue = opts.daysLeft < 0;
  const today = opts.daysLeft === 0;
  const color = overdue ? C.expense : C.warning;
  const tint = overdue ? C.expenseTint : C.warningTint;
  const soft = overdue ? C.expenseSoft : C.warningSoft;
  const label = overdue
    ? `เลยกำหนด ${Math.abs(opts.daysLeft)} วัน`
    : today ? "ครบกำหนดวันนี้" : `เหลือ ${opts.daysLeft} วัน`;

  return flexMessage(
    `${label}: ${opts.title} ${money(opts.amount)}`,
    shell({
      headerBg: color,
      footerBg: tint,
      header: [
        t("แจ้งเตือนกำหนดชำระ", { size: "xs", color: soft, weight: "bold" }),
        t(label, { size: "lg", color: C.white, weight: "bold" }),
        t(`${opts.otherName} · ${money(opts.amount)}`, { size: "xs", color: soft }),
      ],
      body: [
        row("รายการ", opts.title || "ไม่ระบุ"),
        row("คู่กรณี", opts.otherName),
        row("คงเหลือ", money(opts.amount), { weight: "bold" }),
        row("ครบกำหนด", formatThaiDate(opts.dueDate)),
      ],
      footer: [
        chipRow([chip(opts.direction === "receivable" ? "เขาติดเรา" : "เราติดเขา", opts.direction === "receivable" ? C.receivable : C.payable)]),
        btn("เปิดรายการ", { type: "uri", uri: liffUrl(`debt.html?id=${opts.debtId}`) }, {
          color,
        }),
      ],
    }),
  );
}

export function flexDailyNudge(): J {
  return flexMessage(
    "วันนี้ยังไม่บันทึกรายรับ–รายจ่าย",
    shell({
      headerBg: C.neutral,
      footerBg: C.neutralTint,
      header: [t("เตือนความจำ", { size: "xs", color: C.neutralSoft, weight: "bold" }), t("วันนี้ยังไม่บันทึกเลย", { size: "lg", color: C.white, weight: "bold" })],
      body: [t("ใช้เวลา 10 วินาทีจดรายจ่ายวันนี้กันเถอะ", { size: "sm", color: C.ink, wrap: true })],
      footer: [
        btn("บันทึกเลย", { type: "uri", uri: liffUrl("tx.html") }, { color: C.neutral }),
      ],
    }),
  );
}

// ------------------------------------------------------------
// transactions / chat confirm
// ------------------------------------------------------------
export function flexReceipt(tx: {
  id: string;
  type: "income" | "expense";
  amount: number;
  category_name?: string | null;
  account?: string | null;
  note?: string | null;
  tx_date: string;
  created_at?: string;
}, opts: { undo?: boolean; saveRule?: boolean } = {}): J {
  const isIncome = tx.type === "income";
  const color = isIncome ? C.income : C.expense;
  const tint = isIncome ? C.incomeTint : C.expenseTint;
  const soft = isIncome ? C.incomeSoft : C.expenseSoft;
  const label = isIncome ? "รายรับ" : "รายจ่าย";

  return flexMessage(
    `บันทึก${label} ${money(tx.amount)}`,
    shell({
      headerBg: color,
      footerBg: tint,
      header: [
        t(label, { size: "xs", color: soft, weight: "bold" }),
        t(money(tx.amount), { size: "xxl", color: C.white, weight: "bold" }),
        t(formatThaiDate(tx.created_at ?? tx.tx_date, true), { size: "xs", color: soft }),
      ],
      body: [
        row("หมวด", tx.category_name || "ไม่ระบุ"),
        row("ช่องทาง", tx.account || "ไม่ระบุ"),
        row("หมายเหตุ", tx.note || "-"),
        separator(),
        row("วันที่", formatThaiDate(tx.tx_date)),
      ],
      footer: [
        chipRow([
          chip(label, color),
          ...(tx.category_name ? [chip(tx.category_name, C.white, C.muted, C.line)] : []),
        ], tx.id ? `#${tx.id.slice(0, 8).toUpperCase()}` : undefined),
        {
          type: "box",
          layout: "horizontal",
          spacing: "sm",
          contents: [
            btn("แก้ไข", { type: "uri", uri: liffUrl(`tx.html?id=${tx.id}`) }, {
              style: "secondary",
              flex: 1,
            }),
            btn("ดูรายการ", { type: "uri", uri: liffUrl("index.html") }, { color, flex: 1 }),
          ],
        },
        ...(opts.undo
          ? [btn("ยกเลิก (5 นาที)", {
            type: "postback",
            data: `act=tx_undo&id=${tx.id}`,
            displayText: "ยกเลิกรายการ",
          }, { style: "link" })]
          : []),
        ...(opts.saveRule
          ? [btn("จำคำนี้", {
            type: "postback",
            data: `act=rule_save&id=${tx.id}`,
            displayText: "จำคำนี้",
          }, { style: "link" })]
          : []),
      ],
    }),
  );
}

export function flexConfirmPending(p: PendingPayload, pendingId: string): J {
  let headerBg = C.primary;
  let tint = C.primaryTint;
  let soft = C.primarySoft;
  let kicker = "ตรวจสอบก่อนบันทึก";
  let title = "";
  let rows: J[] = [];
  let alt = "ตรวจสอบรายการก่อนบันทึก";

  if (p.kind === "tx") {
    const isIncome = p.tx_type === "income";
    headerBg = isIncome ? C.income : C.expense;
    tint = isIncome ? C.incomeTint : C.expenseTint;
    soft = isIncome ? C.incomeSoft : C.expenseSoft;
    title = `${isIncome ? "รายรับ" : "รายจ่าย"} ${money(p.amount)}`;
    rows = [
      row("ประเภท", isIncome ? "รายรับ" : "รายจ่าย"),
      row("จำนวน", money(p.amount)),
      row("หมวด", p.category_name || "ไม่ระบุ"),
      row("ช่องทาง", p.account || "ไม่ระบุ"),
      row("วันที่", formatThaiDate(p.tx_date)),
      row("หมายเหตุ", p.note || "-"),
    ];
    alt = `ยืนยันบันทึก${isIncome ? "รายรับ" : "รายจ่าย"} ${money(p.amount)}`;
  } else if (p.kind === "debt_new") {
    const isIOwe = p.direction === "i_owe";
    headerBg = isIOwe ? C.payable : C.receivable;
    tint = isIOwe ? C.payableTint : C.receivableTint;
    soft = isIOwe ? C.payableSoft : C.receivableSoft;
    title = `${isIOwe ? "เราติดเขา" : "เขาติดเรา"} ${money(p.amount)}`;
    rows = [
      row("ทิศทาง", isIOwe ? "เราติดเขา" : "เขาติดเรา"),
      row("คู่กรณี", p.other_name),
      row("จำนวน", money(p.amount)),
      row("รายการ", p.note || "-"),
      row("ครบกำหนด", p.due_date ? formatThaiDate(p.due_date) : "ไม่กำหนด"),
    ];
    alt = `ยืนยันสร้างหนี้ ${money(p.amount)} กับ ${p.other_name}`;
  } else {
    headerBg = C.warning;
    tint = C.warningTint;
    soft = C.warningSoft;
    title = `แจ้งชำระ ${money(p.amount)}`;
    rows = [
      row("คู่กรณี", p.other_name),
      row("จำนวน", money(p.amount)),
      row("ลักษณะ", p.role === "receive" ? "รับเงินคืน" : "จ่ายเงินคืน"),
    ];
    alt = `ยืนยันแจ้งชำระ ${money(p.amount)} กับ ${p.other_name}`;
  }

  return flexMessage(
    alt,
    shell({
      headerBg,
      footerBg: tint,
      header: [
        t(kicker, { size: "xs", color: soft, weight: "bold" }),
        t(title, { size: "xl", color: C.white, weight: "bold", wrap: true }),
        t("ระบบเดาจากข้อความของคุณ", { size: "xs", color: soft }),
      ],
      body: [
        ...rows,
        separator(),
        t(`ข้อความเดิม: “${truncated(p.source_text, 100)}”`, { size: "xs", color: C.muted, wrap: true }),
      ],
      footer: [
        btn("ยืนยัน", {
          type: "postback",
          data: `act=pend_ok&id=${pendingId}`,
          displayText: "ยืนยันรายการ",
        }, { color: headerBg }),
        ...(p.kind === "tx"
          ? [btn("จำคำนี้และยืนยัน", {
            type: "postback",
            data: `act=pend_save&id=${pendingId}`,
            displayText: "จำคำนี้และบันทึก",
          }, { style: "secondary" })]
          : []),
        btn("ยกเลิก", {
          type: "postback",
          data: `act=pend_no&id=${pendingId}`,
          displayText: "ยกเลิก",
        }, { style: "link" }),
      ],
    }),
  );
}

// ------------------------------------------------------------
// lists
// ------------------------------------------------------------
export function flexDebtList(
  rows: Array<DebtBalance & { counterparty_name: string; direction: "receivable" | "payable" }>,
): J {
  if (!rows.length) {
    return flexMessage(
      "ยังไม่มีรายการหนี้",
      shell({
        headerBg: C.neutral,
        footerBg: C.neutralTint,
        header: [t("รายการหนี้", { size: "lg", color: C.white, weight: "bold" })],
        body: [t("ยังไม่มีรายการหนี้ที่ยังไม่ปิด", { size: "sm", color: C.muted, wrap: true })],
        footer: [
          btn("เปิดแอป", { type: "uri", uri: liffUrl("debts.html") }, { color: C.neutral }),
        ],
      }),
    );
  }

  const bubbles = rows.slice(0, 10).map((d) => {
    const receivable = d.direction === "receivable";
    const color = receivable ? C.receivable : C.payable;
    const tint = receivable ? C.receivableTint : C.payableTint;
    return {
      type: "bubble",
      size: "mega",
      styles: { header: { backgroundColor: color }, footer: { backgroundColor: tint } },
      header: vbox([
        t(receivable ? "เขาติดเรา" : "เราติดเขา", { size: "xs", color: C.white, weight: "bold" }),
        t(d.counterparty_name, { size: "lg", color: C.white, weight: "bold", wrap: true }),
      ], "16px", "xs"),
      body: vbox([
        t(money(d.balance), { size: "xl", color, weight: "bold" }),
        t(d.title || "ไม่ระบุ", { size: "xs", color: C.muted, wrap: true }),
        ...(Number(d.pending_amount) > 0
          ? [t(`รอยืนยัน ${money(d.pending_amount)}`, { size: "xs", color: C.warningChip, weight: "bold" })]
          : []),
      ], "16px", "sm"),
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "12px",
        contents: [
          btn("ดูรายละเอียด", { type: "uri", uri: liffUrl(`debt.html?id=${d.id}`) }, {
            color,
          }),
        ],
      },
    };
  });

  return {
    type: "flex",
    altText: `รายการหนี้ ${rows.length} รายการ`,
    contents: { type: "carousel", contents: bubbles },
  };
}

export function flexSimple(opts: {
  title: string;
  bodyText: string;
  color?: string;
}): J {
  const color = opts.color ?? C.neutral;
  return flexMessage(
    opts.title,
    shell({
      headerBg: color,
      header: [t(opts.title, { size: "lg", color: C.white, weight: "bold" })],
      body: [t(opts.bodyText, { size: "sm", color: C.ink, wrap: true })],
    }),
  );
}
