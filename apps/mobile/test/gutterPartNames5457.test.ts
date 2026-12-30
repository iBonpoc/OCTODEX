/**
 * #5457 (the founder 25.12): the names of parts and works — the part → size → style → metal → colour; thickness on the gutter and the coil
 * only; works in full words. Only words: a price stays, no item doubles, a sent estimate is as it was.
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts, lineTotal, type PartQty } from "@octo/estimating-engine";
import type { CatalogItem } from "../src/data/types";
import { tFor } from "../src/i18n/translate";
import { registerModule, withModuleNames } from "../src/modules/registry";
import type { ModuleDef } from "../src/modules/registry";
import { autoItemName } from "../src/modules/gutters/autoNames";
import { linesFromParts } from "../src/modules/gutters/estimate";
import { lineDescribe } from "../src/modules/gutters/lineDescribe";
import { moduleNamed } from "../src/modules/gutters/moduleNamed";
import { matchAttrs, matchKey, missingItems, partName, sampleJob } from "../src/modules/gutters/prices";
import { nameBefore } from "../src/modules/gutters/prices/legacyNames";
import { partGroups } from "../src/modules/gutters/view/spec";
import { lineTitleInline, lineTitleParts } from "../src/features/estimate/lineCard";
import { resyncLines } from "../src/modules/gutters/estimate";
import type { CustomLine } from "@octo/estimating-engine";
import { NAMED_PARTS } from "./fixtures/gutterPartNames";
import BEFORE from "./fixtures/gutterPartNamesBefore.json";

/** [the sample part, its name in the English and in the Russian app] */
const NOW: [string, string, string][] = [
  ["gutter", "Gutter · 5″ · K-Style · Aluminum · 0.027″ · White", "Gutter · 5″ · K-Style · Aluminum · 0.027″ · White"],
  ["coil", "Coil · 5″ · Aluminum · 0.027″ · White", "Coil · 5″ · Aluminum · 0.027″ · White"],
  ["section", "Gutter · 5″ · K-Style · Aluminum · 0.027″ · White · 10′ sections", "Gutter · 5″ · K-Style · Aluminum · 0.027″ · White · 10′ sections"],
  ["end cap L", "End Cap · 5″ · K-Style · Aluminum · White", "End Cap · 5″ · K-Style · Aluminum · White"],
  ["box miter out", "Box Miter Outside · 5″ · K-Style · Aluminum · White", "Box Miter Outside · 5″ · K-Style · Aluminum · White"],
  ["box miter in", "Box Miter Inside · 5″ · K-Style · Aluminum · White", "Box Miter Inside · 5″ · K-Style · Aluminum · White"],
  ["strip miter", "Strip Miter · 5″ · K-Style · Aluminum · White", "Strip Miter · 5″ · K-Style · Aluminum · White"],
  ["slip joint", "Slip Joint Connector · 5″ · K-Style · Aluminum · White", "Slip Joint Connector · 5″ · K-Style · Aluminum · White"],
  ["expansion joint", "Expansion Joint · 5″ · K-Style · Aluminum · White", "Expansion Joint · 5″ · K-Style · Aluminum · White"],
  ["outlet", "Outlet · 2×3", "Outlet · 2×3"],
  ["outlet round", "Outlet · 3″ · Round", "Outlet · 3″ · Round"],
  ["end with drop", "End with Drop · 2×3", "End with Drop · 2×3"],
  ["hanger screw", "Hidden Hanger with Screw · 5″", "Hidden Hanger with Screw · 5″"],
  ["hanger no screw", "Hidden Hanger without Screw · 5″", "Hidden Hanger without Screw · 5″"],
  ["hanger half round", "#10 Shank (fascia) · 6″ · Half Round", "#10 Shank (fascia) · 6″ · Half Round"],
  ["spike", "Gutter Spike · 5″", "Gutter Spike · 5″"],
  ["ferrule", "Ferrule · 5″", "Ferrule · 5″"],
  ["wedge", "Gutter Wedge · 5″", "Gutter Wedge · 5″"],
  ["splash guard", "Splash Guard · 1×1 ft", "Splash Guard · 1×1 ft"],
  ["rain chain adapter", "Rain Chain Adapter", "Rain Chain Adapter"],
  ["rain chain", "Rain Chain", "Rain Chain"],
  ["gutter guard", "Gutter Guard · 5″ · Micro-mesh", "Gutter Guard · 5″ · Micro-mesh"],
  ["gutter guard piece", "Gutter Guard · 5″ · Micro-mesh · 4′", "Gutter Guard · 5″ · Micro-mesh · 4′"],
  ["screw hanger", "Screw · #10 × 1 1/2″", "Screw · #10 × 1 1/2″"],
  ["screw wall", "Wall Screw · #10 × 1 1/2″", "Wall Screw · #10 × 1 1/2″"],
  ["screw zip", "Zip Screw · #8 × 1/2″ · White", "Zip Screw · #8 × 1/2″ · White"],
  ["anchor", "Anchor · for masonry", "Anchor · по камню"],
  ["strap of coil", "Downspout Strap · 2×3 · Aluminum", "Downspout Strap · 2×3 · Aluminum"],
  ["band", "Downspout Band · 2×3", "Downspout Band · 2×3"],
  ["rivet", "Pop Rivet #42 · Aluminum", "Pop Rivet #42 · Aluminum"],
  ["sealant", "Gutter Sealant · White", "Gutter Sealant · White"],
  ["touch up paint", "Touch Up Paint · White", "Touch Up Paint · White"],
  ["downspout", "Downspout · 2×3 · Corrugated Square · Aluminum · White", "Downspout · 2×3 · Corrugated Square · Aluminum · White"],
  ["downspout smooth", "Downspout · 2×3 · Smooth Square · Aluminum · White", "Downspout · 2×3 · Smooth Square · Aluminum · White"],
  ["downspout round", "Downspout · 3″ · Smooth Round · Aluminum · White", "Downspout · 3″ · Smooth Round · Aluminum · White"],
  ["elbow A", "Elbow A · 2×3 · 75° · Corrugated · Aluminum · White", "Elbow A · 2×3 · 75° · Corrugated · Aluminum · White"],
  ["elbow B", "Elbow B · 2×3 · 75° · Corrugated · Aluminum · White", "Elbow B · 2×3 · 75° · Corrugated · Aluminum · White"],
  ["elbow smooth", "Elbow · 2×3 · 75° · Smooth · Aluminum · White", "Elbow · 2×3 · 75° · Smooth · Aluminum · White"],
  ["elbow round", "Elbow · 3″ · Round · 75° · Smooth · Aluminum · White", "Elbow · 3″ · Round · 75° · Smooth · Aluminum · White"],
  ["offset", "Offset · 2×3 · 2″ · Corrugated · Aluminum · White", "Offset · 2×3 · 2″ · Corrugated · Aluminum · White"],
  ["funnel", "Funnel · 2×3 · Corrugated · Aluminum · White", "Funnel · 2×3 · Corrugated · Aluminum · White"],
  ["leader head", "Leader Head · 2×3 · Aluminum · White · Tapered", "Leader Head · 2×3 · Aluminum · White · Tapered"],
  ["leader head old", "Leader Head · 2×3 · Aluminum · White", "Leader Head · 2×3 · Aluminum · White"],
  ["diverter", "Cutoff with Diverter · 2×3 · Corrugated · Aluminum · White", "Cutoff with Diverter · 2×3 · Corrugated · Aluminum · White"],
  ["wire strainer", "Wire Strainer · 2×3", "Wire Strainer · 2×3"],
  ["extension", "Downspout Extension · 2×3 · Corrugated · Aluminum · White", "Downspout Extension · 2×3 · Corrugated · Aluminum · White"],
  ["flex", "Flexible Extension · White", "Flexible Extension · White"],
  ["splash block", "Splash Block", "Splash Block"],
  ["drain connection", "Drain Connection · 2×3", "Drain Connection · 2×3"],
  ["drain adapter", "Drain Adapter · 2×3", "Drain Adapter · 2×3"],
  ["work install 1", "Gutter installation · 1st story", "Монтаж gutter · 1 этаж"],
  ["work install 2", "Gutter installation · 2nd story", "Монтаж gutter · 2 этаж"],
  ["work downspout 3", "Downspout installation · 3rd story", "Монтаж downspout · 3 этаж"],
  ["work bend", "Downspout bend on site", "Гиб downspout по месту"],
  ["work corner_cut", "Gutter corner cut on site", "Вырезка угла gutter по месту"],
  ["work tearoff 4", "Old gutter removal · 4th story", "Демонтаж старого gutter · 4 этаж"],
  ["work tearoff_ds 1", "Old downspout removal · 1st story", "Демонтаж старого downspout · 1 этаж"],
  ["work guard_remove", "Old gutter guard removal", "Демонтаж старого gutter guard"],
  ["work guard_install", "Gutter guard installation", "Установка gutter guard"],
  ["work haul", "Debris haul-away", "Вывоз мусора"],
  ["work cleaning", "Gutter cleaning", "Чистка gutter"],
  ["work flush", "Downspout cleaning", "Чистка downspout"],
  ["work fabricate", "Gutter fabrication on site", "Изготовление gutter на месте"],
];

