/**
 * #5457: the names the module gave BEFORE the founder's renaming (25.12) — frozen. A price-list item and a draft's line keep their name
 * as a text; one that reads exactly as the module named it then is not a person's own name and takes the new one (autoNames.ts).
 * Never change this file with the names: it is what the data on the phones says. Older builds write nothing else.
 * #5538: «Box» became «Traditional Box», so there are two former wordings: this one, and the one of #5457 with «Box» (`boxEraTr`).
 */
import type { PartQty } from "@octo/estimating-engine";
import type { DictKey } from "@/i18n";
import { tFor, type DocLang } from "@/i18n/translate";
import type { LenFormat } from "../canvas/format";
import { openInPart } from "../canvas/undecided";
import { attrText, humanRank, matchAttrs, partName, partView, partWord, WORK_WORDS } from "../prices";

type Tr = (key: DictKey, params?: Record<string, string | number>) => string;

/** the words that changed, as they were */
const BEFORE: Record<DocLang, Record<string, string>> = {
  en: {
    "mod.gutters.pr.prof.box": "Box",
    "mod.gutters.open.w.profile": "profile",
    "mod.gutters.pr.dsKind.rectCorrugated": "Square Corrugated",
    "mod.gutters.pr.dsKind.roundCorrugated": "Round Corrugated",
    "mod.gutters.story": "st {n}",
    "mod.gutters.pr.named": "{size} {kind} {word}",
    "mod.gutters.pr.screw.fascia": "Hanger Screw",
    "mod.gutters.view.screwFor.fascia": "for the gutter hangers",
    "mod.gutters.pr.k.hidden_noscrew": "Hidden Hanger",
    "mod.gutters.pr.dsKind.roundPlain": "Plain Round",
    "mod.gutters.pr.dsKind.rectPlain": "Plain Square",
    "mod.gutters.attr.st.plain": "Plain",
    "mod.gutters.pr.elbowOf": "{style} Elbow {deg}",
    "mod.gutters.pr.elbowRound": "Round Elbow {deg}",
    "mod.gutters.pr.w.install": "Gutter install",
    "mod.gutters.pr.w.downspout": "Downspout install",
    "mod.gutters.pr.w.bend": "Bend on site",
    "mod.gutters.pr.w.solder": "Soldering",
    "mod.gutters.pr.w.outlet_cut": "Outlet cut (no downspout)",
    "mod.gutters.pr.w.corner_cut": "Corner cut",
    "mod.gutters.pr.w.tearoff": "Tear-off of old gutter",
    "mod.gutters.pr.w.tile": "Tile roof labor",
    "mod.gutters.pr.w.cleaning": "Gutter cleaning",
    "mod.gutters.pr.w.flush": "Downspout flush",
    "mod.gutters.pr.w.guard_install": "Guard installation",
    "mod.gutters.pr.w.tearoff_ds": "Tear-off of old downspout",
    "mod.gutters.pr.w.guard_remove": "Removal of old guards",
    "mod.gutters.pr.w.haul": "Debris haul-away",
  },
  ru: {
    "mod.gutters.pr.prof.box": "Box",
    "mod.gutters.open.w.profile": "профиль",
    "mod.gutters.pr.dsKind.rectCorrugated": "Square Corrugated",
    "mod.gutters.pr.dsKind.roundCorrugated": "Round Corrugated",
    "mod.gutters.pr.v.guard.micromesh": "Микросетка",
    "mod.gutters.pr.v.guard.screen": "Сетка",
    "mod.gutters.pr.v.guard.lock_screen": "Сетка с замком",
    "mod.gutters.pr.v.guard.hinged": "Откидная сплошная",
    "mod.gutters.pr.v.guard.mesh_frame": "Сетка на раме",
    "mod.gutters.pr.v.guard.reverse_curve": "Козырёк (обратный загиб)",
    "mod.gutters.pr.v.guard.brush": "Щётка",
    "mod.gutters.story": "эт {n}",
    "mod.gutters.pr.named": "{size} {kind} {word}",
    "mod.gutters.pr.screw.fascia": "Hanger Screw",
    "mod.gutters.view.screwFor.fascia": "для hangers",
    "mod.gutters.pr.k.hidden_noscrew": "Hidden Hanger",
    "mod.gutters.pr.dsKind.roundPlain": "Plain Round",
    "mod.gutters.pr.dsKind.rectPlain": "Plain Square",
    "mod.gutters.attr.st.plain": "Гладкий",
    "mod.gutters.pr.elbowOf": "{style} Elbow {deg}",
    "mod.gutters.pr.elbowRound": "Round Elbow {deg}",
    "mod.gutters.pr.w.install": "Монтаж gutter",
    "mod.gutters.pr.w.downspout": "Монтаж downspout",
    "mod.gutters.pr.w.bend": "Гиб по месту",
    "mod.gutters.pr.w.solder": "Пайка швов",
    "mod.gutters.pr.w.outlet_cut": "Вырезка outlet (без downspout)",
    "mod.gutters.pr.w.corner_cut": "Вырезка угла",
    "mod.gutters.pr.w.tearoff": "Демонтаж старого",
    "mod.gutters.pr.w.tile": "Работа на черепице",
    "mod.gutters.pr.w.cleaning": "Чистка gutters",
    "mod.gutters.pr.w.flush": "Промывка downspouts",
    "mod.gutters.pr.w.guard_install": "Установка защиты (guards)",
    "mod.gutters.pr.w.tearoff_ds": "Демонтаж старого downspout",
    "mod.gutters.pr.w.guard_remove": "Снятие старой защиты",
    "mod.gutters.pr.w.haul": "Вывоз мусора",
  },
  es: {
    "mod.gutters.pr.prof.box": "Box",
    "mod.gutters.open.w.profile": "perfil",
    "mod.gutters.pr.dsKind.round": "redondo",
    "mod.gutters.pr.dsKind.rect": "cuadrado",
    "mod.gutters.pr.dsKind.roundCorrugated": "redondo corrugado",
    "mod.gutters.pr.dsKind.rectCorrugated": "cuadrado corrugado",
    "mod.gutters.story": "p {n}",
    "mod.gutters.pr.named": "{word} {kind} {size}",
    "mod.gutters.pr.screw.fascia": "Tornillo para soporte",
    "mod.gutters.view.screwFor.fascia": "para los soportes del gutter",
    "mod.gutters.pr.k.hidden_noscrew": "Hidden Hanger",
    "mod.gutters.pr.dsKind.roundPlain": "redondo liso",
    "mod.gutters.pr.dsKind.rectPlain": "cuadrado liso",
    "mod.gutters.attr.st.plain": "Liso",
    "mod.gutters.pr.elbowOf": "Codo {style} {deg}",
    "mod.gutters.pr.elbowRound": "Codo redondo {deg}",
    "mod.gutters.pr.w.install": "Instalación de gutter",
    "mod.gutters.pr.w.downspout": "Instalación de bajante",
    "mod.gutters.pr.w.bend": "Doblez en obra",
    "mod.gutters.pr.w.solder": "Soldadura de uniones",
    "mod.gutters.pr.w.outlet_cut": "Corte de outlet (sin bajante)",
    "mod.gutters.pr.w.corner_cut": "Corte de esquina",
    "mod.gutters.pr.w.tearoff": "Retiro de gutter viejo",
    "mod.gutters.pr.w.tile": "Trabajo en techo de teja",
    "mod.gutters.pr.w.cleaning": "Limpieza de gutters",
    "mod.gutters.pr.w.flush": "Lavado de bajantes",
    "mod.gutters.pr.w.guard_install": "Instalación de protectores (guards)",
    "mod.gutters.pr.w.tearoff_ds": "Retiro de bajante vieja",
    "mod.gutters.pr.w.guard_remove": "Retiro de protectores viejos",
    "mod.gutters.pr.w.haul": "Retiro de escombros",
  },
};
const ELBOW_DEFAULT_DEG = 75;

