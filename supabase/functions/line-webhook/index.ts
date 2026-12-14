import { db } from "../_shared/db.ts";
import { chatSurface, type ChatSurface } from "../_shared/chat-policy.ts";
import { diagAuthorized } from "../_shared/diag.ts";
import { env, liffUrl } from "../_shared/env.ts";
import {
  flexConfirmPending,
  flexDebtCreated,
  flexDebtList,
  flexDeleteRequest,
  flexDeleteResult,
  flexDisputeNotice,
  flexHelp,
  flexReceipt,
  flexRegisterRequired,
  flexSettlementRequest,
  flexSettlementResult,
  flexSimple,
  flexSummary,
  flexUnknown,
  flexWelcome,
} from "../_shared/flex.ts";
import { pushMessage, replyMessage, textMessage, verifySignature } from "../_shared/line.ts";
import { guessCategoryId, type Category } from "../_shared/categorize.ts";
import { findMemberByName, parseText } from "../_shared/parse.ts";
import type { Member, PendingPayload } from "../_shared/types.ts";
import { bangkokToday, canUndo, formatThaiDate, jsonResponse, log, money, parsePostback } from "../_shared/util.ts";

type Sb = ReturnType<typeof db>;

/** A bound delivery decision — every user-facing message goes through `deliver`. */
type Send = (messages: unknown[]) => Promise<void>;

/** The chat an event came from: group/room id, or the user id for 1:1. */
function eventTarget(ev: any): string | null {
  if (ev.source?.type === "group") return ev.source.groupId ?? null;
  if (ev.source?.type === "room") return ev.source.roomId ?? null;
  return ev.source?.userId ?? null;
}

/** Reply to the event; when the reply fails (expired or already-used token), push to the same target. */
async function respond(replyToken: string, target: string | null, messages: unknown[]): Promise<boolean> {
  if (!messages.length) return false;
  if (replyToken) {
    try {
      if (await replyMessage(replyToken, messages)) return true;
    } catch (e) {
      log("respond-reply", e);
    }
  }
  if (!target) return false;
  try {
    return await pushMessage(target, messages);
  } catch (e) {
    log("respond-push", e);
    return false;
  }
}

/**
 * The single delivery path for user-facing messages.
 * - `reply`: answer in the chat itself (1:1, or the room for transactions and help).
 * - `direct`: push the financial detail to the member's 1:1 chat and answer only a short notice here;
 *   if that push fails, the notice says so — never the financial details.
 * - `ignore`: send nothing, so unparsed chatter does not spam a group or room.
 */
async function deliver(
  surface: ChatSurface,
  replyToken: string,
  target: string | null,
  member: Member,
  messages: unknown[],
): Promise<void> {
  if (surface === "ignore") return;
  if (surface === "reply") {
    await respond(replyToken, target, messages);
    return;
  }
  let pushed = false;
  try {
    pushed = await pushMessage(member.line_user_id, messages);
  } catch (e) {
    log("deliver-push", e);
  }
  const notice = pushed
    ? "ส่งรายละเอียดในแชทส่วนตัวแล้ว"
    : "ส่งรายละเอียดไม่สำเร็จ กรุณาพิมพ์ใหม่อีกครั้ง";
  await respond(replyToken, target, [textMessage(notice)]);
}

function uniqById(rows: Member[]): Member[] {
  const map = new Map<string, Member>();
  for (const row of rows) map.set(row.id, row);
  return [...map.values()];
}

async function getMemberByLine(sb: Sb, lineUserId: string): Promise<Member | null> {
  const { data } = await sb.from("members").select("*")
    .eq("line_user_id", lineUserId).eq("status", "active").maybeSingle();
  return (data as Member) ?? null;
}

async function getMembers(sb: Sb, familyId: string): Promise<Member[]> {
  const { data } = await sb.from("members").select("*")
    .eq("family_id", familyId).eq("status", "active").order("created_at");
  return (data as Member[]) ?? [];
}

async function getMember(sb: Sb, id: string): Promise<Member | null> {
  const { data } = await sb.from("members").select("*").eq("id", id).maybeSingle();
  return (data as Member) ?? null;
}

