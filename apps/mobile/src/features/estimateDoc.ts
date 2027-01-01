/**
 * Universal estimate helpers (core, trade-agnostic). All money math goes through @octo/estimating-engine.
 */
import {
  activeLines,
  jobLineQty,
  catalogPrice,
  marginPctOf,
  partsCost,
  computeCustomOption,
  DEFAULT_TAX,
  type CustomLine,
  type CustomOption,
  type CustomSettings,
  type CustomTotals,
  type LineGroup,
  type LineSource,
  type TaxSettings,
  type EstimateSection,
  SECTIONS_MAX,
  SECTION_TITLE_MAX,
  clientLines,
  countedSections,
  isBundled,
  isSubsection,
  sectionIdOk,
} from "@octo/estimating-engine";
import type { CatalogItem, Estimate, EstimateDoc } from "@/data/types";
import { clientPages, pagesProblem } from "./docPages";
import { cleanTerms } from "./estimateTerms";
import { costUnknown, optionProfit, taxModeFor, wholePct, type OptionProfit } from "@octo/estimating-engine";

/** UUID: Web Crypto when present (web, Node tests), expo-crypto on the phone. */
export const uid = (): string => {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (require("expo-crypto") as typeof import("expo-crypto")).randomUUID();
};
export const MAX_OPTIONS = 3;
export const OPTION_NAMES = ["Good", "Better", "Best"];
/** an option's name as the screen keeps it — the same cap a template keeps (toTemplateDoc) */
export const OPTION_NAME_MAX = 120;

export const DEFAULT_SETTINGS: CustomSettings = {
  discount: null,
  tax: DEFAULT_TAX,
  deposit: { kind: "pct", bps: 1000 },
  caHic: true,
};

export const newLine = (group: LineGroup, over: Partial<CustomLine> = {}): CustomLine => ({
  id: uid(),
  name: "",
  group,
  quantity: "1",
  unit: group === "labor" ? "hr" : "ea",
  unitPriceCents: 0,
  ...over,
});

export const newOption = (i: number, lines: CustomLine[] = []): CustomOption => ({ id: uid(), name: OPTION_NAMES[i] ?? `Option ${i + 1}`, lines });

/** New estimate; the company's default deposit applies (Company → Documents), and its sales tax (#5154: `companyTax`; not given — none). */
export function newDoc(defaultDepositBps?: number | null, tax: TaxSettings = DEFAULT_TAX): EstimateDoc {
  const deposit = defaultDepositBps === undefined ? DEFAULT_SETTINGS.deposit : defaultDepositBps === null ? ({ kind: "none" } as const) : ({ kind: "pct", bps: defaultDepositBps } as const);
  return { options: [newOption(0)], settings: { ...DEFAULT_SETTINGS, tax: { ...tax, groups: { ...tax.groups } }, deposit } };
}

/** The name a new option takes: the first of Good / Better / Best no other option has, else «Option N». */
export function nextOptionName(options: Pick<CustomOption, "name">[]): string {
  const taken = new Set(options.map((o) => o.name.trim().toLowerCase())); // as the rename asks: «good» and «Good» are one name
  const free = OPTION_NAMES.find((n) => !taken.has(n.toLowerCase()));
  if (free) return free;
  for (let i = options.length + 1; ; i++) if (!taken.has(`option ${i}`)) return `Option ${i}`;
}

/**
 * «Вариант — копия „…“» (DS §8.10, spec 39 §11.2.6): a full copy of the option's list with fresh ids for the lines AND the
 * sections — a line keeps its place (its sectionId follows its section's new id, a subsection its parent's). The name is
 * `name` (the screen gives nextOptionName); «recommended» does not go with the copy.
 */
export function cloneOption(o: CustomOption, name: string): CustomOption {
  const secs = Array.isArray(o.sections) ? o.sections.filter((x) => !!x && typeof x === "object") : null;
  const ids = new Map<string, string>();
  for (const x of secs ?? []) if (typeof x.id === "string" && !ids.has(x.id)) ids.set(x.id, uid());
  const to = (id: string | undefined) => (id !== undefined && ids.has(id) ? ids.get(id)! : id);
  return {
    id: uid(),
    name,
    lines: o.lines.map((l) => ({ ...l, id: uid(), ...(l.sectionId !== undefined ? { sectionId: to(l.sectionId) } : {}) })),
    ...(secs ? { sections: secs.map((x) => ({ ...x, id: to(x.id)!, ...(x.parentId !== undefined ? { parentId: to(x.parentId) } : {}) })) } : {}),
  };
}

/** Removing an option: the one picked to edit is the one before; «recommended» stays where it was, if that option stays. */
export function withoutOption(options: CustomOption[], id: string): { options: CustomOption[]; cur: number } {
  const i = options.findIndex((o) => o.id === id);
  if (i < 0 || options.length < 2) return { options, cur: Math.max(0, i) };
  const next = options.filter((o) => o.id !== id);
  return { options: next, cur: Math.max(0, i - 1) };
}

