import { db } from "../_shared/db.ts";
import { env } from "../_shared/env.ts";
import { log } from "../_shared/util.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "x-mirror-secret, content-type",
      },
    });
  }

  const secret = req.headers.get("x-mirror-secret") ?? "";
  if (!env.mirrorSecret || secret !== env.mirrorSecret) {
    return new Response(JSON.stringify({ ok: false, error: "unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const sb = db();

  try {
    const [families, members, categories, debts, balances, entries, requests, transactions] =
      await Promise.all([
        sb.from("families").select("id, name, created_at").limit(100),
        sb.from("members").select("id, family_id, display_name, role, status, created_at, last_seen_at").limit(500),
        sb.from("categories").select("*").limit(2000),
        sb.from("debts").select("*").limit(5000),
        sb.from("debt_balances").select("*").limit(5000),
        sb.from("debt_entries").select("*").order("created_at", { ascending: false }).limit(20000),
        sb.from("debt_requests").select("*").order("created_at", { ascending: false }).limit(5000),
        sb.from("transactions").select("*").order("created_at", { ascending: false }).limit(20000),
      ]);

    return new Response(JSON.stringify({
      ok: true,
      generated_at: new Date().toISOString(),
      data: {
        families: families.data ?? [],
        members: members.data ?? [],
        categories: categories.data ?? [],
        debts: debts.data ?? [],
        debt_balances: balances.data ?? [],
        debt_entries: entries.data ?? [],
        debt_requests: requests.data ?? [],
        transactions: transactions.data ?? [],
      },
    }), {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  } catch (e) {
    log("sheets-export", e);
    return new Response(JSON.stringify({ ok: false, error: "internal" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