async function totalBetween(sb: Sb, a: string, b: string): Promise<number> {
  const { data } = await sb.from("debt_balances").select("balance, creditor_id, debtor_id")
    .or(`and(creditor_id.eq.${a},debtor_id.eq.${b}),and(creditor_id.eq.${b},debtor_id.eq.${a})`)
    .eq("status", "active");
  return (data ?? []).reduce((sum: number, row: any) => sum + Number(row.balance), 0);
}

async function notify(
  sb: Sb,
  member: Member | null,
  kind: string,
  payload: Record<string, unknown>,
  messages: unknown[] = [],
): Promise<void> {
  if (!member) return;
  await sb.from("notifications").insert({ member_id: member.id, kind, payload });
  if (messages.length) await pushMessage(member.line_user_id, messages);
}

async function getFamilyCategories(sb: Sb, familyId: string): Promise<Category[]> {
  const { data, error } = await sb.from("categories").select("id, name, type")
    .eq("family_id", familyId).order("sort_order");
  if (error) log("getFamilyCategories", error);
  return (data as Category[]) ?? [];
}

type ChatTx = {
  txType: "income" | "expense";
  amount: number;
  note: string;
  account: string | null;
  date: string;
  categoryId: string | null;
};

/** Insert a chat transaction immediately. Returns the saved row (with categories(name)) or null. */
async function saveChatTx(sb: Sb, member: Member, tx: ChatTx): Promise<Record<string, any> | null> {
  if (!Number.isFinite(tx.amount) || tx.amount <= 0 || tx.amount > 1_000_000) return null;

  const { data, error } = await sb.from("transactions").insert({
    family_id: member.family_id,
    member_id: member.id,
    type: tx.txType,
    amount: tx.amount,
    category_id: tx.categoryId,
    account: tx.account,
    note: tx.note,
    tx_date: tx.date,
    source: "chat",
  }).select("*, categories(name)").single();

  if (error || !data) {
    if (error) log("saveChatTx", error);
    return null;
  }
  return data as Record<string, any>;
}

/** Direct-save a chat transaction and send the undoable receipt. Never returns silently. */
async function saveChatTxAndReply(
  sb: Sb,
  member: Member,
  tx: ChatTx,
  send: Send,
): Promise<void> {
  const row = await saveChatTx(sb, member, tx);
  if (!row) {
    await send([textMessage("บันทึกไม่สำเร็จ กรุณาลองใหม่")]);
    return;
  }

  await send([
    flexReceipt({
      id: row.id,
      type: row.type,
      amount: Number(row.amount),
      category_name: row.categories?.name ?? "ไม่ระบุ",
      account: row.account,
      note: row.note,
      tx_date: row.tx_date,
      created_at: row.created_at,
    }, { undo: true, saveRule: true }),
  ]);
}

async function createPending(
  sb: Sb,
  member: Member,
  payload: PendingPayload,
  send: Send,
): Promise<void> {
  await sb.from("pending_actions").delete()
    .eq("member_id", member.id).lt("expires_at", new Date().toISOString());

  const { data, error } = await sb.from("pending_actions").insert({
    member_id: member.id,
    kind: payload.kind,
    payload,
  }).select("id").single();

  if (error || !data) {
    await send([textMessage("เกิดข้อผิดพลาดในการเตรียมรายการ กรุณาลองใหม่")]);
    return;
  }
  await send([flexConfirmPending(payload, data.id)]);
}

