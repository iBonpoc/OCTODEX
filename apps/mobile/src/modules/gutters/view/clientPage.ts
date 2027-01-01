/**
 * #5555, PR 5: the client's page with the drawing, in the estimate's document. Put together anew whenever the estimate is saved (the store asks: `ModuleDef.estimatePages`) from
 * its own lines, the drawing of now and the photo it was traced on; a sent or a signed one is not saved, so it keeps what went out. Pure: the page is written at once with the id
 * of the cut copy of the photo — made of the photo's id and the cut, so every phone names the same file — and the file itself comes after (`pageCopies`, features/PageCopies.tsx).
 * Until it is there the client sees the same drawing on white.
 */
import type { DB, Estimate, EstimateDoc, FileItem } from "@/data/types";
import { PAGE_LIMITS, pagesProblem, type DocAttachPage, type DocPrim } from "@/features/docPages";
import { sameClient } from "@/features/clients";
import { drawingPageOf, drawingSourceOf, NO_PHOTO, type DrawingPage } from "@/features/estimate/drawingPage";
import { drawPhoto, type PhotoSheet } from "@/features/photoPage";
import { docPhoto, same } from "@/features/photoPageRule";
import { tFor } from "@/i18n/translate";
import type { ModuleNote, PageCopy } from "../../registry";
import type { ElementRow, MeasurementRow } from "../canvas/model";
import { traced } from "../canvas/planSide";
import { drawnNow, rowsIn } from "../canvas/readDrawing";
import { countsIn, KEY } from "../deletedLines";
import { appendixIdOf, appendixOfLines, keptKeys, saysRest } from "../docAppendix";
import { docWho, joinAddress } from "../docWho";
import { clientLangOf, measurementIdsOf, pageIdOf } from "../estimateLink";
import { linesVersion } from "../estimateVersion";
import { computeGutterParts, isBundled } from "@octo/estimating-engine";
import { toMeasurement, type Drawing } from "../geometry";
import { readLenFormat, readRules, readUse, rulesOfVersion } from "../settings";
import { uuidV5 } from "../uuid5";
import { diffLine, factLines, layoutDiffs, layoutFacts, type Counted, type Diff } from "./layoutFacts";
import { ownFrame, photoCrop, photoShape, type PhotoCrop } from "./photoCrop";
import { photoPages } from "./photoPage";
import { remembered } from "./remembered";

type Est = Pick<Estimate, "doc" | "customerId" | "propertyId"> & Partial<Pick<Estimate, "id" | "status" | "approval">>;
interface Thing { m: MeasurementRow; elements: readonly ElementRow[]; drawing: Drawing }

/**
 * Is the drawing of the house of this estimate — the server's own rule for the photo (`portal_photo_open`): the estimate's address is of its client; the measurement's address
 * (its own, else its lead's) is that very address; a measurement with no address at all — its lead is of the estimate's client. A draft given to another client, a copy for him:
 * the address and the photo of the first one never go to the second. What cannot be told from here (the lead is not on this phone) is not it.
 */
export function ofThisHouse(db: Pick<DB, "customers" | "properties" | "leads">, e: Pick<Estimate, "customerId" | "propertyId">, m: Pick<MeasurementRow, "leadId" | "propertyId">): boolean {
  const his = (id: string | undefined) => sameClient(db, id, e.customerId) || sameClient(db, e.customerId, id);
  const home = db.properties.find((p) => p.id === e.propertyId), lead = m.leadId ? db.leads.find((l) => l.id === m.leadId) : undefined, at = m.propertyId ?? lead?.propertyId;
  if (home && !his(home.customerId)) return false;
  return at ? at === e.propertyId : !!lead?.customerId && his(lead.customerId);
}

