import { db } from "../_shared/db.ts";
import {
  asNumber,
  bangkokToday,
  fail,
  handleOptions,
  jsonResponse,
  log,
  ok,
} from "../_shared/util.ts";
import { pushMessage, verifyIdToken } from "../_shared/line.ts";
import {
  flexDebtCreated,
  flexDeleteRequest,
  flexDeleteResult,
  flexDisputeNotice,
  flexDisputeResolved,
  flexSettlementRequest,
  flexSettlementResult,
  flexSimple,
} from "../_shared/flex.ts";
import type { Member } from "../_shared/types.ts";

const ERROR_MESSAGES: Record<string, string> = {
  MEMBER_NOT_FOUND: "ไม่พบสมาชิกหรือบัญชีถูกระงับ",
  FORBIDDEN: "ไม่มีสิทธิ์ทำรายการนี้",
  DEBT_NOT_FOUND: "ไม่พบรายการหนี้",
  DEBT_LOCKED: "รายการนี้ถูกพัก ปิด หรืออยู่ระหว่างขอลบ",
  INVALID_AMOUNT: "จำนวนเงินไม่ถูกต้อง",
  AMOUNT_TOO_LARGE: "จำนวนเงินเกินกำหนด",
  AMOUNT_EXCEEDS_BALANCE: "จำนวนเงินเกินยอดคงเหลือ",
  DEBT_SETTLED: "รายการนี้ปิดยอดแล้ว",
  PENDING_EXISTS: "มีคำขอชำระที่รอยืนยันอยู่แล้ว",
  PENDING_SETTLEMENT: "มีคำขอชำระค้างอยู่ ต้องเคลียร์ก่อน",
  ALREADY_HANDLED: "รายการนี้ถูกดำเนินการไปแล้ว",
  SELF_CONFIRM: "ต้องให้อีกฝ่ายเป็นคนยืนยัน",
  SELF_RESPONSE: "ต้องให้อีกฝ่ายเป็นคนตอบ",
  REQUEST_NOT_FOUND: "ไม่พบคำขอ",
  ALREADY_REQUESTED: "มีคำขอที่รออยู่แล้ว",
  ALREADY_DISPUTED: "มีข้อโต้แย้งค้างอยู่แล้ว",
  INVALID_DIRECTION: "ทิศทางหนี้ไม่ถูกต้อง",
  SAME_MEMBER: "เลือกคู่กรณีซ้ำกับตัวเองไม่ได้",
  OTHER_NOT_FOUND: "ไม่พบสมาชิกที่เลือก",
  INVALID_INVITE_CODE: "รหัสเชิญไม่ถูกต้อง",
  INVITE_CODE_REQUIRED: "กรุณากรอกรหัสเชิญ",
  NAME_TAKEN: "ชื่อนี้ถูกใช้แล้ว ลองใช้ชื่ออื่น",
  FAMILY_FULL: "ครอบครัวนี้มีสมาชิกครบแล้ว",
  INVALID_TYPE: "ประเภทรายการไม่ถูกต้อง",
  NOT_FOUND: "ไม่พบข้อมูล",
};

function errorKey(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  return raw.split("\n")[0].trim() || "UNKNOWN";
}

function rpcError(error: unknown): Response {
  const key = errorKey(error);
  return fail(key, ERROR_MESSAGES[key] ?? "เกิดข้อผิดพลาด กรุณาลองใหม่", 400);
}

type Sb = ReturnType<typeof db>;

async function getMember(sb: Sb, id: string): Promise<Member | null> {
  const { data } = await sb.from("members").select("*").eq("id", id).maybeSingle();
  return (data as Member) ?? null;
}

async function totalBetween(sb: Sb, a: string, b: string): Promise<number> {
  const { data } = await sb
    .from("debt_balances")
    .select("balance, creditor_id, debtor_id")
    .or(`and(creditor_id.eq.${a},debtor_id.eq.${b}),and(creditor_id.eq.${b},debtor_id.eq.${a})`)
    .eq("status", "active");
  return (data ?? []).reduce((sum: number, row: { balance: number | string }) => sum + Number(row.balance), 0);
}

