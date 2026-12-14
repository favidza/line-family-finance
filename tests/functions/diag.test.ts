import assert from "node:assert/strict";
import test from "node:test";

import { diagAuthorized } from "../../supabase/functions/_shared/diag.ts";

test("accepts cron secret", () => assert.equal(diagAuthorized("abc", { cron: "abc", mirror: "" }), true));
test("accepts mirror secret", () => assert.equal(diagAuthorized("xyz", { cron: "", mirror: "xyz" }), true));
test("rejects empty header", () => assert.equal(diagAuthorized(null, { cron: "abc", mirror: "xyz" }), false));
test("rejects when no secret configured", () => assert.equal(diagAuthorized("", { cron: "", mirror: "" }), false));
