/**
 * unit:clientPageTrue5576 — #5555, the review of 31.12: the client's page with the drawing is only ever of his own house and of what is in the estimate now; who sends it sends what
 * is there now; a big house does not hold the saving; the app's own pages are no conflict.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/cloud/photoUrl", () => ({}));
vi.mock("@/data/store", () => ({}));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => {} } }));
import type { DB, Estimate, EstimateDoc, Lead } from "../src/data/types";
import { diffEstimates, sameEstimate } from "../src/data/estimateConflict";
import { makeSeed } from "../src/data/seed";
import type { DocAttachPage } from "../src/features/docPages";
import { NO_PHOTO } from "../src/features/estimate/drawingPage";
import { freshPages, missingCopies, sendAsNow } from "../src/features/estimate/freshPages";
import { photoFileOf } from "../src/features/usePagePhotos";
import { tFor } from "../src/i18n/translate";
import { shotSheet } from "../src/modules/gutters/canvas/planCorners";
import { straighten, type Underlay } from "../src/modules/gutters/canvas/underlay";
import { boxCorners } from "../src/modules/gutters/canvas/underlayPlace";
import { toElements, type MeasurementRow } from "../src/modules/gutters/canvas/model";
import { detachDoc } from "../src/modules/gutters/estimateLink";
import type { Drawing } from "../src/modules/gutters/geometry";
import gutters from "../src/modules/gutters/module";
import { drawingPageChoice, estimateNotes, pageCopiesOf, registerModule, withModulePages, type ModuleDef } from "../src/modules/registry";
import { A, docOf, house } from "./gutterPhotoHouses";

registerModule(gutters);
const M1 = "aaaaaaaa-1111-4111-8111-111111111111", M2 = "aaaaaaaa-2222-4111-8111-111111111111", EID = "eeeeeeee-1111-4111-8111-111111111111", PHOTO = "11111111-1111-4111-8111-111111111111";
const seed = makeSeed(), HOME = seed.properties[0]!, OTHER = seed.properties.find((p) => p.customerId !== HOME.customerId)!;
const U: Underlay = (() => {
  const s = shotSheet(200 / 160)!, st = straighten(boxCorners(s.corners), s.paper, s.landscape)!, wide = (s.corners[1][0] - s.corners[0][0]) * 200 * 12;
  return { photoId: PHOTO, corners: s.corners, paper: s.paper, landscape: s.landscape, trace: true, shot: true, scale: { a: [0, 0], b: [st.size[0], 0], lengthIn: wide }, at: [(-50 + s.corners[0][0] * 200) * 12, -(-45 + s.corners[0][1] * 160) * 12] };
})();
type At = { customerId: string; propertyId: string };
const HIS: At = { customerId: HOME.customerId, propertyId: HOME.id };
const est = (doc: EstimateDoc, o: Partial<Estimate> = {}) => ({ id: EID, status: "draft", title: "Gutters", totalCents: 1, ...HIS, doc, ...o }) as unknown as Estimate;
const meas = (id: string, o: Partial<MeasurementRow> = {}) => ({ id, label: null, status: "ready", propertyId: HOME.id, leadId: null, accuracy: "approx", underlay: U, ...o }) as unknown as MeasurementRow;
function base(e: Estimate, ms: MeasurementRow[] = [meas(M1)], o: { drawing?: Drawing; leads?: Lead[]; on?: boolean; settings?: object; files?: unknown[] } = {}): DB {
  const until = o.on === false ? "2020-01-01T00:00:00Z" : "2099-01-01T00:00:00Z";
  return {
    ...seed, estimates: [e], leads: o.leads ?? [], files: o.files ?? [],
    company: { ...seed.company!, modules: { gutters: { enabled: o.on !== false, trialEndsAt: until, paidUntil: until, settings: o.settings ?? {}, rowVersion: 1 } } },
    moduleData: { gutters: { measurements: ms, elements: ms.flatMap((m) => toElements(o.drawing ?? A, m.id).map((x) => ({ ...x, id: `${m.id}-${x.id}` }))) } },
  } as unknown as DB;
}
const save = (db: DB, e: Estimate): EstimateDoc => withModulePages(db, e);
const ids = (d: EstimateDoc) => (d.pages ?? []).map((p) => p.id);
const lineOf = (l: unknown) => (l as { source?: { key: string; measurementId?: string } }).source;
const list = (mid: string): DocAttachPage => ({ id: `gutters:materials:${mid}`, title: "Materials", w: 1, h: 1, items: [], rows: [["Gutter", "", "1"]] });
/** the estimate as it was saved with its page */
const paged = (o: Parameters<typeof base>[2] = {}, ms?: MeasurementRow[]) => { const e0 = est(docOf(A, M1)), doc = save(base(e0, ms, o), e0); return est(doc); };
const change = (d: EstimateDoc, f: (l: EstimateDoc["options"][number]["lines"][number]) => typeof l | null): EstimateDoc => ({ ...d, options: d.options.map((o) => ({ ...o, lines: o.lines.flatMap((l) => f(l) ?? []) })) });

