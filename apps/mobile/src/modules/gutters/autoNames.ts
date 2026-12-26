/**
 * #5457 (the founder 25.12: «я тебя просил переименовать названия позиций прайса для деталей»): names the module wrote BEFORE the renaming.
 * Only words change — never a quantity, a price, a key, an id. A name a person typed is theirs: a name is taken as the module's only when
 * it reads exactly as the module said this very part then (`legacyNames.ts`).
 * - a price-list item: shown with the new name (`autoItemName`, the core asks through `ModuleDef.itemName`); nothing is written until a
 *   person saves the item;
 * - a draft estimate's lines: their names are stored texts that go to the client as they are — «Обновить названия» writes them (one press,
 *   «Вернуть»); a sent or signed estimate is never touched.
 */
import type { CustomLine, PartQty } from "@octo/estimating-engine";
import type { CatalogItem, DB, Estimate } from "@/data/types";
import type { GuardedUndo } from "@/data/undo";
import type { ModuleEstimateStore } from "@/modules/registry";
import { DOC_LANGS, tFor, type DocLang } from "@/i18n/translate";
import { LEN_FORMATS, type LenFormat } from "./canvas/format";
import type { LineSource, ModuleLine } from "./estimate";
import { matchAttrs, partName, partView } from "./prices";
import { nameBefore } from "./prices/legacyNames";

/** the language and length format the module said this name in, if it is the module's own old name of the part */
function saidBefore(name: string, p: PartQty): { lang: DocLang; fmt: LenFormat } | undefined {
  for (const lang of DOC_LANGS) for (const fmt of LEN_FORMATS) if (nameBefore(lang, p, fmt).slice(0, 200) === name) return { lang, fmt };
  return undefined;
}

const partOf = (attrs: Record<string, string>, kind: PartQty["kind"], unit: string) => ({ key: attrs.part ?? attrs.work ?? "", kind, unit, attrs, qty: "1", section: "", use: "estimate" }) as unknown as PartQty;

const seen = new WeakMap<CatalogItem, string | null>();
/** the new name of a price-list item still named as the module named it; none — the item's own name stays */
export function autoItemName(it: CatalogItem): string | undefined {
  let out = seen.get(it);
  if (out === undefined) {
    out = null;
    const { priceGroup: _g, ...attrs } = it.attributes ?? {};
    if (attrs.part || attrs.work) {
      const p = partOf(attrs, attrs.work && !attrs.part ? "labor" : "material", it.unit);
      const was = saidBefore(it.name, p);
      const now = was ? partName(tFor(was.lang), p, was.fmt).slice(0, 200) : it.name;
      if (now !== it.name) out = now;
    }
    seen.set(it, out);
  }
  return out ?? undefined;
}

/** a line's key names its part (`matchKey`: «unit|a=v|…»), its variant the colour */
function partOfLine(s: LineSource): PartQty {
  const [unit, ...pairs] = s.key.split("|");
  const attrs: Record<string, string> = {};
  for (const x of pairs) attrs[x.slice(0, x.indexOf("="))] = x.slice(x.indexOf("=") + 1);
  const variant = (s as { variant?: { attr: string; value: string } }).variant;
  if (variant) attrs[variant.attr] = variant.value;
  return partOf(attrs, attrs.work && !attrs.part ? "labor" : "material", unit ?? "");
}

function renamedLine(l: CustomLine): CustomLine {
  const s = (l as ModuleLine).source;
  // a name a person changed stays; a line «gone» from the measurement too
  if (!s || s.module !== "gutters" || typeof s.key !== "string" || s.gone || l.name !== s.name) return l;
  const p = partOfLine(s);
  const was = saidBefore(l.name, p);
  if (!was) return l;
  const t = tFor(was.lang);
  const name = partName(t, p, was.fmt).slice(0, 200);
  if (name === l.name) return l;
  // what the old name said it is for moves to the description, when the line has none of anyone's
  const note = !l.description && !s.description ? partView(t, p, was.fmt).note : undefined;
  return { ...l, name, ...(note ? { description: note } : {}), source: { ...s, name, ...(note ? { description: note } : {}) } } as CustomLine;
}

/** the estimate's lines are written with the names of now — else it is one of before the renaming, and its papers keep its words */
export function writtenNow(lines: readonly CustomLine[]): boolean {
  return lines.some((l) => {
    const s = (l as ModuleLine).source;
    if (!s || s.module !== "gutters" || typeof s.key !== "string" || typeof s.name !== "string") return false;
    const p = partOfLine(s);
    return DOC_LANGS.some((lang) => LEN_FORMATS.some((fmt) => partName(tFor(lang), p, fmt).slice(0, 200) === s.name && nameBefore(lang, p, fmt).slice(0, 200) !== s.name));
  });
}

/** a draft with the new names; none — nothing to rename (a sent or signed estimate never) */
export function renamedDoc(e: Estimate): Estimate["doc"] | null {
  if (e.status !== "draft" || !e.doc) return null;
  let changed = false;
  const options = e.doc.options.map((o) => {
    const lines = o.lines.map(renamedLine);
    if (lines.every((l, i) => l === o.lines[i])) return o;
    changed = true;
    return { ...o, lines };
  });
  return changed ? { ...e.doc, options } : null;
}

export const renameRun = (estimateId: string) => (store: ModuleEstimateStore & { db: DB }): { saidKey: "mod.gutters.est.namesDone"; undo: GuardedUndo } | { refusedKey: "mod.gutters.est.pricesNone" } => {
  const e = store.db.estimates.find((x) => x.id === estimateId);
  const doc = e ? renamedDoc(e) : null;
  if (!e || !doc) return { refusedKey: "mod.gutters.est.pricesNone" };
  const undo = store.saveEstimate({ id: e.id, customerId: e.customerId, propertyId: e.propertyId, title: e.title, doc, ...(e.leadId ? { leadId: e.leadId } : {}) });
  return { saidKey: "mod.gutters.est.namesDone", undo };
};