const plain = (s: string) => s.replace(/\u00a0/g, " ");

describe("unit:gutterPartNames5457", () => {
  it("the shut line's title: what it is, its size and style; the metal, the thickness and the colour open under it — the name alone says where", () => {
    const title = (id: string) => plain(lineTitleParts(partName(tFor("en"), NAMED_PARTS.find(([x]) => x === id)![1])).title);
    expect(["gutter", "end cap L", "hanger screw", "screw zip", "downspout smooth", "work install 1", "gutter guard", "coil"].map(title)).toEqual([
      "Gutter · 5″ · K-Style", "End Cap · 5″ · K-Style", "Hidden Hanger with Screw · 5″", "Zip Screw · #8 × 1/2″", "Downspout · 2×3 · Smooth Square", "Gutter installation · 1st story", "Gutter Guard · 5″ · Micro-mesh", "Coil · 5″",
    ]);
    expect(lineTitleParts(partName(tFor("en"), NAMED_PARTS.find(([x]) => x === "gutter")![1])).props).toBe("Aluminum · 0.027″ · White");
    expect(plain(lineTitleInline(partName(tFor("en"), NAMED_PARTS.find(([x]) => x === "end cap L")![1])))).toBe("End Cap · 5″ · K-Style (Aluminum, White)");
  });
  it("every part and work by the table", () => {
    expect(NAMED_PARTS.map(([id, p]) => [id, plain(partName(tFor("en"), p)), plain(partName(tFor("ru"), p))])).toEqual(NOW);
  });
  it("the names of before are read back as they were written (the frozen namer)", () => {
    expect(NAMED_PARTS.map(([id, p]) => [id, nameBefore("en", p, "ftin"), nameBefore("ru", p, "ftin"), nameBefore("es", p, "ftin")])).toEqual(BEFORE);
  });
  it("a screw's purpose is the line's description, not its name; two thicknesses of one part are told apart", () => {
    const part = (id: string) => NAMED_PARTS.find(([x]) => x === id)![1];
    const t = tFor("en");
    for (const [id, note] of [["screw hanger", "for gutter hangers"], ["screw wall", "downspout to wall"], ["diverter", "sends rain water into a barrel"]] as const) expect(lineDescribe(t)([part(id)], [part(id)])).toBe(note);
    const cap = part("end cap L");
    const thick = { ...cap, attrs: { ...cap.attrs, gauge: ".032" } };
    expect(lineDescribe(t)([thick], [cap, thick])).toBe("1 left · 0.032″");
    expect(partGroups(t, [cap, thick])[0]!.rows.map((r) => [r.title, r.props.join(" · "), r.qty])).toEqual([
      ["End Cap Left", "5″ · K-Style · Aluminum · White · 0.027″", "1 ea"],
      ["End Cap Left", "5″ · K-Style · Aluminum · White · 0.032″", "1 ea"],
    ]);
  });
});

