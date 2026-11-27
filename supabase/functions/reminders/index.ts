import { db } from "../_shared/db.ts";
import { env } from "../_shared/env.ts";
import { flexDailyNudge, flexDueReminder } from "../_shared/flex.ts";
import { pushMessage } from "../_shared/line.ts";
import { bangkokToday, log } from "../_shared/util.ts";

type Sb = ReturnType<typeof db>;

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  const a = new Date(`${from}T00:00:00Z`).getTime();
  const b = new Date(`${to}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86_400_000);
}

async function notify(sb: Sb, memberId: string, kind: string, payload: Record<string, unknown>): Promise<void> {
  await sb.from("notifications").insert({ member_id: memberId, kind, payload });
}

async function runDue(sb: Sb): Promise<{ sent: number }> {
  const today = bangkokToday();
  const limitDate = addDays(today, 3);

  const { data: debts } = await sb.from("debt_balances").select("*")
    .eq("status", "active")
    .gt("balance", 0)
    .not("due_date", "is", null)
    .lte("due_date", limitDate)
    .order("due_date", { ascending: true })
    .limit(200);

  if (!debts?.length) return { sent: 0 };

  const ids = new Set<string>();
  for (const d of debts) {
    ids.add(d.creditor_id);
    ids.add(d.debtor_id);
  }

  const { data: members } = await sb.from("members").select("*")
    .in("id", [...ids]).eq("status", "active");
  const map = new Map<string, any>();
  for (const m of members ?? []) map.set(m.id, m);

  let sent = 0;

  for (const d of debts) {
    if (d.last_reminded_on === today) continue;

    const creditor = map.get(d.creditor_id);
    const debtor = map.get(d.debtor_id);
    if (!creditor || !debtor) continue;

    const daysLeft = daysBetween(today, d.due_date);
    const base = {
      title: d.title ?? "ไม่ระบุ",
      amount: Number(d.balance),
      dueDate: d.due_date,
      daysLeft,
      debtId: d.id,
    };

    const messagesForDebtor = [flexDueReminder({
      ...base,
      otherName: creditor.display_name,
      direction: "payable",
    })];
    const messagesForCreditor = [flexDueReminder({
      ...base,
      otherName: debtor.display_name,
      direction: "receivable",
    })];

    const ok1 = await pushMessage(debtor.line_user_id, messagesForDebtor);
    const ok2 = await pushMessage(creditor.line_user_id, messagesForCreditor);

    if (ok1) {
      await notify(sb, debtor.id, "due_reminder", { debt_id: d.id, days_left: daysLeft });
      sent++;
    }
    if (ok2) {
      await notify(sb, creditor.id, "due_reminder", { debt_id: d.id, days_left: daysLeft });
      sent++;
    }

    await sb.from("debts").update({ last_reminded_on: today }).eq("id", d.id);
  }

  return { sent };
}

async function runDaily(sb: Sb): Promise<{ sent: number }> {
  const today = bangkokToday();
  const start = `${today}T00:00:00+07:00`;

  const { data: members } = await sb.from("members").select("*").eq("status", "active");
  if (!members?.length) return { sent: 0 };

  let sent = 0;

  for (const m of members) {
    const { count } = await sb.from("transactions").select("id", { count: "exact", head: true })
      .eq("member_id", m.id).eq("tx_date", today).is("deleted_at", null);
    if ((count ?? 0) > 0) continue;

    const { count: nudged } = await sb.from("notifications").select("id", { count: "exact", head: true })
      .eq("member_id", m.id).eq("kind", "daily_nudge").gte("created_at", start);
    if ((nudged ?? 0) > 0) continue;

    const ok = await pushMessage(m.line_user_id, [flexDailyNudge()]);
    if (ok) {
      await notify(sb, m.id, "daily_nudge", { date: today });
      sent++;
    }
  }

  return { sent };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "x-cron-secret, content-type",
      },
    });
  }

  const secret = req.headers.get("x-cron-secret") ?? "";
  if (!env.cronSecret || secret !== env.cronSecret) {
    return new Response(JSON.stringify({ ok: false, error: "unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const url = new URL(req.url);
  const job = url.searchParams.get("job") ?? "all";
  const sb = db();

  try {
    const result: Record<string, unknown> = { ok: true, job };
    if (job === "all" || job === "due") result.due = await runDue(sb);
    if (job === "all" || job === "daily") result.daily = await runDaily(sb);
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (e) {
    log("reminders", e);
    return new Response(JSON.stringify({ ok: false, error: "internal" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
