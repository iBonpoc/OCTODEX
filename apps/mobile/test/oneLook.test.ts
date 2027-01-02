/**
 * #5151 (founder 01.01.2027: «пусть проверка ловит также и новые нарушения, и нужно сделать как-то, чтобы мы и старые находили тоже»):
 * the ways a screen leaves the one look that the older guards do not see — arrows, own numbers and sums of tokens, own spacing and
 * heights, icon sizes, own text, animations, colours in a string (`scripts/one-look/scan.cjs`, docs/audit/one-look/token-trial.md).
 * What stood on 02.01.2027 is listed by name in `oneLook.debt.json` and only shrinks; a new line is red. An exception needs the
 * founder's «да»: `// ds-allow: why (#N)` (rule 29, dsExceptions.test.ts). After a fix: `GEN=1 npx vitest run test/oneLook.test.ts`
 * rewrites the list (it never adds).
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { baseRef } from "./gitBase";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { KINDS, scan, scanAll } = require("../../../scripts/one-look/scan.cjs") as {
  KINDS: Record<string, string>;
  scan: (source: string, rel: string) => { kind: string; line: number; text: string }[];
  scanAll: () => { kind: string; line: number; text: string; file: string }[];
};

/** kind → file → the written text → how many times */
type Debt = Record<string, Record<string, Record<string, number>>>;
const FILE = join(__dirname, "oneLook.debt.json");
/** a file taken out of another one as it was: its old lines are counted at the new address (as in dsExceptions.test.ts) */
const MOVED_FROM: Record<string, string> = {};

const kindsIn = (source: string, rel = "app/x.tsx") => scan(source, rel).map((h) => h.kind);

describe("#5151 one look: each matcher reds on its example", () => {
  const red: [string, string[]][] = [
    ["arrow", ['<Icon name="chevronDown" />', "<T>Настроить ›</T>", "const a = `${label} ›`;"]],
    ["number", ["<View style={{ height: big ? 44 : 40 }} />", "<Row gap={6} />", "<View hitSlop={8} />", "const H = 44; const a = <View style={{ height: H }} />;", "const height = 44; const s = { height };"]],
    ["math", ["<View style={{ paddingTop: space[4] + space[1] }} />"]],
    ["spacing", ["<View style={{ marginTop: space[3] }} />"]],
    ["height", ["<View style={{ minHeight: size.controlLg }} />"]],
    ["icon", ['<Icon name="ok" s={space[5]} />']],
    ["text", ['<T w="bold">a</T>', "<T style={{ fontSize: font.size.title }}>a</T>"]],
    ["motion", ["x.value = withTiming(1);", "x.value = withTiming(1, { duration: 250 });", "x.value = withSpring(1);", "<V entering={FadeIn} />", "<V entering={still ? undefined : FadeIn} />", "const cfg = { duration: 250 }; x.value = withTiming(1, cfg);"]],
    ["color", ['const a = on ? "#FF0000" : c.ink;']],
  ];
  it("every kind has an example", () => expect(red.map(([k]) => k)).toEqual(Object.keys(KINDS)));
  it.each(red)("%s", (kind, examples) => {
    for (const e of examples) expect(kindsIn(e.startsWith("<") ? `const a = ${e};` : e), e).toContain(kind);
  });
  it("is quiet on what is right", () => {
    for (const e of [
      "<View style={{ gap: rhythm.cardGap, padding: rhythm.cardPad, width: '100%', top: 0 }} />",
      '<Icon name="ok" s={size.iconSm} />',
      "<Icon s={big ? component.button.glyph : size.iconMd} />",
      "<View style={{ left: w / 2 }} />",
      "<Icon s={small ? size.iconSm : undefined} />",
      "<Icon s={(big ? size.iconLg : size.iconMd)} />",
      "<V entering={FadeIn.duration(motion.durFast)} />",
    ]) expect(kindsIn(`const a = ${e};`), e).toEqual([]);
    expect(kindsIn("const SPRING = motion.spring; x.value = withSpring(1, SPRING); save({ resize: { width: 1600 } });")).toEqual([]);
    expect(kindsIn("x.value = withTiming(1, { duration: motion.durFast }); y.value = withSpring(0, motion.spring);")).toEqual([]);
    expect(kindsIn("const a = <View style={{ marginTop: space[3] }} />; // ds-allow: sample (#1)")).toEqual([]);
    expect(kindsIn("const a = <View style={{ marginTop: space[3] }} />;", "ui/x.tsx"), "a part of src/ui gives the spacing").toEqual([]);
  });
});

