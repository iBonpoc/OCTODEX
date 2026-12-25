/**
 * #5173: is a line of the estimate still the thing the module wrote it for? The module's mark stays on a line when another item is picked
 * into it («Заменить»), and it stays when a person only renames it; no price list is on a technician's phone, so the two are told by the words:
 * - the same — it is about the same thing (a gutter is still a gutter, «Install» is still an installation) and names no other size, metal,
 *   colour or profile. The sheet then says the estimate's words beside its own;
 * - anything else — not known to be the same: the sheet does not speak for it (the banner).
 * And of a line a person wrote himself: could it be a gutters work, or is it surely something else (a permit, a dumpster, a ladder)?
 * The words are the three languages an estimate is written in. Pure.
 */
const word = (...alts: string[]) => new RegExp(`(?<![\\p{L}])(?:${alts.join("|")})`, "iu");

/** what a thing or a work is called */
const THING: Record<string, RegExp> = {
  guard: word("guard", "screen", "mesh", "leaf", "сетк", "protector", "malla"),
  gutter: word("gutter", "eavestrough", "ж[её]лоб", "canaleta", "canal[oó]n"),
  downspout: word("down\\s?spout", "\\bds\\b", "leader", "drain\\s?pipe", "водост", "труб", "bajante"),
  elbow: word("elbow", "колен", "codo"),
  cap: word("end[\\s._]*cap", "заглуш", "tapa"),
  splash_guard: word("splash[\\s._]*guard", "splashguard"),
  block: word("splash[\\s._]*block"),
  extension: word("extension", "удлинит", "extensi[oó]n"),
  outlet: word("outlet", "воронк", "salida"),
  corner: word("corner", "mit(er|re)", "угл", "угол", "esquina"),
  hanger: word("hanger", "bracket", "крепл", "крюк", "soporte"),
  chain: word("rain[\\s._]*chain", "цеп", "cadena"),
};
const ACT: Record<string, RegExp> = {
  install: word("install", "hang(?!er)", "mount", "put up", "установ", "монтаж", "постав", "повес", "instal", "coloca"),
  remove: word("remov", "tear", "take (off|down)", "demo(?!n)", "strip(?! miter)", "сня", "демонтаж", "убра", "quitar", "retir", "desmont"),
  haul: word("haul", "dispos", "dump", "вывоз", "вывез", "утилиз", "acarre", "desech"),
  paint: word("paint", "покрас", "pintar"),
  repair: word("repair", "reseal", "ремонт", "почин", "repar"),
  clean: word("clean", "чист", "limpi"),
  replace: word("replac", "swap", "замен", "reempl", "cambi"),
};
/** what tells one item from another; the value is the key's own word */
const KIND: Record<string, RegExp> = {
  aluminum: word("alumin", "алюмин"), copper: word("copper", "мед(ь|н)", "cobre"), steel: word("steel", "galvani", "сталь", "оцинк", "acero"), galvalume: word("galvalume"), zinc: word("zinc", "цинк"), vinyl: word("vinyl", "pvc", "plastic", "пласт", "vinil", "пвх"),
  white: word("white", "бел", "blanc"), almond: word("almond", "миндал"), linen: word("linen"), clay: word("clay"), brown: word("brown", "коричн", "marr[oó]n", "caf[eé]"), musket: word("musket"), bronze: word("bronze", "бронз", "bronce"), black: word("black", "ч[её]рн", "negr"), gray: word("gr[ae]y", "сер(ый|ая|ое|ые)", "gris"),
  beige: word("beige", "беж"), red: word("red(?!u)", "красн", "roj"), green: word("green", "зел[её]н", "verde"), blue: word("blue", "син", "azul"), ivory: word("ivory"), cream: word("cream", "крем"), tan: word("tan(?!k)"), sand: word("sand"),
  k: word("k[\\s-]*(style|style)", "ogee"), half_round: word("half[\\s-]*round", "полукругл", "medi[ao] (ca[nñ]a|redond)"), box: word("box(?! miter)"), euro: word("euro"), fascia: word("fascia"), corrugated: word("corrugat", "гофр"),
};
const hits = (of: Record<string, RegExp>, s: string) => Object.keys(of).filter((k) => of[k]!.test(s));
/** sizes in the name: «5», «2x3», «6.5» — not feet, not a storey, not a count of the house's sides */
const sizes = (s: string) => {
  const plain = s.replace(/\d+(?:[.,]\d+)?\s*(?:ft|feet|foot|lf|′|'(?!')|фут\p{L}*|pies?)(?![\p{L}])/giu, " ").replace(/\d+\s*-?\s*(?:st|nd|rd|th|й|го|story|stor(?:e)?ys?|floor|этаж\p{L}*|piso\p{L}*)(?![\p{L}])/giu, " ").replace(/(?:этаж|story|storey|floor|piso)\s*\d+/giu, " ");
  return (plain.match(/\d+(?:[.,]\d+)?(?:\s*[x×х]\s*\d+(?:[.,]\d+)?)?/giu) ?? []).map((x) => x.replace(/\s/g, "").replace(/[×х]/giu, "x").replace(",", "."));
};

