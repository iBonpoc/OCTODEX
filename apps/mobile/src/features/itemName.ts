/**
 * #5457 (review of #5487): the ONE place that says which price-list item a stored name is of. A module may rename the items it named itself,
 * while orders, change orders and drafts keep the old text — so a name is never compared to `item.name` alone. Also the words that tell apart
 * two items that read the same, and the search of a list. No trade words here: a module gives them (`ModuleDef.formerNames`, `apart`). Pure.
 */
import type { CatalogItem, ID, PurchaseOrder, PurchaseOrderLine } from "@/data/types";
import { coNameOf } from "@/data/changeOrders";
import type { DictKey } from "@/i18n";
import { tFor } from "@/i18n/translate";
import { allModules, storedName } from "@/modules/registry";

type Tr = (key: DictKey, params?: Record<string, string | number>) => string;

/** a name as it is compared: the glued dots of a title (U+00A0) are plain spaces, the case does not matter */
export const nameKey = (s: string): string => coNameOf(s).replace(/\u00a0/g, " ").toLowerCase();

const words = new WeakMap<CatalogItem, readonly string[]>();
/** every name the modules have called the part this item is, whatever the item is called now */
export function moduleNames(it: CatalogItem): readonly string[] {
  let out = words.get(it);
  if (!out) words.set(it, (out = allModules().flatMap((d) => d.formerNames?.(it) ?? [])));
  return out;
}

/** the names that mean this item: its own (shown and stored) and, while it is still named by a module, every name the module has given it */
export function itemNames(it: CatalogItem): readonly string[] {
  const stored = storedName(it);
  const own = stored === undefined ? [it.name] : [it.name, stored];
  const mod = moduleNames(it);
  if (!mod.length) return own;
  const known = new Set(mod.map(nameKey));
  return own.some((n) => known.has(nameKey(n))) ? [...own, ...mod] : own;
}

/** is `name` this item's name? `suffix` — what a record writes after it (« · white» of a variant) */
export const isItemName = (it: CatalogItem, name: string, suffix = ""): boolean => {
  const k = nameKey(name);
  return itemNames(it).some((n) => nameKey(n + suffix) === k);
};

/** a note that starts with a module's name of the item (the part before its properties), with that name taken out: two notes that differ
 *  only in which of the module's names they start with read the same here */
export function noteOfItem(it: CatalogItem, note: string | undefined): string {
  const n = nameKey(splitNote(note).base);
  const heads = [...new Set(moduleNames(it).map((x) => nameKey(x.split(" · ")[0]!)))].sort((a, b) => b.length - a.length);
  const head = heads.find((h) => n === h || n.startsWith(`${h} · `) || n.startsWith(`${h},`));
  return head ? `§${n.slice(head.length)}` : n;
}

/**
 * The words that tell apart entries that read the same in one list: only for those, only the properties that differ between them, in the
 * module's order, until each reads its own. By `key` of the entry; an entry that needs nothing is not there.
 */
export function apartWords(entries: readonly { key: string; name: string; item?: CatalogItem }[], t: Tr): Map<string, string> {
  const same = new Map<string, { key: string; item: CatalogItem }[]>();
  for (const e of entries) if (e.item) same.set(nameKey(e.name), [...(same.get(nameKey(e.name)) ?? []), { key: e.key, item: e.item }]);
  const out = new Map<string, string>();
  for (const group of same.values()) {
    if (new Set(group.map((e) => e.item.id)).size < 2) continue;
    const said = group.map((e) => allModules().reduce<Record<string, string>>((w, d) => ({ ...w, ...d.apart?.(e.item, t) }), {}));
    const props = [...new Set(said.flatMap((w) => Object.keys(w)))];
    const used: string[] = [];
    const told = (w: Record<string, string>) => used.map((p) => w[p]).filter(Boolean).join(", ");
    for (const p of props) {
      if (new Set(said.map((w) => w[p] ?? "")).size < 2) continue;
      used.push(p);
      if (new Set(said.map(told)).size === new Set(group.map((e) => e.item.id)).size) break;
    }
    group.forEach((e, i) => { const w = told(said[i]!); if (w) out.set(e.key, w); });
  }
  return out;
}

/** the items of a list under names that do not repeat: «name · 0.032″» only where two read the same. `all` — the list the names are read in */
export function listNames(all: readonly CatalogItem[], t: Tr): (it: CatalogItem) => string {
  const apart = apartWords(all.map((it) => ({ key: it.id, name: it.name, item: it })), t);
  return (it) => (apart.has(it.id) ? `${it.name} · ${apart.get(it.id)}` : it.name);
}

