import type { Page, Route } from "@playwright/test";
import type { Debt, DebtDetail, Member, Transaction } from "../web/src/lib/types";
import {
  adminExport,
  bootstrapFor,
  categories,
  debtDetail,
  debts,
  family,
  ME_ID,
  members,
  notifications,
  summary,
  transactions as fixtureTransactions,
  OTHER_ID,
} from "./fixtures";

export interface RecordedCall {
  action: string;
  payload: Record<string, unknown>;
}

export interface ApiMock {
  /** Every API envelope request in order, including bootstrap calls. */
  calls: RecordedCall[];
  /** Replace the stateful transaction store (before navigating). */
  setTransactions(rows: Transaction[]): void;
  clearCalls(): void;
  install(page: Page): Promise<void>;
}

export const API_PATTERN = "**/functions/v1/api";

const EXTERNAL_PATTERN = /^https?:\/\/(?!127\.0\.0\.1(?::\d+)?(?:\/|$)|localhost(?::\d+)?(?:\/|$))/;

/** Stubs window.liff with a logged-in profile before any page script runs. */
export async function installLiffStub(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const profile = {
      userId: "U_TEST_USER",
      displayName: "นัท",
      pictureUrl: "",
      statusMessage: "",
    };
    (window as unknown as { liff: unknown }).liff = {
      init: () => Promise.resolve(),
      isLoggedIn: () => true,
      getIDToken: () => "test-token",
      getProfile: () => Promise.resolve(profile),
      login: () => undefined,
      logout: () => undefined,
    };
  });
}

/**
 * Replaces every non-local request with an empty deterministic response so
 * the LIFF SDK, Google Fonts, and CDN scripts never touch the real network.
 * Must be installed before the API route so the API handler wins.
 */
