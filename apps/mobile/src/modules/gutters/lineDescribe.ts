/**
 * #4495 (founder 16.12, #4496 «А»: one list): what the estimate's «Materials» appendix used to add to a line, now the line's own
 * description — an end cap's sides («1 left + 1 right»: the price list has one item for both, the line adds them up) and a downspout's
 * sticks to buy when there is more than one («3 × 10′ lengths»). In the CLIENT's language (rule 7: `t` is the document's). Pure.
 */
import { dec, type PartQty } from "@octo/estimating-engine";
import type { DictKey } from "@/i18n";
import { fmtLen, type LenFormat } from "./canvas/format";
import type { LineDescribe } from "./estimate";
import { stickKey } from "./view/spec";

type Tr = (key: DictKey, params?: Record<string, string | number>) => string;

export function lineDescribe(t: Tr, fmt: LenFormat = "ftin"): LineDescribe {
  return (members, all) => {
    const out: string[] = [];
    // the end caps: how many of each side the line holds
    let l = dec(0);
    let r = dec(0);
    for (const p of members) {
      if (p.attrs.side === "L") l = l.add(p.qty);
      else if (p.attrs.side === "R") r = r.add(p.qty);
    }
    const sides = [l.gt(0) ? t("mod.gutters.est.left", { n: l.toString() }) : "", r.gt(0) ? t("mod.gutters.est.right", { n: r.toString() }) : ""].filter(Boolean);
    if (sides.length) out.push(sides.join(" + "));
    // a downspout's pipe: the sticks bought for it (the supplier's order lists them, the client reads them here); one stick says nothing new
    const pipe = members[0];
    if (pipe && pipe.section === "downspouts" && !pipe.attrs.stickIn && !pipe.attrs.part) {
      const key = stickKey(pipe.attrs);
      const sticks = all.filter((p: PartQty) => p.attrs.stickIn && p.section === "downspouts" && stickKey(p.attrs) === key);
      const n = sticks.reduce((s, p) => s.add(p.qty), dec(0));
      const len = sticks[0]?.attrs.stickIn;
      if (len && n.gt(1)) out.push(t("mod.gutters.view.sticks", { n: n.toString(), len: fmtLen(Number(len), fmt) }));
    }
    return out.length ? out.join(" · ") : undefined;
  };
}
