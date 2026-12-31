/**
 * unit:clientPage5576 — #5555 PR 5: the client's page with the drawing in the estimate's document: put together anew at every save, over the photo or on white, by the choice; what
 * the master is told before the send; the cut copy of the photo; the paper and the screen. The houses are A and B of the approved picture.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/cloud/photoUrl", () => ({}));
vi.mock("@/data/store", () => ({}));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => {} } }));
import type { DB, Estimate, EstimateDoc, Role } from "../src/data/types";
import { makeSeed } from "../src/data/seed";
import { diffEstimates } from "../src/data/estimateConflict";
import { clientPages, pagesHtml, pagesProblem, type DocAttachPage } from "../src/features/docPages";
import { clientDoc } from "../src/features/estimateDoc";
import { drawingPageOf, drawingSourceOf, hasPhoto, NO_PHOTO } from "../src/features/estimate/drawingPage";
import { freshPages, missingCopies, openedEstimate, staleHere } from "../src/features/estimate/freshPages";
import { tFor } from "../src/i18n/translate";
import gutters from "../src/modules/gutters/module";
import { shotSheet } from "../src/modules/gutters/canvas/planCorners";
import { straighten, type Underlay } from "../src/modules/gutters/canvas/underlay";
import { boxCorners } from "../src/modules/gutters/canvas/underlayPlace";
import { toElements, type MeasurementRow } from "../src/modules/gutters/canvas/model";
import { toMeasurement, type Drawing } from "../src/modules/gutters/geometry";
import { computeGutterParts, GUTTER_PARTS_VERSION } from "@octo/estimating-engine";
import { drawingPageChoice, estimateNotes, pageCopiesOf, registerModule, softNotes, withModulePages } from "../src/modules/registry";
import { layoutDiffs, layoutFacts } from "../src/modules/gutters/view/layoutFacts";
import { ownFrame, photoCrop, photoShape } from "../src/modules/gutters/view/photoCrop";
import { linesFromParts } from "../src/modules/gutters/estimate";
import { readRules, toRulesOverride } from "../src/modules/gutters/settings";
import { photosFor, readPicture } from "../src/features/usePagePhotos";
import { A, B, docOf, house } from "./gutterPhotoHouses";

registerModule(gutters);
const PHOTO = "11111111-1111-4111-8111-111111111111", MID = "aaaaaaaa-1111-4111-8111-111111111111", EID = "eeeeeeee-1111-4111-8111-111111111111";
/** a straight screenshot of `w` × `h` ft, its top left corner at `x`, `y` ft */
function shot(w: number, h: number, x = 0, y = 0): Underlay {
  const s = shotSheet(w / h)!, st = straighten(boxCorners(s.corners), s.paper, s.landscape)!, wide = (s.corners[1][0] - s.corners[0][0]) * w * 12;
  return { photoId: PHOTO, corners: s.corners, paper: s.paper, landscape: s.landscape, trace: true, shot: true, scale: { a: [0, 0], b: [st.size[0], 0], lengthIn: wide }, at: [(x + s.corners[0][0] * w) * 12, -(y + s.corners[0][1] * h) * 12] };
}
const seed = makeSeed(), P = seed.properties[0]!;
/** whose estimate it is */
const AT = { customerId: P.customerId, propertyId: P.id };
const name = (l: { name: string; source?: unknown }) => { const k = (l.source as { key: string }).key; return /part=gutter\b/.test(k) ? "Gutter · 5″ · K-Style" : /part=downspout\b/.test(k) ? "Downspout · 2×3" : l.name; };
const named = (d: EstimateDoc): EstimateDoc => ({ ...d, options: d.options.map((o) => ({ ...o, lines: o.lines.map((l) => ({ ...l, name: name(l), source: { ...(l as { source?: object }).source, name: name(l) } })) })) }) as unknown as EstimateDoc;
const keyOf = (l: unknown) => (l as { source: { key: string } }).source.key;
const edit = (d: EstimateDoc, has: RegExp, x: object): EstimateDoc => ({ ...d, options: d.options.map((o) => ({ ...o, lines: o.lines.map((l) => (has.test(keyOf(l)) ? { ...l, ...x } : l)) })) }) as EstimateDoc;
interface Of { underlay?: Underlay | null; settings?: object; status?: Estimate["status"]; files?: DB["files"]; accuracy?: string; estimates?: Estimate[] }
function world(d: Drawing = A, doc0?: EstimateDoc, o: Of = {}) {
  const doc = doc0 ?? named(docOf(d, MID)), e = { id: EID, status: o.status ?? "draft", customerId: P.customerId, propertyId: P.id, title: "Gutters", doc, totalCents: 1 } as unknown as Estimate;
  const m = { id: MID, label: null, status: "ready", propertyId: P.id, leadId: null, accuracy: o.accuracy ?? "approx", underlay: o.underlay === undefined ? shot(200, 160, -50, -45) : o.underlay } as unknown as MeasurementRow;
  const db = {
    ...seed, estimates: [e, ...(o.estimates ?? [])], files: o.files ?? [],
    company: { ...seed.company!, modules: { gutters: { enabled: true, trialEndsAt: "2099-01-01T00:00:00Z", paidUntil: "2099-01-01T00:00:00Z", settings: o.settings ?? {}, rowVersion: 1 } } },
    moduleData: { gutters: { measurements: [m], elements: toElements(d, MID) } },
  } as unknown as DB;
  return { db, e, doc, pages: (x: EstimateDoc = doc) => (withModulePages(db, { ...AT, id: EID, doc: x }).pages ?? []) as DocAttachPage[] };
}
const notes = (w: ReturnType<typeof world>) => { const said = (n: { id: string; labelKey: never; hintKey: never; params?: never; action?: { href: string } }) => ({ id: n.id, says: `${tFor("ru")(n.labelKey, n.params)} | ${tFor("ru")(n.hintKey, n.params)}`, go: n.action?.href }); return { hold: estimateNotes(w.db, w.e).filter((n) => n.id.startsWith("page")).map((n) => said(n as never)), soft: softNotes(w.db, w.e).filter((n) => n.id.startsWith("page")).map((n) => said(n as never)) }; };

