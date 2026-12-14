import assert from "node:assert/strict";
import test from "node:test";

import { guessCategoryId } from "../../supabase/functions/_shared/categorize.ts";

const categories = [
  { id: "food", name: "อาหาร", type: "expense" },
  { id: "travel", name: "เดินทาง", type: "expense" },
  { id: "utility", name: "ค่าน้ำค่าไฟ", type: "expense" },
  { id: "health", name: "สุขภาพ", type: "expense" },
  { id: "fun", name: "บันเทิง", type: "expense" },
  { id: "study", name: "การศึกษา", type: "expense" },
  { id: "other", name: "อื่นๆ", type: "expense" },
];

const cases: Array<[string, string | null]> = [
  ["กาแฟ", "food"],
  ["ข้าวผัด", "food"],
  ["น้ำมัน", "travel"],
  ["ค่าไฟ", "utility"],
  ["ยา", "health"],
  ["หนัง", "fun"],
  ["หนังสือ", "study"],
  ["ของขวัญ", null],
  ["อาหารกลางวัน", "food"],
  ["BTS", "travel"],
];

for (const [note, expected] of cases) {
  test(`${note} -> ${expected ?? "null"}`, () => {
    assert.equal(guessCategoryId(note, categories), expected);
  });
}
