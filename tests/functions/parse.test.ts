import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { parseText } from "../../supabase/functions/_shared/parse.ts";
import { bangkokToday } from "../../supabase/functions/_shared/util.ts";

type ChatCase = {
  name: string;
  input: string;
  today: string;
  expected: unknown;
};

const cases = JSON.parse(
  readFileSync(new URL("../../fixtures/chat-cases.json", import.meta.url), "utf8"),
) as ChatCase[];

for (const item of cases) {
  test(item.name, () => {
    assert.deepEqual(parseText(item.input, item.today), item.expected);
  });
}

test("one-argument default uses bangkokToday()", () => {
  const parsed = parseText("50 กาแฟ");
  assert.ok(parsed !== null && parsed.kind === "tx");
  assert.equal(parsed.date, bangkokToday());
});