// Pre-RPC bootstrap: six parallel queries, same shape as fn_bootstrap.
async function bootstrapFallback(sb: Sb, me: Member): Promise<Record<string, unknown>> {
  const [familyRes, membersRes, categoriesRes, summaryRes, unreadRes, notifRes] = await Promise.all([
    sb.from("families").select("id, name, invite_code").eq("id", me.family_id).single(),
    sb.from("members").select("id, display_name, picture_url, role, status")
      .eq("family_id", me.family_id).order("created_at"),
    sb.from("categories").select("*").eq("family_id", me.family_id).order("sort_order"),
    sb.rpc("fn_summary", { p_member: me.id }),
    sb.from("notifications").select("id", { count: "exact", head: true })
      .eq("member_id", me.id).is("read_at", null),
    sb.from("notifications").select("*").eq("member_id", me.id)
      .order("created_at", { ascending: false }).limit(20),
  ]);

  const family = familyRes.data ?? null;
  if (family && me.role !== "admin") delete (family as Record<string, unknown>).invite_code;

  return {
    member: me,
    family,
    members: membersRes.data ?? [],
    categories: categoriesRes.data ?? [],
    summary: summaryRes.data ?? null,
    unread: unreadRes.count ?? 0,
    notifications: notifRes.data ?? [],
    today: bangkokToday(),
    recent_transactions: [],
  };
}

async function notify(
  sb: Sb,
  member: Member | null,
  kind: string,
  payload: Record<string, unknown>,
  messages: unknown[] = [],
  skipInsert = false,
): Promise<void> {
  if (!member) return;
  if (!skipInsert) await sb.from("notifications").insert({ member_id: member.id, kind, payload });
  if (messages.length) {
    await pushMessage(member.line_user_id, messages);
  }
}

function mapTx(row: Record<string, unknown>): Record<string, unknown> {
  const cat = row.categories as { name?: string } | null;
  const { categories: _categories, ...rest } = row;
  return { ...rest, category_name: cat?.name ?? null };
}