function viewBefore(t: Tr, p: Pick<PartQty, "key" | "kind" | "attrs"> & Pick<Partial<PartQty>, "orderAttrs">, fmt: LenFormat = "ftin", opts: { side?: boolean } = {}): { title: string; props: string[] } {
  const k = (s: string) => `mod.gutters.pr.${s}` as DictKey;
  if (p.kind === "labor") {
    const w = p.attrs.work ?? "";
    const word = WORK_WORDS.has(w) ? t(k(`w.${w}`)) : w;
    return { title: word, props: p.attrs.story ? [t("mod.gutters.story" as DictKey, { n: p.attrs.story })] : [] };
  }
  const { part, ...rest } = matchAttrs(p);
  // #5314: a working profile, size or kind is never read as the choice: «Gutter · не выбрано: профиль»
  const open = openInPart(p);
  if (open.length) return { title: partWord(t, part, p.key), props: [t("mod.gutters.open.title", { what: open.map((x) => t(`mod.gutters.open.w.${x}` as DictKey)).join(", ") }).toLowerCase()] };
  // #1800 (founder 16.11): a part is named as the supplier names it — English trade words, the same in the Russian app
  // (`mod.gutters.pr.*` RU = EN; a guard checks it); its properties stay in the app's language
  const word = partWord(t, part, p.key);
  const used = new Set<string>(["custom", "finish"]);
  /** a property said first, before the rest (the coil: its gutter «5″ K-Style»; a hanger: its profile) */
  let lead = "";
  const say = (key: string, v: string | undefined) => (v === undefined ? "" : attrText(t, key, v, fmt, rest.shape));
  const word1 = (key: string) => {
    const w = t(k(key));
    return w === k(key) ? "" : w;
  };
  // the gutter's stock in front: «5″ K-Style» — the size and the profile (an outlet: the downspout's size only)
  const stock = rest.profile ? [say("size", rest.gutterSize ?? rest.size), word1(`prof.${rest.profile}`) || say("profile", rest.profile)].filter(Boolean).join(" ") : "";
  const dsKind = () => word1(`dsKind.${rest.shape === "round" ? "round" : "rect"}${rest.dsStyle === "corrugated" ? "Corrugated" : rest.dsStyle === "plain" ? "Plain" : ""}`);
  const dsSize = say("size", rest.size);
  // the name in the language's order: «5″ K-Style Gutter» / «Canaleta K-Style 5″»
  const named = (size: string, kind: string, w = word) => t(k("named"), { size, kind, word: w }).replace(/[ \t\n]+/g, " ").trim();
  const roundWord = rest.shape === "round" ? word1("dsKind.round") : "";
  const stockKind = rest.profile ? word1(`prof.${rest.profile}`) || say("profile", rest.profile) : "";
  const stockSize = say("size", rest.gutterSize ?? rest.size);
  let title = word;
  const take = (...keys: string[]) => keys.forEach((x) => used.add(x));
  if (rest.buy === "coil") {
    // the coil to buy: «Coil 5″ K-Style» — the gutter it is for, not a second «Gutter»; no blank width (#4460, founder 16.12: the supplier picks it
    // for the gutter — «Поставщик знает, для какого гаттерса какой нужен койл»; the engine stopped writing it, #4479); `blankIn` is
    // still taken: a line saved before #4479 may carry it, and it is never a property
    title = [word1("buy.coil"), stock].filter(Boolean).join(" ");
    take("buy", "blankIn", "gutterSize", "profile", "size");
  } else if (rest.buy === "section") {
    title = `${named(stockSize, stockKind)} · ${t(k("sectionOf"), { len: say("lengthIn", rest.lengthIn) })}`;
    take("buy", "lengthIn", "profile", "size");
  } else if (part === "gutter") {
    title = named(stockSize, stockKind);
    take("profile", "size");
  } else if (part === "downspout") {
    // «2×3 Plain Square Downspout»; the sticks to buy are this row's «2 × 10′ lengths» (partGroups)
    title = named(dsSize, dsKind());
    // a stick to buy keeps its length «10′» (the price list and the supplier order tell it from the foot)
    take("size", "shape", "dsStyle");
  } else if (part === "end_cap" || part === "miter" || part === "strip_miter" || part === "slip_joint" || part === "end_outlet" && !rest.shape) {
    // «5″ K-Style End Cap – Left», «5″ K-Style Box Miter – Outside»
    const side = opts.side && part === "end_cap" && (p.attrs.side === "L" || p.attrs.side === "R") ? word1(`side.${p.attrs.side}`) : "";
    const corner = part === "miter" && rest.corner ? word1(`corner.${rest.corner}`) : "";
    title = [named(stockSize, stockKind), side || corner].filter(Boolean).join(" – ");
    take("profile", "size", "corner");
  } else if (part === "outlet" || part === "end_outlet") {
    // an outlet is its size only (founder 16.11): «Outlet 2×3», «Outlet 3″ Round»
    title = [word, dsSize, roundWord].filter(Boolean).join(" ");
    take("profile", "size", "gutterSize", "shape", "material", "metal", "gauge", "color", "dsStyle");
  } else if (part === "elbow") {
    // «2×3 A Elbow 75°»; a round one by its angle: «3″ Round Elbow 45°»
    const round = rest.shape === "round" || /^\d+$/.test(rest.style ?? "");
    title = named(dsSize, "", round ? t(k("elbowRound"), { deg: `${rest.angle ?? rest.style ?? ""}°` }) : t(k("elbowOf"), { style: rest.style ?? "", deg: `${rest.angle ?? p.orderAttrs?.angle ?? ELBOW_DEFAULT_DEG}°` })); // G2: a rect elbow's own angle is in orderAttrs, not the price
    take("size", "shape", "style", "angle");
  } else if (part === "hanger" && rest.hanger) {
    // «5″ Hidden Hanger with Screw»
    title = named(say("size", rest.size), "", word1(`k.${rest.hanger}`) || say("hanger", rest.hanger));
    take("hanger", "size", "profile");
    lead = stockKind;
  } else if (part === "screw" && rest.screw) {
    // «#10 × 1 1/2″ Hanger Screw» (for the hangers; founder 16.11: not «Gutter Screw») / «#8 × 1/2″ Zip Screw» (metal to metal)
    // the metal-to-metal screw is the #8 (the downspout's and the guards'); any other is the company's screw for the hangers
    const fascia = !/^8x/i.test(rest.screw);
    title = `${say("screw", rest.screw)} ${word1(fascia ? "screw.fascia" : "screw.zip")}`;
    take("screw");
    // what it is for (founder 16.11: «саморез №10 для чего?») — in the app's language
    lead = t(fascia ? "mod.gutters.view.screwFor.fascia" : "mod.gutters.view.screwFor.zip");
  } else if (part === "rivet" && rest.rivet) {
    // no colour for a rivet (founder 16.11: «не надо цвет выбирать… всё равно их красят»)
    title = t(k("rivetOf"), { n: rest.rivet });
    take("rivet", "color");
  } else if (part === "offset" && rest.lengthIn) {
    title = `${named(dsSize, roundWord)} ${say("lengthIn", rest.lengthIn)}`;
    take("size", "lengthIn", "shape");
  } else if (rest.shape && rest.size) {
    // a downspout's part by its size: «2×3 Downspout Band», «3″ Hinged Downspout Hook»
    title = named(dsSize, roundWord);
    take("size", "shape");
  } else if (rest.profile) {
    // a gutter's part by its stock: «5″ K-Style Gutter Guard»
    title = named(stockSize, stockKind);
    take("profile", "size");
  }
  // «2×3» already says it is square; «Round» is a word only for a round one (and only where the title has not said it)
  if (rest.shape !== "round" || used.has("shape")) used.add("shape");
  // the finish is said only when it is bare metal (founder 16.11: no «окрашенный»; «mill» — no colour)
  const props = Object.keys(rest)
    .filter((x) => !used.has(x))
    .sort((x, y) => humanRank(x) - humanRank(y) || x.localeCompare(y))
    .map((key) => say(key, rest[key]))
    .filter(Boolean);
  if (rest.finish === "mill" && !used.has("material")) props.push(say("finish", "mill"));
  return { title: title.replace(/[ \t\n]+/g, " ").trim(), props: lead ? [lead, ...props] : props };
}

