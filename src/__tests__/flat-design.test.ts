import * as fs from "node:fs";
import * as path from "node:path";

// Visual direction: flat. No gradient washes, square corners, no drop shadows.
//
// The gradient half of this file is unchanged and still enforced: new gradient
// washes must not creep back in unnoticed. Deliberate exceptions (documented
// below): the ID-card barcode, the kente identity stripe, empty-chart hatch,
// and the loading shimmer — all functional textures/motion, not decoration.
//
// The radius half now pins square surfaces and controls with no drop shadows:
// hairlines and space separate things. Small circles (dots, avatars, spinners)
// stay round, and the marketing phone pictures keep real device corners.

const ROOT = path.join(__dirname, "..", "..");
const SRC = path.join(ROOT, "src");

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith(".tsx")) out.push(full);
  }
  return out;
}

// [file substring, allowed pattern] pairs: the barcode is the only gradient
// permitted in component markup.
const TSX_ALLOWLIST: Array<[string, RegExp]> = [
  ["dashboard/idcards/page.tsx", /repeating-linear-gradient/],
  ["dashboard/idcards/page.tsx", /linear-gradient\(90deg/],
  ["components/timetable/KikunyuWallTimetable.tsx", /bg-gradient-to-r/],
];

describe("flat design: no gradients in markup", () => {
  it("has no gradient backgrounds outside the allowlist", () => {
    const offenders: string[] = [];
    for (const file of walk(SRC)) {
      const rel = path.relative(ROOT, file);
      const text = fs.readFileSync(file, "utf8");
      const lines = text.split("\n");
      lines.forEach((line, i) => {
        if (!/bg-gradient-|linear-gradient|radial-gradient/.test(line)) return;
        const allowed = TSX_ALLOWLIST.some(([f, re]) => rel.endsWith(f) && re.test(line));
        if (!allowed) offenders.push(`${rel}:${i + 1}: ${line.trim().slice(0, 90)}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it("references no retired gradient tokens", () => {
    const offenders: string[] = [];
    for (const file of walk(SRC)) {
      const rel = path.relative(ROOT, file);
      if (/var\(--grad-(teal|navy|amber)\)/.test(fs.readFileSync(file, "utf8"))) offenders.push(rel);
    }
    expect(offenders).toEqual([]);
  });
});

describe("design direction: square and unshadowed", () => {
  const css = fs.readFileSync(path.join(ROOT, "src/app/globals.css"), "utf8");

  it("squares every authored radius through one override block", () => {
    expect(css).toMatch(/\.rounded-xl, \.rounded-2xl, \.rounded-3xl,[\s\S]*?border-radius: 2px !important;/);
    expect(css).not.toMatch(/\.rounded-(lg|xl|2xl|3xl) \{ border-radius/);
  });

  it("gives .card square corners and no shadow", () => {
    expect(css).toMatch(/\.card \{[^}]*rounded-\[2px\]/);
    expect(css).toMatch(/--sh1: 0 0 #0000;/);
    expect(css).toContain("--tw-shadow: 0 0 #0000 !important;");
  });

  it("leaves small circles and device pictures alone", () => {
    expect(css).not.toMatch(/(?<![\w-])\.rounded-full\s*,/);
    expect(css).toContain(":not([data-device], [data-device] *)");
  });

  it("flattens the motif washes but keeps the kente identity stripe", () => {
    expect(css).toContain(".bg-motif-fade {\n  background: none;\n}");
    expect(css).toContain("motif-kente-border");
  });
});