// ------------------------------------------------------------
// text commands
// ------------------------------------------------------------
async function handleText(
  sb: Sb,
  member: Member,
  text: string,
  replyToken: string,
  target: string | null,
  sourceType: "user" | "group" | "room",
): Promise<void> {
  const members = await getMembers(sb, member.family_id);

  // Family categories are loaded at most once per text event.
  let categories: Category[] | null = null;
  const loadCategories = async (): Promise<Category[]> => {
    categories ??= await getFamilyCategories(sb, member.family_id);
    return categories;
  };

  // 1) saved shortcut with default amount, e.g. "กาแฟ".
  //    A shortcut is a transaction, so it answers in the chat itself even in a group or room.
  const { data: exactRule } = await sb.from("rules").select("*")
    .eq("member_id", member.id).eq("keyword", text).maybeSingle();

  if (exactRule?.default_amount) {
    const note = exactRule.keyword || "ไม่ระบุ";
    await saveChatTxAndReply(sb, member, {
      txType: exactRule.tx_type ?? "expense",
      amount: Number(exactRule.default_amount),
      note,
      account: exactRule.account ?? null,
      date: bangkokToday(),
      categoryId: exactRule.category_id ?? guessCategoryId(note, await loadCategories()),
    }, (messages) => deliver("reply", replyToken, target, member, messages));
    return;
  }

  const parsed = parseText(text);
  const surface = chatSurface(sourceType, parsed);
  const send: Send = (messages) => deliver(surface, replyToken, target, member, messages);

  if (!parsed) {
    await send([flexUnknown(text)]);
    return;
  }

  if (parsed.kind === "command") {
    if (parsed.command === "help") {
      await send([flexHelp()]);
      return;
    }

    if (parsed.command === "summary") {
      const { data } = await sb.rpc("fn_summary", { p_member: member.id });
      if (data) {
        await send([flexSummary(data, member.display_name)]);
      } else {
        await send([textMessage("ยังไม่มีข้อมูลสรุป")]);
      }
      return;
    }

    if (parsed.command === "debts") {
      const { data } = await sb.from("debt_balances").select("*")
        .eq("family_id", member.family_id)
        .or(`creditor_id.eq.${member.id},debtor_id.eq.${member.id}`)
        .eq("status", "active")
        .gt("balance", 0)
        .order("balance", { ascending: false })
        .limit(10);

      const nameMap = new Map<string, string>();
      for (const m of members) nameMap.set(m.id, m.display_name);

      const rows = (data ?? []).map((d: any) => {
        const receivable = d.creditor_id === member.id;
        const otherId = receivable ? d.debtor_id : d.creditor_id;
        return {
          ...d,
          direction: receivable ? "receivable" : "payable",
          counterparty_name: nameMap.get(otherId) ?? "ไม่ทราบชื่อ",
        };
      }) as any;

      await send([flexDebtList(rows)]);
      return;
    }

    if (parsed.command === "txs") {
      const { data } = await sb.from("transactions").select("*, categories(name)")
        .eq("member_id", member.id).is("deleted_at", null)
        .order("created_at", { ascending: false }).limit(8);
      if (!data?.length) {
        await send([textMessage("ยังไม่มีรายการ กดปุ่ม “บันทึกธุรกรรม” เพื่อเริ่มได้เลย")]);
        return;
      }
      const lines = data.map((t: any) => {
        const sign = t.type === "income" ? "＋" : "−";
        return `${formatThaiDate(t.tx_date)}  ${sign}${money(t.amount)}  ${t.note ?? t.categories?.name ?? ""}`;
      });
      await send([
        textMessage(`รายการล่าสุด\n\n${lines.join("\n")}\n\nเปิดดูทั้งหมด: ${liffUrl("tx.html")}`),
      ]);
      return;
    }
  }

  if (parsed.kind === "tx") {
    const { data: rule } = await sb.from("rules").select("*")
      .eq("member_id", member.id).eq("keyword", parsed.keyword).maybeSingle();
    const note = parsed.note || parsed.keyword || "ไม่ระบุ";

    await saveChatTxAndReply(sb, member, {
      txType: parsed.txType,
      amount: parsed.amount,
      note,
      account: parsed.account ?? rule?.account ?? null,
      date: parsed.date,
      categoryId: rule?.category_id ?? guessCategoryId(note, await loadCategories()),
    }, send);
    return;
  }

  if (parsed.kind === "debt_new") {
    const other = findMemberByName(parsed.otherName, members);
    if (!other || other.id === member.id) {
      await send([
        flexSimple({
          title: "ไม่พบชื่อคู่กรณี",
          bodyText: `ไม่พบ “${parsed.otherName}” ในครอบครัว\nลองพิมพ์ชื่อให้ตรงกับสมาชิก เช่น “ยืม 500 ${members.find((m) => m.id !== member.id)?.display_name ?? "นัท"}”`,
          color: "#D97706",
        }),
      ]);
      return;
    }

    await createPending(sb, member, {
      kind: "debt_new",
      direction: parsed.direction,
      amount: parsed.amount,
      other_id: other.id,
      other_name: other.display_name,
      note: parsed.note,
      due_date: null,
      source_text: text,
    }, send);
    return;
  }

  if (parsed.kind === "settle") {
    const other = findMemberByName(parsed.otherName, members);
    if (!other || other.id === member.id) {
      await send([textMessage(`ไม่พบชื่อ “${parsed.otherName}” ในครอบครัว`)]);
      return;
    }

    const receivable = parsed.role === "receive";
    const { data: debts } = await sb.from("debt_balances").select("*")
      .eq("family_id", member.family_id)
      .eq("status", "active")
      .gt("balance", 0)
      .eq("creditor_id", receivable ? member.id : other.id)
      .eq("debtor_id", receivable ? other.id : member.id)
      .order("created_at", { ascending: true })
      .limit(1);

    const debt = debts?.[0];
    if (!debt) {
      await send([
        textMessage(`ไม่พบรายการหนี้ระหว่างคุณกับ ${other.display_name}\nถ้าต้องการสร้างใหม่ พิมพ์ “${parsed.role === "pay" ? "ยืม" : "ให้ยืม"} ${parsed.amount} ${other.display_name}”`),
      ]);
      return;
    }

    await createPending(sb, member, {
      kind: "settle",
      debt_id: debt.id,
      amount: Math.min(parsed.amount, Number(debt.balance)),
      role: parsed.role,
      other_name: other.display_name,
      source_text: text,
    }, send);
  }
}