/**
 * «Вернуть» of a deleted option (#5146): it goes back to its place `at`; the chosen one stays chosen — the one put back is chosen only
 * when it was the chosen one that was deleted (`take`). null — nothing to put back (it is there, or three are there already).
 */
export function putOptionBack(options: CustomOption[], back: CustomOption, at: number, chosen: string, take: boolean): { options: CustomOption[]; cur: number } | null {
  if (options.length >= MAX_OPTIONS || options.some((o) => o.id === back.id)) return null;
  const i = Math.min(at, options.length);
  // what was done meanwhile stands: another one recommended — the mark stays there (the server takes one only); its name taken — a free one
  const { recommended, ...plain } = back;
  const taken = options.some((o) => o.name.trim().toLowerCase() === back.name.trim().toLowerCase());
  const put: CustomOption = { ...plain, ...(taken ? { name: nextOptionName(options) } : {}), ...(recommended && !options.some((o) => o.recommended) ? { recommended } : {}) };
  const next = [...options.slice(0, i), put, ...options.slice(i)];
  return { options: next, cur: Math.max(0, next.findIndex((o) => o.id === (take ? back.id : chosen))) };
}

/** «★ рекомендуем» on one option (at most one); off again — none. */
export const recommend = (options: CustomOption[], id: string, on: boolean): CustomOption[] =>
  options.map((o) => {
    const rec = o.id === id ? on : on ? false : !!o.recommended;
    if (rec === !!o.recommended) return o;
    const c: CustomOption = { ...o };
    if (rec) c.recommended = true;
    else delete c.recommended;
    return c;
  });

