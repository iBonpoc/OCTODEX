/**
 * What a hint of «Проверка чертежа» says (docs/specs/79-gutters-drawing-checks.md §5.2): its finding and where it is. Pure — the sheet, the
 * measurement's view and the unit tests read it (#4251: moved out of `ChecksSheet.tsx`, which needs react-native).
 */
import type { DictKey } from "@/i18n";
import { dsKindOf } from "../canvas/attrs";
import type { DrawingHint } from "../canvas/checks";
import { fmtLen, type LenFormat } from "../canvas/format";
import { partNos } from "../canvas/partNo";
import { runLengthIn, type Drawing } from "../geometry";
import { sizeText } from "../sizeText";
import { runKindText, unbroken } from "./kindText";

const k = (s: string) => `mod.gutters.check.${s}` as DictKey;

/** what a hint says, in the app's language: the finding and where it is («Gutter 3 · 12′»); `est` — one more quiet line: what the estimate
 *  counts there (#4177: a corner of two kinds — «В смете — угол K‑Style 5″», or «Всё верно» reads as «counted right», crm and design review) */
export function hintText(t: (key: DictKey, p?: Record<string, string | number>) => string, h: DrawingHint, d: Pick<Drawing, "runs" | "downspouts">, fmt: LenFormat): { title: string; where: string; est?: string } {
  const len = (inches: number) => fmtLen(inches, fmt);
  // a drop and a gap are small: inches for feet-and-inches, the company's own metric unit otherwise
  const small = (inches: number) => fmtLen(inches, fmt === "ftin" ? "in" : fmt);
  const no = (id: string | undefined) => (id ? d.runs.findIndex((r) => r.id === id) : -1);
  const i = h.runIds.length ? no(h.runIds[0]) : -1;
  const whereOne = i >= 0 ? t(k("where"), { n: i + 1, len: len(runLengthIn(d.runs[i]!)) }) : t(k("whereDs"));
  // code review #4177: every code says its own words — a new one never falls into another's («Downspout не стоит на gutter»)
  switch (h.code) {
    case "no_ds": return { title: t(k("no_ds")), where: whereOne };
    case "far_ds": return { title: t(k("far_ds"), { len: len(h.lengthIn ?? 0), drop: small(h.dropIn ?? 0) }), where: whereOne };
    case "near_corner": return { title: t(k("near_corner"), { gap: small(h.gapIn ?? 0) }), where: whereOne };
    case "ds_off_run": {
      // #4251: a downspout whose gutter is gone has no number (#4159: it is on no canvas and no paper) — it is told by its kind and size,
      // in the words of its window: «Downspout · Smooth Square · 2×3″»
      const x = d.downspouts.find((y) => y.id === h.downspoutId);
      const what = x ? [t(`mod.gutters.attr.kind.${dsKindOf(x.shape, x.dsStyle).key}` as DictKey).replace("\n", " "), sizeText(x.size)].filter(Boolean).join(" · ") : "";
      return { title: t(k("ds_off_run")), where: what ? `${t(k("whereDs"))} · ${what}` : whereOne };
    }
    case "corner_mixed": {
      // the corner's first gutter is the one the estimate takes its kind from (`toMeasurement`: the corner of `findCorners`' first run)
      const [a, b] = h.runIds.map((id) => d.runs.find((r) => r.id === id));
      const kind = (r: typeof a) => (r ? unbroken(runKindText(t, r.attrs)) : "");
      const j = no(h.runIds[1]);
      return {
        title: t(k("corner_mixed"), { a: kind(a), b: kind(b) }),
        where: i >= 0 && j >= 0 ? t(k("corner_mixedWhere"), { n: i + 1, m: j + 1 }) : whereOne,
        est: t(k("corner_mixedEst"), { a: kind(a) }),
      };
    }
    case "ds_bottom_no_len": {
      // #4189: the bottom's own name (English, rule 7) and the downspout's number as on the canvas and its window («Downspout № 2», as the window's head)
      const x = d.downspouts.find((y) => y.id === h.downspoutId);
      const n = h.downspoutId ? partNos(d).ds.get(h.downspoutId) : undefined;
      return {
        title: t(k("ds_bottom_no_len"), { b: x ? t(`mod.gutters.attr.b.${x.bottom.kind}` as DictKey) : "" }),
        where: n !== undefined && i >= 0 ? t(k("ds_bottom_no_lenWhere"), { n, m: i + 1 }) : whereOne,
        est: t(k("ds_bottom_no_lenEst")),
      };
    }
    case "outlet_nowhere": {
      // #4197 PR-2a: the outlet's own number («O1», its window «Outlet № 1») and its gutter's
      const n = h.downspoutId ? partNos(d).outlet.get(h.downspoutId) : undefined;
      return { title: t(k("outlet_nowhere")), where: n !== undefined && i >= 0 ? t(k("outlet_nowhereWhere"), { n, m: i + 1 }) : whereOne };
    }
    case "ds_load":
      // #4221: the gutter the water from above falls on, and its downspouts against what its water wants
      return { title: t(k("ds_load")), where: i >= 0 ? t(k("ds_loadWhere"), { m: i + 1, have: h.have ?? 0, need: h.need ?? 0 }) : whereOne };
    default: {
      const never: never = h.code;
      return never;
    }
  }
}