/** the measurements of the estimate whose drawing is on this phone, of whatever house */
function drawnOf(db: Pick<DB, "moduleData">, e: Pick<Est, "doc">): Thing[] {
  const g = rowsIn(db.moduleData?.[KEY]);
  return measurementIdsOf(e as Pick<Estimate, "doc">).flatMap((id): Thing[] => {
    const m = g.measurements.find((x) => x.id === id), elements = g.elements.filter((x) => x.measurementId === id);
    if (!m) return [];
    const drawing = drawnNow(m, elements);
    return drawing.runs.length ? [{ m, elements, drawing }] : [];
  });
}
/** …those of the estimate's own house: only these are shown to its client */
const thingsOf = (db: DB, e: Est): Thing[] => drawnOf(db, e).filter((x) => ofThisHouse(db, e, x.m));

/** the photo the house was traced on, cut to the house. None — no photo, no scale yet, a sheet straightened by its corners, a gutter off its edge: the page is white */
function cutOf({ m, drawing }: Thing): { crop: PhotoCrop; of: { w: number; h: number }; from: string; file: string } | null {
  const u = m.underlay;
  if (!traced(u)) return null;
  const of = photoShape(u), crop = of && photoCrop(drawing, u, of);
  if (!of || !crop) return null;
  const { x, y, w, h } = crop.px;
  return { crop, of, from: u.photoId, file: uuidV5(u.photoId, `page:${x},${y},${w},${h}`) };
}

const countedOf = (db: Pick<DB, "company">, e: Est, mid: string): Counted => {
  const settings = db.company?.modules?.[KEY]?.settings;
  return { rules: rulesOfVersion(settings, linesVersion(e as Pick<Estimate, "doc">, mid)), corner: { method: readRules(settings).corner } };
};

/** the same drawing by the shapes any build draws: black on white. For a phone that does not know the page yet */
function plain(s: PhotoSheet): DocPrim[] {
  return drawPhoto(s.items).flatMap((f): DocPrim[] => {
    switch (f.k) {
      case "line": return [{ t: "l", x1: f.x1, y1: f.y1, x2: f.x2, y2: f.y2, sw: Math.max(0.01, f.w), ink: "ink", ...(f.dash ? { dash: f.dash[0] } : {}) }];
      case "circle": return [{ t: "c", cx: f.x, cy: f.y, r: f.r, sw: f.w, fill: "paper" }];
      case "rect": return [{ t: "r", x: f.x, y: f.y, w: f.w, h: f.h }];
      case "text": return [{ t: "x", x: f.x, y: f.y, s: f.s, fs: f.fs }];
    }
  });
}
const near = (v: number) => Math.round(v * 100) / 100 + 0;
const rounded = (ps: DocPrim[]): DocPrim[] => ps.map((p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "number" ? near(v) : v])) as unknown as DocPrim);

const pagesMemo = remembered<DocAttachPage[]>(24), diffsMemo = remembered<Said[]>(24);
const inputs = (db: Pick<DB, "company">, e: Est, x: Thing, lines: unknown) => [x.m.id, x.m.underlay ?? null, x.elements, lines, db.company?.modules?.[KEY]?.settings, linesVersion(e as Pick<Estimate, "doc">, x.m.id)];

/** the pages of one measurement: one, or one for each option whose work differs */
function built(db: DB, e: Est, x: Thing, choice: DrawingPage): DocAttachPage[] {
  if (choice === "none" || !e.doc) return [];
  const cut = choice === "photo" ? cutOf(x) : null, lang = clientLangOf(db, x.m), t = tFor(lang);
  const w = docWho(db, x.m, ""), where = w.address ?? (w.draft ? undefined : w.who);
  const source = cut && drawingSourceOf(e.doc, db.estimates) === "google" ? MAP_DATA : undefined;
  const rough = x.m.accuracy !== "tape" && x.drawing.runs.some((r) => r.byPhoto);
  return pagesMemo(JSON.stringify([inputs(db, e, x, factLines(e.doc, x.m.id)), !!cut, source, lang, where, rough]), () => {
    const frame = cut?.crop.frame ?? ownFrame(x.drawing);
    if (!frame) return [];
    return photoPages(t as Parameters<typeof photoPages>[0], e.doc!, x.m.id, x.drawing, frame, { ...(where ? { where } : {}), rough, ...(source ? { source } : {}), counted: countedOf(db, e, x.m.id) })
      .map((pg, i): DocAttachPage => ({ id: `${pageIdOf(x.m.id)}${i ? `:${i + 1}` : ""}`, title: pg.title, w: near(pg.phone.w), h: near(pg.phone.h), items: rounded(plain(pg.phone)), photo: docPhoto(pg, cut?.file ?? NO_PHOTO) }));
  });
}
/** what Google asks to be printed by a picture of its map; the same words in every language */
const MAP_DATA = "Map data: Google";