const count = (): Debt => {
  const out: Debt = {};
  for (const h of scanAll()) {
    const file = ((out[h.kind] ??= {})[h.file] ??= {});
    file[h.text] = (file[h.text] ?? 0) + 1;
  }
  return out;
};
const lines = (d: Debt) =>
  Object.entries(d).flatMap(([kind, files]) => Object.entries(files).flatMap(([file, texts]) => Object.entries(texts).map(([text, n]) => ({ kind, file, text, n }))));
const at = (d: Debt, l: { kind: string; file: string; text: string }) => d[l.kind]?.[l.file]?.[l.text] ?? 0;
const write = (d: Debt) => {
  const sorted = <T,>(o: Record<string, T>) => Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1));
  const body = sorted(d).map(([kind, files]) => `${JSON.stringify(kind)}: {\n${sorted(files).map(([f, t]) => `  ${JSON.stringify(f)}: ${JSON.stringify(Object.fromEntries(sorted(t)))}`).join(",\n")}\n}`);
  writeFileSync(FILE, `{\n${body.join(",\n")}\n}\n`);
};

describe("#5151 one look: the app", () => {
  const now = count();
  if (process.env.GEN) {
    const old = JSON.parse(readFileSync(FILE, "utf8")) as Debt;
    const next: Debt = {};
    for (const l of lines(old)) if (at(now, l)) ((next[l.kind] ??= {})[l.file] ??= {})[l.text] = Math.min(l.n, at(now, l));
    write(next);
  }
  const debt = JSON.parse(readFileSync(FILE, "utf8")) as Debt;

  it("no new own look: use a part of src/ui and a token of the role", () => {
    const bad = lines(now).filter((l) => l.n > at(debt, l)).map((l) => `${l.file} «${l.text}» — ${KINDS[l.kind]} (${l.n}, was ${at(debt, l)})`);
    expect(bad, bad.join("\n")).toEqual([]);
  });

  it("the old list only shrinks: a line that is gone leaves it (GEN=1)", () => {
    const stale = lines(debt).filter((l) => at(now, l) < l.n).map((l) => `${l.file} «${l.text}»: ${at(now, l)} < ${l.n}`);
    expect(stale, "GEN=1 npx vitest run test/oneLook.test.ts").toEqual([]);
  });

  it("the list never gains a line against the base", () => {
    const ref = baseRef(join(__dirname, ".."));
    if (!ref) return;
    let base: Debt;
    try {
      base = JSON.parse(execFileSync("git", ["show", `${ref}:apps/mobile/test/oneLook.debt.json`], { cwd: join(__dirname, ".."), encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "ignore"] }));
    } catch {
      return; // the list is new
    }
    expect(lines(debt).filter((l) => l.n > Math.max(at(base, l), at(base, { ...l, file: MOVED_FROM[l.file] ?? l.file }))).map((l) => `${l.file} «${l.text}»`)).toEqual([]);
  });
});

/** a check of the look that compares with a colour the app no longer has is green whatever the screen shows (`e2e/accent.cjs`, #5151) */
describe("#5151 one look: the e2e checks compare with today's colours", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { load, leaves, rgb } = require("../../../scripts/one-look/tokens.cjs") as {
    load: () => Record<string, object>;
    leaves: (o: object, prefix: string) => [string, unknown][];
    rgb: (s: string) => number[] | null;
  };
  const tokens = load();
  const today = new Set(["255,255,255", "0,0,0"]);
  for (const name of ["themes", "accents", "pastels", "highContrast"])
    for (const [, v] of leaves(tokens[name]!, name)) {
      const c = typeof v === "string" && rgb(v);
      if (c) today.add(c.slice(0, 3).join(","));
    }
  /** written on purpose: a colour that must NOT be on the screen any more */
  const GONE: Record<string, string[]> = { "specs/3319-gutters-tape-value.cjs": ["255,69,58", "215,0,21"] };
  const stale = (source: string, file: string) =>
    [...source.matchAll(/rgba?\((\d+),\s*(\d+),\s*(\d+)/g)].map((m) => m.slice(1, 4).join(",")).filter((c) => !today.has(c) && !GONE[file]?.includes(c));

  it("reds on the old accent", () => expect(stale('const ACC = "rgb(251, 255, 0)";', "accent.cjs")).toEqual(["251,255,0"]));
  it("no stale colour in e2e", () => {
    const root = join(__dirname, "..", "e2e");
    const bad = ["", "specs", "cloud"].flatMap((d) =>
      readdirSync(join(root, d))
        .filter((f) => f.endsWith(".cjs"))
        .flatMap((f) => stale(readFileSync(join(root, d, f), "utf8"), d ? `${d}/${f}` : f).map((c) => `e2e/${d}/${f}: rgb(${c}) — no token has it`)),
    );
    expect(bad, bad.join("\n")).toEqual([]);
  });
});
