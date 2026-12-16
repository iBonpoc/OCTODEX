/**
 * #4460 (founder 16.12, #4411: «Зачем тебе ширина заготовки койл? Пусть поставщик с этим разбирается. Поставщик знает, для какого
 * гаттерса какой нужен койл»): the coil's blank width is no longer asked, warned of or printed — the coil names the gutter it is for.
 * Was #4406 (a warning «Нет ширины заготовки coil»). #4479 (the second step): the engine writes no `blankIn` and no `coil_blank_missing`;
 * a width a company saved before (`rules.coilBlankIn`) is not read.
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts } from "@octo/estimating-engine";
import { partView } from "@/modules/gutters/prices";
import { readRules, toRulesOverride } from "@/modules/gutters/settings";
import { tFor } from "@/i18n/translate";

const run = (id: string, profile: string, size: string) => ({
  id, lengthIn: 240, story: 1, profile, size, material: "aluminum", color: "white", hanger: "hidden", ends: [{ kind: "cap" as const }, { kind: "cap" as const }],
});
const calc = (runs: ReturnType<typeof run>[], settings: unknown = {}) =>
  computeGutterParts({ runs: runs as never, corners: [], downspouts: [] }, toRulesOverride(settings));
const coils = (r: ReturnType<typeof calc>) => r.parts.filter((p) => p.key.startsWith("coil."));

describe("unit:gutterCoilBlank — the supplier picks the coil's blank width (#4460)", () => {
  it("С1: the coil names the gutter it is for, never a width — with the engine's width (K 5″) and without one (K 4″)", () => {
    const r = calc([run("1", "k", "5"), run("2", "k", "4"), run("3", "half_round", "6")]);
    for (const lang of ["en", "ru", "es"] as const) {
      const titles = coils(r).map((p) => partView(tFor(lang), p).title);
      expect(titles).toHaveLength(3);
      for (const x of titles) expect(x).toMatch(/^\S+ \d″ /); // «Coil 5″ K-Style»
      expect(titles.join("|")).not.toMatch(/11 7\/8|11\.875/);
    }
    expect(partView(tFor("en"), coils(r).find((p) => p.attrs.profile === "k" && p.attrs.size === "5")!).title).toBe("Coil 5″ K-Style");
  });
  it("С2: the engine writes no width on the coil and says nothing of one (#4479)", () => {
    const r = calc([run("1", "k", "5"), run("2", "k", "4"), run("3", "half_round", "6")]);
    for (const p of coils(r)) {
      expect("blankIn" in p.attrs).toBe(false);
      expect(partView(tFor("en"), p).props.join(" ")).not.toMatch(/11 7\/8|11\.875|blank/i);
    }
    expect(r.advice.some((a) => (a.code as string) === "coil_blank_missing")).toBe(false);
  });
  it("С3: widths a company saved before are no longer read — not in the rules, not on the coil (#4479)", () => {
    const saved = { rules: { coilBlankIn: { "k.4": "9.5" } } };
    expect("coilBlankIn" in readRules(saved)).toBe(false);
    expect("coilBlankIn" in toRulesOverride(saved)).toBe(false);
    expect("blankIn" in coils(calc([run("1", "k", "4")], saved))[0]!.attrs).toBe(false);
  });
  it("С4: a coil line saved before #4479 with a width — the width is still never a property", () => {
    const p = coils(calc([run("1", "k", "5")]))[0]!;
    const old = { ...p, attrs: { ...p.attrs, blankIn: "11.875" } };
    expect(partView(tFor("en"), old).props.join(" ")).not.toMatch(/11 7\/8|11\.875|blank/i);
  });
});
