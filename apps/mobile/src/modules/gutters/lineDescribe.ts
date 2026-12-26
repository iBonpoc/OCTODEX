/**
 * #4495 (founder 16.12, #4496 «А»: one list): what the estimate's «Materials» appendix used to add to a line, now the line's own
 * description — an end cap's sides («1 left + 1 right»: the price list has one item for both, the line adds them up) and a downspout's
 * sticks when there is more than one and they make exactly the line's feet («3 × 10′ lengths»): with an extension's pipe or an offcut left over they say
 * another length than the line — the supplier's order lists them, the client's line does not. In the CLIENT's language (rule 7: `t` is the document's). Pure.
 */
import { dec, type PartQty } from "@octo/estimating-engine";
import type { DictKey } from "@/i18n";
import { fmtLen, type LenFormat } from "./canvas/format";
import type { LineDescribe } from "./estimate";
import { gaugeText, partName, partView } from "./prices";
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
    // a downspout's pipe: its sticks; one stick says nothing new, sticks of another length than the line contradict it (#5149)
    const pipe = members[0];
    if (pipe && pipe.section === "downspouts" && !pipe.attrs.stickIn && !pipe.attrs.part) {
      const key = stickKey(pipe.attrs);
      const sticks = all.filter((p: PartQty) => p.attrs.stickIn && p.section === "downspouts" && stickKey(p.attrs) === key);
      const n = sticks.reduce((s, p) => s.add(p.qty), dec(0));
      const len = sticks[0]?.attrs.stickIn;
      const feet = members.reduce((s, p) => s.add(p.qty), dec(0));
      if (len && n.gt(1) && n.mul(len).toString() === feet.mul(12).toString()) out.push(t("mod.gutters.view.sticks", { n: n.toString(), len: fmtLen(Number(len), fmt) }));
    }
    // #5457: what the part is for (a screw's place; a supplier's word in the client's words) is said here, not in the name
    if (pipe) {
      const v = partView(t, pipe, fmt);
      if (v.note) out.push(v.note);
      // two thicknesses of one part in the job: the name does not say it, the line does
      const gauge = pipe.attrs.gauge;
      if (gauge && pipe.section !== "gutter" && all.some((p) => p.kind === "material" && p.use !== "purchase" && !!p.attrs.gauge && p.attrs.gauge !== gauge && partName(t, p, fmt) === partName(t, pipe, fmt))) out.push(gaugeText(t, gauge));
    }
    return out.length ? out.join(" · ") : undefined;
  };
}