/** whose page it is: the measurement of a page of ours («gutters:<id>», «gutters:<id>:2» of another option); undefined — another page, the «Materials» list too */
const pageOwner = (id: unknown): string | undefined => (typeof id === "string" ? new RegExp(`^${KEY}:(?!materials:)([^:]+)(?::\\d+)?$`).exec(id)?.[1] : undefined);
const isPageOf = (id: unknown, mid: string) => pageOwner(id) === mid;

/** the estimate has a drawing to show — there is something to choose; and whether its photo fits */
export function pageChoice(db: DB, e: Est): { choice: DrawingPage; fits: boolean } | null {
  if (!e.doc) return null;
  const xs = thingsOf(db, e);
  if (!xs.length) return null;
  const fits = xs.some((x) => cutOf(x) !== null);
  return { choice: drawingPageOf(e.doc, fits), fits };
}

/**
 * #5571: the «Materials» lists of the estimate by its lines of now: a part whose line is hidden with its price is not named there (hidden at $0 it stays) — «Other materials». A list of lines he reads all
 * of is left as it was written. All of them kept — no list; shown again — it is back. The drawing is not on this phone: a list that may name what is hidden now goes.
 */
function listsOf(db: DB, e: Est, was: DocAttachPage[], here: readonly Thing[], prev: Estimate | undefined): DocAttachPage[] {
  const linesOf = (d: EstimateDoc | null | undefined) => (d?.options ?? []).flatMap((o) => (Array.isArray(o?.lines) ? o.lines : [])), now = linesOf(e.doc), before = linesOf(prev?.doc);
  const settings = db.company?.modules?.[KEY]?.settings, fmt = readLenFormat((settings as { lenFormat?: unknown } | undefined)?.lenFormat);
  const made = (x: Thing, lines: typeof now) => {
    const how = countedOf(db, e, x.m.id);
    return appendixOfLines(x.m.id, tFor(clientLangOf(db, x.m)) as Parameters<typeof appendixOfLines>[1], computeGutterParts(toMeasurement(x.drawing, how.corner), how.rules).parts, lines, fmt, x.drawing.runs);
  };
  const out = was.flatMap((p): DocAttachPage[] => {
    const mid = typeof p?.id === "string" && p.id.startsWith(appendixIdOf("")) ? p.id.slice(appendixIdOf("").length) : undefined;
    if (mid === undefined) return [p];
    // let go of its measurement, a line says nothing of its part any more: any hidden material may be on the list
    const kept = now.some((l) => countsIn(l, mid)) ? keptKeys(now, mid) : now.filter((l) => isBundled(l) && l.group === "material").map((l) => l.id);
    if (!kept.length && !saysRest(p)) return [p];
    const x = here.find((y) => y.m.id === mid);
    if (x) { const page = made(x, now); return page ? [page] : []; }
    return !kept.length || (saysRest(p) && same(kept, keptKeys(before, mid))) ? [p] : [];
  });
  if (readUse(settings).appendixEstimate) for (const x of here) {
    if (out.length >= PAGE_LIMITS.pages || out.some((p) => p?.id === appendixIdOf(x.m.id)) || !keptKeys(before, x.m.id).length || made(x, before)) continue;
    const page = made(x, now);
    if (page) out.push(page);
  }
  return out;
}

