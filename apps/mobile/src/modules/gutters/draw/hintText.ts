/**
 * What a hint of «Проверка чертежа» says (docs/specs/79-gutters-drawing-checks.md §5.2): its finding and where it is. Pure — the sheet, the
 * measurement's view and the unit tests read it (#4251: moved out of `ChecksSheet.tsx`, which needs react-native).
 */
import type { DictKey } from "@/i18n";
import { dsKindOf } from "../canvas/attrs";
import { dsKindText } from "./kindText";
import type { DrawingHint } from "../canvas/checks";
import { dsLengthLine } from "../canvas/dsLength";
import { fmtLen, type LenFormat } from "../canvas/format";
import { partNos } from "../canvas/partNo";
import { runLengthIn, type Drawing } from "../geometry";
import { sizeText } from "../sizeText";

const k = (s: string) => `mod.gutters.check.${s}` as DictKey;

/** what a hint says, in the app's language: the finding and where it is («Gutter 3 · 12′»); `est` — one more quiet line: what the estimate
 *  counts there (#4177: a corner of two kinds — «В смете — угол K‑Style 5″», or «Оставить так» reads as «counted right», crm and design review) */
export function hintText(t: (key: DictKey, p?: Record<string, string | number>) => string, h: DrawingHint, d: Pick<Drawing, "runs" | "downspouts">, fmt: LenFormat): { title: string; where: string; est?: string } {
  const len = (inches: number) => fmtLen(inches, fmt);
  // a drop and a gap are small: inches for feet-and-inches, the company's own metric unit otherwise
  const small = (inches: number) => fmtLen(inches, fmt === "ftin" ? "in" : fmt);
  const no = (id: string | undefined) => (id ? d.runs.findIndex((r) => r.id === id) : -1);
  const i = h.runIds.length ? no(h.runIds[0]) : -1;
  /** its number (canvas/partNo.ts), not its place: they part once the client signed */
  const nos = partNos(d), m = i >= 0 ? nos.run.get(d.runs[i]!.id)! : 0;
  const whereOne = i >= 0 ? t(k("where"), { n: m, len: len(runLengthIn(d.runs[i]!)) }) : t(k("whereDs"));
  // code review #4177: every code says its own words — a new one never falls into another's («Downspout не стоит на gutter»)
  switch (h.code) {
    case "no_ds": return { title: t(k("no_ds")), where: whereOne };
    case "far_ds": return { title: t(k("far_ds"), { len: len(h.lengthIn ?? 0), max: len(h.limitIn ?? 0) }), where: whereOne };
    // #5149: the number is the whole joined line's — a line of several gutters says so, or «Gutter 1 · 54′ · 1 из 3» reads as a mistake
    case "ds_short": return { title: t(k("ds_short"), { have: h.have ?? 0, need: h.need ?? 0 }), where: h.runIds.length > 1 && i >= 0 ? t(k("whereLine"), { n: m, len: len(h.lengthIn ?? 0) }) : whereOne };
    case "near_corner": return { title: t(k("near_corner"), { gap: small(h.gapIn ?? 0) }), where: whereOne };
    case "ds_off_run": {
      // #4251: a downspout whose gutter is gone has no number (#4159: it is on no canvas and no paper) — it is told by its kind and size,
      // in the words of its window: «Downspout · Smooth Square · 2×3″»
      const x = d.downspouts.find((y) => y.id === h.downspoutId);
      const what = x ? dsKindText(t, x) : "";
      return { title: t(k("ds_off_run")), where: what ? `${t(k("whereDs"))} · ${what}` : whereOne };
    }
    case "ds_bottom_no_len": {
      // #4189: the bottom's own name (English, rule 7) and the downspout's number as on the canvas and its window («Downspout № 2», as the window's head)
      const x = d.downspouts.find((y) => y.id === h.downspoutId);
      const n = h.downspoutId ? nos.ds.get(h.downspoutId) : undefined;
      return {
        title: t(k("ds_bottom_no_len"), { b: x ? t(`mod.gutters.attr.b.${x.bottom.kind}` as DictKey) : "" }),
        where: n !== undefined && i >= 0 ? t(k("ds_bottom_no_lenWhere"), { n, m }) : whereOne,
        est: t(k("ds_bottom_no_lenEst")),
      };
    }
    case "ds_roof_first": {
      const x = d.downspouts.find((y) => y.id === h.downspoutId);
      const n = h.downspoutId ? nos.ds.get(h.downspoutId) : undefined;
      return {
        title: t(k("ds_roof_first")),
        where: n !== undefined && i >= 0 ? t(k("ds_bottom_no_lenWhere"), { n, m }) : whereOne,
        est: t(k("ds_roof_firstEst"), { ft: x ? dsLengthLine(x, Number(d.runs[i]?.attrs.story) || 1).orderFt : 0 }),
      };
    }
    case "outlet_nowhere": {
      // #4197 PR-2a: the outlet's own number («O1», its window «Outlet № 1») and its gutter's
      const n = h.downspoutId ? nos.outlet.get(h.downspoutId) : undefined;
      return { title: t(k("outlet_nowhere")), where: n !== undefined && i >= 0 ? t(k("outlet_nowhereWhere"), { n, m }) : whereOne };
    }
    case "ds_load":
      // #4221: the gutter the water from above falls on, and its downspouts against what its water wants
      return { title: t(k("ds_load")), where: i >= 0 ? t(k("ds_loadWhere"), { m, have: h.have ?? 0, need: h.need ?? 0 }) : whereOne };
    case "along_run": {
      // #1330 (rule 33): what is wrong — the two gutters and their common stretch; what to do — one line under it
      const j = no(h.runIds[1]);
      return {
        title: t(k("along_run")),
        where: i >= 0 && j >= 0 ? t(k("along_runWhere"), { n: Math.min(i, j) + 1, m: Math.max(i, j) + 1, len: len(h.lengthIn ?? 0) }) : whereOne,
        est: t(k("along_runFix")),
      };
    }
    case "mixed_gutter":
    case "mixed_ds": {
      // #4508 (rule 33): what is not right — the kinds and how many of each, the main one first; what to do — the title says it
      const list = (h.variants ?? []).map((v) => t(k("mixedItem"), { what: variantLabel(t, h.code as "mixed_gutter" | "mixed_ds", v.key), n: v.count })).join(", ");
      return { title: t(k(h.code)), where: list, est: t(k("mixedFix")) };
    }
    default: {
      const never: never = h.code;
      return never;
    }
  }
}

/** #4508: a kind of a mixed drawing in the panel's words — a gutter «6″ K-Style», a downspout «Smooth Square 2×3″» (rule 7: names in English) */
export function variantLabel(t: (key: DictKey, p?: Record<string, string | number>) => string, code: "mixed_gutter" | "mixed_ds", key: string): string {
  if (code === "mixed_gutter") {
    const [profile, size] = key.split(":");
    return `${sizeText(size ?? "")} ${t(`mod.gutters.attr.p.${profile}` as DictKey)}`;
  }
  const [shape, style, size] = key.split(":");
  return `${t(`mod.gutters.attr.kind.${dsKindOf(shape ?? "rect", style).key}` as DictKey).replace("\n", " ")} ${sizeText(size ?? "")}`;
}
