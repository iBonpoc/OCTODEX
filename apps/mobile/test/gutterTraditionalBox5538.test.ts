/**
 * #5538 (the founder 30.12): the gutter «Box» is called «Traditional Box»; «Euro» is not offered any more. Only words and what is offered:
 * keys, prices and drawings stay.
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts, type CustomLine, type PartQty } from "@octo/estimating-engine";
import type { CatalogItem } from "../src/data/types";
import { icons } from "@octo/design-tokens";
import { tFor } from "../src/i18n/translate";
import { autoItemName, autoItemNames, wordsOf } from "../src/modules/gutters/autoNames";
import { changeRun, DS_KINDS, PROFILE_ICON, withCurrent } from "../src/modules/gutters/canvas/attrs";
import { linesFromParts, resyncLines } from "../src/modules/gutters/estimate";
import { matchKey, missingItems, partName, sampleJob } from "../src/modules/gutters/prices";
import { nameBefore, partViewBefore } from "../src/modules/gutters/prices/legacyNames";
import { choicesFor, MODULE_OFFER, newRunAttrs } from "../src/modules/gutters/settings";
import { NAMED_PARTS } from "./fixtures/gutterPartNames";

const gutter = NAMED_PARTS.find(([x]) => x === "gutter")![1];
const boxGutter: PartQty = { ...gutter, attrs: { ...gutter.attrs, profile: "box" } };
const plain = (s: string) => s.replace(/\u00a0/g, " ");
const item = (name: string, p: PartQty): CatalogItem => ({ ...missingItems("11111111-1111-4111-8111-111111111111", [{ key: matchKey(p), part: p }], [], () => name)[0]!, priceCents: 1000 });
/** what the module wrote between the renaming of 25.12 (#5457) and this one */
const WAS = { en: "Gutter · 5″ · Box · Aluminum · 0.027″", ru: "Gutter · 5″ · Box · Aluminum · 0.027″" };
/** the price list's item is for every colour */
const { color: _c, ...noColor } = boxGutter.attrs;
const listed: PartQty = { ...boxGutter, attrs: noColor };
const BOX = "Gutter · 5″ · Traditional Box · Aluminum · 0.027″ · White";

describe("unit:gutterTraditionalBox5538 — the name", () => {
  it("the gutter is «Traditional Box» in three languages; a box miter keeps its name", () => {
    for (const lang of ["en", "ru", "es"] as const) {
      expect(tFor(lang)("mod.gutters.attr.p.box")).toBe("Traditional Box");
      expect(tFor(lang)("mod.gutters.pr.prof.box")).toBe("Traditional Box");
    }
    expect(plain(partName(tFor("en"), boxGutter))).toBe(BOX);
    expect(tFor("en")("mod.gutters.pr.p.miter")).toBe("Box Miter");
  });
  it.each(["en", "ru"] as const)("an item the module named «Box» (%s, either wording) shows the new name; a person's own stays", (lang) => {
    // the exact text the module wrote (its spaces do not break where the rule says so)
    const was = partName(tFor(lang), listed).replace("Traditional Box", "Box");
    expect(plain(was)).toBe(WAS[lang]);
    for (const name of [was, nameBefore(lang, listed, "ftin")]) {
      const it0 = item(name, listed);
      expect(plain(autoItemName(it0) ?? ""), name).toBe(plain(partName(tFor(lang), listed)));
      expect(autoItemNames(it0).map(plain)).toContain(plain(name));
    }
    expect(nameBefore(lang, listed, "ftin")).toContain("Box");
    expect(nameBefore(lang, listed, "ftin")).not.toContain("Traditional");
    expect(autoItemName(item("My Box gutter", listed))).toBeUndefined();
  });
  it("a draft's recount: the module's own «Box» line takes the new name, a typed one stays", () => {
    const parts = computeGutterParts(sampleJob({})).parts.filter((p) => p.use !== "purchase").map((p) => (p.attrs.profile ? { ...p, attrs: { ...p.attrs, profile: "box" } } : p));
    let n = 0;
    const old = linesFromParts(parts, [], (p) => partName(tFor("en"), p).replace("Traditional Box", "Box"), () => `l${n++}`);
    const next = linesFromParts(parts, [], (p) => partName(tFor("en"), p), () => `n${n++}`);
    const mine = old.map((l, i) => (i === 0 ? { ...l, name: "Box gutter, my words" } : l));
    const got = resyncLines(mine, next);
    expect(got[0]!.name).toBe("Box gutter, my words");
    expect(got.slice(1).some((l) => plain(l.name).includes("Traditional Box"))).toBe(true);
    for (const l of got.slice(1)) expect(plain(l.name)).not.toMatch(/· Box\b/);
  });
  it("the papers of an estimate keep the words it was written with", () => {
    const line = (name: string, p: PartQty) => ({ name, source: { module: "gutters", key: matchKey(p), name } }) as unknown as CustomLine;
    const now = partName(tFor("en"), boxGutter), capNow = partName(tFor("en"), gutter);
    const was = now.replace("Traditional Box", "Box");
    expect(wordsOf([line(now, boxGutter)])).toBe("now");
    expect(wordsOf([line(capNow, gutter)])).toBe("now");
    expect(wordsOf([line(was, boxGutter), line(capNow, gutter)])).toBe("box");
    expect(wordsOf([line(nameBefore("en", boxGutter, "ftin"), boxGutter)])).toBe("before");
    expect(partViewBefore("en")(tFor("en"), boxGutter, "ftin").title).not.toContain("Traditional");
  });
});

