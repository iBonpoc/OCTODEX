/**
 * «Что на доме» (#4331) as cards (#4500, founder 16.12: «И такими же карточками должно быть в замере, когда я открываю, тоже разделено
 * все»; DS §8.3а): a card a kind — gutters by size, profile and colour, downspouts by kind, the corners. Shut — the kind, «N шт», the
 * length on the right; open — each piece of it: «Gutter 1 · 20′ · этаж 2», «Downspout 1 · 12′ · Extension 4′», the corners by kind.
 * No prices: this is the measurement. Pure — the screen and the unit tests read it.
 * #4800 (founder 19.12: «что на доме — нужно обдумать и решить»; decision of shift 59, founder 20.12: «делаем по предложению»): what was
 * DRAWN on the house, checked in 5 seconds before the estimate — a gutter is counted in pieces of the wall («3 участка», never «шт»: it is
 * measured in feet); one more card «Концы и сливы» (End Cap N · Outlet N — they are on the drawing as L/R and D1 and change the estimate),
 * the engine's own count (`spec.parts`, rule 8). Order: gutters → downspouts → rain chains → corners → ends and outlets; no empty card.
 */
import type { DictKey } from "@/i18n";
import type { PluralBase } from "@/i18n/translate";
import { fmtLen, type LenFormat } from "../canvas/format";
import { partView, sizeText } from "../prices";
import { dsTotals, type MeasureSpec } from "./spec";

type Tr = (key: DictKey, p?: Record<string, string | number>) => string;
type Tn = (base: PluralBase, n: number, p?: Record<string, string | number>) => string;
export interface HouseFact { label: string; value: string }
export interface HouseCard {
  key: string;
  title: string;
  /** «3 шт» — under the name */
  qty: string;
  /** the length along the wall — on the right; none for the corners (their count is «N шт» already, design-review #4500) */
  figure?: string;
  facts: HouseFact[];
}

const k = (s: string) => `mod.gutters.view.${s}` as DictKey;

export function houseCards(t: Tr, tn: Tn, spec: Pick<MeasureSpec, "runs" | "ds" | "corners" | "chains" | "parts">, fmt: LenFormat): HouseCard[] {
  // a word of the dictionary, or the value itself when the company named it its own way (a colour of its own)
  const word = (key: string, raw: string) => {
    const v = t(key as DictKey);
    return v === key ? raw : v;
  };
  const len = (inches: number) => fmtLen(inches, fmt).replace(/ /g, "\u00a0");
  const story = (s: number) => (s > 1 ? t(k("houseStory"), { n: s }) : "");
  const cards: HouseCard[] = [];
  const byKind = new Map<string, { title: string; inches: number; runs: MeasureSpec["runs"] }>();
  for (const r of spec.runs) {
    const title = [`${sizeText(r.size)} ${word(`mod.gutters.pr.prof.${r.profile}`, r.profile)}`, r.color ? word(`mod.gutters.attr.c.${r.color}`, r.color) : null].filter(Boolean).join(" · ");
    const cur = byKind.get(title) ?? { title, inches: 0, runs: [] };
    cur.inches += r.backIn;
    cur.runs.push(r);
    byKind.set(title, cur);
  }
  [...byKind.values()].forEach((g, i) =>
    cards.push({
      key: `gutter-${i}`,
      title: g.title,
      qty: tn("mod.gutters.view.housePieces", g.runs.length),
      figure: len(g.inches),
      facts: g.runs.map((r) => ({ label: t(k("houseRun"), { n: r.n }), value: [len(r.backIn), story(r.story)].filter(Boolean).join(" · ") })),
    }),
  );
  dsTotals(spec.ds).forEach((g, i) => {
    const v = partView(t, { key: "ds", kind: "material", attrs: { shape: g.shape, size: g.size, ...(g.dsStyle ? { dsStyle: g.dsStyle } : {}), ...(g.color ? { color: g.color } : {}) } }, fmt);
    const mine = spec.ds.filter((x) => g.ns.includes(x.n));
    cards.push({
      key: `ds-${i}`,
      title: v.title,
      qty: t(k("houseN"), { n: g.ns.length }),
      figure: len(g.lengthIn),
      facts: mine.map((x) => {
        const bottom = x.bottom && x.bottom !== "none" ? [word(`mod.gutters.attr.b.${x.bottom}`, x.bottom), x.bottomIn ? len(x.bottomIn) : ""].filter(Boolean).join(" ") : "";
        return { label: t(k("houseDs"), { n: x.n }), value: [len(x.lengthIn), bottom, story(x.story)].filter(Boolean).join(" · ") };
      }),
    });
  });
  // #495 а PR-2 (П49): the rain chains — one card, each chain its length and storey (its own number, as the canvas «D…»)
  if (spec.chains?.length) {
    cards.push({
      key: "chains",
      title: t("mod.gutters.attr.kind.chain").replace("\n", " "),
      qty: t(k("houseN"), { n: spec.chains.length }),
      figure: len(spec.chains.reduce((a, x) => a + x.lengthIn, 0)),
      facts: spec.chains.map((x) => ({ label: t(k("houseDs"), { n: x.n }), value: [len(x.lengthIn), story(x.story)].filter(Boolean).join(" · ") })),
    });
  }
  if (spec.corners.length) {
    const by = new Map<string, number>();
    for (const c of spec.corners) by.set(c.kind, (by.get(c.kind) ?? 0) + 1);
    cards.push({
      key: "corners",
      title: t(k("corners")),
      qty: t(k("houseN"), { n: spec.corners.length }),
      facts: (["out", "in", "bay"] as const).filter((x) => by.has(x)).map((x) => ({ label: t(k(`houseCorner.${x}`)), value: t(k("houseN"), { n: by.get(x)! }) })),
    });
  }
  // #4800 п.3: the free ends and the outlets as the estimate counts them (the engine's parts)
  const count = (part: string) => spec.parts.filter((x) => x.attrs.part === part).reduce((a, x) => a + Number(x.qty), 0);
  const ends = [
    { label: t("mod.gutters.pr.p.end_cap"), n: count("end_cap") },
    { label: t("mod.gutters.pr.p.outlet"), n: count("outlet") },
  ].filter((x) => x.n > 0);
  if (ends.length) {
    cards.push({
      key: "ends",
      title: t(k("houseEnds")),
      // what is under the name says each kind (crm-review: «2 шт» of an End Cap and an Outlet together says little)
      qty: ends.map((x) => `${x.label} ${x.n}`).join(" · "),
      facts: ends.map((x) => ({ label: x.label, value: t(k("houseN"), { n: x.n }) })),
    });
  }
  return cards;
}