describe("страница клиента в документе сметы", () => {
  it("ключа нет: фото годится — на фото; фото нет, нет масштаба, лист выправлен — на белом; «Без чертежа» — страницы нет, чужие целы", () => {
    const w = world(), pg = w.pages();
    expect(pg.map((p) => [p.id, p.title, hasPhoto(p)])).toEqual([[`gutters:${MID}`, tFor("en")("mod.gutters.photoPage.title"), true]]);
    expect(pagesProblem(pg)).toBeNull();
    expect(clientPages(pg)[0]!.photo!.only).toBeTruthy();
    expect(pg[0]!.photo!.notes).toEqual([`${tFor("en")("mod.gutters.pdf.byPhoto")}.`, "Map data: Google"]);
    for (const u of [null, { ...shot(200, 160, -50, -45), scale: null }, { ...shot(200, 160, -50, -45), corners: [[0.1, 0.05], [0.9, 0], [1, 1], [0, 0.95]] } as Underlay, { ...shot(200, 160, -50, -45), trace: undefined } as unknown as Underlay]) {
      const p = world(A, undefined, { underlay: u }).pages();
      expect(p).toHaveLength(1);
      expect([hasPhoto(p[0]!), p[0]!.photo!.file, p[0]!.photo!.notes.includes("Map data: Google")]).toEqual([false, NO_PHOTO, false]);
      expect(pagesProblem(p)).toBeNull();
    }
    const list = { id: `gutters:materials:${MID}`, title: "Materials", w: 1, h: 1, items: [], rows: [["Gutter", "", "1"]] };
    expect(w.pages({ ...w.doc, pages: [...pg, list], drawingPage: "none" })).toEqual([list]);
    expect(w.pages({ ...w.doc, pages: [list], drawingPage: "none" })).toEqual([list]);
    expect(w.pages({ ...w.doc, drawingPage: "scheme" })[0]!.photo!.file).toBe(NO_PHOTO);
    // an estimate with no drawing has nothing to choose
    expect(drawingPageChoice(w.db, { ...AT, doc: { ...w.doc, options: [{ ...w.doc.options[0]!, lines: [] }] } })).toBeNull();
    expect(drawingPageChoice(w.db, w.e)).toMatchObject({ choice: "photo", fits: true, cut: { from: PHOTO, owner: MID } });
  });

  it("старая белая страница заменяется на своём месте; второй раз ничего не меняется; чертежа нет на этом телефоне — страница как была", () => {
    const w = world(), list = { id: `gutters:materials:${MID}`, title: "Materials", w: 1, h: 1, items: [], rows: [["Gutter", "", "1"]] }, old = { id: `gutters:${MID}`, title: "Old", w: 10, h: 10, items: [] };
    const doc = withModulePages(w.db, { ...AT, id: EID, doc: { ...w.doc, pages: [old, list] } });
    expect(doc.pages!.map((p) => p.id)).toEqual([old.id, list.id]);
    expect(doc.pages![0]!.photo).toBeTruthy();
    expect(withModulePages(w.db, { ...AT, id: EID, doc })).toBe(doc);
    const far = { ...w.db, moduleData: { gutters: { measurements: [], elements: [] } } } as unknown as DB, had = { ...w.doc, pages: [old] };
    expect(withModulePages(far, { ...AT, id: EID, doc: had })).toBe(had);
  });

  it("jsonb переставил ключи — черновик не пишется заново", () => {
    const w = world(), doc = withModulePages(w.db, { ...AT, id: EID, doc: w.doc });
    const turned = (v: unknown): unknown => (Array.isArray(v) ? v.map(turned) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, turned(x)])) : v);
    const back = { ...doc, pages: turned(doc.pages) as DocAttachPage[] };
    expect(withModulePages(w.db, { ...AT, id: EID, doc: back })).toBe(back);
  });

  it("варианты: у каждого своя страница; с Materials — не больше четырёх, о лишних сказано", () => {
    const w0 = world(), o = w0.doc.options[0]!, less = o.lines.filter((l) => !/work=corner_cut/.test(keyOf(l)));
    const doc = { ...w0.doc, options: ["Good", "Better", "Best", "Top"].map((n, i) => ({ ...o, id: `o${i}`, name: n, lines: (i % 2 ? less : o.lines).map((l) => ({ ...l, id: `${l.id}-${i}` })) })) } as EstimateDoc;
    const list = { id: `gutters:materials:${MID}`, title: "Materials", w: 1, h: 1, items: [], rows: [["Gutter", "", "1"]] };
    const p = w0.pages({ ...doc, pages: [list] });
    expect(p.map((x) => x.id)).toEqual([list.id, `gutters:${MID}`, `gutters:${MID}:2`, `gutters:${MID}:3`]);
    expect(p.slice(1).map((x) => x.photo!.option!.name)).toEqual(["Good", "Better", "Best"]);
    expect(p.every((x) => x.id.length <= 64)).toBe(true);
    const w = world(A, { ...doc, pages: p }, { files: [{ id: p[1]!.photo!.file, kind: "drawing", at: "", measurementId: MID }] });
    expect(notes(w).soft.map((n) => n.id)).toEqual(["page-full"]);
    // one option again: the pages of the others go
    expect(w.pages({ ...doc, options: [doc.options[0]!], pages: p }).map((x) => x.id)).toEqual([list.id, `gutters:${MID}`]);
  });

  it("клиенту и в сравнение версий: выбор клиенту не уходит, другой выбор — это «страницы»", () => {
    const w = world(), doc = { ...w.doc, drawingPage: "photo" as const, drawingSource: "own" as const };
    expect(JSON.stringify(clientDoc(doc))).not.toMatch(/drawingPage|drawingSource/);
    const side = (d: EstimateDoc) => ({ title: "x", doc: d }) as Parameters<typeof diffEstimates>[0];
    expect([diffEstimates(side(doc), side(doc)).other, diffEstimates(side(doc), side({ ...doc, drawingPage: "none" })).other, diffEstimates(side(doc), side({ ...doc, drawingSource: "google" })).other]).toEqual([[], ["pages"], ["pages"]]);
  });

  it("источник: последний выбранный в компании; не выбирали — карта; своё фото — без подписи", () => {
    const est = (s: "google" | "own", savedAt: string) => ({ doc: { drawingPage: "photo", drawingSource: s, savedAt } }) as unknown as Estimate;
    expect(drawingSourceOf({}, [])).toBe("google");
    expect(drawingSourceOf({}, [est("google", "2026-01-02"), est("own", "2026-01-03"), est("google", "2026-01-01")])).toBe("own");
    expect(drawingSourceOf({ drawingSource: "google" }, [est("own", "2026-01-03")])).toBe("google");
    const w = world(A, undefined, { estimates: [{ ...est("own", "2026-01-03"), id: "x", status: "sent" } as Estimate] });
    expect(w.pages()[0]!.photo!.notes).not.toContain("Map data: Google");
    expect([drawingPageOf({ drawingPage: "photo" }, false), drawingPageOf({ drawingPage: "x" as never }, true), drawingPageOf({}, false)]).toEqual(["scheme", "photo", "scheme"]);
  });
});