export async function stubExternalRequests(page: Page): Promise<void> {
  await page.route(EXTERNAL_PATTERN, async (route) => {
    const request = route.request();
    const url = request.url();
    if (url.includes("/functions/v1/")) {
      await route.fulfill({
        status: 404,
        contentType: "application/json; charset=utf-8",
        body: JSON.stringify({ ok: false, code: "UNKNOWN_ACTION" }),
      });
      return;
    }
    const type = request.resourceType();
    if (type === "script") {
      await route.fulfill({
        status: 200,
        contentType: "application/javascript; charset=utf-8",
        body: "/* external script stubbed in e2e */",
      });
      return;
    }
    if (type === "stylesheet") {
      await route.fulfill({ status: 200, contentType: "text/css; charset=utf-8", body: "" });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/octet-stream", body: "" });
  });
}

function ok(data: unknown): Record<string, unknown> {
  return { ok: true, data };
}

function failure(code: string, message: string): Record<string, unknown> {
  return { ok: false, code, message };
}

function frameUrl(route: Route): string {
  try {
    return route.request().frame()?.url() ?? "";
  } catch {
    return "";
  }
}

export function createApiMock(options: { transactions?: Transaction[] } = {}): ApiMock {
  const calls: RecordedCall[] = [];
  const transactions: Transaction[] = (options.transactions ?? fixtureTransactions).map((row) => ({
    ...row,
  }));
  let createdSeq = 0;

  function categoryName(categoryId: string | null): string | null {
    return categories.find((category) => category.id === categoryId)?.name ?? null;
  }

  function listTransactions(payload: Record<string, unknown>): {
    transactions: Transaction[];
    total: number;
  } {
    let rows = transactions.slice();
    if (payload.type === "income" || payload.type === "expense") {
      rows = rows.filter((row) => row.type === payload.type);
    }
    if (typeof payload.from === "string" && payload.from) {
      rows = rows.filter((row) => row.tx_date >= (payload.from as string));
    }
    if (typeof payload.to === "string" && payload.to) {
      rows = rows.filter((row) => row.tx_date <= (payload.to as string));
    }
    if (typeof payload.categoryId === "string" && payload.categoryId) {
      rows = rows.filter((row) => row.category_id === payload.categoryId);
    }
    const total = rows.length;
    const offset = Number.isFinite(Number(payload.offset)) ? Number(payload.offset) : 0;
    const limit = Number.isFinite(Number(payload.limit)) ? Number(payload.limit) : total;
    return { transactions: rows.slice(offset, offset + limit), total };
  }

  function listDebts(tab: string | undefined): Debt[] {
    if (tab === "owed_to_me") return debts.filter((debt) => debt.direction === "receivable");
    if (tab === "i_owe") return debts.filter((debt) => debt.direction === "payable");
    if (tab === "settled") return debts.filter((debt) => debt.status === "settled");
    if (tab === "pending") return [];
    return debts.slice();
  }

  function respond(
    action: string,
    payload: Record<string, unknown>,
    url: string
  ): Record<string, unknown> {
    switch (action) {
      case "bootstrap": {
        if (/\/onboarding\.html(?:[?#]|$)/.test(url)) {
          return {
            ok: false,
            code: "NOT_REGISTERED",
            message: "ยังไม่ได้ผูกบัญชีกับครอบครัว",
            profile: { name: "นัท" },
          };
        }
        return ok(bootstrapFor(transactions));
      }
      case "auth.register": {
        const name =
          typeof payload.name === "string" && payload.name.trim() ? payload.name.trim() : "นัท";
        const member: Member = {
          ...members[0],
          id: "member-new",
          display_name: name,
          created_at: "2026-12-15T03:00:00.000Z",
        };
        return ok({ registered: true, existing: false, member, family });
      }
      case "tx.create": {
        createdSeq += 1;
        const categoryId = typeof payload.categoryId === "string" ? payload.categoryId : null;
        const transaction: Transaction = {
          id: `tx-new-${createdSeq}`,
          member_id: ME_ID,
          type: payload.type === "income" ? "income" : "expense",
          amount: Number(payload.amount ?? 0),
          category_id: categoryId,
          category_name: categoryName(categoryId),
          account: typeof payload.account === "string" ? payload.account : null,
          note: typeof payload.note === "string" ? payload.note : null,
          tx_date:
            typeof payload.date === "string" && payload.date ? payload.date : "2026-12-15",
          source: "manual",
          created_at: "2026-12-15T03:00:00.000Z",
        };
        transactions.unshift(transaction);
        return ok({ transaction, duplicate: false });
      }
      case "tx.list":
        return ok(listTransactions(payload));
      case "tx.get": {
        const id = typeof payload.id === "string" ? payload.id : "";
        const transaction = transactions.find((row) => row.id === id);
        if (!transaction) return failure("NOT_FOUND", "ไม่พบรายการ");
        return ok({ transaction });
      }
      case "tx.update": {
        const id = typeof payload.id === "string" ? payload.id : "";
        const index = transactions.findIndex((row) => row.id === id);
        if (index === -1) return failure("NOT_FOUND", "ไม่พบรายการ");
        const current = transactions[index];
        const categoryId =
          payload.categoryId !== undefined
            ? typeof payload.categoryId === "string"
              ? payload.categoryId
              : null
            : current.category_id;
        const next: Transaction = {
          ...current,
          type:
            payload.type === "income" || payload.type === "expense"
              ? payload.type
              : current.type,
          amount: payload.amount !== undefined ? Number(payload.amount) : current.amount,
          category_id: categoryId,
          category_name: categoryName(categoryId),
          account:
            payload.account !== undefined
              ? typeof payload.account === "string"
                ? payload.account
                : null
              : current.account,
          note:
            payload.note !== undefined
              ? typeof payload.note === "string"
                ? payload.note
                : null
              : current.note,
          tx_date:
            typeof payload.date === "string" && payload.date ? payload.date : current.tx_date,
        };
        transactions[index] = next;
        return ok({ transaction: next });
      }
      case "tx.delete": {
        const id = typeof payload.id === "string" ? payload.id : "";
        const index = transactions.findIndex((row) => row.id === id);
        if (index !== -1) transactions.splice(index, 1);
        return ok({ deleted: true });
      }
      case "summary.get":
        return ok(summary);
      case "debt.list":
        return ok({ debts: listDebts(typeof payload.tab === "string" ? payload.tab : undefined) });
      case "debt.detail": {
        const id = typeof payload.id === "string" ? payload.id : debtDetail.debt.id;
        const detail: DebtDetail = {
          ...debtDetail,
          debt: { ...debtDetail.debt, id },
        };
        return ok(detail);
      }
      case "debt.create": {
        const amount = Number(payload.amount ?? 0);
        const direction = payload.direction === "i_owe" ? "i_owe" : "owed_to_me";
        return ok({
          debt: {
            debt_id: `debt-new-${createdSeq + 1}`,
            balance: amount,
            creditor_id: direction === "owed_to_me" ? ME_ID : OTHER_ID,
            debtor_id:
              typeof payload.otherMemberId === "string" ? payload.otherMemberId : OTHER_ID,
            direction_for_actor: direction,
          },
        });
      }
      case "debt.addCharge":
        return ok({ balance: Number(payload.amount ?? 0) });
      case "debt.requestDelete":
        return ok({ instant: false, request_id: "req-1" });
      case "debt.respondDelete":
      case "debt.dispute":
      case "debt.resolveDispute":
      case "settle.request":
      case "settle.respond":
      case "settle.cancel":
      case "admin.suspend":
        return ok({});
      case "admin.disputes":
        return ok({ disputes: [] });
      case "admin.export":
        return ok(adminExport);
      case "notif.list":
        return ok({ notifications });
      case "notif.read":
        return ok({ read: true });
      default:
        return failure("UNKNOWN_ACTION", "action ไม่ถูกต้อง");
    }
  }

  return {
    calls,
    setTransactions(rows) {
      transactions.splice(0, transactions.length, ...rows.map((row) => ({ ...row })));
    },
    clearCalls() {
      calls.length = 0;
    },
    async install(page) {
      await page.route(API_PATTERN, async (route) => {
        const request = route.request();
        let body: unknown = null;
        try {
          body = request.postDataJSON();
        } catch {
          body = null;
        }
        const record = (body && typeof body === "object" ? body : {}) as {
          action?: unknown;
          payload?: unknown;
        };
        const action = typeof record.action === "string" ? record.action : "";
        const payload =
          record.payload && typeof record.payload === "object" && !Array.isArray(record.payload)
            ? (record.payload as Record<string, unknown>)
            : {};
        calls.push({ action, payload: structuredClone(payload) });
        const envelope = respond(action, payload, frameUrl(route));
        await route.fulfill({
          status: 200,
          contentType: "application/json; charset=utf-8",
          body: JSON.stringify(envelope),
        });
      });
    },
  };
}

/** Installs the deterministic browser environment and API mock for one page. */
export async function prepareE2EPage(page: Page, api: ApiMock): Promise<void> {
  await stubExternalRequests(page);
  await installLiffStub(page);
  await api.install(page);
}

export const TEST_CLOCK_ISO = "2026-12-15T10:00:00+07:00";