/** what the key itself says in words the lists above know */
const WORK: Record<string, string> = {
  install: "install gutter", downspout: "install downspout", guard_install: "install guard", tearoff: "remove gutter", tearoff_ds: "remove downspout", guard_remove: "remove guard",
  haul: "haul dispose old gutter downspout", corner_cut: "corner miter install", outlet_cut: "outlet", bend: "elbow downspout",
};
const PART: Record<string, string> = { guard_run: "gutter guard", end_cap: "end cap gutter", splash_guard: "splash guard gutter corner", splash_block: "splash block downspout", rain_chain: "rain chain", outlet: "outlet gutter downspout", extension: "extension downspout", hanger: "hanger gutter", ds_strap: "downspout hanger", elbow: "elbow downspout" };

/** `was` — the module's own name of the line, when it is known; `props` — its key */
export function sameItem(now: string, was: string | undefined, props: Readonly<Record<string, string>>): boolean {
  if (!now.trim()) return false;
  if (was !== undefined && now.trim() === was.trim()) return true;
  const own = [props.work ? (WORK[props.work] ?? props.work) : (PART[props.part ?? ""] ?? props.part ?? ""), was ?? ""].join(" ");
  const things = hits(THING, own), acts = hits(ACT, own), kinds = new Set([...hits(KIND, was ?? ""), ...Object.values(props)]);
  const t = hits(THING, now), a = hits(ACT, now);
  if (!t.some((x) => things.includes(x)) && !(a.length > 0 && a.some((x) => acts.includes(x)))) return false;
  if (t.some((x) => !things.includes(x)) || a.some((x) => !acts.includes(x))) return false;
  if (hits(KIND, now).some((x) => !kinds.has(x))) return false;
  const known = new Set([...sizes(was ?? ""), ...Object.values(props)]);
  return sizes(now).every((x) => known.has(x));
}

const OTHER = word("permit", "dumpster", "ladder", "scaffold", "lift", "deliver", "travel", "trip", "fee", "inspect", "warrant", "insur", "parking", "разреш", "контейнер", "лестниц", "вышк", "лес(а|ов)", "достав", "выезд", "сбор", "осмотр", "гарант", "страхов", "permiso", "contenedor", "escalera", "andamio", "entrega", "viaje", "tarifa", "inspecci", "garant");
/** a line a person wrote himself reads as a work on the gutters: it may be the very thing the sheet speaks of */
export const likeGutters = (name: string) => {
  const acts = hits(ACT, name);
  if (OTHER.test(name) && !acts.some((x) => x !== "haul")) return false;
  return hits(THING, name).length > 0 || acts.some((x) => x === "remove" || x === "install" || x === "replace" || x === "haul");
};
/** … surely something else: only then may «not sold» be said beside it */
export const surelyOther = (name: string) => OTHER.test(name) && !likeGutters(name);