describe("числа", () => {
  const gutter = /part=gutter\b/, qty = (n: number) => edit(named(docOf(A, MID)), gutter, { quantity: String(n) });
  const f = (doc: EstimateDoc) => layoutFacts(doc, MID, A).options[0]!, diffs = (doc: EstimateDoc) => layoutDiffs(doc, MID, A)[0]!.diffs;
  it("запас до 5 % — число сметы и фраза; больше — расхождение; меньше чертежа — расхождение", () => {
    for (const n of [240, 249]) expect([f(qty(n)).in.gutter!.ft, f(qty(n)).page!.proven, diffs(qty(n))]).toEqual([n, true, []]);
    expect([f(qty(251)).in.gutter!.ft, f(qty(251)).page!.proven, diffs(qty(251))]).toEqual([undefined, false, [{ what: "gutter", drawing: 238, lines: 251 }]]);
    expect([f(qty(237)).page, diffs(qty(237)).map((d) => d.what)]).toEqual([null, ["noPage", "gutter"]]);
    // a storey of the work, up as well
    const up = edit(named(docOf(A, MID)), /work=install.*story=2|story=2.*work=install/, { quantity: "155" });
    expect(diffs(up)).toEqual([]);
    // pieces have no reserve: 7 downspouts are not 6
    const ds = edit(named(docOf(A, MID)), /work=corner_cut/, { quantity: "9" });
    expect(diffs(ds).map((d) => d.what)).toEqual(["corners"]);
  });
  it("запас не прячет недостающий этаж", () => {
    // all but the porch and the garage: the work of the first storey is out, its feet are within 5 % of the whole
    const d = house([[2, true, [[0, 0], [60, 0], [60, 40], [0, 40]]], [1, false, [[70, 0], [76, 0]]]]), doc = named(docOf(d, MID));
    const less = { ...doc, options: doc.options.map((o) => ({ ...o, lines: o.lines.filter((l) => !/work=install.*story=1|story=1.*work=install/.test(keyOf(l))) })) } as EstimateDoc;
    expect(layoutFacts(less, MID, d).options[0]!.page).toBeNull();
  });
  it("правила компании (покупные углы): строки сосчитаны ими — фраза и числа остаются, предупреждать не о чем", () => {
    const settings = { rules: { corner: "prefab" } }, how = { method: readRules(settings).corner };
    const parts = computeGutterParts(toMeasurement(A, how), toRulesOverride(settings)).parts;
    let n = 0;
    const doc = named({ ...docOf(A, MID), options: [{ id: "o1", name: "Option 1", lines: linesFromParts(parts, [], (p) => p.key, () => `r${++n}`, undefined, MID, undefined, GUTTER_PARTS_VERSION) }] } as unknown as EstimateDoc);
    expect(layoutFacts(doc, MID, A).options[0]!.page?.proven).toBe(false); // by the engine's own rules they are not the drawing's
    const w = world(A, doc, { settings, underlay: null });
    expect(w.pages()[0]!.photo!.unproven).toBeUndefined();
    expect(w.pages()[0]!.photo!.only).toBeTruthy();
    expect(notes(w)).toEqual({ hold: [], soft: [] });
  });
});

