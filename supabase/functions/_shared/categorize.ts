// Guess a category from a free-text note using a small Thai keyword map.

export type Category = { id: string; name: string; type: string };

const KEYWORDS: Record<string, string[]> = {
  "อาหาร": ["กาแฟ", "ข้าว", "อาหาร", "กิน", "ชา", "น้ำ", "ขนม", "ผลไม้"],
  "เดินทาง": ["รถ", "น้ำมัน", "bts", "mrt", "แท็กซี่", "วิน", "ทาง"],
  "ค่าน้ำค่าไฟ": ["ค่าน้ำ", "ค่าไฟ", "ไฟฟ้า", "ประปา", "อินเทอร์เน็ต"],
  "สุขภาพ": ["ยา", "หมอ", "โรงพยาบาล", "คลินิก"],
  "บันเทิง": ["หนัง", "เกม", "เที่ยว", "คาเฟ่"],
  "การศึกษา": ["หนังสือ", "โรงเรียน", "คอร์ส", "เรียน"],
};

export function guessCategoryId(note: string, categories: Category[]): string | null {
  const text = String(note ?? "").toLowerCase().trim();
  if (!text) return null;

  // A category name typed in the note is the strongest signal.
  for (const category of categories) {
    const name = String(category.name ?? "").toLowerCase();
    if (name && text.includes(name)) return category.id;
  }

  // Otherwise use the longest keyword match so น้ำมัน wins over น้ำ.
  let bestName: string | null = null;
  let bestLength = 0;
  for (const [name, keywords] of Object.entries(KEYWORDS)) {
    for (const keyword of keywords) {
      const needle = keyword.toLowerCase();
      if (needle && text.includes(needle) && needle.length > bestLength) {
        bestName = name;
        bestLength = needle.length;
      }
    }
  }
  if (!bestName) return null;

  const match = categories.find((category) => category.name === bestName) ??
    categories.find((category) => category.name.toLowerCase() === bestName);
  return match?.id ?? null;
}