// ------------------------------------------------------------
// pending confirm
// ------------------------------------------------------------
async function handlePending(
  sb: Sb,
  member: Member,
  pendingId: string,
  mode: "ok" | "save" | "no",
  send: Send,
): Promise<void> {
  const { data: pending } = await sb.from("pending_actions").select("*")
    .eq("id", pendingId).eq("member_id", member.id).maybeSingle();

  if (!pending) {
    await send([textMessage("รายการนี้หมดอายุแล้ว กรุณาพิมพ์ใหม่อีกครั้ง")]);
    return;
  }
  if (new Date(pending.expires_at).getTime() < Date.now()) {
    await sb.from("pending_actions").delete().eq("id", pendingId);
    await send([textMessage("รายการนี้หมดอายุแล้ว กรุณาพิมพ์ใหม่อีกครั้ง")]);
    return;
  }

  if (mode === "no") {
    await sb.from("pending_actions").delete().eq("id", pendingId);
    await send([textMessage("ยกเลิกแล้ว ✅")]);
    return;
  }

  const payload = pending.payload as PendingPayload;
  await sb.from("pending_actions").delete().eq("id", pendingId);

  if (payload.kind === "tx") {
    const { data: tx, error } = await sb.from("transactions").insert({
      family_id: member.family_id,
      member_id: member.id,
      type: payload.tx_type,
      amount: payload.amount,
      category_id: payload.category_id,
      account: payload.account,
      note: payload.note,
      tx_date: payload.tx_date,
      source: "chat",
    }).select("*, categories(name)").single();

    if (error || !tx) {
      await send([textMessage("บันทึกไม่สำเร็จ กรุณาลองใหม่")]);
      return;
    }

    if (mode === "save" && payload.keyword && payload.keyword.length <= 60) {
      await sb.from("rules").upsert({
        member_id: member.id,
        keyword: payload.keyword,
        intent: "tx",
        tx_type: payload.tx_type,
        category_id: payload.category_id,
        account: payload.account,
        default_amount: payload.amount,
      }, { onConflict: "member_id,keyword" });
    }

    const cat = tx.categories?.name ?? payload.category_name;
    await send([
      flexReceipt({
        id: tx.id,
        type: tx.type,
        amount: Number(tx.amount),
        category_name: cat,
        account: tx.account,
        note: tx.note,
        tx_date: tx.tx_date,
        created_at: tx.created_at,
      }),
    ]);
    return;
  }

  if (payload.kind === "debt_new") {
    const { data, error } = await sb.rpc("fn_create_debt", {
      p_actor: member.id,
      p_other: payload.other_id,
      p_direction: payload.direction,
      p_amount: payload.amount,
      p_title: payload.note || "ไม่ระบุ",
      p_note: payload.note || null,
      p_due: payload.due_date,
    });
    if (error) {
      await send([textMessage(`สร้างรายการไม่สำเร็จ: ${error.message}`)]);
      return;
    }

    const other = await getMember(sb, payload.other_id);
    const total = await totalBetween(sb, member.id, other?.id ?? payload.other_id);
    const viewerIsDebtor = payload.direction === "i_owe";
    const flex = flexDebtCreated({
      actorName: member.display_name,
      viewerIsDebtor,
      amount: payload.amount,
      title: payload.note || "ไม่ระบุ",
      dueDate: payload.due_date,
      totalWithActor: total,
      debtId: data.debt_id,
    });

    if (other) {
      await notify(sb, other, "debt_created", {
        debt_id: data.debt_id,
        amount: payload.amount,
        direction: payload.direction,
      }, [
        flexDebtCreated({
          actorName: member.display_name,
          viewerIsDebtor: payload.direction === "owed_to_me",
          amount: payload.amount,
          title: payload.note || "ไม่ระบุ",
          dueDate: payload.due_date,
          totalWithActor: total,
          debtId: data.debt_id,
        }),
      ]);
    }

    await send([flex]);
    return;
  }

  if (payload.kind === "settle") {
    const { data, error } = await sb.rpc("fn_request_settlement", {
      p_actor: member.id,
      p_debt: payload.debt_id,
      p_amount: payload.amount,
      p_note: null,
      p_slip: null,
      p_client: null,
    });
    if (error) {
      await send([textMessage(`ส่งคำขอไม่สำเร็จ: ${error.message}`)]);
      return;
    }

    const detailRes = await sb.rpc("fn_debt_detail", { p_member: member.id, p_debt: payload.debt_id });
    const detail = detailRes.data as any;
    const debt = detail?.debt;
    const otherId = debt?.creditor_id === member.id ? debt?.debtor_id : debt?.creditor_id;
    const other = otherId ? await getMember(sb, otherId) : null;

    if (other) {
      await notify(sb, other, "settle_request", {
        debt_id: payload.debt_id,
        entry_id: data?.entry_id,
        amount: payload.amount,
      }, [
        flexSettlementRequest({
          actorName: member.display_name,
          amount: payload.amount,
          balance: Number(data?.balance ?? debt?.balance ?? 0),
          balanceAfter: Number(data?.balance_after ?? 0),
          title: String(debt?.title ?? "ไม่ระบุ"),
          note: null,
          entryId: String(data?.entry_id),
          debtId: payload.debt_id,
        }),
      ]);
    }

    await send([
      flexSimple({
        title: "ส่งคำขอชำระแล้ว",
        bodyText: `รอ ${other?.display_name ?? payload.other_name} ยืนยันว่าลูกค้าได้รับเงิน\nยอดจะลดเมื่ออีกฝ่ายกดยืนยันเท่านั้น`,
        color: "#D97706",
      }),
    ]);
  }
}