describe("предупреждения мастеру", () => {
  const base = named(docOf(A, MID)), id = (doc: EstimateDoc, k: RegExp) => doc.options[0]!.lines.find((l) => k.test(keyOf(l)))!.id;
  it("число не то — названа строка, кнопка ведёт к ней; держит отправку", () => {
    const doc = edit(base, /part=gutter\b/, { quantity: "300" }), n = notes(world(A, doc, { underlay: null }));
    expect(n.hold).toEqual([{ id: "page-diff", says: expect.stringMatching(/не сходятся \| «Gutter · 5″ · K-Style»: в смете 300 ft, на чертеже 238 ft\./), go: `/estimate/new?id=${EID}&line=${encodeURIComponent(id(doc, /part=gutter\b/))}` }]);
    expect(n.soft).toEqual([]);
  });
  it("не понять, какие линии входят, — страницы нет и причина названа", () => {
    const doc = edit(base, /part=gutter\b/, { quantity: "100" }), w = world(A, doc, { underlay: null });
    expect(w.pages()).toEqual([]);
    expect(notes(w).hold[0]).toMatchObject({ id: "page-diff", says: expect.stringContaining("Страницы с чертежом у клиента не будет | По строке «") });
  });
  it("расхождений нет, а доказать нельзя (`unproven`) — сказано всё равно", () => {
    // the pipe is in the estimate, its work is the client's to add
    const doc = edit(base, /work=downspout/, { optional: true }), w = world(A, doc, { underlay: null });
    const f = layoutFacts(doc, MID, A).options[0]!;
    expect(f.page!.proven).toBe(false);
    const n = notes(w);
    expect(n.hold.length + n.soft.length).toBeGreaterThan(0);
  });
  it("строка заменена или скрыта — мягкое слово со строкой; «Без чертежа», отправленная — ничего", () => {
    const doc = edit(base, /part=gutter\b/, { name: "Copper half-round" }), w = world(A, doc, { underlay: null });
    expect(notes(w).soft).toEqual([{ id: "page-other", says: expect.stringContaining("«Copper half-round»"), go: expect.stringContaining("&line=") }]);
    expect(notes(world(A, { ...doc, drawingPage: "none" }, { underlay: null }))).toEqual({ hold: [], soft: [] });
    expect(notes(world(A, doc, { underlay: null, status: "sent" }))).toEqual({ hold: [], soft: [] });
  });
  it("копии фото ещё нет или её не взяли — сказано; есть — молчит", () => {
    const w = world(), pages = w.pages(), file = pages[0]!.photo!.file, doc = { ...w.doc, pages };
    const f = { id: file, kind: "drawing" as const, measurementId: MID, at: "2026-12-31T00:00:00Z" };
    expect(notes(world(A, doc)).soft.map((n) => n.id)).toEqual(["page-photo"]);
    expect(notes(world(A, doc, { files: [{ ...f, upload: { failed: "refused", at: "" } as never }] })).soft.map((n) => n.id)).toEqual(["page-photo"]);
    expect(notes(world(A, doc, { files: [f] })).soft).toEqual([]);
  });
});

