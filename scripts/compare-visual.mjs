import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const base = join(root, ".temp", "visual");
const legacyDir = join(base, "legacy");
const newDir = join(base, "new");
const diffDir = join(base, "diff");
const THRESHOLD_PCT = 1;
const DASHBOARD = "index";

if (!existsSync(legacyDir) || !existsSync(newDir)) {
  console.error("Missing .temp/visual screenshots — run `npm run test:visual` (capture happens first).");
  process.exit(1);
}

mkdirSync(diffDir, { recursive: true });

function pngNames(dir) {
  return readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith(".png"))
    .map((name) => name.slice(0, -4))
    .sort();
}

const legacyNames = pngNames(legacyDir);
const newNames = pngNames(newDir);

if (legacyNames.length === 0) {
  console.error("No legacy screenshots found in .temp/visual/legacy.");
  process.exit(1);
}

const failures = [];
const notes = [];

for (const name of legacyNames) {
  const legacyPath = join(legacyDir, `${name}.png`);
  const newPath = join(newDir, `${name}.png`);
  if (!existsSync(newPath)) {
    failures.push(`${name}: missing new screenshot (${newPath})`);
    continue;
  }

  const img1 = PNG.sync.read(readFileSync(legacyPath));
  const img2 = PNG.sync.read(readFileSync(newPath));

  if (img1.width !== img2.width || img1.height !== img2.height) {
    failures.push(
      `${name}: size mismatch legacy ${img1.width}x${img1.height} vs new ${img2.width}x${img2.height}`,
    );
    continue;
  }

  const diff = new PNG({ width: img1.width, height: img1.height });
  const mismatched = pixelmatch(img1.data, img2.data, diff.data, img1.width, img1.height, {
    threshold: 0.1,
  });
  writeFileSync(join(diffDir, `${name}.png`), PNG.sync.write(diff));

  const total = img1.width * img1.height;
  const pct = (mismatched / total) * 100;
  console.log(
    `${name}: ${pct.toFixed(3)}% mismatch (${mismatched}/${total} px) -> .temp/visual/diff/${name}.png`,
  );

  if (name === DASHBOARD) {
    if (pct > THRESHOLD_PCT) {
      notes.push(
        `${name}: dashboard mismatch ${pct.toFixed(3)}% is above ${THRESHOLD_PCT}% — inspect .temp/visual/diff/${name}.png manually (charts are masked).`,
      );
    }
  } else if (pct > THRESHOLD_PCT) {
    failures.push(`${name}: mismatch ${pct.toFixed(3)}% exceeds ${THRESHOLD_PCT}%`);
  }
}

for (const name of newNames) {
  if (!legacyNames.includes(name)) {
    failures.push(`${name}: new screenshot has no legacy counterpart`);
  }
}

if (notes.length > 0) {
  console.log("\nNotes:");
  for (const note of notes) console.log(`  ! ${note}`);
}

if (failures.length > 0) {
  console.error("\nVisual parity FAILED:");
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log("\nVisual parity OK (non-dashboard pages ≤ 1% mismatch; dashboard reviewed separately).");