// ------------------------------------------------------------
// postbacks
// ------------------------------------------------------------
async function handlePostback(sb: Sb, member: Member, data: string, replyToken: string, target: string | null): Promise<void> {
  // Postbacks answer in the chat they were tapped in (the room for receipts, 1:1 for pushed cards).
  const send: Send = (messages) => deliver("reply", replyToken, target, member, messages);

  const p = parsePostback(data);
  const act = p.act ?? "";

  if (act === "help") {
    await send([flexHelp()]);
    return;
  }

  if (act === "summary") {
    const { data: s } = await sb.rpc("fn_summary", { p_member: member.id });
    await send(s ? [flexSummary(s, member.display_name)] : [textMessage("ยังไม่มีข้อมูล")]);
    return;
  }

  if (act.startsWith("pend_")) {
    const mode = act === "pend_ok" ? "ok" : act === "pend_save" ? "save" : "no";
    await handlePending(sb, member, p.id, mode, send);
    return;
  }

  if (act === "tx_undo") {
    const { data: tx } = await sb.from("transactions")
      .select("id, created_at")
      .eq("id", p.id)
      .eq("member_id", member.id)
      .eq("source", "chat")
      .is("deleted_at", null)
      .maybeSingle();

    if (!tx) {
      await send([textMessage("ไม่พบรายการนี้ หรือถูกลบไปแล้ว")]);
      return;
    }
    if (!canUndo(tx.created_at)) {
      await send([textMessage("ยกเลิกได้ภายใน 5 นาทีหลังบันทึกเท่านั้น")]);
      return;
    }

    const { error } = await sb.from("transactions")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", p.id)
      .eq("member_id", member.id)
      .is("deleted_at", null);

    if (error) {
      await send([textMessage("ยกเลิกไม่สำเร็จ กรุณาลองใหม่")]);
      return;
    }
    await send([textMessage("ยกเลิกแล้ว ✅")]);
    return;
  }

  if (act === "rule_save") {
    const { data: tx } = await sb.from("transactions")
      .select("id, type, amount, note, category_id, account")
      .eq("id", p.id)
      .eq("member_id", member.id)
      .is("deleted_at", null)
      .maybeSingle();

    if (!tx) {
      await send([textMessage("ไม่พบรายการนี้ หรือถูกลบไปแล้ว")]);
      return;
    }

    const note = String(tx.note ?? "").trim();
    if (!note || note.length > 60) {
      await send([textMessage("หมายเหตุต้องไม่ว่างและยาวไม่เกิน 60 ตัวอักษร จึงจะจำคำได้")]);
      return;
    }

    const { error } = await sb.from("rules").upsert({
      member_id: member.id,
      keyword: note,
      intent: "tx",
      tx_type: tx.type,
      category_id: tx.category_id,
      account: tx.account,
      default_amount: tx.amount,
    }, { onConflict: "member_id,keyword" });

    if (error) {
      await send([textMessage("จำคำนี้ไม่สำเร็จ กรุณาลองใหม่")]);
      return;
    }
    await send([textMessage("จำคำนี้แล้ว ✅")]);
    return;
  }

  if (act === "settle_approve" || act === "settle_reject") {
    const approve = act === "settle_approve";
    const { data, error } = await sb.rpc("fn_respond_settlement", {
      p_actor: member.id,
      p_entry: p.id,
      p_approve: approve,
      p_reason: approve ? null : "ผู้รับแจ้งว่าไม่ได้รับเงิน",
    });
    if (error) {
      await send([textMessage(`ดำเนินการไม่สำเร็จ: ${error.message}`)]);
      return;
    }

    const requester = await getMember(sb, data.requested_by);
    await notify(sb, requester, approve ? "settle_approved" : "settle_rejected", {
      debt_id: data.debt_id,
      amount: data.amount,
    }, [
      flexSettlementResult({
        approved: approve,
        actorName: member.display_name,
        amount: Number(data.amount),
        balance: Number(data.balance),
        debtStatus: String(data.debt_status),
        debtId: String(data.debt_id),
      }),
    ]);

    await send([
      flexSettlementResult({
        approved: approve,
        actorName: member.display_name,
        amount: Number(data.amount),
        balance: Number(data.balance),
        debtStatus: String(data.debt_status),
        debtId: String(data.debt_id),
      }),
    ]);
    return;
  }

  if (act === "delete_approve" || act === "delete_reject") {
    const approve = act === "delete_approve";
    const { data, error } = await sb.rpc("fn_respond_delete", {
      p_actor: member.id,
      p_request: p.id,
      p_approve: approve,
      p_reason: approve ? null : "ไม่อนุมัติการลบ",
    });
    if (error) {
      await send([textMessage(`ดำเนินการไม่สำเร็จ: ${error.message}`)]);
      return;
    }

    const detailRes = await sb.rpc("fn_debt_detail", { p_member: member.id, p_debt: data.debt_id });
    const detail = detailRes.data as any;
    const otherId = detail?.debt?.creditor_id === member.id ? detail?.debt?.debtor_id : detail?.debt?.creditor_id;
    const other = otherId ? await getMember(sb, otherId) : null;

    await notify(sb, other, approve ? "delete_approved" : "delete_rejected", {
      debt_id: data.debt_id,
    }, [
      flexDeleteResult({
        approved: approve,
        actorName: member.display_name,
        amount: Number(detail?.debt?.balance ?? 0),
        title: String(detail?.debt?.title ?? "ไม่ระบุ"),
        debtId: String(data.debt_id),
      }),
    ]);

    await send([textMessage(approve ? "อนุมัติลบแล้ว ✅" : "ไม่อนุมัติการลบแล้ว")]);
    return;
  }

  if (act === "debt_dispute") {
    const { data, error } = await sb.rpc("fn_dispute_debt", {
      p_actor: member.id,
      p_debt: p.id,
      p_reason: "โต้แย้งจากปุ่มแจ้งเตือน",
    });
    if (error) {
      await send([textMessage(`โต้แย้งไม่สำเร็จ: ${error.message}`)]);
      return;
    }

    const detailRes = await sb.rpc("fn_debt_detail", { p_member: member.id, p_debt: p.id });
    const detail = detailRes.data as any;
    const otherId = detail?.debt?.creditor_id === member.id ? detail?.debt?.debtor_id : detail?.debt?.creditor_id;
    const other = otherId ? await getMember(sb, otherId) : null;

    const { data: admins } = await sb.from("members").select("*")
      .eq("family_id", member.family_id).eq("role", "admin").eq("status", "active");

    const recipients: Member[] = [];
    if (other) recipients.push(other);
    for (const a of admins ?? []) {
      if (a.id !== member.id && a.id !== other?.id) recipients.push(a as Member);
    }

    for (const r of uniqById(recipients)) {
      await notify(sb, r, "dispute_notice", { debt_id: p.id }, [
        flexDisputeNotice({
          actorName: member.display_name,
          amount: Number(detail?.debt?.balance ?? 0),
          title: String(detail?.debt?.title ?? "ไม่ระบุ"),
          reason: "โต้แย้งจากปุ่มแจ้งเตือน",
          debtId: p.id,
        }),
      ]);
    }

    await send([
      flexSimple({
        title: "ส่งข้อโต้แย้งแล้ว",
        bodyText: "หัวหน้าครอบครัวจะเข้ามาตรวจสอบ รายการนี้ถูกพักไว้ชั่วคราว",
        color: "#DC2626",
      }),
    ]);
    return;
  }

  if (act === "view") {
    await send([
      textMessage(`เปิดรายละเอียดในแอป: ${liffUrl(`debt.html?id=${p.id}`)}`),
    ]);
    return;
  }

  await send([flexHelp()]);
}