describe("копия фото", () => {
  it("имя файла — от фото и вырезки: одно на всех телефонах, другая вырезка — другое; только для страниц, что её называют", () => {
    const w = world(), pages = w.pages(), file = pages[0]!.photo!.file;
    expect(file).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(world().pages()[0]!.photo!.file).toBe(file);
    const [c] = pageCopiesOf(w.db, { ...w.e, doc: { ...w.doc, pages } });
    expect(c!.copy).toMatchObject({ file, from: PHOTO, owner: MID });
    expect(c!.copy.of.w / c!.copy.of.h).toBeCloseTo(200 / 160, 2);
    expect(pageCopiesOf(w.db, { ...w.e, doc: { ...w.doc, pages: w.pages({ ...w.doc, drawingPage: "scheme" }) } })).toEqual([]);
    const bigger = house([[2, true, [[2, 0], [56, 0], [56, 42], [2, 42]]]]);
    expect(world(bigger).pages()[0]!.photo!.file).not.toBe(file);
    // it goes to the cloud as a file of its own kind, never a photo of the strip
    const ops: { kind: string; payload: { f: { kind: string } } }[] = [];
    c!.keep({ db: w.db, moduleOp: (_k: string, x: (typeof ops)[number]) => { ops.push(x); return null; } } as never, "blob:x");
    expect(ops.map((x) => [x.kind, x.payload.f])).toEqual([["photo.add", expect.objectContaining({ id: file, kind: "drawing", measurementId: MID, uri: "blob:x" })]]);
  });
  it("высокий узкий дом: дом занимает картинку, а не полоску в ней", () => {
    const tall = house([[1, true, [[0, 0], [30, 0], [30, 90], [0, 90]]]]), u = shot(300, 300, -100, -100), of = photoShape(u)!, c = photoCrop(tall, u, of)!;
    expect(c.px.w / c.px.h).toBeLessThan(0.7);
    expect((30 * 12) / c.frame.w).toBeGreaterThan(0.36);
    const own = ownFrame(tall)!;
    expect(own.w / own.h).toBeCloseTo(c.frame.w / c.frame.h, 1);
  });
});