describe("чужой дом", () => {
  it("черновик отдан другому клиенту или на другой адрес: ни страницы, ни фото, ни адреса первого; мастеру — предупреждение с действием", () => {
    const had = paged();
    expect(ids(had.doc!)).toEqual([`gutters:${M1}`]);
    expect(had.doc!.pages![0]!.photo!.where).toContain(HOME.address);
    const second = seed.properties.find((p) => p.customerId === HOME.customerId && p.id !== HOME.id) ?? { ...HOME, id: "his-second-house" };
    for (const to of [{ customerId: OTHER.customerId, propertyId: OTHER.id }, { customerId: HOME.customerId, propertyId: second.id }, { customerId: OTHER.customerId, propertyId: HOME.id }]) {
      const file = { id: had.doc!.pages![0]!.photo!.file, kind: "drawing", measurementId: M1, at: "" }, e = est(had.doc!, to), db = { ...base(e, undefined, { files: [file] }), properties: [...seed.properties, second] } as DB;
      const doc = save(db, e);
      expect(JSON.stringify(doc)).not.toContain(HOME.address);
      expect([ids(doc), drawingPageChoice(db, e), pageCopiesOf(db, e)]).toEqual([[], null, []]);
      // the page of before is not saved over yet: its photo is not shown all the same, on the screen and on paper
      expect(photoFileOf(db, e, had.doc!.pages![0]!)).toBeUndefined();
      expect(photoFileOf(db, HIS, had.doc!.pages![0]!)?.id).toBe(file.id);
      const n = estimateNotes(db, e).filter((x) => x.id === "page-house");
      expect(n.map((x) => [x.soft, x.inCheck, x.action?.href])).toEqual([[undefined, true, `/estimate/new?id=${EID}`]]);
      expect(tFor("ru")(n[0]!.hintKey, n[0]!.params)).toContain(HOME.address);
      expect(estimateNotes(db, { ...e, doc: { ...e.doc!, drawingPage: "none" } }).filter((x) => x.id === "page-house")).toEqual([]);
    }
    // a copy for another client is a new estimate with the page of the first in it
    const copy = est(had.doc!, { id: "copy", customerId: OTHER.customerId, propertyId: OTHER.id });
    expect(ids(save(base(had), copy))).toEqual([]);
    expect(estimateNotes(base(had), had).some((x) => x.id === "page-house")).toBe(false);
  });

  it("замер без адреса — по лиду, как у сервера: адрес лида, а нет его — клиент лида; лида не видно — не его", () => {
    const lead = (o: object) => ({ id: "l1", name: "Lead", status: "new", ...o }) as unknown as Lead, e = est(docOf(A, M1)), m = [meas(M1, { propertyId: null, leadId: "l1" } as never)];
    const shown = (leads: Lead[], x: Partial<Estimate> = {}) => ids(save(base(est(e.doc!, x), m, { leads }), est(e.doc!, x))).length;
    expect([
      shown([lead({ customerId: HOME.customerId, propertyId: HOME.id })]),
      shown([lead({ customerId: HOME.customerId })]),
      shown([lead({ customerId: OTHER.customerId, propertyId: OTHER.id })]),
      shown([lead({ customerId: OTHER.customerId })]),
      shown([lead({})]),
      shown([]),
      // the client's other address
      shown([lead({ customerId: HOME.customerId, propertyId: "his-second-house" })]),
    ]).toEqual([1, 1, 0, 0, 0, 0, 0]);
  });
});