/** a price list as an older build made it: the items under the names of then, a price the company set */
function oldList(lang: "en" | "ru"): { parts: PartQty[]; catalog: CatalogItem[] } {
  const parts = computeGutterParts(sampleJob({})).parts.filter((p) => p.use !== "purchase");
  const catalog = missingItems("11111111-1111-4111-8111-111111111111", parts.map((part) => ({ key: matchKey(part), part })), [], (p) => nameBefore(lang, p, "ftin")).map((it, i) => ({ ...it, priceCents: 1000 + i }));
  return { parts, catalog };
}
registerModule({ key: "gutters", itemName: autoItemName } as unknown as ModuleDef);
const lines = (parts: PartQty[], catalog: CatalogItem[]) => {
  let n = 0;
  return linesFromParts(parts, catalog, (p) => partName(tFor("en"), p), () => `l${n++}`, undefined, "m", undefined, "16", lineDescribe(tFor("en")), moduleNamed);
};

describe("unit:gutterPartNames5457 — only the words change", () => {
  it.each(["en", "ru"] as const)("the company's items (%s) show the new name: the same items, the same prices, none doubled", (lang) => {
    const { parts, catalog } = oldList(lang);
    const shown = withModuleNames(catalog);
    expect(shown.map((it) => ({ ...it, name: "" }))).toEqual(catalog.map((it) => ({ ...it, name: "" })));
    for (const p of parts) {
      const it = shown.find((x) => JSON.stringify(x.attributes) === JSON.stringify(catalog.find((c) => c.name === nameBefore(lang, p, "ftin"))?.attributes));
      if (it && !matchAttrs(p).color) expect(it.name).toBe(partName(tFor(lang), p));
    }
    expect(shown.filter((it, i) => it.name !== catalog[i]!.name).length).toBeGreaterThan(5);
    expect(withModuleNames(shown)).toBe(shown);
    expect(missingItems("11111111-1111-4111-8111-111111111111", parts.map((part) => ({ key: matchKey(part), part })), shown, (p) => partName(tFor("en"), p))).toEqual([]);
    const sum = (c: CatalogItem[]) => lines(parts, c).reduce((s, l) => s + lineTotal(l), 0);
    expect(sum(shown)).toBe(sum(catalog));
  });
  it("a name a person gave stays", () => {
    const { catalog } = oldList("en");
    const mine = { ...catalog[0]!, name: "My gutter, best one" };
    expect(autoItemName(mine)).toBeUndefined();
  });

  it("the ordinary recount: a line the person did not rename takes the new name, a renamed one stays", () => {
    const parts = computeGutterParts(sampleJob({})).parts.filter((p) => p.use !== "purchase");
    let n = 0;
    const old = linesFromParts(parts, [], (p) => nameBefore("en", p, "ftin"), () => `l${n++}`);
    const next = linesFromParts(parts, [], (p) => partName(tFor("en"), p), () => `n${n++}`);
    const key = (l: CustomLine) => (l as unknown as { source: { key: string } }).source.key;
    const mine = old.map((l, i) => (i === 0 ? { ...l, name: "Gutter the way I call it" } : l));
    const got = resyncLines(mine, next);
    expect(got[0]!.name).toBe("Gutter the way I call it");
    expect(got.length).toBeGreaterThan(3);
    for (const l of got.slice(1)) expect(l.name).toBe(next.find((x) => key(x) === key(l))!.name);
    expect(got.map((l) => [l.id, l.quantity, l.unitPriceCents])).toEqual(mine.map((l) => [l.id, l.quantity, l.unitPriceCents]));
    expect(got.some((l, i) => i > 0 && l.name !== mine[i]!.name)).toBe(true);
  });
  it("the whole-job removal of the old system has its name (#5491)", () => {
    const p = { key: "labor.system_removal", kind: "labor", unit: "ea", qty: "1", section: "labor", use: "estimate", attrs: { work: "system_removal", story: "1" } } as unknown as PartQty;
    // (one of version 18 — a company's item, a sent estimate — still says its storey)
    expect([plain(partName(tFor("en"), p)), plain(partName(tFor("ru"), p))]).toEqual(["Old gutter system removal · 1st story", "Демонтаж старой системы · 1 этаж"]);
    const now = { ...p, attrs: { work: "system_removal" } } as PartQty;
    expect((["en", "ru", "es"] as const).map((l) => partName(tFor(l), now))).toEqual(["Old gutter system removal", "Демонтаж старой системы", "Retiro del sistema de canaletas viejo"]);
  });
});