// ------------------------------------------------------------
// event router
// ------------------------------------------------------------
async function handleEvent(sb: Sb, ev: any): Promise<void> {
  const replyToken = String(ev.replyToken ?? "");
  const target = eventTarget(ev);
  const sourceType: "user" | "group" | "room" =
    ev.source?.type === "group" || ev.source?.type === "room" ? ev.source.type : "user";
  const lineUserId = typeof ev.source?.userId === "string" ? ev.source.userId : "";

  const member = lineUserId ? await getMemberByLine(sb, lineUserId) : null;

  if (ev.type === "follow") {
    if (member) {
      const { data: family } = await sb.from("families").select("name").eq("id", member.family_id).maybeSingle();
      await respond(replyToken, target, [flexWelcome(member.display_name, true, family?.name)]);
    } else {
      await respond(replyToken, target, [flexWelcome("คุณ", false)]);
    }
    return;
  }

  if (ev.type === "join") {
    await respond(replyToken, target, [flexWelcome("ครอบครัว", !!member)]);
    return;
  }

  if (ev.type === "message" && ev.message?.type === "text") {
    if (!lineUserId) {
      // Some group/room messages carry no sender id — point them at 1:1 onboarding.
      await respond(replyToken, target, [textMessage("กรุณาทักบอทในแชทส่วนตัวเพื่อผูกบัญชี: " + liffUrl("onboarding.html"))]);
      return;
    }
    if (!member) {
      await respond(replyToken, target, [flexRegisterRequired()]);
      return;
    }
    await handleText(sb, member, String(ev.message.text ?? ""), replyToken, target, sourceType);
    return;
  }

  if (ev.type === "postback") {
    if (!lineUserId || !member) {
      await respond(replyToken, target, [flexRegisterRequired()]);
      return;
    }
    await handlePostback(sb, member, String(ev.postback?.data ?? ""), replyToken, target);
    return;
  }
}