describe("unit:gutterTraditionalBox5538 — the field's word", () => {
  it("«Вид» / «Style» / «Tipo», never «Профиль», in the gutters' own words", async () => {
    expect((["ru", "en", "es"] as const).map((l) => tFor(l)("mod.gutters.attr.profile"))).toEqual(["Вид", "Style", "Tipo"]);
    const dicts = [(await import("../src/i18n/ru")).ru, (await import("../src/i18n/en")).en, (await import("../src/i18n/es")).es];
    for (const d of dicts) expect(Object.entries(d).filter(([k, v]) => k.startsWith("mod.gutters.") && /рофил|profile|perfil/i.test(v))).toEqual([]);
  });
});

describe("unit:gutterTraditionalBox5538 — Euro is not offered", () => {
  it("not in what is offered, not a company's default; a drawn one stays itself and is counted", () => {
    expect(MODULE_OFFER.profiles).toEqual(["k", "fascia", "half_round", "box"]);
    const ch = choicesFor({ run: { profile: "euro" } });
    expect(ch.offer.profiles).toEqual(["k", "fascia", "half_round", "box"]);
    expect(ch.run.profile).toBe("k");
    const drawn = { ...newRunAttrs(ch), profile: "euro" as const, size: "6" };
    expect(changeRun(drawn, { color: "brown" }, ch).profile).toBe("euro");
    expect(withCurrent(ch.offer.profiles, "euro")).toEqual(["k", "fascia", "half_round", "box", "euro"]);
    expect(tFor("en")("mod.gutters.attr.p.euro")).toBe("Euro");
    const job = sampleJob({});
    const euro = computeGutterParts({ ...job, runs: job.runs.map((r) => ({ ...r, profile: "euro" as const })) }).parts;
    expect(euro.some((p) => p.attrs.profile === "euro")).toBe(true);
  });
});

describe("unit:gutterTraditionalBox5538 — one drawing for each kind", () => {
  it("every gutter and downspout kind has its own drawing, and no drawing stands twice under another name", () => {
    const paths = icons as Record<string, string>;
    const kinds = [...Object.values(PROFILE_ICON), ...DS_KINDS.map((x) => x.icon)];
    expect(new Set(kinds.map((k) => paths[k])).size).toBe(kinds.length);
    const own = Object.keys(paths).filter((k) => /^(ds|xs)/.test(k));
    expect(own.filter((k) => own.some((o) => o !== k && paths[o] === paths[k]))).toEqual([]);
  });
});