describe("страница без своих строк", () => {
  const none: MeasurementRow[] = [];
  it("а) строки gutters удалены; б) замер удалён — страницы нет, Materials не тронут", () => {
    const e = paged(), db = base(e), all = { ...e.doc!, pages: [...e.doc!.pages!, list(M1)] };
    expect(ids(save(db, est(change(all, (l) => (lineOf(l) ? null : l)))))).toEqual([list(M1).id]);
    const gone = base(e, none);
    expect(ids(save(gone, est(detachDoc(all, M1))))).toEqual([list(M1).id]);
  });
  it("в) два замера, строки одного удалены — остаётся страница другого", () => {
    const two = docOf(A, M1), more = docOf(A, M2), doc0 = { ...two, options: two.options.map((o, i) => ({ ...o, lines: [...o.lines, ...more.options[i]!.lines] })) } as EstimateDoc;
    const e0 = est(doc0), ms = [meas(M1), meas(M2)], doc = save(base(e0, ms), e0);
    expect(ids(doc)).toEqual([`gutters:${M1}`, `gutters:${M2}`]);
    expect(ids(save(base(est(doc), ms), est(change(doc, (l) => (lineOf(l)?.measurementId === M1 ? null : l)))))).toEqual([`gutters:${M2}`]);
  });
  it("г) замера нет на телефоне или модуль выключен: строки те же — страница как была; изменились строки, клиент или в смете новый gutter — её нет; цена и чужая работа её не трогают", () => {
    const e = paged(), doc = e.doc!, qty = change(doc, (l) => (/part=gutter\b/.test(lineOf(l)!.key) ? { ...l, quantity: "500" } : l));
    for (const db of [base(e, none), base(e, undefined, { on: false })]) {
      expect(save(db, e)).toBe(doc);
      expect(freshPages(db, e)).toBeNull();
      const add = (name: string) => ({ ...doc, options: doc.options.map((o) => ({ ...o, lines: [...o.lines, { ...o.lines[0]!, id: "own", name, unit: "ea", source: undefined } as never] })) });
      expect([ids(save(db, est(change(doc, (l) => ({ ...l, unitPriceCents: 777 }))))), ids(save(db, est(add("Painting"))))]).toEqual([ids(doc), ids(doc)]);
      expect([qty, change(doc, (l) => (/work=install/.test(lineOf(l)!.key) ? null : l)), add("Copper gutter")].map((d) => ids(save(db, est(d))))).toEqual([[], [], []]);
      expect(ids(save(db, est(doc, { customerId: OTHER.customerId, propertyId: OTHER.id })))).toEqual([]);
      // «Без чертежа» takes such a page off too
      expect(ids(save(db, est({ ...doc, drawingPage: "none", pages: [...doc.pages!, list(M1)] })))).toEqual([list(M1).id]);
    }
  });
});

describe("место для Materials", () => {
  const variants = (n: number) => { const o = docOf(A, M1).options[0]!, less = o.lines.filter((l) => !/work=corner_cut/.test(lineOf(l)!.key)); return { ...docOf(A, M1), options: Array.from({ length: n }, (_, i) => ({ ...o, id: `o${i}`, name: `V${i}`, lines: (i % 2 ? less : o.lines).map((l) => ({ ...l, id: `${l.id}-${i}` })) })) } as EstimateDoc; };
  it("материалы включены — страницы вариантов не занимают последнее место; выключены — занимают; список уже есть — четыре вместе с ним", () => {
    const e = est(variants(4)), of = (x: Estimate, settings: object) => ids(save(base(x, undefined, { settings }), x)).length;
    expect([of(e, { use: { appendixEstimate: true } }), of(e, {}), of(est({ ...e.doc!, pages: [list(M1)] }), { use: { appendixEstimate: true } })]).toEqual([3, 4, 4]);
  });
});

describe("источник фото и сравнение версий", () => {
  it("источник записан при первой сборке: другой выбор компании потом его не меняет; сам он — не выбор", () => {
    const e = paged(), db = base(e);
    expect([e.doc!.drawingSource, e.doc!.drawingPage]).toEqual(["google", undefined]);
    const own = { ...est({ ...e.doc!, drawingPage: "photo", drawingSource: "own", savedAt: "2027-01-01" } as EstimateDoc), id: "x" }, later = { ...db, estimates: [...db.estimates, own] } as DB;
    expect(freshPages(later, e)).toBeNull();
    // a new one takes the company's last choice — by hand, not what the app wrote in a later one
    const auto = { ...est({ ...e.doc!, savedAt: "2027-02-01" } as EstimateDoc), id: "y" }, fresh = est(docOf(A, M1), { id: "z" });
    expect(save({ ...later, estimates: [...later.estimates, auto, fresh] } as DB, fresh).drawingSource).toBe("own");
    // on white there is no photo to name
    expect(save(db, est({ ...docOf(A, M1), drawingPage: "scheme" })).drawingSource).toBeUndefined();
  });
  it("разница только в своих страницах — не конфликт; в выборе или в чужой странице — конфликт", () => {
    const d = paged().doc!, { pages: _p, drawingSource: _s, ...bare } = d, side = (doc: EstimateDoc) => ({ title: "x", doc }), diff = (a: EstimateDoc, b: EstimateDoc) => diffEstimates(side(a), side(b)).other;
    const moved = { ...d, pages: d.pages!.map((p) => ({ ...p, h: p.h + 1, photo: { ...p.photo!, file: NO_PHOTO } })) }, old = { ...bare, pages: [{ id: `gutters:${M1}`, title: "Old", w: 10, h: 10, items: [] }] };
    for (const x of [moved, bare, old]) expect([diff(d, x), diff(x, d), sameEstimate(diffEstimates(side(d), side(x)))]).toEqual([[], [], true]);
    expect(diff(d, { ...moved, drawingPage: "scheme" })).toEqual(["pages"]);
    expect(diff({ ...d, drawingPage: "photo", drawingSource: "own" }, { ...d, drawingPage: "photo", drawingSource: "google" })).toEqual(["pages"]);
    expect(diff(d, { ...d, pages: [...d.pages!, list(M1)] })).toEqual(["pages"]);
  });
});