Deno.serve(async (req) => {
  const preflight = handleOptions(req);
  if (preflight) return preflight;

  if (req.method !== "POST") {
    return fail("METHOD_NOT_ALLOWED", "ใช้ POST เท่านั้น", 405);
  }

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return fail("UNAUTHORIZED", "ไม่พบ token", 401);

  const profile = await verifyIdToken(token);
  if (!profile) return fail("INVALID_TOKEN", "token ไม่ถูกต้องหรือหมดอายุ", 401);

  let body: { action?: string; payload?: Record<string, unknown> };
  try {
    body = await req.json();
  } catch {
    return fail("BAD_JSON", "รูปแบบข้อมูลไม่ถูกต้อง", 400);
  }

  const action = body.action ?? "bootstrap";
  const p = body.payload ?? {};
  const sb = db();

  const { data: memberRow } = await sb
    .from("members")
    .select("*")
    .eq("line_user_id", profile.userId)
    .maybeSingle();

  let member = (memberRow as Member | null) ?? null;

  // ---- register is the only action allowed before membership ----
  if (action === "auth.register") {
    try {
      const code = String(p.code ?? "").trim();
      const name = String(p.name ?? "").trim() || profile.displayName;
      const { data, error } = await sb.rpc("fn_register", {
        p_line_user: profile.userId,
        p_name: name,
        p_picture: profile.pictureUrl,
        p_code: code,
      });
      if (error) return rpcError(error);
      member = (data?.member as Member) ?? null;
      return ok({ registered: true, member, family: data?.family ?? null });
    } catch (e) {
      log("register", e);
      return rpcError(e);
    }
  }

  if (!member) {
    return jsonResponse({
      ok: false,
      code: "NOT_REGISTERED",
      message: "ยังไม่ได้ผูกบัญชี",
      profile: { name: profile.displayName, picture: profile.pictureUrl },
    });
  }

  if (member.status !== "active") {
    return fail("SUSPENDED", "บัญชีนี้ถูกระงับการใช้งาน", 403);
  }

  const me = member;

  try {
    switch (action) {
      // ------------------------------------------------------------
      // bootstrap
      // ------------------------------------------------------------
      case "bootstrap": {
        const boot = await sb.rpc("fn_bootstrap", { p_member: me.id });
        if (!boot.error && boot.data) return ok(boot.data);
        log("bootstrap", boot.error ?? "fn_bootstrap returned no data");
        return ok(await bootstrapFallback(sb, me));
      }

      // ------------------------------------------------------------
      // transactions
      // ------------------------------------------------------------
      case "tx.create": {
        const type = String(p.type ?? "expense");
        if (!["income", "expense"].includes(type)) return fail("INVALID_TYPE", ERROR_MESSAGES.INVALID_TYPE);
        const amount = asNumber(p.amount);
        if (amount <= 0 || amount > 1000000) return fail("INVALID_AMOUNT", ERROR_MESSAGES.INVALID_AMOUNT);

        const clientRequestId = p.clientRequestId ? String(p.clientRequestId) : null;
        if (clientRequestId) {
          const { data: existing } = await sb.from("transactions")
            .select("*, categories(name)")
            .eq("client_request_id", clientRequestId)
            .eq("member_id", me.id)
            .maybeSingle();
          if (existing) return ok({ transaction: mapTx(existing), duplicate: true });
        }

        const { data, error } = await sb.from("transactions").insert({
          family_id: me.family_id,
          member_id: me.id,
          type,
          amount,
          category_id: p.categoryId ? String(p.categoryId) : null,
          account: p.account ? String(p.account) : null,
          note: p.note ? String(p.note).slice(0, 500) : null,
          tx_date: p.date ? String(p.date) : bangkokToday(),
          source: p.source === "chat" ? "chat" : "liff",
          client_request_id: clientRequestId,
        }).select("*, categories(name)").single();

        if (error) {
          if (error.code === "23505" && clientRequestId) {
            const { data: existing } = await sb.from("transactions")
              .select("*, categories(name)")
              .eq("client_request_id", clientRequestId)
              .eq("member_id", me.id)
              .maybeSingle();
            if (existing) return ok({ transaction: mapTx(existing), duplicate: true });
          }
          return fail("TX_CREATE_FAILED", error.message, 400);
        }
        return ok({ transaction: mapTx(data) });
      }

      case "tx.list": {
        const limit = Math.min(Math.max(asNumber(p.limit, 30), 1), 100);
        const offset = Math.max(asNumber(p.offset, 0), 0);
        let query = sb.from("transactions")
          .select("*, categories(name)", { count: "exact" })
          .eq("member_id", me.id)
          .is("deleted_at", null)
          .order("tx_date", { ascending: false })
          .order("created_at", { ascending: false })
          .range(offset, offset + limit - 1);

        if (p.type && p.type !== "all") query = query.eq("type", String(p.type));
        if (p.from) query = query.gte("tx_date", String(p.from));
        if (p.to) query = query.lte("tx_date", String(p.to));
        if (p.categoryId) query = query.eq("category_id", String(p.categoryId));

        const { data, error, count } = await query;
        if (error) return fail("TX_LIST_FAILED", error.message, 400);
        return ok({ transactions: (data ?? []).map(mapTx), total: count ?? 0 });
      }

      case "tx.get": {
        const id = String(p.id ?? "");
        const { data } = await sb.from("transactions")
          .select("*, categories(name)")
          .eq("id", id)
          .eq("member_id", me.id)
          .is("deleted_at", null)
          .maybeSingle();
        if (!data) return fail("NOT_FOUND", ERROR_MESSAGES.NOT_FOUND, 404);
        return ok({ transaction: mapTx(data) });
      }

      case "tx.update": {
        const id = String(p.id ?? "");
        const amount = asNumber(p.amount);
        if (p.amount !== undefined && (amount <= 0 || amount > 1000000)) {
          return fail("INVALID_AMOUNT", ERROR_MESSAGES.INVALID_AMOUNT);
        }
        const patch: Record<string, unknown> = {};
        if (p.type !== undefined) {
          if (!["income", "expense"].includes(String(p.type))) return fail("INVALID_TYPE", ERROR_MESSAGES.INVALID_TYPE);
          patch.type = String(p.type);
        }
        if (p.amount !== undefined) patch.amount = amount;
        if (p.categoryId !== undefined) patch.category_id = p.categoryId ? String(p.categoryId) : null;
        if (p.account !== undefined) patch.account = p.account ? String(p.account) : null;
        if (p.note !== undefined) patch.note = p.note ? String(p.note).slice(0, 500) : null;
        if (p.date !== undefined) patch.tx_date = String(p.date);

        const { data, error } = await sb.from("transactions")
          .update(patch)
          .eq("id", id)
          .eq("member_id", me.id)
          .is("deleted_at", null)
          .select("*, categories(name)")
          .maybeSingle();
        if (error) return fail("TX_UPDATE_FAILED", error.message, 400);
        if (!data) return fail("NOT_FOUND", ERROR_MESSAGES.NOT_FOUND, 404);
        return ok({ transaction: mapTx(data) });
      }

      case "tx.delete": {
        const id = String(p.id ?? "");
        const { data, error } = await sb.from("transactions")
          .update({ deleted_at: new Date().toISOString() })
          .eq("id", id)
          .eq("member_id", me.id)
          .is("deleted_at", null)
          .select("id")
          .maybeSingle();
        if (error) return fail("TX_DELETE_FAILED", error.message, 400);
        if (!data) return fail("NOT_FOUND", ERROR_MESSAGES.NOT_FOUND, 404);
        return ok({ deleted: true });
      }

      // ------------------------------------------------------------
      // debts
      // ------------------------------------------------------------
      case "debt.create": {
        const otherId = String(p.otherMemberId ?? "");
        const other = await getMember(sb, otherId);
        if (!other || other.family_id !== me.family_id) return fail("OTHER_NOT_FOUND", ERROR_MESSAGES.OTHER_NOT_FOUND);

        const direction = String(p.direction ?? "i_owe");
        const { data, error } = await sb.rpc("fn_create_debt", {
          p_actor: me.id,
          p_other: otherId,
          p_direction: direction,
          p_amount: asNumber(p.amount),
          p_title: p.title ? String(p.title).slice(0, 200) : null,
          p_note: p.note ? String(p.note).slice(0, 500) : null,
          p_due: p.dueDate ? String(p.dueDate) : null,
        });
        if (error) return rpcError(error);

        const total = await totalBetween(sb, me.id, other.id);
        const viewerIsDebtor = direction === "owed_to_me";
        await notify(sb, other, "debt_created", {
          debt_id: data.debt_id,
          amount: asNumber(p.amount),
          direction,
        }, [
          flexDebtCreated({
            actorName: me.display_name,
            viewerIsDebtor,
            amount: asNumber(p.amount),
            title: String(p.title ?? "ไม่ระบุ"),
            dueDate: p.dueDate ? String(p.dueDate) : null,
            totalWithActor: total,
            debtId: data.debt_id,
          }),
        ]);

        return ok({ debt: data });
      }

      case "debt.list": {
        const tab = String(p.tab ?? "all");
        // ดึงเฉพาะรายการที่ผู้ใช้เป็นคู่กรณี (ไม่เปิดเผยหนี้ของคนอื่นในครอบครัว)
        const { data, error } = await sb.from("debt_balances").select("*")
          .eq("family_id", me.family_id)
          .or(`creditor_id.eq.${me.id},debtor_id.eq.${me.id}`)
          .order("updated_at", { ascending: false })
          .limit(500);
        if (error) return fail("DEBT_LIST_FAILED", error.message, 400);

        const all = (data ?? []) as Array<Record<string, any>>;
        const filtered = all.filter((d) => {
          if (tab === "owed_to_me") return d.creditor_id === me.id && d.status !== "cancelled";
          if (tab === "i_owe") return d.debtor_id === me.id && d.status !== "cancelled";
          if (tab === "pending") {
            return d.status === "disputed" || d.status === "pending_delete" || Number(d.pending_count) > 0;
          }
          if (tab === "settled") return d.status === "settled";
          return d.status !== "cancelled";
        });

        const { data: memberRows } = await sb.from("members")
          .select("id, display_name, picture_url")
          .eq("family_id", me.family_id);
        const nameMap = new Map<string, { name: string; picture: string | null }>();
        for (const m of memberRows ?? []) {
          nameMap.set(m.id, { name: m.display_name, picture: m.picture_url });
        }

        const debts = filtered.map((d: Record<string, unknown>) => {
          const receivable = d.creditor_id === me.id;
          const otherId = receivable ? d.debtor_id : d.creditor_id;
          const other = nameMap.get(String(otherId)) ?? { name: "ไม่ทราบชื่อ", picture: null };
          return {
            ...d,
            direction: receivable ? "receivable" : "payable",
            counterparty_id: otherId,
            counterparty_name: other.name,
            counterparty_picture: other.picture,
            is_party: d.creditor_id === me.id || d.debtor_id === me.id,
          };
        });

        return ok({ debts });
      }

      case "debt.detail": {
        const id = String(p.id ?? "");
        const { data, error } = await sb.rpc("fn_debt_detail", { p_member: me.id, p_debt: id });
        if (error) return rpcError(error);
        return ok(data);
      }

      case "debt.addCharge": {
        const debtId = String(p.debtId ?? "");
        const amount = asNumber(p.amount);
        const { data, error } = await sb.rpc("fn_add_charge", {
          p_actor: me.id,
          p_debt: debtId,
          p_amount: amount,
          p_note: p.note ? String(p.note).slice(0, 500) : null,
        });
        if (error) return rpcError(error);

        const detailRes = await sb.rpc("fn_debt_detail", { p_member: me.id, p_debt: debtId });
        const detail = detailRes.data as Record<string, any> | null;
        const otherId = detail?.debt?.creditor_id === me.id ? detail?.debt?.debtor_id : detail?.debt?.creditor_id;
        const other = otherId ? await getMember(sb, String(otherId)) : null;
        await notify(sb, other, "charge_added", { debt_id: debtId, amount }, [
          flexSimple({
            title: "มียอดเพิ่ม",
            bodyText: `${me.display_name} เพิ่มยอด ${amount.toLocaleString("th-TH")} บาท\nคงเหลือใหม่ ${Number(data?.balance ?? 0).toLocaleString("th-TH")} บาท`,
            color: "#EA580C",
          }),
        ]);
        return ok({ balance: data?.balance ?? null });
      }

      // ------------------------------------------------------------
      // settlement
      // ------------------------------------------------------------
      case "settle.request": {
        const debtId = String(p.debtId ?? "");
        const amount = asNumber(p.amount);
        const clientRequestId = p.clientRequestId ? String(p.clientRequestId) : null;

        const { data, error } = await sb.rpc("fn_request_settlement", {
          p_actor: me.id,
          p_debt: debtId,
          p_amount: amount,
          p_note: p.note ? String(p.note).slice(0, 500) : null,
          p_slip: p.slipPath ? String(p.slipPath) : null,
          p_client: clientRequestId,
        });
        if (error) return rpcError(error);

        const detailRes = await sb.rpc("fn_debt_detail", { p_member: me.id, p_debt: debtId });
        const detail = detailRes.data as Record<string, any> | null;
        const debt = detail?.debt;
        const otherId = debt?.creditor_id === me.id ? debt?.debtor_id : debt?.creditor_id;
        const other = otherId ? await getMember(sb, String(otherId)) : null;

        await notify(sb, other, "settle_request", {
          debt_id: debtId,
          entry_id: data?.entry_id,
          amount,
        }, data?.duplicate ? [] : [
          flexSettlementRequest({
            actorName: me.display_name,
            amount,
            balance: Number(data?.balance ?? debt?.balance ?? 0),
            balanceAfter: Number(data?.balance_after ?? 0),
            title: String(debt?.title ?? "ไม่ระบุ"),
            note: p.note ? String(p.note) : null,
            entryId: String(data?.entry_id),
            debtId,
          }),
        ], Boolean(data?.duplicate));

        return ok(data);
      }

      case "settle.respond": {
        const entryId = String(p.entryId ?? "");
        const approve = Boolean(p.approve);
        const { data, error } = await sb.rpc("fn_respond_settlement", {
          p_actor: me.id,
          p_entry: entryId,
          p_approve: approve,
          p_reason: p.reason ? String(p.reason).slice(0, 500) : null,
        });
        if (error) return rpcError(error);

        const requester = await getMember(sb, String(data?.requested_by));
        await notify(sb, requester, approve ? "settle_approved" : "settle_rejected", {
          debt_id: data?.debt_id,
          amount: data?.amount,
        }, [
          flexSettlementResult({
            approved: approve,
            actorName: me.display_name,
            amount: asNumber(data?.amount),
            balance: asNumber(data?.balance),
            debtStatus: String(data?.debt_status ?? "active"),
            debtId: String(data?.debt_id),
          }),
        ]);

        return ok(data);
      }

      case "settle.cancel": {
        const entryId = String(p.entryId ?? "");
        const { data, error } = await sb.rpc("fn_cancel_settlement", {
          p_actor: me.id,
          p_entry: entryId,
        });
        if (error) return rpcError(error);

        const detailRes = await sb.rpc("fn_debt_detail", { p_member: me.id, p_debt: data?.debt_id });
        const detail = detailRes.data as Record<string, any> | null;
        const otherId = detail?.debt?.creditor_id === me.id ? detail?.debt?.debtor_id : detail?.debt?.creditor_id;
        const other = otherId ? await getMember(sb, String(otherId)) : null;
        await notify(sb, other, "settle_cancelled", { debt_id: data?.debt_id }, [
          flexSimple({
            title: "คำขอชำระถูกยกเลิก",
            bodyText: `${me.display_name} ยกเลิกคำขอชำระเงิน`,
            color: "#6B7280",
          }),
        ]);

        return ok(data);
      }

      // ------------------------------------------------------------
      // delete / dispute
      // ------------------------------------------------------------
      case "debt.requestDelete": {
        const debtId = String(p.debtId ?? "");
        const { data, error } = await sb.rpc("fn_request_delete", {
          p_actor: me.id,
          p_debt: debtId,
          p_reason: p.reason ? String(p.reason).slice(0, 500) : null,
        });
        if (error) return rpcError(error);

        const detailRes = await sb.rpc("fn_debt_detail", { p_member: me.id, p_debt: debtId });
        const detail = detailRes.data as Record<string, any> | null;
        const debt = detail?.debt;
        const otherId = debt?.creditor_id === me.id ? debt?.debtor_id : debt?.creditor_id;
        const other = otherId ? await getMember(sb, String(otherId)) : null;

        if (data?.instant) {
          await notify(sb, other, "debt_deleted_instant", { debt_id: debtId }, [
            flexSimple({
              title: "รายการถูกลบแล้ว",
              bodyText: `${me.display_name} ลบรายการ ${debt?.title ?? ""} ภายในเวลาที่กำหนด`,
              color: "#6B7280",
            }),
          ]);
        } else {
          await notify(sb, other, "delete_request", { debt_id: debtId, request_id: data?.request_id }, [
            flexDeleteRequest({
              actorName: me.display_name,
              amount: asNumber(debt?.balance),
              title: String(debt?.title ?? "ไม่ระบุ"),
              reason: p.reason ? String(p.reason) : null,
              requestId: String(data?.request_id),
              debtId,
            }),
          ]);
        }

        return ok(data);
      }

      case "debt.respondDelete": {
        const requestId = String(p.requestId ?? "");
        const approve = Boolean(p.approve);
        const { data, error } = await sb.rpc("fn_respond_delete", {
          p_actor: me.id,
          p_request: requestId,
          p_approve: approve,
          p_reason: p.reason ? String(p.reason).slice(0, 500) : null,
        });
        if (error) return rpcError(error);

        const detailRes = await sb.rpc("fn_debt_detail", { p_member: me.id, p_debt: data?.debt_id });
        const detail = detailRes.data as Record<string, any> | null;
        const otherId = detail?.debt?.creditor_id === me.id ? detail?.debt?.debtor_id : detail?.debt?.creditor_id;
        const other = otherId ? await getMember(sb, String(otherId)) : null;
        await notify(sb, other, approve ? "delete_approved" : "delete_rejected", {
          debt_id: data?.debt_id,
        }, [
          flexDeleteResult({
            approved: approve,
            actorName: me.display_name,
            amount: asNumber(detail?.debt?.balance),
            title: String(detail?.debt?.title ?? "ไม่ระบุ"),
            debtId: String(data?.debt_id),
          }),
        ]);

        return ok(data);
      }

      case "debt.dispute": {
        const debtId = String(p.debtId ?? "");
        const { data, error } = await sb.rpc("fn_dispute_debt", {
          p_actor: me.id,
          p_debt: debtId,
          p_reason: p.reason ? String(p.reason).slice(0, 500) : null,
        });
        if (error) return rpcError(error);

        const detailRes = await sb.rpc("fn_debt_detail", { p_member: me.id, p_debt: debtId });
        const detail = detailRes.data as Record<string, any> | null;
        const debt = detail?.debt;
        const otherId = debt?.creditor_id === me.id ? debt?.debtor_id : debt?.creditor_id;
        const other = otherId ? await getMember(sb, String(otherId)) : null;

        const recipients: Member[] = [];
        if (other) recipients.push(other);
        const { data: admins } = await sb.from("members")
          .select("*")
          .eq("family_id", me.family_id)
          .eq("role", "admin")
          .eq("status", "active");
        for (const a of admins ?? []) {
          if (a.id !== me.id && a.id !== other?.id) recipients.push(a as Member);
        }

        for (const r of recipients) {
          await notify(sb, r, "dispute_notice", { debt_id: debtId }, [
            flexDisputeNotice({
              actorName: me.display_name,
              amount: asNumber(debt?.balance),
              title: String(debt?.title ?? "ไม่ระบุ"),
              reason: p.reason ? String(p.reason) : null,
              debtId,
            }),
          ]);
        }

        return ok(data);
      }

      case "debt.resolveDispute": {
        if (me.role !== "admin") return fail("FORBIDDEN", ERROR_MESSAGES.FORBIDDEN, 403);
        const requestId = String(p.requestId ?? "");
        const decision = p.decision === "cancel" ? "cancel" : "keep";
        const { data, error } = await sb.rpc("fn_resolve_dispute", {
          p_actor: me.id,
          p_request: requestId,
          p_decision: decision,
        });
        if (error) return rpcError(error);

        const detailRes = await sb.rpc("fn_debt_detail", { p_member: me.id, p_debt: data?.debt_id });
        const detail = detailRes.data as Record<string, any> | null;
        const parties = [detail?.creditor, detail?.debtor].filter(Boolean) as Array<{ id: string; name: string }>;
        for (const party of parties) {
          const m = await getMember(sb, party.id);
          await notify(sb, m, "dispute_resolved", { debt_id: data?.debt_id }, [
            flexDisputeResolved({
              decision,
              title: String(detail?.debt?.title ?? "ไม่ระบุ"),
              amount: asNumber(detail?.debt?.balance),
              adminName: me.display_name,
              debtId: String(data?.debt_id),
            }),
          ]);
        }

        return ok(data);
      }

      // ------------------------------------------------------------
      // summary / notifications
      // ------------------------------------------------------------
      case "summary.get": {
        const { data, error } = await sb.rpc("fn_summary", { p_member: me.id });
        if (error) return rpcError(error);
        return ok(data);
      }

      case "notif.list": {
        const { data } = await sb.from("notifications").select("*")
          .eq("member_id", me.id).order("created_at", { ascending: false }).limit(50);
        return ok({ notifications: data ?? [] });
      }

      case "notif.read": {
        await sb.from("notifications").update({ read_at: new Date().toISOString() })
          .eq("member_id", me.id).is("read_at", null);
        return ok({ read: true });
      }

      // ------------------------------------------------------------
      // admin
      // ------------------------------------------------------------
      case "admin.members": {
        if (me.role !== "admin") return fail("FORBIDDEN", ERROR_MESSAGES.FORBIDDEN, 403);
        const { data } = await sb.from("members").select("*")
          .eq("family_id", me.family_id).order("created_at");
        return ok({ members: data ?? [] });
      }

      case "admin.suspend": {
        if (me.role !== "admin") return fail("FORBIDDEN", ERROR_MESSAGES.FORBIDDEN, 403);
        const targetId = String(p.memberId ?? "");
        if (targetId === me.id) return fail("FORBIDDEN", "ไม่สามารถระงับบัญชีตัวเองได้", 400);
        const status = p.status === "suspended" ? "suspended" : "active";
        const { data, error } = await sb.from("members").update({ status })
          .eq("id", targetId).eq("family_id", me.family_id).select("id, status").maybeSingle();
        if (error) return fail("ADMIN_FAILED", error.message, 400);
        if (!data) return fail("NOT_FOUND", ERROR_MESSAGES.NOT_FOUND, 404);
        return ok({ member: data });
      }

      case "admin.disputes": {
        if (me.role !== "admin") return fail("FORBIDDEN", ERROR_MESSAGES.FORBIDDEN, 403);
        const [reqRes, debtRes, memberRes] = await Promise.all([
          sb.from("debt_requests").select("*").eq("kind", "dispute").eq("status", "pending")
            .order("created_at", { ascending: true }).limit(200),
          sb.from("debt_balances").select("*").eq("family_id", me.family_id).limit(1000),
          sb.from("members").select("id, display_name").eq("family_id", me.family_id),
        ]);
        const debtMap = new Map<string, any>();
        for (const d of debtRes.data ?? []) debtMap.set(d.id, d);
        const memberMap = new Map<string, string>();
        for (const m of memberRes.data ?? []) memberMap.set(m.id, m.display_name);
        const disputes = (reqRes.data ?? [])
          .filter((r: any) => debtMap.has(r.debt_id))
          .map((r: any) => ({
            ...r,
            requested_by_name: memberMap.get(r.requested_by) ?? "ไม่ทราบชื่อ",
            debt: debtMap.get(r.debt_id),
          }));
        return ok({ disputes });
      }

      case "admin.export": {
        if (me.role !== "admin") return fail("FORBIDDEN", ERROR_MESSAGES.FORBIDDEN, 403);
        const debtRes = await sb.from("debt_balances").select("*").eq("family_id", me.family_id).limit(5000);
        const debtIds = (debtRes.data ?? []).map((d: { id: string }) => d.id);
        const [entryRes, txRes, memberRes] = await Promise.all([
          debtIds.length
            ? sb.from("debt_entries").select("*").in("debt_id", debtIds)
              .order("created_at", { ascending: false }).limit(20000)
            : Promise.resolve({ data: [], error: null } as any),
          sb.from("transactions").select("*").eq("family_id", me.family_id).is("deleted_at", null).limit(20000),
          sb.from("members").select("id, display_name").eq("family_id", me.family_id),
        ]);
        return ok({
          debts: debtRes.data ?? [],
          entries: entryRes.data ?? [],
          transactions: txRes.data ?? [],
          members: memberRes.data ?? [],
        });
      }

      default:
        return fail("UNKNOWN_ACTION", `ไม่รู้จัก action: ${action}`, 400);
    }
  } catch (e) {
    log("api", e);
    return fail("INTERNAL", "เกิดข้อผิดพลาดภายในระบบ กรุณาลองใหม่", 500);
  }
});
