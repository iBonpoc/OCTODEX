/**
 * #4460 (founder 16.12, #4411: «Зачем тебе ширина заготовки койл? Пусть поставщик с этим разбирается. Поставщик знает, для какого
 * гаттерса какой нужен койл»): the coil's blank width is no longer asked, warned of or printed — the coil names the gutter it is for.
 * Was #4406 (a warning «Нет ширины заготовки coil»). The engine's `blankIn` / `coil_blank_missing` go in the second step (rule 16).
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts } from "@octo/estimating-engine";
import { readBlank, readBlanks } from "@/modules/gutters/coilBlank";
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
  it("С2: the width is not a property of the coil either", () => {
    const p = coils(calc([run("1", "k", "5")]))[0]!;
    expect(p.attrs.blankIn).toBe("11.875"); // the engine still has it (the second step drops it)
    expect(partView(tFor("en"), p).props.join(" ")).not.toMatch(/11 7\/8|11\.875|blank/i);
  });
  it("С3: widths a company saved before still read (the engine takes them until the second step); broken ones are no width", () => {
    expect(readBlank(" 11,875 ")).toBe("11.875");
    for (const bad of ["", "0", "-1", "abc", "11 7/8", "1e3", "100"]) expect(readBlank(bad)).toBeNull();
    expect(readBlanks({ "k.4": "9.5", "k.8": "abc", "bad key": "3", "half_round.6": 7 })).toEqual({ "k.4": "9.5" });
    expect(readRules({ rules: { coilBlankIn: { "k.4": "9.5" } } }).coilBlankIn).toEqual({ "k.4": "9.5" });
  });
});
