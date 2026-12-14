import assert from "node:assert/strict";
import test from "node:test";

import { canUndo, UNDO_WINDOW_MS } from "../../supabase/functions/_shared/util.ts";

test("allows undo inside five minutes", () => {
  assert.equal(canUndo("2026-12-12T10:00:00.000Z", Date.parse("2026-12-12T10:04:59.000Z")), true);
});

test("blocks undo at five minutes", () => {
  assert.equal(canUndo("2026-12-12T10:00:00.000Z", Date.parse("2026-12-12T10:05:00.000Z")), false);
});

test("undo window is five minutes", () => {
  assert.equal(UNDO_WINDOW_MS, 5 * 60 * 1000);
});

test("blocks undo when created_at is unparseable", () => {
  assert.equal(canUndo("not-a-date", Date.parse("2026-12-12T10:01:00.000Z")), false);
});