describe("отправка после ожидания", () => {
  it("пока было открыто окно SMS, смету изменили — уходит она, со своей страницей; чужая правка не затёрта", () => {
    const e = paged();
    const run = (now: Estimate, still = true) => {
      const did: unknown[] = [], db = base(now);
      const r = sendAsNow({ dbNow: () => db, estimateStillOf: () => still, saveEstimate: (x) => did.push(["save", x.title, x.doc.options[0]!.lines.length, ids(x.doc)]), sendEstimate: (id, tk) => (did.push(["send", id, tk]), "sent") }, EID, { token: "t", seen: HIS.customerId });
      return [r, did];
    };
    // nothing to put right: only the send
    expect(run(e)).toEqual(["sent", [["send", EID, "t"]]]);
    // a line and a new title from another phone, whose page is not made yet
    const { pages: _p, ...edited } = e.doc!, n = edited.options[0]!.lines.length;
    const theirs = est({ ...edited, options: edited.options.map((o) => ({ ...o, lines: [...o.lines, { ...o.lines[0]!, id: "new", name: "Painting", unit: "ea", source: undefined } as never] })) } as EstimateDoc, { title: "Their title" });
    expect(run(theirs)).toEqual(["sent", [["save", "Their title", n + 1, [`gutters:${M1}`]], ["send", EID, "t"]]]);
    expect(run(theirs, false)).toEqual([null, []]);
  });
});

describe("скорость", () => {
  /** a complex of `n` gutters: small houses in rows */
  const many = (n: number): Drawing => { const r: Parameters<typeof house>[0][number][] = []; for (let i = 0; i < n / 4; i++) { const x = (i % 11) * 30, y = Math.floor(i / 11) * 34; r.push([1 + (i % 3), true, [[x, y], [x + 22, y], [x + 22, y + 26], [x, y + 26]]]); } return house(r, Array.from({ length: Math.floor(n / 5) }, (_, i) => [(i % 11) * 30, Math.floor(i / 11) * 34, 1 + (i % 3)] as const)); };
  const timed = <T>(f: () => T): [T, number] => { const t = performance.now(), v = f(); return [v, performance.now() - t]; };
  // 0.4 s and 0.9 s on the server this was written on (6.3 s and 9 s before); the bounds are wide: a search grown out of hand fails here, not a busy machine
  it.each([[92, 2500], [156, 5000]])("%s линий: страница собирается, не держа сохранение; цена, имя и чужая строка раскладку не повторяют", (n, most) => {
    const d = many(n), e = est({ ...docOf(d, M1), drawingPage: "scheme" }), db = base(e, undefined, { drawing: d }), [doc, first] = timed(() => save(db, e));
    expect(d.runs).toHaveLength(n);
    expect(ids(doc)).toEqual([`gutters:${M1}`]);
    expect(first).toBeLessThan(most);
    const [again, next] = timed(() => save(db, est(change(doc, (l) => ({ ...l, unitPriceCents: 5, name: `${l.name} new`, source: { ...lineOf(l), name: `${l.name} new` } }) as never))));
    expect(again.pages![0]!.photo!.phone).toEqual(doc.pages![0]!.photo!.phone);
    expect(next).toBeLessThan(first / 2);
  });
});

describe("копии фото", () => {
  it("смета, чья копия здесь не получилась, больше не разбирается: модуль о ней не спрашивают", () => {
    const e = paged(), db = { ...base(e), me: "u1" } as DB, file = e.doc!.pages![0]!.photo!.file, asked = vi.fn(() => []);
    registerModule({ ...gutters, pageCopies: asked } as unknown as ModuleDef);
    try {
      missingCopies(db, "director");
      expect(asked).toHaveBeenCalledTimes(1);
      missingCopies(db, "director", new Set([file]));
      missingCopies({ ...db, files: [{ id: file, kind: "drawing", at: "", measurementId: M1 }] } as unknown as DB, "director");
      expect(asked).toHaveBeenCalledTimes(1);
    } finally {
      registerModule(gutters);
    }
  });
});