// ------------------------------------------------------------
// diagnostics (GET ?diag=1 — guarded, never echoes secret values)
// ------------------------------------------------------------

/** True when the env var resolves to a non-empty value (missing vars report false, never throw). */
function envHas(read: () => string): boolean {
  try {
    return read().length > 0;
  } catch {
    return false;
  }
}

type LineInfo = { ok: boolean; status?: number; displayName?: string };

/** LINE bot info: only `ok`, HTTP `status`, and `displayName` are reported. */
async function diagLineInfo(): Promise<LineInfo> {
  try {
    const res = await fetch("https://api.line.me/v2/bot/info", {
      headers: { Authorization: `Bearer ${env.lineAccessToken}` },
    });
    if (!res.ok) return { ok: false, status: res.status };
    const data = await res.json() as { displayName?: string };
    return { ok: true, status: res.status, displayName: data.displayName };
  } catch (e) {
    log("diag-line", e);
    return { ok: false };
  }
}

/** Health report: env presence booleans, DB ping, LINE bot info, and the 24h webhook_events count. */
async function diagReport(): Promise<Record<string, unknown>> {
  let dbOk = false;
  let webhookEvents24h: number | null = null;

  try {
    const sb = db();
    const { error } = await sb.from("families").select("id").limit(1);
    dbOk = !error;

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { count, error: countError } = await sb.from("webhook_events")
      .select("event_id", { count: "exact", head: true })
      .gte("received_at", since);
    if (!countError) webhookEvents24h = count ?? 0;
  } catch (e) {
    log("diag-db", e);
  }

  return {
    env: {
      SUPABASE_URL: envHas(() => env.supabaseUrl),
      SUPABASE_SERVICE_ROLE_KEY: envHas(() => env.serviceRoleKey),
      LINE_CHANNEL_SECRET: envHas(() => env.lineChannelSecret),
      LINE_CHANNEL_ACCESS_TOKEN: envHas(() => env.lineAccessToken),
      LIFF_ID: envHas(() => env.liffId),
    },
    db: { ok: dbOk },
    line: await diagLineInfo(),
    webhookEvents24h,
  };
}

