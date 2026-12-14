import assert from "node:assert/strict";
import test from "node:test";

import { chatSurface } from "../../supabase/functions/_shared/chat-policy.ts";
import type { Parsed } from "../../supabase/functions/_shared/parse.ts";

const tx: Parsed = {
  kind: "tx",
  txType: "expense",
  amount: 50,
  note: "กาแฟ",
  keyword: "กาแฟ",
  account: null,
  date: "2026-12-12",
};
const summary: Parsed = { kind: "command", command: "summary" };
const help: Parsed = { kind: "command", command: "help" };
const debts: Parsed = { kind: "command", command: "debts" };
const txs: Parsed = { kind: "command", command: "txs" };
const debtNew: Parsed = { kind: "debt_new", direction: "i_owe", amount: 500, otherName: "นัท", note: "" };
const settle: Parsed = { kind: "settle", role: "pay", amount: 100, otherName: "นัท" };

test("1:1 always replies", () => {
  assert.equal(chatSurface("user", tx), "reply");
  assert.equal(chatSurface("user", summary), "reply");
  assert.equal(chatSurface("user", null), "reply");
});

test("group transactions and help reply in the room", () => {
  assert.equal(chatSurface("group", tx), "reply");
  assert.equal(chatSurface("group", help), "reply");
});

test("group financial commands go direct", () => {
  assert.equal(chatSurface("group", summary), "direct");
  assert.equal(chatSurface("group", debts), "direct");
  assert.equal(chatSurface("group", txs), "direct");
});

test("group debt and settlement creation go direct", () => {
  assert.equal(chatSurface("group", debtNew), "direct");
  assert.equal(chatSurface("group", settle), "direct");
});

test("group unparsed text is ignored", () => {
  assert.equal(chatSurface("group", null), "ignore");
});

test("room mirrors the group policy", () => {
  assert.equal(chatSurface("room", tx), "reply");
  assert.equal(chatSurface("room", summary), "direct");
  assert.equal(chatSurface("room", null), "ignore");
});