/** in a line's note, before the word that went to the supplier with it: not seen and not printed (U+2060, the database takes it) */
const SENT_WORD = "\u2060";
/** a line's note: what the app wrote of the line, and the word recorded at the sending */
export function splitNote(note: string | undefined): { base: string; word?: string } {
  const [base = "", word] = (note ?? "").split(SENT_WORD);
  return word ? { base: base.replace(/, $/, ""), word } : { base };
}
/** the note with that word after it, within the 200 characters the database takes */
export function noteWith(base: string, word: string | undefined): string {
  if (!word) return base;
  const head = base.slice(0, Math.max(0, 200 - word.length - 3));
  return `${head}${head ? ", " : ""}${SENT_WORD}${word}`;
}

/** a line as far as its word goes (also a line of a form that was refused) */
type NamedLine = Pick<PurchaseOrderLine, "id" | "name"> & Partial<Pick<PurchaseOrderLine, "catalogItemId" | "note">>;
type OrderLike = { status: PurchaseOrder["status"]; lines: readonly NamedLine[] };

/** the name the line's item is counted under: a line that still has the old name of the item and one with the new name read the same */
function lineKeyName(l: NamedLine, it: CatalogItem | undefined): string {
  if (!it) return l.name;
  for (const v of Object.values(it.variants ?? {}).flatMap((x) => Object.keys(x))) if (isItemName(it, l.name, ` · ${v}`)) return `${it.name} · ${v}`;
  return isItemName(it, l.name) ? it.name : l.name;
}

/** what tells each line from another of the same name, by the price list as it is now. In English (rule 7) */
function orderApart(lines: readonly NamedLine[], catalog: readonly CatalogItem[]): Map<ID, string> {
  return apartWords(lines.map((l) => {
    const item = catalog.find((c) => c.id === l.catalogItemId);
    const name = lineKeyName(l, item);
    // #5483: under a name that is not the item's (a module calls it what the supplier sells: one stock for two of our styles) two lines are the same
    // thing to the supplier — what tells our items apart is not his to read
    return { key: l.id, name, item: item && (name === item.name || name.startsWith(`${item.name} · `)) ? item : undefined };
  }), tFor("en"));
}

/**
 * The word of each line that needs one. A draft — counted now, nothing is stored. Sent, received or cancelled — only what was recorded when
 * it went (`linesToSend`): a later change or removal in the price list does not rewrite an order that is with the supplier.
 */
export function orderWords(o: OrderLike, catalog: readonly CatalogItem[] = []): ReadonlyMap<ID, string> {
  if (o.status === "draft") return orderApart(o.lines, catalog);
  return new Map(o.lines.flatMap((l) => { const { word } = splitNote(l.note); return word ? [[l.id, word] as const] : []; }));
}

/** the lines as they go to the supplier, the word of each in its note — written by the same change that marks the order sent. A new
 *  revision keeps what a line went with; the same lines again give the same array */
export function linesToSend(o: Pick<PurchaseOrder, "status" | "lines">, catalog: readonly CatalogItem[] = []): PurchaseOrderLine[] {
  const fresh = orderApart(o.lines, catalog);
  let changed = false;
  const out = o.lines.map((l) => {
    const had = splitNote(l.note);
    const note = noteWith(had.base, (o.status !== "draft" ? had.word : undefined) ?? fresh.get(l.id));
    if (note === (l.note ?? "")) return l;
    changed = true;
    const { note: _n, ...rest } = l;
    return { ...rest, ...(note ? { note } : {}) };
  });
  return changed ? out : o.lines;
}

/** the name of a line where it stands alone (a warning, a toast, a label): with its word when it has one */
export function lineTitle(o: OrderLike, l: Pick<PurchaseOrderLine, "id" | "name">, catalog: readonly CatalogItem[] = []): string {
  const word = orderWords(o, catalog).get(l.id);
  return word ? `${l.name} · ${word}` : l.name;
}

const forSearch = (s: string): string => s.replace(/[\u00a0\u2010-\u2015·-]/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
/** the search of the price list and of the pickers: every word in any order, a hyphen and a glued space as a space; by any name of the item */
export function itemFound(it: CatalogItem, query: string, t: Tr): boolean {
  const want = forSearch(query).split(" ").filter(Boolean);
  if (!want.length) return true;
  const own = allModules().flatMap((d) => Object.values(d.apart?.(it, t) ?? {})).join(" ");
  return itemNames(it).some((n) => { const have = forSearch(`${n} ${own}`); return want.every((w) => have.includes(w)); });
}