/** a part's name and properties as the module said them before — for the papers of an estimate written then (docAppendix.ts) */
export function partViewBefore(lang: DocLang) {
  const now = tFor(lang) as Tr;
  const t: Tr = (key, params) => {
    const was = BEFORE[lang][key];
    return was === undefined ? now(key, params) : was.replace(/\{(\w+)\}/g, (all, k: string) => String(params?.[k] ?? all));
  };
  return (_t: Tr, p: PartQty, fmt: LenFormat, opts?: { side?: boolean }) => viewBefore(t, p, fmt, opts);
}

/** the one-line name of a part as the module said it before */
export function nameBefore(lang: DocLang, p: PartQty, fmt: LenFormat): string {
  const v = partViewBefore(lang)(tFor(lang) as Tr, p, fmt);
  return [v.title, ...v.props].join(" · ");
}

/** #5538: the words between #5457 and #5538 — today's, but the box gutter is «Box» */
function boxEraTr(lang: DocLang): Tr {
  const now = tFor(lang) as Tr;
  return (key, params) => (key === "mod.gutters.pr.prof.box" || key === "mod.gutters.open.w.profile" ? BEFORE[lang][key]! : now(key, params));
}
/** a part's name and properties as the module said them then — for the papers of an estimate written then (docAppendix.ts) */
export function partViewBoxEra(lang: DocLang) {
  const t = boxEraTr(lang);
  return (_t: Tr, p: PartQty, fmt: LenFormat, opts?: { side?: boolean }) => partView(t, p, fmt, opts);
}
/** the one-line name of a part as the module said it then */
export const nameBoxEra = (lang: DocLang, p: PartQty, fmt: LenFormat): string => partName(boxEraTr(lang), p, fmt);
