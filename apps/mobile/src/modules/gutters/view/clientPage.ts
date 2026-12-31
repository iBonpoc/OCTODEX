/**
 * #5555, PR 5: the client's page with the drawing, in the estimate's document. Put together anew whenever the estimate is saved (the store asks: `ModuleDef.estimatePages`) from
 * its own lines, the drawing of now and the photo it was traced on; a sent or a signed one is not saved, so it keeps what went out. Pure: the page is written at once with the id
 * of the cut copy of the photo — made of the photo's id and the cut, so every phone names the same file — and the file itself comes after (`pageCopies`, features/PageCopies.tsx).
 * Until it is there the client sees the same drawing on white.
 */
import type { DB, Estimate, EstimateDoc } from "@/data/types";
import { PAGE_LIMITS, pagesProblem, type DocAttachPage, type DocPrim } from "@/features/docPages";
import { drawingPageOf, drawingSourceOf, NO_PHOTO, type DrawingPage } from "@/features/estimate/drawingPage";
import { drawPhoto, type PhotoSheet } from "@/features/photoPage";
import { docPhoto, same } from "@/features/photoPageRule";
import { tFor } from "@/i18n/translate";
import type { ModuleNote, PageCopy } from "../../registry";
import type { ElementRow, MeasurementRow } from "../canvas/model";
import { traced } from "../canvas/planSide";
import { drawnNow, rowsIn } from "../canvas/readDrawing";
import { KEY } from "../deletedLines";
import { docWho } from "../docWho";
import { clientLangOf, measurementIdsOf, pageIdOf } from "../estimateLink";
import { linesVersion } from "../estimateVersion";
import type { Drawing } from "../geometry";
import { readRules, rulesOfVersion } from "../settings";
import { uuidV5 } from "../uuid5";
import { diffLine, layoutDiffs, layoutFacts, type Counted, type Diff } from "./layoutFacts";
import { ownFrame, photoCrop, photoShape, type PhotoCrop } from "./photoCrop";
import { photoPages } from "./photoPage";

type Est = Pick<Estimate, "doc"> & Partial<Pick<Estimate, "id" | "status" | "approval">>;
interface Thing { m: MeasurementRow; elements: readonly ElementRow[]; drawing: Drawing }

/** the measurements of the estimate whose drawing is on this phone; of another nothing is said, its page stays as it is */
function thingsOf(db: Pick<DB, "moduleData">, e: Est): Thing[] {
  const g = rowsIn(db.moduleData?.[KEY]);
  return measurementIdsOf(e as Pick<Estimate, "doc">).flatMap((id): Thing[] => {
    const m = g.measurements.find((x) => x.id === id), elements = g.elements.filter((x) => x.measurementId === id);
    if (!m) return [];
    const drawing = drawnNow(m, elements);
    return drawing.runs.length ? [{ m, elements, drawing }] : [];
  });
}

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

/** the last results: the layout of a big house takes a while, and the same estimate is asked about by its screen, its check and its saving */
function remembered<T>(most: number): (key: string, make: () => T) => T {
  const had = new Map<string, T>();
  return (key, make) => {
    const was = had.get(key);
    if (was !== undefined) return was;
    const v = make();
    had.set(key, v);
    if (had.size > most) had.delete(had.keys().next().value!);
    return v;
  };
}
const pagesMemo = remembered<DocAttachPage[]>(24), diffsMemo = remembered<Said[]>(24);
const inputs = (db: Pick<DB, "company">, e: Est, x: Thing) => [x.m.id, x.m.underlay ?? null, x.elements, e.doc?.options, db.company?.modules?.[KEY]?.settings, linesVersion(e as Pick<Estimate, "doc">, x.m.id)];

/** the pages of one measurement: one, or one for each option whose work differs */
function built(db: DB, e: Est, x: Thing, choice: DrawingPage): DocAttachPage[] {
  if (choice === "none" || !e.doc) return [];
  const cut = choice === "photo" ? cutOf(x) : null, lang = clientLangOf(db, x.m), t = tFor(lang);
  const w = docWho(db, x.m, ""), where = w.address ?? (w.draft ? undefined : w.who);
  const source = cut && drawingSourceOf(e.doc, db.estimates) === "google" ? MAP_DATA : undefined;
  const rough = x.m.accuracy !== "tape" && x.drawing.runs.some((r) => r.byPhoto);
  return pagesMemo(JSON.stringify([inputs(db, e, x), !!cut, source, lang, where, rough]), () => {
    const frame = cut?.crop.frame ?? ownFrame(x.drawing);
    if (!frame) return [];
    return photoPages(t as Parameters<typeof photoPages>[0], e.doc!, x.m.id, x.drawing, frame, { ...(where ? { where } : {}), rough, ...(source ? { source } : {}), counted: countedOf(db, e, x.m.id) })
      .map((pg, i): DocAttachPage => ({ id: `${pageIdOf(x.m.id)}${i ? `:${i + 1}` : ""}`, title: pg.title, w: near(pg.phone.w), h: near(pg.phone.h), items: rounded(plain(pg.phone)), photo: docPhoto(pg, cut?.file ?? NO_PHOTO) }));
  });
}
/** what Google asks to be printed by a picture of its map; the same words in every language */
const MAP_DATA = "Map data: Google";