describe("копии делаются сами", () => {
  it("нет файла или его не взяли — делается; есть — нет; своим словом только открытые сметы и свои", () => {
    const w = world(), doc = { ...w.doc, pages: w.pages() }, file = doc.pages[0]!.photo!.file, of = (x: Partial<Estimate>, role: Role = "director", files: unknown[] = []) => missingCopies({ ...w.db, me: "u1", files, estimates: [{ ...w.e, doc, ...x }] } as unknown as DB, role).map((c) => c.copy.file);
    expect([of({}), of({ status: "sent" }), of({ status: "approved" }), of({ status: "declined" })]).toEqual([[file], [file], [], []]);
    expect([of({}, "director", [{ id: file, kind: "drawing" }]), of({}, "director", [{ id: file, kind: "drawing", upload: { failed: "x" } }])]).toEqual([[], [file]]);
    expect([of({ createdBy: "u2" }, "tech"), of({ createdBy: "u1" }, "tech"), of({ pricesHidden: true } as Partial<Estimate>)]).toEqual([[], [file], []]);
    // two estimates over one cut — one file
    expect(missingCopies({ ...w.db, files: [], estimates: [{ ...w.e, doc }, { ...w.e, id: "e2", doc }] } as unknown as DB, "director")).toHaveLength(1);
  });
  it("для бумаги: фото, которое не пришло или не JPEG, не печатается и печать не роняет", async () => {
    const pages = world().pages(), file = pages[0]!.photo!.file, get = (b: number[], ok = true) => (async () => ({ ok, status: ok ? 200 : 404, arrayBuffer: async () => new Uint8Array(b).buffer })) as unknown as typeof fetch;
    expect([await readPicture("x", get([255, 216, 1])), await readPicture("x", get([60, 104])), await readPicture("x", get([255, 216], false)), await readPicture("x", (async () => { throw new Error("offline"); }) as never)]).toEqual(["data:image/jpeg;base64,/9gB", undefined, undefined, undefined]);
    expect([...(await photosFor(pages, async () => "data:x"))]).toEqual([[file, "data:x"]]);
    expect((await photosFor(pages, async () => { throw new Error("x"); })).size).toBe(0);
    expect((await photosFor(world().pages({ ...world().doc, drawingPage: "scheme" }), async () => "data:x")).size).toBe(0);
  });
});

describe("бумага", () => {
  it("страница с фото — своей вёрсткой, с фото или на белом; документ и компания — в шапке", () => {
    const pages = world(B).pages(), file = pages[0]!.photo!.file, src = "data:image/jpeg;base64,/9j/4AAQ";
    const with0 = pagesHtml(pages, { photos: new Map([[file, src]]), head: { company: "Acme <Co>", doc: "Estimate EST-1" } });
    expect(with0).toContain(src);
    expect(with0).toContain("Acme &lt;Co&gt;");
    const bare = pagesHtml(pages, { head: { company: "Acme", doc: "Estimate EST-1" } });
    expect(bare).toContain('class="pic bare"');
    expect(bare).not.toContain("<image");
  });
});

describe("когда пересобрать", () => {
  it("открытый черновик со старой страницей — да; отправленный, подписанный, чужой — нет", () => {
    expect([openedEstimate(`/estimate/${EID}`), openedEstimate("/estimates", EID), openedEstimate("/estimate/new"), openedEstimate("/estimates"), openedEstimate(`/estimate/${EID}/x`)]).toEqual([EID, EID, undefined, undefined, undefined]);
    const w = world(), s = staleHere(w.db, `/estimate/${EID}`)!;
    expect(s.doc.pages).toHaveLength(1);
    expect(freshPages(w.db, { ...w.e, doc: s.doc })).toBeNull();
    for (const status of ["sent", "approved", "declined", "awaiting_countersign"] as const) expect(freshPages(w.db, { ...w.e, status })).toBeNull();
  });
});
