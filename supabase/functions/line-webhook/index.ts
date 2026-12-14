import { db } from "../_shared/db.ts";
import { liffUrl } from "../_shared/env.ts";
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
import { bangkokToday, canUndo, formatThaiDate, log, money, parsePostback } from "../_shared/util.ts";

type Sb = ReturnType<typeof db>;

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
  const { data } = await sb.from("categories").select("id, name, type")
    .eq("family_id", familyId).order("sort_order");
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

  if (error || !data) return null;
  return data as Record<string, any>;
}

/** Direct-save a chat transaction and reply with the undoable receipt. Never returns silently. */
async function saveChatTxAndReply(
  sb: Sb,
  member: Member,
  tx: ChatTx,
  replyToken: string,
): Promise<void> {
  const row = await saveChatTx(sb, member, tx);
  if (!row) {
    await replyMessage(replyToken, [textMessage("บันทึกไม่สำเร็จ กรุณาลองใหม่")]);
    return;
  }

  await replyMessage(replyToken, [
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
  replyToken: string,
): Promise<void> {
  await sb.from("pending_actions").delete()
    .eq("member_id", member.id).lt("expires_at", new Date().toISOString());

  const { data, error } = await sb.from("pending_actions").insert({
    member_id: member.id,
    kind: payload.kind,
    payload,
  }).select("id").single();

  if (error || !data) {
    await replyMessage(replyToken, [textMessage("เกิดข้อผิดพลาดในการเตรียมรายการ กรุณาลองใหม่")]);
    return;
  }
  await replyMessage(replyToken, [flexConfirmPending(payload, data.id)]);
}

// ------------------------------------------------------------
// text commands
// ------------------------------------------------------------
async function handleText(sb: Sb, member: Member, text: string, replyToken: string): Promise<void> {
  const members = await getMembers(sb, member.family_id);

  // Family categories are loaded at most once per text event.
  let categories: Category[] | null = null;
  const loadCategories = async (): Promise<Category[]> => {
    categories ??= await getFamilyCategories(sb, member.family_id);
    return categories;
  };

  // 1) saved shortcut with default amount, e.g. "กาแฟ"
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
    }, replyToken);
    return;
  }

  const parsed = parseText(text);
  if (!parsed) {
    await replyMessage(replyToken, [flexUnknown(text)]);
    return;
  }

  if (parsed.kind === "command") {
    if (parsed.command === "help") {
      await replyMessage(replyToken, [flexHelp()]);
      return;
    }

    if (parsed.command === "summary") {
      const { data } = await sb.rpc("fn_summary", { p_member: member.id });
      if (data) {
        await replyMessage(replyToken, [flexSummary(data, member.display_name)]);
      } else {
        await replyMessage(replyToken, [textMessage("ยังไม่มีข้อมูลสรุป")]);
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

      await replyMessage(replyToken, [flexDebtList(rows)]);
      return;
    }

    if (parsed.command === "txs") {
      const { data } = await sb.from("transactions").select("*, categories(name)")
        .eq("member_id", member.id).is("deleted_at", null)
        .order("created_at", { ascending: false }).limit(8);
      if (!data?.length) {
        await replyMessage(replyToken, [textMessage("ยังไม่มีรายการ กดปุ่ม “บันทึกธุรกรรม” เพื่อเริ่มได้เลย")]);
        return;
      }
      const lines = data.map((t: any) => {
        const sign = t.type === "income" ? "＋" : "−";
        return `${formatThaiDate(t.tx_date)}  ${sign}${money(t.amount)}  ${t.note ?? t.categories?.name ?? ""}`;
      });
      await replyMessage(replyToken, [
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
    }, replyToken);
    return;
  }

  if (parsed.kind === "debt_new") {
    const other = findMemberByName(parsed.otherName, members);
    if (!other || other.id === member.id) {
      await replyMessage(replyToken, [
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
    }, replyToken);
    return;
  }

  if (parsed.kind === "settle") {
    const other = findMemberByName(parsed.otherName, members);
    if (!other || other.id === member.id) {
      await replyMessage(replyToken, [textMessage(`ไม่พบชื่อ “${parsed.otherName}” ในครอบครัว`)]);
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
      await replyMessage(replyToken, [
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
    }, replyToken);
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
  replyToken: string,
): Promise<void> {
  const { data: pending } = await sb.from("pending_actions").select("*")
    .eq("id", pendingId).eq("member_id", member.id).maybeSingle();

  if (!pending) {
    await replyMessage(replyToken, [textMessage("รายการนี้หมดอายุแล้ว กรุณาพิมพ์ใหม่อีกครั้ง")]);
    return;
  }
  if (new Date(pending.expires_at).getTime() < Date.now()) {
    await sb.from("pending_actions").delete().eq("id", pendingId);
    await replyMessage(replyToken, [textMessage("รายการนี้หมดอายุแล้ว กรุณาพิมพ์ใหม่อีกครั้ง")]);
    return;
  }

  if (mode === "no") {
    await sb.from("pending_actions").delete().eq("id", pendingId);
    await replyMessage(replyToken, [textMessage("ยกเลิกแล้ว ✅")]);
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
      await replyMessage(replyToken, [textMessage("บันทึกไม่สำเร็จ กรุณาลองใหม่")]);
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
    await replyMessage(replyToken, [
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
      await replyMessage(replyToken, [textMessage(`สร้างรายการไม่สำเร็จ: ${error.message}`)]);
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

    await replyMessage(replyToken, [flex]);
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
      await replyMessage(replyToken, [textMessage(`ส่งคำขอไม่สำเร็จ: ${error.message}`)]);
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

    await replyMessage(replyToken, [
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
async function handlePostback(sb: Sb, member: Member, data: string, replyToken: string): Promise<void> {
  const p = parsePostback(data);
  const act = p.act ?? "";

  if (act === "help") {
    await replyMessage(replyToken, [flexHelp()]);
    return;
  }

  if (act === "summary") {
    const { data: s } = await sb.rpc("fn_summary", { p_member: member.id });
    await replyMessage(replyToken, s ? [flexSummary(s, member.display_name)] : [textMessage("ยังไม่มีข้อมูล")]);
    return;
  }

  if (act.startsWith("pend_")) {
    const mode = act === "pend_ok" ? "ok" : act === "pend_save" ? "save" : "no";
    await handlePending(sb, member, p.id, mode, replyToken);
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
      await replyMessage(replyToken, [textMessage("ไม่พบรายการนี้ หรือถูกลบไปแล้ว")]);
      return;
    }
    if (!canUndo(tx.created_at)) {
      await replyMessage(replyToken, [textMessage("ยกเลิกได้ภายใน 5 นาทีหลังบันทึกเท่านั้น")]);
      return;
    }

    const { error } = await sb.from("transactions")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", p.id)
      .eq("member_id", member.id)
      .is("deleted_at", null);

    if (error) {
      await replyMessage(replyToken, [textMessage("ยกเลิกไม่สำเร็จ กรุณาลองใหม่")]);
      return;
    }
    await replyMessage(replyToken, [textMessage("ยกเลิกแล้ว ✅")]);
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
      await replyMessage(replyToken, [textMessage("ไม่พบรายการนี้ หรือถูกลบไปแล้ว")]);
      return;
    }

    const note = String(tx.note ?? "").trim();
    if (!note || note.length > 60) {
      await replyMessage(replyToken, [textMessage("หมายเหตุต้องไม่ว่างและยาวไม่เกิน 60 ตัวอักษร จึงจะจำคำได้")]);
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
      await replyMessage(replyToken, [textMessage("จำคำนี้ไม่สำเร็จ กรุณาลองใหม่")]);
      return;
    }
    await replyMessage(replyToken, [textMessage("จำคำนี้แล้ว ✅")]);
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
      await replyMessage(replyToken, [textMessage(`ดำเนินการไม่สำเร็จ: ${error.message}`)]);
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

    await replyMessage(replyToken, [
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
      await replyMessage(replyToken, [textMessage(`ดำเนินการไม่สำเร็จ: ${error.message}`)]);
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

    await replyMessage(replyToken, [textMessage(approve ? "อนุมัติลบแล้ว ✅" : "ไม่อนุมัติการลบแล้ว")]);
    return;
  }

  if (act === "debt_dispute") {
    const { data, error } = await sb.rpc("fn_dispute_debt", {
      p_actor: member.id,
      p_debt: p.id,
      p_reason: "โต้แย้งจากปุ่มแจ้งเตือน",
    });
    if (error) {
      await replyMessage(replyToken, [textMessage(`โต้แย้งไม่สำเร็จ: ${error.message}`)]);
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

    await replyMessage(replyToken, [
      flexSimple({
        title: "ส่งข้อโต้แย้งแล้ว",
        bodyText: "หัวหน้าครอบครัวจะเข้ามาตรวจสอบ รายการนี้ถูกพักไว้ชั่วคราว",
        color: "#DC2626",
      }),
    ]);
    return;
  }

  if (act === "view") {
    await replyMessage(replyToken, [
      textMessage(`เปิดรายละเอียดในแอป: ${liffUrl(`debt.html?id=${p.id}`)}`),
    ]);
    return;
  }

  await replyMessage(replyToken, [flexHelp()]);
}

// ------------------------------------------------------------
// event router
// ------------------------------------------------------------
async function handleEvent(sb: Sb, ev: any): Promise<void> {
  const lineUserId = ev.source?.userId;
  const replyToken = ev.replyToken;
  if (!lineUserId || !replyToken) return;
  if (ev.source?.type && ev.source.type !== "user") return;

  const member = await getMemberByLine(sb, lineUserId);

  if (ev.type === "follow") {
    if (member) {
      const { data: family } = await sb.from("families").select("name").eq("id", member.family_id).maybeSingle();
      await replyMessage(replyToken, [flexWelcome(member.display_name, true, family?.name)]);
    } else {
      await replyMessage(replyToken, [flexWelcome("คุณ", false)]);
    }
    return;
  }

  if (ev.type === "join") {
    await replyMessage(replyToken, [flexWelcome("ครอบครัว", !!member)]);
    return;
  }

  if (ev.type === "message" && ev.message?.type === "text") {
    if (!member) {
      await replyMessage(replyToken, [flexRegisterRequired()]);
      return;
    }
    await handleText(sb, member, String(ev.message.text ?? ""), replyToken);
    return;
  }

  if (ev.type === "postback") {
    if (!member) {
      await replyMessage(replyToken, [flexRegisterRequired()]);
      return;
    }
    await handlePostback(sb, member, String(ev.postback?.data ?? ""), replyToken);
    return;
  }
}

Deno.serve(async (req) => {
  if (req.method === "GET") return new Response("line-webhook ok", { status: 200 });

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
    }
  }

  return new Response("ok", { status: 200 });
});