/**
 * The document with its pages as they should be now; the same object — nothing changes. A page of ours stands only while it is true:
 *  - its drawing is here and of the estimate's house — it is made anew; of another house — it goes;
 *  - its measurement has no line in the estimate any more (deleted, let go of) — it goes, with its «Only the marked edges are included»;
 *  - its measurement is not on this phone, or the module is off (`on`: false) — it stays as long as the lines it speaks of, the client and the address are those it was saved with;
 *  - «Без чертежа» — none.
 * At most four in a document: the first page of each drawing, then the «Materials» lists — a place is kept for one the company wants and the document has not yet — then the pages
 * of the other options.
 */
export function estimatePages(db: DB, e: Est, on = true): EstimateDoc {
  const doc = e.doc!, saved: DocAttachPage[] = Array.isArray(doc.pages) ? doc.pages : [], ids = measurementIdsOf(e as Pick<Estimate, "doc">);
  const here = on ? drawnOf(db, e) : [], own = here.filter((x) => ofThisHouse(db, e, x.m)), prev = e.id ? db.estimates.find((x) => x.id === e.id) : undefined;
  const was = listsOf(db, e, saved, here, prev), all = doc.options.flatMap((o) => o.lines);
  const lines = (d: EstimateDoc, mid: string) => factLines(d, mid).map(([, ...rest]) => rest);
  const asSaved = (mid: string) => !!prev?.doc && prev.customerId === e.customerId && prev.propertyId === e.propertyId && same(lines(prev.doc, mid), lines(doc, mid));
  const mine = new Map(own.map((x) => [x.m.id, built(db, e, x, drawingPageOf(doc, cutOf(x) !== null))]));
  const stays = (p: DocAttachPage) => { const mid = pageOwner(p?.id); return mid === undefined || (doc.drawingPage !== "none" && ids.includes(mid) && !here.some((x) => x.m.id === mid) && asSaved(mid)); };
  const others = was.filter(stays);

  // how many of each: one, then what is left after the lists
  const wanted = on && readUse(db.company?.modules?.[KEY]?.settings).appendixEstimate ? own.filter((x) => !was.some((p) => p?.id === appendixIdOf(x.m.id)) && !keptKeys(all, x.m.id).length).length : 0;
  const n = new Map<string, number>();
  let room = Math.max(0, PAGE_LIMITS.pages - others.length);
  for (const [mid, ps] of mine) if (ps.length && room) { n.set(mid, 1); room--; }
  room -= wanted;
  for (const [mid, ps] of mine) while (room > 0 && n.has(mid) && n.get(mid)! < ps.length) { n.set(mid, n.get(mid)! + 1); room--; }
  // each in the place it had, a new one at the end
  const put = (): DocAttachPage[] => {
    const left = new Map([...mine].map(([mid, ps]) => [mid, ps.slice(0, n.get(mid) ?? 0)])), take = (mid: string) => { const ps = left.get(mid) ?? []; left.delete(mid); return ps; };
    return [...was.flatMap((p) => { const mid = pageOwner(p?.id); return mid !== undefined && mine.has(mid) ? take(mid) : stays(p) ? [p] : []; }), ...[...left.keys()].flatMap(take)];
  };
  let pages = put();
  // (too heavy for a document, all together: the last ones first)
  for (const mid of [...n.keys()].reverse()) while (n.get(mid)! > 0 && pagesProblem(pages) !== null) { n.set(mid, n.get(mid)! - 1); pages = put(); }

  // whose photo it is stays as it was first said: another estimate's choice changes nothing under this one's
  const source = doc.drawingSource === undefined && own.some((x) => pages.some((p) => isPageOf(p.id, x.m.id) && p.photo && p.photo.file !== NO_PHOTO)) ? drawingSourceOf(doc, db.estimates) : undefined;
  // (as values: the server gives the keys back in an order of its own)
  if (same(pages, saved)) return source ? { ...doc, drawingSource: source } : doc;
  const { pages: _p, ...rest } = doc;
  return { ...rest, ...(pages.length ? { pages } : {}), ...(source ? { drawingSource: source } : {}) };
}