const isPageOf = (id: unknown, mid: string) => typeof id === "string" && (id === pageIdOf(mid) || (id.startsWith(`${pageIdOf(mid)}:`) && /^\d+$/.test(id.slice(pageIdOf(mid).length + 1))));

export const photoFits = (db: Pick<DB, "moduleData">, e: Est): boolean => thingsOf(db, e).some((x) => cutOf(x) !== null);
/** the estimate has a drawing to show — there is something to choose; and whether its photo fits */
export function pageChoice(db: DB, e: Est): { choice: DrawingPage; fits: boolean } | null {
  if (!e.doc) return null;
  const xs = thingsOf(db, e);
  if (!xs.length) return null;
  const fits = xs.some((x) => cutOf(x) !== null);
  return { choice: drawingPageOf(e.doc, fits), fits };
}

/** the document with its pages as they should be now; the same object — nothing changes. At most four with the «Materials» lists: of ours those that have room */
export function estimatePages(db: DB, e: Est): EstimateDoc {
  const doc = e.doc!;
  let pages: DocAttachPage[] = Array.isArray(doc.pages) ? doc.pages : [];
  const was = pages;
  for (const x of thingsOf(db, e)) {
    const mine = built(db, e, x, drawingPageOf(doc, cutOf(x) !== null)), at = pages.findIndex((p) => isPageOf(p?.id, x.m.id)), others = pages.filter((p) => !isPageOf(p?.id, x.m.id));
    const put = (n: number) => { const i = at < 0 ? others.length : pages.slice(0, at).filter((p) => !isPageOf(p?.id, x.m.id)).length; return [...others.slice(0, i), ...mine.slice(0, n), ...others.slice(i)]; };
    let n = Math.min(mine.length, Math.max(0, PAGE_LIMITS.pages - others.length));
    while (n > 0 && pagesProblem(put(n)) !== null) n--;
    pages = put(n);
  }
  // (as values: the server gives the keys back in an order of its own)
  if (same(pages, was)) return doc;
  const { pages: _p, ...rest } = doc;
  return pages.length ? { ...rest, pages } : rest;
}

/** the cut copies the pages of this estimate name: from which photo, and what of it. Only those the drawing of now still gives — another cut has another name */
export function pageCopies(db: Pick<DB, "moduleData">, e: Est): PageCopy[] {
  const files = new Set((Array.isArray(e.doc?.pages) ? e.doc!.pages! : []).flatMap((p) => (p?.photo ? [p.photo.file] : [])));
  if (![...files].some((f) => f !== NO_PHOTO)) return [];
  return thingsOf(db, e).flatMap((x): PageCopy[] => { const c = cutOf(x); return c && files.has(c.file) ? [copyOf(x, c)] : []; });
}
const copyOf = (x: Thing, c: NonNullable<ReturnType<typeof cutOf>>): PageCopy => ({ file: c.file, from: c.from, owner: x.m.id, px: c.crop.px, of: c.of });
/** what the photo's page would be made of, chosen or not: the picture of the choice */
export const pageCut = (db: Pick<DB, "moduleData">, e: Est): PageCopy | null => { for (const x of thingsOf(db, e)) { const c = cutOf(x); if (c) return copyOf(x, c); } return null; };

/* ---------------- what the master is told before it is sent ---------------- */

interface Said { kind: "none" | "less" | "other"; line?: string; optionId: string; drawing?: number; lines?: number }
/** what the client's page will not say, or will say apart, by the line it comes from: a line once, the worst first */
function saidOf(db: DB, e: Est, x: Thing): Said[] {
  return diffsMemo(JSON.stringify(inputs(db, e, x)), () => {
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
export function pageNotes(db: DB, e: Estimate): ModuleNote[] {
  if (e.status !== "draft" || !e.doc) return [];
  const edit = (s: Pick<Said, "line" | "optionId">) => `/estimate/new?id=${encodeURIComponent(e.id)}${s.line ? `&line=${encodeURIComponent(s.line)}` : `&option=${encodeURIComponent(s.optionId)}`}`;
  const lineOf = (id: string | undefined) => e.doc!.options.flatMap((o) => o.lines).find((l) => l.id === id), nameOf = (id: string | undefined) => clip(lineOf(id)?.name.trim() ?? "");
  const out: ModuleNote[] = [];
  for (const x of thingsOf(db, e)) {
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
