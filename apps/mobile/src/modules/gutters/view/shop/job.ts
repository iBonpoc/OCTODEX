/** What the shop drawings print beside the measurement (#1349): the company, the job, the company's rules, the words. */
import { sizeText } from "../../sizeText";
import type { GutterRulesOverride, PartQty } from "@octo/estimating-engine";
import type { DictKey } from "@/i18n";
import { ABOUT, fmtLen, type LenFormat } from "../../canvas/format";
import { fi } from "./model";

export type Tr = (key: DictKey, params?: Record<string, string | number>) => string;

/** the title block's fields; one that is not known stays a blank to fill by hand (or «—»), never a made-up value */
export interface ShopJob {
  company: { name: string; lines: string[] };
  project?: string;
  client?: string;
  address?: string;
  drawnBy?: string;
  checked?: string;
  /** the document's date, US format */
  date: string;
  rev?: string;
  projectNo?: string;
}

/** the company's rules a quantity's basis is worded from (Settings → Gutters); the quantities are the engine's */
export interface ShopRules {
  hangerSpacingIn: number;
  /** #4463 PR-Б: each hanger's own step (Settings → Gutters → Крепления), inches; unset — `hangerSpacingIn` */
  hangerStepIn?: Record<string, number>;
  hangerExtra: boolean;
  /** the fixed waste of every gutter stock, feet (#1355); 0 — none */
  wasteFt: number;
  dsStickFt: number;
  storyFt: number;
  /** how a corner is made when the drawing does not say */
  corner: "cut" | "strip" | "prefab";
  /** the company's engine rules (#1973): a downspout without its own elbows shows the engine's default (bent on site, 3 × A, 1 × 75°
   *  and a 2″ offset), never «TBD» */
  engine?: GutterRulesOverride;
}

export interface ShopCtx {
  /** the document's translator */
  t: Tr;
  job: ShopJob;
  rules: ShopRules;
  /** the estimate's materials, as the engine counted them */
  parts: readonly PartQty[];
  fmt: LenFormat;
}

/** a word of the shop drawings' dictionary */
export const sw = (t: Tr, k: string, p?: Record<string, string | number>) => t(`mod.gutters.shop.${k}` as DictKey, p);
/** the same, as a drawing letters it */
export const SW = (t: Tr, k: string, p?: Record<string, string | number>) => sw(t, k, p).toLocaleUpperCase();
/** a value's word where the dictionary has one (a profile, a material, a colour), else the value as the company typed it */
export const attrWord = (t: Tr, group: "p" | "m" | "c" | "sh", v: string) => {
  const k = `mod.gutters.attr.${group}.${v}` as DictKey;
  const w = t(k);
  return w === k ? v : w;
};
/** a length on the sheet: feet-inches as a drawing writes them (44'-6"), or the company's metric format */
export const lenText = (inches: number, fmt: LenFormat) => (fmt === "ftin" ? fi(inches) : fmtLen(inches, fmt));
/** #3557: a segment's length, «≈» when it was read off a photo */
export const segLen = (sg: { lengthIn: number; run: { byPhoto?: true } }, fmt: LenFormat) => `${sg.run.byPhoto ? ABOUT : ""}${lenText(sg.lengthIn, fmt)}`;
/** the cross-section — one format everywhere (#1916): «2×3», a round «3″» */
export const dsSizeText = sizeText;

/** the title block's company lines and the job's fields, from what the app knows; the rest stays blank on the sheet */
export function shopJob(company: { name: string; address?: string; phone?: string; licenses?: { kind: string; number: string }[] }, x: { client?: string; address?: string; date: string }): ShopJob {
  const lines = [company.address, company.phone, ...(company.licenses ?? []).map((l) => `${l.kind} #${l.number}`.trim())].filter((v): v is string => !!v);
  return { company: { name: company.name, lines }, ...(x.client ? { client: x.client } : {}), ...(x.address ? { address: x.address } : {}), date: x.date };
}

/** #4463 PR-Б: the step the note says for these hanger kits — one number, or the different ones «24/30» (each kit its own step) */
export const hangerStepText = (r: Pick<ShopRules, "hangerSpacingIn" | "hangerStepIn">, kits: readonly (string | undefined)[]): string => {
  const steps = [...new Set(kits.map((k) => (k && r.hangerStepIn?.[k]) || r.hangerSpacingIn))].sort((a, b) => a - b);
  return (steps.length ? steps : [r.hangerSpacingIn]).join("/");
};