/** the cut copies the pages of this estimate name: from which photo, and what of it. Only those the drawing of now still gives — another cut has another name */
export function pageCopies(db: DB, e: Est): PageCopy[] {
  const files = new Set((Array.isArray(e.doc?.pages) ? e.doc!.pages! : []).flatMap((p) => (p?.photo ? [p.photo.file] : [])));
  if (![...files].some((f) => f !== NO_PHOTO)) return [];
  return thingsOf(db, e).flatMap((x): PageCopy[] => { const c = cutOf(x); return c && files.has(c.file) ? [copyOf(x, c)] : []; });
}
const copyOf = (x: Thing, c: NonNullable<ReturnType<typeof cutOf>>): PageCopy => ({ file: c.file, from: c.from, owner: x.m.id, px: c.crop.px, of: c.of });
/** the file is a photo of the estimate's own house: only such one is shown to its client */
export function pagePhotoFits(db: DB, e: Pick<Estimate, "customerId" | "propertyId">, f: Pick<FileItem, "kind" | "measurementId">): boolean {
  const m = f.kind === "drawing" && f.measurementId ? rowsIn(db.moduleData?.[KEY]).measurements.find((x) => x.id === f.measurementId) : undefined;
  return !!m && ofThisHouse(db, e, m);
}
/** what the photo's page would be made of, chosen or not: the picture of the choice */
export const pageCut = (db: DB, e: Est): PageCopy | null => { for (const x of thingsOf(db, e)) { const c = cutOf(x); if (c) return copyOf(x, c); } return null; };

/* ---------------- what the master is told before it is sent ---------------- */

interface Said { kind: "none" | "less" | "other"; line?: string; optionId: string; drawing?: number; lines?: number }
/** what the client's page will not say, or will say apart, by the line it comes from: a line once, the worst first */
function saidOf(db: DB, e: Est, x: Thing): Said[] {
  return diffsMemo(JSON.stringify(inputs(db, e, x, e.doc?.options)), () => {
    const how = countedOf(db, e, x.m.id), facts = layoutFacts(e.doc!, x.m.id, x.drawing, how), out: Said[] = [];
    // (an option of other work has nothing of the drawing: no page of it, and nothing to put right)
    const paged = facts.options.some((o) => o.page);
    for (const o of layoutDiffs(e.doc!, x.m.id, x.drawing, how)) {
      const line = (d: Diff) => diffLine(e.doc!, x.m.id, o.optionId, d), at = (d: Diff) => ({ optionId: o.optionId, ...(line(d) ? { line: line(d)! } : {}) });
      const none = o.diffs.find((d) => d.what === "noPage");
      if (none) { if (!(none.what === "noPage" && none.why === "empty" && paged)) out.push({ kind: "none", ...at(none) }); continue; }
      for (const d of o.diffs) out.push("drawing" in d ? { kind: "less", drawing: d.drawing, lines: d.lines, ...at(d) } : { kind: "other", ...at(d) });
      // the marks may be not just what is paid for, though nothing above says why: a work without its gutter, a line the client may add beside its material
      if (!o.diffs.length && facts.options.find((f) => f.optionId === o.optionId)?.page?.proven === false) out.push({ kind: "other", optionId: o.optionId });
    }
    const rank = { none: 0, less: 1, other: 2 }, seen = new Set<string>();
    return out.sort((a, b) => rank[a.kind] - rank[b.kind]).filter((s) => { const k = s.line ?? `${s.kind} ${s.optionId}`; return !seen.has(k) && !!seen.add(k); });
  });
}

