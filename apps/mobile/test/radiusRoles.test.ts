/**
 * #4694, #4710 (founder 18–19.12.2026: «одна форма», «весь дизайн в токенах по ролям, меняется в одном месте»): every corner in the
 * app is the radius token of its ROLE — `radius.button`, `radius.field`, `radius.filter`, `radius.card`, `radius.round.avatar`… —
 * or a component token that points at one (`component.checkbox.radius`), or a nested surface's `nestedRadius(…)`. Red: a number,
 * the legacy capsule `radius.pill` / `radius.chip`, or a height / 2 written at the place — the shape then changes in two places.
 * A deliberately square edge is `0` (a sheet's bottom corners on a phone, a list line's inner corners) — allowed.
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { radius } from "@octo/design-tokens";

const SRC = join(__dirname, "..", "src");

/** Not scanned yet — each moves to the role tokens in its own PR (their owners' zones); the list only shrinks. */
const NOT_YET = [
  "modules/gutters/", // the Gutters chat (zone в): 4 `radius.pill` + its own radii (#4694)
  "nav/", // the navigation (shared files `src/nav/*`): the FAB, the menu, the side nav, the tab bar's count (#4694)
];
/** Not scanned by name: the showcase's token page draws every role's sample from the `radius` object in a loop (`borderRadius: value`) */
const BY_NAME = ["features/showcase/Tokens.tsx"];

const files: string[] = [];
const walk = (d: string) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.tsx?$/.test(f)) files.push(p);
  }
};
walk(SRC);
const rel = (f: string) => relative(SRC, f).split("\\").join("/");
const scanned = files.filter((f) => !NOT_YET.some((p) => rel(f).startsWith(p)) && !BY_NAME.includes(rel(f)));

/** the value after `borderRadius:` (any `border*Radius`) or `cornerRadius={` — up to its top-level `,` `}` `]` or the line's end */
function values(src: string): { line: number; value: string }[] {
  const out: { line: number; value: string }[] = [];
  const key = /\b(border(?:Top|Bottom)?(?:Left|Right|Start|End)?Radius|cornerRadius)\s*(:|=\{)\s*/g;
  for (let m = key.exec(src); m; m = key.exec(src)) {
    let depth = 0;
    let v = "";
    for (let i = key.lastIndex; i < src.length; i++) {
      const ch = src[i]!;
      if (ch === "\n") break;
      if ("([{".includes(ch)) depth++;
      else if (")]}".includes(ch)) {
        if (depth === 0) break;
        depth--;
      } else if (ch === "," && depth === 0) break;
      v += ch;
    }
    out.push({ line: src.slice(0, m.index).split("\n").length, value: v.trim() });
  }
  return out;
}

/** why a corner's value is not a role token, or null */
function offence(value: string): string | null {
  if (/\bradius\.(pill|chip)\b/.test(value)) return "a legacy capsule (radius.pill / radius.chip)";
  if (/\/\s*2(?![\d.])/.test(value)) return "a height / 2";
  // a number: any literal but 0 (a deliberately square edge); token paths (`space[4]`) and names are not literals
  const bare = value.replace(/\[[^\]]*\]/g, "").replace(/[A-Za-z_$][\w$]*/g, "");
  if (/(^|[^\w.])(?!0(?![\d.]))\d+(\.\d+)?/.test(bare)) return "a number";
  return null;
}

function offences(src: string): string[] {
  return values(src)
    .map((v) => ({ ...v, why: offence(v.value) }))
    .filter((v) => v.why)
    .map((v) => `${v.line}: ${v.value} — ${v.why}`);
}

describe("radius roles: the matcher (#4694)", () => {
  it("catches a number, a capsule and a height / 2", () => {
    expect(offences("const s = { borderRadius: 18 };")).toHaveLength(1);
    expect(offences("<View style={{ width: s, borderRadius: radius.pill }} />")).toHaveLength(1);
    expect(offences("<View style={{ borderRadius: radius.chip, gap: 4 }} />")).toHaveLength(1);
    expect(offences("<View style={{ height: h, borderRadius: h / 2 }} />")).toHaveLength(1);
    expect(offences("{ borderTopLeftRadius: size/2, borderBottomRightRadius: 6 }")).toHaveLength(2);
    expect(offences("<Apple.Button cornerRadius={height / 2} />")).toHaveLength(1);
    expect(offences("{ borderRadius: on ? radius.pill : radius.button }")).toHaveLength(1);
    expect(offences("{ borderRadius: Math.max(4, r) }")).toHaveLength(1);
  });
  it("lets a role, a component token, a nested radius, a variable and a square 0 through", () => {
    for (const ok of [
      "{ borderRadius: radius.button }",
      "{ borderRadius: radius.round.avatar }",
      "{ borderRadius: single ? radius.round.radio : component.checkbox.radius }",
      "{ borderRadius: component.sheetRadius, borderBottomLeftRadius: wide ? component.sheetRadius : 0 }",
      "{ borderRadius: nestedRadius(NEST_OUTERS.card.r, NEST_OUTERS.card.pad) }",
      "{ borderRadius: nestInner, overflow: 'hidden' }",
      "{ borderTopLeftRadius: look.borderTopLeftRadius ?? 0 }",
      "variables: { borderRadius: `${fieldR}px` }",
      "{ shadowRadius: 8 }",
    ])
      expect([ok, offences(ok)]).toEqual([ok, []]);
  });
});

describe("radius roles: every corner in src is its role's token (#4694, #4710)", () => {
  it("no number, capsule or height / 2 as a corner outside the named not-yet places", () => {
    const hits = scanned.flatMap((f) => offences(readFileSync(f, "utf8")).map((o) => `${rel(f)}:${o}`));
    expect(hits).toEqual([]);
  });
  it("the named places still exist (a place that is gone is taken off the list)", () => {
    for (const p of [...NOT_YET, ...BY_NAME]) expect([p, files.some((f) => rel(f).startsWith(p))]).toEqual([p, true]);
  });
});

describe("radius roles: round is only what is named round (#4694)", () => {
  it("no role is a circle (999) but `round.*` and the legacy `pill` / `chip`", () => {
    const circles: string[] = [];
    const visit = (o: object, path: string) => {
      for (const [k, v] of Object.entries(o)) {
        if (typeof v === "object" && v) visit(v, `${path}${k}.`);
        else if (v === 999) circles.push(`${path}${k}`);
      }
    };
    visit(radius, "");
    expect(circles.filter((k) => !k.startsWith("round.") && k !== "pill" && k !== "chip")).toEqual([]);
    expect(Object.keys(radius.round).sort()).toEqual(["avatar", "count", "done", "dot", "radio", "switch"]);
  });
});