Deno.serve(async (req) => {
  if (req.method === "GET") {
    const url = new URL(req.url);
    if (url.searchParams.get("diag") === "1") {
      const ok = diagAuthorized(req.headers.get("x-diag-secret"), {
        cron: env.cronSecret,
        mirror: env.mirrorSecret,
      });
      if (!ok) return new Response("forbidden", { status: 403 });
      return jsonResponse(await diagReport());
    }
    return new Response("line-webhook ok", { status: 200 });
  }

  if (req.method !== "POST") {
    return new Response("method not allowed", { status: 405 });
  }

  const raw = await req.text();
  const signature = req.headers.get("x-line-signature");
  const valid = await verifySignature(raw, signature);
  if (!valid) {
    return new Response("invalid signature", { status: 401 });
  }

  let body: any;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("bad json", { status: 400 });
  }

  const sb = db();
  for (const ev of body.events ?? []) {
    const eventId = ev.webhookEventId;
    if (eventId) {
      const { error } = await sb.from("webhook_events").insert({ event_id: eventId });
      if (error?.code === "23505") continue;
    }
    try {
      await handleEvent(sb, ev);
    } catch (e) {
      log("webhook-event", e);
      const target = eventTarget(ev);
      if (target) {
        try {
          await pushMessage(target, [textMessage("ขออภัย ระบบขัดข้อง กรุณาลองพิมพ์ใหม่อีกครั้ง")]);
        } catch (pushError) {
          log("webhook-apology", pushError);
        }
      }
    }
  }

  return new Response("ok", { status: 200 });
});