const CLIP = 48, clip = (s: string) => (Array.from(s).length > CLIP ? `${Array.from(s).slice(0, CLIP - 1).join("").trimEnd()}…` : s);
/** a draft's notes: no page (which gutters are in it cannot be told) and a number that is not the drawing's hold the sending until «Всё равно»; the rest is said at it */
export function pageNotes(db: DB, e: Estimate, /** the drawing and the rules are as estimated: its numbers may be compared */ asCounted = true): ModuleNote[] {
  if (e.status !== "draft" || !e.doc) return [];
  const edit = (s: Pick<Said, "line" | "optionId">) => `/estimate/new?id=${encodeURIComponent(e.id)}${s.line ? `&line=${encodeURIComponent(s.line)}` : `&option=${encodeURIComponent(s.optionId)}`}`;
  const lineOf = (id: string | undefined) => e.doc!.options.flatMap((o) => o.lines).find((l) => l.id === id), nameOf = (id: string | undefined) => clip(lineOf(id)?.name.trim() ?? "");
  const out: ModuleNote[] = [], here = drawnOf(db, e), own = here.filter((x) => ofThisHouse(db, e, x.m));
  // the estimate went over to another client or address, its drawing did not: said first, whatever else there is
  const strange = e.doc.drawingPage === "none" ? undefined : here.find((x) => !own.includes(x));
  if (strange) {
    const w = docWho(db, strange.m, ""), home = db.properties.find((p) => p.id === e.propertyId), none = "—";
    out.push({
      id: "page-house", inCheck: true, labelKey: "mod.gutters.page.house", hintKey: "mod.gutters.page.houseHint",
      params: { from: clip(w.address || w.who || none), to: clip((home && joinAddress(home.address, home.city)) || db.customers.find((c) => c.id === e.customerId)?.name || none) },
      action: { id: "page-house-open", labelKey: "mod.gutters.page.openEst", icon: "pencil", href: `/estimate/new?id=${encodeURIComponent(e.id)}` },
    });
  }
  if (asCounted) for (const x of own) {
    const choice = drawingPageOf(e.doc, cutOf(x) !== null);
    if (choice === "none") continue;
    const all = saidOf(db, e, x), hard = all.filter((s) => s.kind !== "other"), soft = all.filter((s) => s.kind === "other");
    const note = (s: Said, id: string, more: number): ModuleNote => {
      const line = nameOf(s.line), rest = more > 0, unit = lineOf(s.line)?.unit === "ft" ? " ft" : "";
      return {
        id, inCheck: true as const, ...(s.kind === "other" ? { soft: true as const } : {}),
        labelKey: s.kind === "none" ? "mod.gutters.page.none" : s.kind === "less" ? "mod.gutters.page.less" : line ? "mod.gutters.page.other" : "mod.gutters.page.otherAny",
        hintKey: s.kind === "none" && line ? "mod.gutters.page.noneHint" : s.kind === "none" ? "mod.gutters.page.lessHintNoLine" : s.kind === "less" ? (line ? (rest ? "mod.gutters.page.lessHintMore" : "mod.gutters.page.lessHint") : "mod.gutters.page.lessHintNoLine") : "mod.gutters.page.otherHint",
        params: { line, lines: `${s.lines ?? 0}${unit}`, drawing: `${s.drawing ?? 0}${unit}`, n: more },
        action: { id: `${id}-line`, labelKey: s.line ? "mod.gutters.page.openLine" : "mod.gutters.page.openEst", icon: "pencil", href: edit(s) },
      };
    };
    if (hard[0]) out.push(note(hard[0], "page-diff", hard.length - 1));
    if (soft[0]) out.push(note(soft[0], "page-other", soft.length - 1));
    const have = (Array.isArray(e.doc.pages) ? e.doc.pages : []).filter((p) => isPageOf(p?.id, x.m.id)).length;
    if (have && have < built(db, e, x, choice).length) out.push({ id: "page-full", soft: true, labelKey: "mod.gutters.page.full", hintKey: "mod.gutters.page.fullHint", action: { id: "page-full-open", labelKey: "mod.gutters.page.openEst", icon: "pencil", href: `/estimate/new?id=${encodeURIComponent(e.id)}` } });
    // the photo is not in the cloud yet: the client would see the drawing on white
    if (choice === "photo") {
      const copy = pageCopies(db, e).find((c) => c.owner === x.m.id), f = copy && (db.files ?? []).find((y) => y.id === copy.file);
      if (copy && (!f || f.upload)) out.push({ id: "page-photo", soft: true, labelKey: "mod.gutters.page.photo", hintKey: "mod.gutters.page.photoHint" });
    }
  }
  // (two drawings in one estimate: the ids are of the note, not of the drawing)
  return out.filter((n, i) => out.findIndex((y) => y.id === n.id) === i);
}
