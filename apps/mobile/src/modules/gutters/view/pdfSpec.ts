/**
 * #4333 (founder 13.12, #4308 п.1: «в конце — спецификация»; #4346: «цвет самореза — спецификация, так же как gutters и downspouts»):
 * the specification at the end of the client's drawing PDF — what goes on the house, in the CLIENT's language (rule 7), no prices:
 * coil (width, metal, gauge, colour), the gutter, the corners and end caps, the downspouts (size, colour, how many), the hangers
 * (kind, spacing, how many), the #8 × ½″ screws in their colour. Pure: rows from the engine's parts and the measurement's spec.
 */
import type { DictKey } from "@/i18n";
import type { PartQty } from "@octo/estimating-engine";
import { fmtLen, type LenFormat } from "../canvas/format";
import { partQty, partView } from "../prices";
import { dsTotals, type MeasureSpec } from "./spec";

type Tr = (key: DictKey, params?: Record<string, string | number>) => string;

export type SpecGroup = "coil" | "gutter" | "corners" | "ds" | "hangers" | "screws";
export interface SpecRow {
  group: SpecGroup;
  title: string;
  props: string[];
  /** empty — the row says what, not how much (the coil: the supplier's order counts it) */
  qty: string;
}

const GROUPS: SpecGroup[] = ["coil", "gutter", "corners", "ds", "hangers", "screws"];
/** the #8 × ½″ screw of the joints (its colour is the stock's, #4334) */
const isJointScrew = (p: PartQty) => /^screw\.8x05(\.|$)/.test(p.key);

export function pdfSpecRows(t: Tr, spec: Pick<MeasureSpec, "parts" | "corners" | "ds" | "chains">, fmt: LenFormat = "ftin"): SpecRow[] {
  const rows: SpecRow[] = [];
  const one = (group: SpecGroup, p: PartQty, qty = partQty(t, p, fmt), more: string[] = []) => {
    // an end cap says its side (L / R): two rows of one name would read as a mistake
    const v = partView(t, p, fmt, { side: true });
    rows.push({ group, title: v.title, props: [...v.props.filter(Boolean), ...(v.note ? [v.note] : []), ...more], qty });
  };
  for (const p of spec.parts) {
    if (p.kind !== "material") continue;
    // the coil says its gauge (founder: «ширина, металл, толщина, цвет»); none drawn — said so, never a blank place
    if (p.key.startsWith("coil.")) one("coil", p, "", p.attrs.gauge ? [] : [t("mod.gutters.pdf.specNoGauge")]);
    else if (p.key.startsWith("gutter.") && p.use !== "purchase") one("gutter", p);
    else if (p.section === "corners_caps") one("corners", p);
    else if (p.key.startsWith("hanger.")) {
      const sp = Number(p.why?.params?.spacingIn);
      one("hangers", p, undefined, sp > 0 ? [t("mod.gutters.pdf.specEvery", { len: fmtLen(sp, fmt) })] : []);
    } else if (isJointScrew(p)) {
      // the client reads the screw and its colour (#4346), not the crew's «metal to metal: joints, elbows…»
      const v = partView(t, p, fmt);
      const c = p.attrs.color;
      const cw = c ? t(`mod.gutters.attr.c.${c}` as DictKey) : "";
      rows.push({ group: "screws", title: v.title, props: c ? [cw === `mod.gutters.attr.c.${c}` ? c : cw] : [], qty: partQty(t, p, fmt) });
    }
  }
  // the corners cut on site have no part of their own: «outside 90°» and how many, by kind and angle
  const cut = new Map<string, { kind: string; deg: number; n: number }>();
  for (const c of spec.corners) {
    const k = `${c.kind}.${c.angleDeg}`;
    cut.set(k, { kind: c.kind, deg: c.angleDeg, n: (cut.get(k)?.n ?? 0) + 1 });
  }
  for (const c of cut.values()) {
    const kind = t(c.kind === "in" ? "mod.gutters.draw.cornerIn" : c.kind === "out" ? "mod.gutters.draw.cornerOut" : "mod.gutters.draw.cornerBay");
    rows.push({ group: "corners", title: t("mod.gutters.view.cornerTitle", { k: kind, deg: c.deg }), props: [], qty: partQty(t, { qty: String(c.n), unit: "ea" }, fmt) });
  }
  // the downspouts by kind: «2 × 10′» — how many and the length of them all
  for (const g of dsTotals(spec.ds)) {
    const v = partView(t, { key: "ds", kind: "material", attrs: { shape: g.shape, size: g.size, ...(g.dsStyle ? { dsStyle: g.dsStyle } : {}), ...(g.material ? { material: g.material } : {}), ...(g.color ? { color: g.color } : {}) } }, fmt);
    rows.push({ group: "ds", title: v.title, props: v.props.filter(Boolean), qty: `${partQty(t, { qty: String(g.ns.length), unit: "ea" }, fmt)} · ${fmtLen(g.orderIn, fmt)}` });
  }
  // #495 а PR-2: the rain chains — one row: how many and the length of them all
  if (spec.chains?.length) rows.push({ group: "ds", title: t("mod.gutters.attr.kind.chain").replace("\n", " "), props: [], qty: `${partQty(t, { qty: String(spec.chains.length), unit: "ea" }, fmt)} · ${fmtLen(spec.chains.reduce((a, c) => a + c.lengthIn, 0), fmt)}` });
  return GROUPS.flatMap((g) => rows.filter((r) => r.group === g));
}