/** a section's title as it may be kept: no control characters, at most SECTION_TITLE_MAX (the server cuts the same) */
// the same three sets as the server's app.client_title (migration 20261112150000): a control character (Cc) is a space,
// a format character (Cf: zero width, the direction marks…) goes, the title is trimmed of these spaces
// eslint-disable-next-line no-control-regex
const TITLE_CC = /[\u0000-\u001f\u007f-\u009f]/g;
const TITLE_CF = /[\u00ad\u0600-\u0605\u061c\u06dd\u070f\u08e2\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff\ufff9-\ufffb]/g;
const TITLE_EDGE = /^[\u0020\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+|[\u0020\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+$/g;
const cleanTitle = (t: unknown): string | undefined => {
  if (typeof t !== "string") return undefined;
  // the length in characters (never half an emoji), cut before the trim — as the server
  const x = Array.from(t.replace(TITLE_CC, " ").replace(TITLE_CF, "")).slice(0, SECTION_TITLE_MAX).join("").replace(TITLE_EDGE, "");
  return x ? x : undefined;
};
/** a section title as the editor keeps it (the same cleaning as normalizeDoc) */
export const cleanSectionTitle = cleanTitle;
/** hidden from the client as the server reads it: false, or «false» / 0 written by another copy */
export const markedHidden = (l: { clientVisible?: unknown }): boolean => l.clientVisible === false || ["false", "0"].includes(String(l.clientVisible).toLowerCase());

/** the client never reads the line's name: hidden at $0, or in «Other materials / labor / services» (#5571) */
export const nameHidden = (l: { clientVisible?: unknown; bundled?: unknown }): boolean => markedHidden(l) || isBundled(l);

const SECTION_KINDS: readonly string[] = ["service", "labor", "material", "module"];
/** what the client reads of a section — the same keys app.client_sections passes: id, title, a known kind, parentId */
const clientSection = (x: EstimateSection): EstimateSection => ({
  id: x.id,
  ...(cleanTitle(x.title) ? { title: cleanTitle(x.title) } : {}),
  ...(typeof x.kind === "string" && SECTION_KINDS.includes(x.kind) ? { kind: x.kind } : {}),
  ...(isSubsection(x) ? { parentId: x.parentId } : {}),
});

/** an option's sections as the client reads them — the same as app.client_sections (test/fixtures/clientSections.json);
 *  a template keeps them so too (#1232: the server checks a template's sections are already in this form) */
export const clientSectionsOf = (o: Pick<CustomOption, "sections">): EstimateSection[] => countedSections(o).map(clientSection);

/**
 * A document as it may be counted and shown (spec 2026-11-12-estimate-editor Р3, Р4) — on every way in (the cloud, a
 * draft, a template, a module, the save): a line hidden from the client has no price — a priced one marked hidden is shown, its id in `unhidden`
 * for the «Снова видна клиенту» mark. One hidden WITH its price (`bundled`, allowed 31.12–01.01) stays so; its price gone — hidden at $0 (not in a document
 * that went out, `sent`, or came without prices: its 0 is no price); sections
 * past SECTIONS_MAX and a repeated id go (the engine's countedSections, the same order), a title is cleaned. A line whose
 * section is not there keeps its sectionId («без раздела» only where it is shown and counted). Unchanged — the same object.
 */
export function normalizeDoc(doc: EstimateDoc, /** sent, or without its prices */ sent = false): { doc: EstimateDoc; unhidden: string[] } {
  const unhidden: string[] = [];
  let changed = false;
  const options = doc.options.map((o) => {
    // a broken option (an older or damaged copy) is left as it is: one estimate never stops the phone's start
    if (!o || typeof o !== "object" || !Array.isArray(o.lines)) return o;
    let oc = false;
    const lines = o.lines.map((l) => {
      if (markedHidden(l) && l.unitPriceCents !== 0) {
        oc = true;
        const { clientVisible: _v, ...rest } = l;
        unhidden.push(l.id);
        return rest;
      }
      if (!sent && isBundled(l) && l.unitPriceCents === 0) {
        oc = true;
        const { bundled: _b, ...rest } = l;
        return { ...rest, clientVisible: false as const };
      }
      return l;
    });
    let sections = o.sections;
    // not a list (a broken copy, another version): no sections — one estimate never stops the company's load
    if (o.sections !== undefined && !Array.isArray(o.sections)) {
      sections = undefined;
      oc = true;
    } else if (o.sections) {
      const seen = new Set<string>();
      // the engine's order (countedSections): the first 40, then the broken ones and a repeated id go
      const kept = o.sections
        .slice(0, SECTIONS_MAX)
        .filter((x) => !!x && typeof x === "object" && sectionIdOk(x.id))
        .filter((x) => !seen.has(x.id) && !!seen.add(x.id))
        .map((x) => {
          const title = cleanTitle(x.title);
          if (title === x.title) return x;
          const { title: _t, ...rest } = x;
          return title === undefined ? rest : { ...rest, title };
        });
      if (kept.length !== o.sections.length || kept.some((x, i) => x !== o.sections![i])) {
        sections = kept;
        oc = true;
      }
    }
    if (!oc) return o;
    changed = true;
    const { sections: _s, ...rest } = o;
    return { ...rest, lines, ...(sections ? { sections } : {}) };
  });
  // #1304: Terms as they may be stored — not a string goes (an «old estimate»: the client sees the company's default)
  let terms = doc.terms;
  if (doc.terms !== undefined) {
    const t = cleanTerms(doc.terms);
    if (t !== doc.terms) {
      terms = t;
      changed = true;
    }
  }
  if (!changed) return { doc, unhidden };
  const { terms: _t, ...rest } = doc;
  return { doc: { ...rest, options, ...(terms !== undefined ? { terms } : {}) }, unhidden };
}

/** Unit price of a catalog item (materials: purchase + supplier tax + markup). */
export function catalogUnitPrice(it: CatalogItem): number {
  if (it.kind === "material" && it.costCents !== undefined) return catalogPrice(it.costCents, it.vendorTaxBps ?? 0, it.markupBps ?? 0);
  return it.priceCents;
}
/** Our cost per unit incl. supplier tax (hidden from the client). */
export function catalogUnitCost(it: CatalogItem): number | undefined {
  if (it.costCents === undefined) return undefined;
  // #5146: the supplier's tax is a material's — one left on an item that became a labour or a service is not added
  return catalogPrice(it.costCents, it.kind === "material" ? (it.vendorTaxBps ?? 0) : 0, 0);
}

/** #5516: a thing with a cost and no price is what the company spends (ads, wages) — it comes into an estimate hidden from the client,
 *  who would read «Реклама $0.00»; the cost is in the profit either way, «Показать» is on the line */
const isExpense = (priceCents: number, costCents: number | undefined): boolean => priceCents === 0 && !!costCents;

/** Lines from a catalog item; a kit expands into its components (each lands in its own group). */
export function linesFromCatalog(it: CatalogItem, catalog: CatalogItem[], qty = "1"): CustomLine[] {
  if (it.kind === "kit") {
    return (it.components ?? []).flatMap((c) => {
      const sub = catalog.find((x) => x.id === c.itemId);
      if (!sub || sub.kind === "kit") return [];
      return linesFromCatalog(sub, catalog, c.qty);
    });
  }
  const price = catalogUnitPrice(it);
  const cost = catalogUnitCost(it);
  return [
    newLine(it.kind, {
      name: it.name,
      description: it.description,
      unit: it.unit,
      quantity: qty,
      unitPriceCents: price,
      unitCostCents: cost,
      catalogItemId: it.id,
      ...(isExpense(price, cost) ? { clientVisible: false } : {}),
    }),
  ];
}

/**
 * Catalog card tiles «Cost» and «Margin %» (list-cards chat, catalog list): our cost per unit incl. supplier tax,
 * the client price, the margin. A kit: Σ component cost × qty; unknown if any component has no cost or is missing.
 * Unknown cost → null (the card shows «—»), never a guess. All money math in @octo/estimating-engine.
 */
export function catalogItemEconomics(it: CatalogItem, catalog: CatalogItem[]): { costCents: number | null; priceCents: number; marginPct: string | null } {
  const priceCents = it.kind === "kit" ? kitPrice(it, catalog) : catalogUnitPrice(it);
  const costCents =
    it.kind === "kit"
      ? partsCost(
          (it.components ?? []).map((c) => {
            const sub = catalog.find((x) => x.id === c.itemId);
            return { unitCostCents: sub && sub.kind !== "kit" ? catalogUnitCost(sub) : undefined, qty: c.qty };
          }),
        )
      : (catalogUnitCost(it) ?? null);
  return { costCents, priceCents, marginPct: marginPctOf(priceCents, costCents) };
}

/** Kit price = Σ component price × qty (shown in the catalog). */
export function kitPrice(it: CatalogItem, catalog: CatalogItem[]): number {
  const o = { id: "k", name: it.name, lines: linesFromCatalog(it, catalog) };
  return computeCustomOption(o, { ...DEFAULT_SETTINGS, deposit: { kind: "none" } }).subtotal;
}

export const optionTotals = (doc: EstimateDoc, o: CustomOption): CustomTotals => computeCustomOption(o, doc.settings);

/** Margin is meaningful only when every counted line has a cost (typed lines often have none). */
export const costComplete = (o: CustomOption): boolean =>
  activeLines(o.lines).filter((l) => !l.optional || l.selected).every((l) => !costUnknown(l));

/** Option shown by default: recommended, else the first. */
export const mainOption = (doc: EstimateDoc): CustomOption => doc.options.find((o) => o.recommended) ?? doc.options[0]!;

/** Apply the client's choice of add-ons to an option. */
export const withAddons = (o: CustomOption, addonIds: string[]): CustomOption => ({
  ...o,
  lines: o.lines.map((l) => (l.optional ? { ...l, selected: addonIds.includes(l.id) } : l)),
});

/**
 * Remove costs and what a module wrote (`source`: its price, name, «test price») before anything leaves for the client
 * from the app (the page /p/ on this device, PDF, letters). The server cuts the same on its side (app.client_doc).
 */
export function clientDoc(doc: EstimateDoc, /** it came without prices (`pricesHidden`): «Other …» is named all the same, with no sum */ priceHidden = false): EstimateDoc {
  const { pages: raw, drawingPage: _d, drawingSource: _s, ...rest } = doc;
  // pages the server would refuse never go (ops.ts withSendablePages): the client's PDF shows them neither
  const pages = pagesProblem(raw) === null ? clientPages(raw) : [];
  return {
    ...rest,
    // the attached pages as app.client_doc passes them (spec 33 П24.7): a broken shape or page never reaches the client
    ...(pages.length ? { pages } : {}),
    // a line with quantity 0 bills nothing and is how a part is left out (spec 33 П23.8а №4, П23.9): never shown as a $0 row
    // a line hidden from the client goes whole at $0; with a price its sum is in «Other materials / labor / services» (#5571, the engine's
    // `clientLines`; the server's app.client_option the same); a section keeps only what the client reads (a module's key stays the company's)
    options: doc.options.map((o) => {
      const seen = clientLines(o, priceHidden);
      return {
        ...o,
        // a sectionId longer than an id may be (64) is no link: not passed (the server the same)
        lines: seen.lines.map(({ unitCostCents: _c, source: _s, forgot: _f, sectionId, ...l }) => (sectionIdOk(sectionId) ? { ...l, sectionId } : l)),
        // sections that are not a list (a broken copy) never reach the client (as app.client_sections)
        sections: seen.sections?.map(clientSection),
      };
    }),
  };
}

/** The quantity people see (page /p/, PDF, the estimate screens): the one the engine and the server count — numeric(14,4),
 *  half away from zero, no trailing zeros ("1.23455" → "1.2346", "2.50" → "2.5"). Debt 1 of «Сметы» №1: the page showed
 *  the raw number while the sum counted the rounded one. A quantity that is not a number is shown as typed. */
export function shownQty(q: CustomLine["quantity"]): string {
  try {
    return jobLineQty(q);
  } catch {
    return String(q);
  }
}

/** a length in feet as a US contractor writes it on the drawing, to 1/16″: 40.4167 → «40′ 5″», 8.7656 → «8′ 9 3/16″»,
 *  0.75 → «9″», 12 → «12′» (founder 11.11, G-15, #1733: «показывать как на чертеже, без округления; допустимо до 1/16″»).
 *  The same notation as the drawing of a trade module; the core does not import a module, so it has its own. */
/** a fraction of an inch in sixteenths (1–15), in digits and lowest terms: 4 → «1/4», 6 → «3/8», 3 → «3/16» (DS §11 п.20, #3974) */
function fracDigits(k16: number): string {
  let n = k16;
  let d = 16;
  while (n % 2 === 0 && d > 1) {
    n /= 2;
    d /= 2;
  }
  return `${n}/${d}`;
}
export function feetInches(feet: number): string {
  const e = Math.max(0, Math.round(feet * 12 * 16));
  const n = Math.floor(e / 16);
  const k = e % 16;
  const ft = Math.floor(n / 12);
  const i = n % 12;
  const frac = k ? fracDigits(k) : "";
  const ins = !i && !k ? "" : !frac ? String(i) : !i ? frac : `${i} ${frac}`;
  if (ft === 0) return `${ins || "0"}″`;
  return ins ? `${ft}′ ${ins}″` : `${ft}′`;
}

/** the unit of a length a client reads as feet-inches (the drawing's unit; «LF», «sq ft» and the rest stay as typed) */
export const isFeetUnit = (unit: string | undefined) => unit === "ft";

/** A line's quantity with its unit for the client's documents (the /p/ page, the PDF, the estimate shown to the client):
 *  a length in feet as feet-inches to 1/16″ — «40′ 5″» (#1733), every other unit — the number and the unit («3 ea»).
 *  Only how it is shown: the quantity counted stays shownQty's. */
export function shownQtyUnit(q: CustomLine["quantity"], unit: string | undefined): string {
  const n = shownQty(q);
  if (isFeetUnit(unit) && n.trim() !== "" && Number.isFinite(Number(n)) && Number(n) >= 0) return feetInches(Number(n));
  return unit ? `${n} ${unit}` : n;
}

/** quantity is a plain decimal zero ("0", "-0", "0.", "00", "0.00", " .0 ") — the same pattern as the server's app.client_doc
 *  (migration 20261108170000), so the demo page, the PDF and the real /p/ agree; a blank, broken or "0e5" quantity is not */
const ZERO_QTY = /^\s*[+-]?(0+(\.0*)?|\.0+)\s*$/;
export function zeroQty(l: Pick<CustomLine, "quantity">): boolean {
  return ZERO_QTY.test(String(l.quantity));
}

/**
 * The document kept in estimate_versions.calc_inputs: without costs (they live in estimate_line_costs, hidden from the
 * tech) but WITH `source` — «Обновить смету» needs it after a reload and on another phone (C4, spec 33 П23.7). The
 * client page never gets it: app.client_doc (20261106180000) passes only the listed fields of a line (core_rls T60, T97).
 */
export function storedDoc(doc: EstimateDoc): EstimateDoc {
  return {
    ...doc,
    options: doc.options.map((o) => ({ ...o, lines: o.lines.map(({ unitCostCents: _c, ...l }) => l) })),
  };
}

const isSource = (v: unknown): v is LineSource =>
  !!v && typeof v === "object" && !Array.isArray(v) && typeof (v as LineSource).module === "string" && typeof (v as LineSource).key === "string";

/** #5314: the line's price waits for a choice the client has not made (`source.open`, written by a module): it is never sent, whatever price
 *  stands in it — one typed by hand too. A line no longer in the measurement waits for nothing. */
export function lineOpen(l: { source?: unknown }): boolean {
  const s = l.source as { open?: unknown; gone?: unknown } | undefined;
  return !!s && !s.gone && Array.isArray(s.open) && s.open.length > 0;
}
/** the estimate has such a line (any option, quantity 0 aside) and is not signed: its sum is not known — «Сумма не посчитана» everywhere it is said */
export const unsummed = (e: Pick<Estimate, "status" | "doc">): boolean =>
  e.status !== "approved" && e.status !== "awaiting_countersign" && !!e.doc?.options?.some((o) => activeLines(o.lines).some((l) => !zeroQty(l) && lineOpen(l)));

/** #5314: «нет цены» of a line that is no module's (let go of its measurement, made from a template, a copy of a line that waits): the core's
 *  own mark — the line is never sent at $0, a price typed into it opens it */
export const noPriceMark = (): CustomLine["source"] => ({ detached: true, noPrice: true }) as unknown as CustomLine["source"];
/** the mark a line of a module at $0 keeps when it is the module's no more (let go of its measurement, a copy): «нет цены»; of a line hidden at $0 while the
 *  list had a price (`free`, #5571) — one that speaks only when the client sees the line; none — nothing to keep */
export const ownMark = (l: CustomLine): CustomLine["source"] | undefined => {
  if (l.unitPriceCents === 0 && l.source?.free) return { ...(noPriceMark() as object), free: true } as unknown as CustomLine["source"];
  return unpricedLine(l) ? noPriceMark() : undefined;
};
/** a line nobody has priced, by its mark: not chosen yet, or «нет цены» */
export const unpricedLine = (l: CustomLine): boolean => lineMarks(l).some((m) => m === "open" || m === "noPrice");

/** The marks of a line on the company's estimate screen (C4): from a module; no price yet; a test price still there;
 *  no longer in the module's data. The same words the check before sending uses (C5). */
export type LineMark = "module" | "open" | "noPrice" | "testPrice" | "gone" | "priceKept";
/** the price that stayed and the one the list has now — while the line is still at the first (`LineSource.kept`) */
export const keptPrice = (l: CustomLine): { was: number; now: number } | null => {
  const s = l.source;
  return isSource(s) && s.kept !== undefined && s.kept === l.unitPriceCents && typeof s.priceCents === "number" && s.priceCents > 0 && s.priceCents !== s.kept ? { was: s.kept, now: s.priceCents } : null;
};
/** #5517: the module's own quantity of the line while a person's stands in it (the same unit) — said beside it */
export const otherQty = (l: CustomLine): string | undefined => {
  const s = l.source as (NonNullable<CustomLine["source"]> & { qty?: unknown; unit?: unknown }) | undefined;
  if (!isSource(s) || s.gone || typeof s.qty !== "string" || (s.unit !== undefined && s.unit !== l.unit)) return undefined;
  return shownQty(s.qty) === shownQty(l.quantity) ? undefined : s.qty;
};
export function lineMarks(l: CustomLine): LineMark[] {
  const s = l.source;
  // #5314: a line let go of its measurement with no price (`detachDoc`) — no module's any more, still never sent as $0
  if (!isSource(s)) return (s as { detached?: unknown } | undefined)?.detached === true && l.unitPriceCents === 0 && !((s as unknown as { free?: unknown }).free && l.clientVisible === false) ? ["noPrice"] : [];
  const out: LineMark[] = ["module"];
  if (s.gone) out.push("gone");
  // #5314: not chosen says why there is no price — never both
  if (lineOpen(l)) out.push("open");
  // #5571: `free` — hidden at $0 while the list has a price; shown again, it waits for that price
  else if ((s.noPrice || (s.free && l.clientVisible !== false)) && l.unitPriceCents === 0) out.push("noPrice");
  // a $0 TEST price is both: the card says what the check before sending will (review C4 №2)
  if (s.testPrice && l.unitPriceCents === s.priceCents) out.push("testPrice");
  if (keptPrice(l)) out.push("priceKept");
  return out;
}

/**
 * #5571 (founder 31.12: an expense is a plain line, nothing to warn about): the price of a $0 line was FORGOTTEN — a mark says so (not chosen yet,
 * «нет цены», to be checked), a module wrote the line, or its item of the price list is no expense: it has a price, or neither a price nor a cost.
 * A line typed by hand and an expense (a cost, no price) are $0 because the person wants it; in the place of a module's line — only one the person
 * put there (`source.expense`): the line says it, so who sees no costs reads the same. `catalog` — the price list as it is now.
 */
export function forgotPrice(l: CustomLine, catalog: readonly CatalogItem[] = []): boolean {
  if (unpricedLine(l)) return true;
  if (l.unitPriceCents !== 0) return false;
  if (l.forgot) return true;
  const it = l.catalogItemId ? catalog.find((x) => x.id === l.catalogItemId) : undefined;
  const price = it ? (it.kind === "kit" ? kitPrice(it, [...catalog]) : catalogUnitPrice(it)) : 0;
  if (isSource(l.source)) return price > 0 || !l.source.expense || l.source.expense !== l.catalogItemId;
  return !!it && !isExpense(price, catalogUnitCost(it));
}

/**
 * The check before sending (C5, spec 33 П23.9): lines of EVERY option and add-on (the client sees them all) that still
 * have no price, a test price, or are no longer in the module's data. Reads only the core flags (lineMarks) — the core
 * never asks a module. A line with quantity 0 never reaches the client, so it never stops a send.
 */
export type SendIssueKind = "open" | "noPrice" | "testPrice" | "gone";
export const SEND_ISSUE_KINDS: SendIssueKind[] = ["open", "noPrice", "testPrice", "gone"];
export type SendIssueLine = { lineId: string; optionId: string; name: string };
export type SendIssues = Record<SendIssueKind, SendIssueLine[]>;
/** `firstSend` (#1873): a sample catalog price is reminded about once — before the estimate first goes to the client (a
 *  draft); a sent estimate sent again, or its PDF, says nothing about it. */
export function sendIssues(doc: EstimateDoc, opts: { firstSend?: boolean } = {}): SendIssues {
  const samples = opts.firstSend !== false;
  const out: SendIssues = { open: [], noPrice: [], testPrice: [], gone: [] };
  for (const o of doc.options)
    for (const l of activeLines(o.lines)) {
      if (zeroQty(l)) continue;
      const marks = lineMarks(l);
      for (const k of SEND_ISSUE_KINDS) if (marks.includes(k) && (k !== "testPrice" || samples)) out[k].push({ lineId: l.id, optionId: o.id, name: l.name.trim() || "—" });
    }
  return out;
}
/** «Всё равно» (the send, the signing on site, the PDF): never past a price nobody has set or one that waits for a choice (#5314) */
export const mayForce = (i: SendIssues): boolean => i.noPrice.length === 0 && i.open.length === 0;
export const issueCount = (i: SendIssues) => SEND_ISSUE_KINDS.reduce((n, k) => n + i[k].length, 0);

/**
 * The lines as the profit reads them: one that waits for the client's choice (#5314) has no price and no cost yet — whatever stands in
 * it is no expense; a cost typed before the name counts at once (a line with no name and no price is blank to the engine).
 */
const forProfit = (o: CustomOption): CustomOption => ({
  ...o,
  lines: o.lines.map((l) => (l.unitPriceCents !== 0 ? l : lineOpen(l) ? { ...l, unitCostCents: undefined } : l.unitCostCents && !l.name.trim() ? { ...l, name: "—" } : l)),
});

/** the profit or the loss; «none» — no cost is written yet; «spend» — nothing is sold here, only spent */
export type ProfitResult = "profit" | "loss" | "none" | "spend";
/**
 * What the option earns — the one rule of the editor's bottom (`ownProfit`) and of the estimate's card (`profitView`), so they never say
 * different things (#5516). null — nothing in it yet: no «$0 cost, $0 profit».
 */
export function optionResult(option: CustomOption, settings: CustomSettings): { profit: OptionProfit; result: ProfitResult } | null {
  if (!option.lines.some((l) => l.unitPriceCents !== 0 || !!l.unitCostCents)) return null;
  const profit = optionProfit(forProfit(option), settings);
  const { total, whole } = profit;
  if (!total.counted) return null;
  return { profit, result: !total.known ? "none" : total.expenseOnly && whole.revenueCents <= 0 ? "spend" : whole.profitCents < 0 ? "loss" : "profit" };
}

/**
 * #4259 (crm review PR1): «Себестоимость не вписана ›» opens the editor on the first line the profit waits for — a counted line with no
 * cost: the first of the lines `profitView` counts (one list, the engine's); none — null.
 */
export function firstNoCostLine(o: CustomOption): string | null {
  return optionProfit(forProfit(o), { discount: null, tax: DEFAULT_TAX, deposit: { kind: "none" } }).whole.missing[0] ?? null;
}

/**
 * The profit the office sees on the estimate screen (#5516; debt 5 of «Сметы» №1): counted from its own copy of the document — the lines
 * keep their costs (migration 20261108180000), a tech's change leaves the server without the share. A line without a cost → «not written»
 * with how many, never an empty place. Lines with quantity 0 and add-ons the client did not take do not count. The document has no
 * costs to count from — the server's share alone (`loss` — it is below zero: «<1» does not say so). No revenue left
 * of the prices — the loss in money, no percent; nothing priced — `spend`, as the editor's bottom (`optionResult`). null: nothing to count, or the sum itself is not counted (`unsummed`).
 */
export type ProfitView = { kind: "profit"; cents: number | null; pct: string | null; loss?: true } | { kind: "spend"; cents: number } | { kind: "missing"; lines: number };
export function profitView(e: { status?: Estimate["status"]; marginPct?: string | null; doc?: EstimateDoc; approval?: { optionId: string; addonIds: string[] } }): ProfitView | null {
  if (e.status && unsummed({ status: e.status, doc: e.doc })) return null;
  const base = e.doc?.options.length ? (e.approval && e.doc.options.find((o) => o.id === e.approval!.optionId)) || mainOption(e.doc) : null;
  const r = base ? optionResult(e.approval ? withAddons(base, e.approval.addonIds) : base, e.doc!.settings) : null;
  const w = r?.profit.whole;
  if (w && !w.missing.length && r.result !== "none") return r.result === "spend" ? { kind: "spend", cents: w.costCents } : { kind: "profit", cents: w.profitCents, pct: w.pct };
  const share = e.marginPct ? Math.round(Number(e.marginPct) * 10) : null;
  if (share !== null) return { kind: "profit", cents: null, pct: wholePct(share, 1000), ...(share < 0 ? { loss: true as const } : {}) };
  return w?.missing.length ? { kind: "missing", lines: w.missing.length } : null;
}

/**
 * Fresh ids for options/lines when a sent estimate is edited (the sent version stays immutable in the database);
 * `from`: new line id → the sent line it was copied from — the server copies its cost for who cannot write costs
 * (debt 4 of «Сметы» №1, migration 20261108200000, core_rls T110–T111). Pure: test/reIdDoc.test.ts.
 */
export function reIdDoc(doc: EstimateDoc, newId: () => string): { doc: EstimateDoc; from: Record<string, string> } {
  const from: Record<string, string> = {};
  const options = doc.options.map((o) => ({
    ...o,
    id: newId(),
    lines: o.lines.map((l) => {
      const id = newId();
      from[id] = l.id;
      return { ...l, id };
    }),
  }));
  return { doc: { ...doc, options }, from };
}

/** What saveEstimate stores and sends: a sent (not draft) estimate gets new ids and the map to its sent lines; a new
 *  estimate or a draft keeps its ids and sends no map (director's review #420 №2). Pure: test/reIdDoc.test.ts. */
export function docForSave(prevStatus: string | undefined, doc: EstimateDoc, newId: () => string): { doc: EstimateDoc; linesFrom?: Record<string, string> } {
  if (!prevStatus || prevStatus === "draft") return { doc };
  const r = reIdDoc(doc, newId);
  return { doc: r.doc, linesFrom: r.from };
}

/** Summary fields kept on Estimate for lists (total, deposit, visible lines of the main option). */
export function summarize(doc: EstimateDoc, approved?: { optionId: string; addonIds: string[] }) {
  const base = (approved && doc.options.find((o) => o.id === approved.optionId)) || mainOption(doc);
  const o = approved ? withAddons(base, approved.addonIds) : base;
  const t = optionTotals(doc, o);
  return {
    totalCents: t.total,
    depositCents: t.deposit,
    marginPct: costComplete(o) ? t.marginPct : null,
    lines: activeLines(o.lines).map((l, i) => ({ name: l.name.trim() || "—", qty: shownQty(l.quantity), totalCents: t.lineTotals[i] ?? 0, optional: l.optional })),
  };
}

export const hasContent = (doc: EstimateDoc) => doc.options.some((o) => o.lines.some((l) => l.name.trim() && l.unitPriceCents >= 0));

/** Long random secret for the client link (not guessable). */
export function newToken(): string {
  return uid().replace(/-/g, "") + uid().replace(/-/g, "").slice(0, 8);
}

const titleLines = (doc: EstimateDoc) => mainOption(doc).lines.filter((l) => l.name.trim() && !l.optional);
const nameOf = (names: string[], fallback: string): string => {
  if (!names.length) return fallback;
  const s = names.slice(0, 3).join(", ");
  return names.length > 3 ? `${s} +${names.length - 3}` : s;
};

/** The client reads the title (/p/, PDF, the job and the invoice after it): a line hidden from the client never names it. */
export const estimateTitle = (doc: EstimateDoc, fallback: string): string => nameOf(titleLines(doc).filter((l) => !nameHidden(l)).map((l) => l.name.trim()), fallback);

/**
 * Does the title name a line hidden from the client? Every option of this document and of the saved one (`before`) counts: the name
 * the app once made of the lines stays after lines are added, moved or another option recommended. A name a visible line carries
 * too is no secret. A line renamed (or replaced) and hidden in one edit: the name it had in the saved one is hidden too, by its id.
 */
export function namesHidden(title: string, doc: EstimateDoc, before?: EstimateDoc): boolean {
  const now = doc.options.flatMap((o) => o.lines), was = before?.options.flatMap((o) => o.lines) ?? [];
  const ids = new Set(now.filter(nameHidden).map((l) => l.id));
  const shown = new Set(now.filter((l) => !nameHidden(l)).map((l) => l.name.trim()));
  const list = `, ${title.trim().replace(/ \+\d+$/, "")}, `;
  return [...now, ...was].some((l) => (nameHidden(l) || ids.has(l.id)) && l.name.trim() !== "" && !shown.has(l.name.trim()) && list.includes(`, ${l.name.trim()}, `));
}

/** The title to save: typed words stay, unless they name a hidden line — then the name is made anew of what the client sees. */
export function titleToSave(title: string, doc: EstimateDoc, fallback: string, before?: EstimateDoc): string {
  const t = title.trim();
  return t && !namesHidden(t, doc, before) ? t : estimateTitle(doc, fallback);
}

export const isUniversal = (e: Estimate): e is Estimate & { doc: EstimateDoc } => !!e.doc?.options?.length;

/**
 * The amount on an estimate's list card (agreed with the list-cards chat, 05.11):
 * signed by the client (awaiting the company or approved) → what the client signed, with the chosen option's name;
 * not signed, several options → «from» the cheapest option; otherwise → the estimate total. Money through the engine.
 * Another person's deal of a salesman (moneyHidden) — 0: no sum of it counts anywhere.
 */
export function estimateListAmount(e: Pick<Estimate, "status" | "doc" | "approval" | "totalCents"> & Partial<Pick<Estimate, "moneyHidden" | "pricesHidden">>): { cents: number; from: boolean; option?: string; /** #5314: no sum yet — not in any total, the list says so in words */ unsummed?: true } {
  // #4986 PR-3: another person's deal of a salesman — its sums are not real here: nothing in any total (the list shows «—»)
  // (#5146: the same with one that came without prices)
  if (e.moneyHidden || e.pricesHidden) return { cents: 0, from: false };
  if ((e.status === "awaiting_countersign" || e.status === "approved") && e.approval) {
    return { cents: e.approval.totalCents, from: false, option: e.doc?.options.find((o) => o.id === e.approval!.optionId)?.name };
  }
  if (unsummed(e)) return { cents: 0, from: false, unsummed: true };
  if (e.doc && e.doc.options.length > 1) {
    return { cents: Math.min(...e.doc.options.map((o) => optionTotals(e.doc!, o).total)), from: true };
  }
  return { cents: e.totalCents, from: false };
}

/**
 * The estimate of a tax-exempt client (wave П-2a, customers.tax_exempt): no sales tax. The server refuses an open version
 * with tax for such a client (22023), so the phone turns the tax off before it counts and saves; the rate and the
 * groups stay, so the tax comes back if the client stops being exempt. A signed (locked) version never changes.
 */
export function exemptDoc(doc: EstimateDoc, taxExempt: boolean | undefined): EstimateDoc {
  if (taxModeFor(taxExempt) !== "exempt" || !doc.settings.tax.enabled) return doc;
  return { ...doc, settings: { ...doc.settings, tax: { ...doc.settings.tax, enabled: false } } };
}
