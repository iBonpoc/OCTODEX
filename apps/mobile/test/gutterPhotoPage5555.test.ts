/** #5555, PR 2: the client's page with the drawing over the photo — the module's words and shapes, and how the core draws them */
import { readFileSync } from "node:fs";
import { print as P } from "@octo/design-tokens";
import { describe, expect, it } from "vitest";
import type { EstimateDoc } from "../src/data/types";
import { drawPhoto, drawSign, PHOTO_INKS, photoColor, photoPageHtml, photoRoom, photoSrc, sheetFor, type PhotoPage, type PhotoShape } from "../src/features/photoPage";
import { clientPhoto, docPhoto, photoProblem } from "../src/features/photoPageRule";
import { tFor } from "../src/i18n/translate";
import { PHOTO_SHEETS, photoLayout, type PhotoFrame } from "../src/modules/gutters/view/photoLayout";
import { ownFrame } from "../src/modules/gutters/view/photoCrop";
import { factLines, layoutDiffs } from "../src/modules/gutters/view/layoutFacts";
import { photoPages } from "../src/modules/gutters/view/photoPage";
import type { Drawing } from "../src/modules/gutters/geometry";
import { A, B, docOf, house } from "./gutterPhotoHouses";

const t = tFor("en") as Parameters<typeof photoPages>[0];
const frame = (x: number, y: number, w: number, h: number): PhotoFrame => ({ x: x * 12, y: -y * 12, w: w * 12, h: h * 12 });
/** the lines as the app names them: «Gutter · 5″ · …» */
const named = (d: EstimateDoc): EstimateDoc => ({ ...d, options: d.options.map((o) => ({ ...o, lines: o.lines.map((l) => { const n = l.name.startsWith("gutter.") ? "Gutter\u00a0· 5″ · K-Style · Aluminum · White" : l.name.startsWith("ds.") ? "Downspout\u00a0· 2×3 · Square · White" : l.name.startsWith("guard.") ? "Gutter Guard\u00a0· 5″ · mesh" : l.name; return { ...l, name: n, source: { ...(l as unknown as { source: object }).source, name: n } }; }) })) }) as unknown as EstimateDoc;
const pagesOf = (d: Drawing, f: PhotoFrame, doc = named(docOf(d)), o = {}) => photoPages(t, doc, "m1", d, f, o);
const pageOf = (...a: Parameters<typeof pagesOf>): PhotoPage => pagesOf(...a)[0]!;
const keyOf = (l: unknown) => (l as { source: { key: string } }).source.key;
const edit = (d: EstimateDoc, has: string, x: object, and = ""): EstimateDoc => ({ ...d, options: d.options.map((o) => ({ ...o, lines: o.lines.map((l) => (keyOf(l).includes(has) && keyOf(l).includes(and) ? { ...l, ...x } : l)) })) }) as EstimateDoc;
const fA = frame(2, 2, 92, 76);
/** the phone's sheet of a drawing at a width of its own */
const sheetAt = (d: Drawing, f: PhotoFrame, w: number) => { const was = PHOTO_SHEETS.phone.w; try { (PHOTO_SHEETS.phone as { w: number }).w = w; return pageOf(d, f).phone; } finally { (PHOTO_SHEETS.phone as { w: number }).w = was; } };
const line = (ink: "story1" | "story2", x: number): PhotoShape => ({ t: "line", x1: x, y1: 0, x2: x + 9, y2: 0, sw: 5, edge: 0.75, ink, look: "plain" });

describe("unit:gutterPhotoPage5555", () => {
  it("#5571: скрытая с ценой — на странице «Other materials / labor», без названия и числа; рисунок тот же, нового предупреждения нет", () => {
    const d = named(docOf(A)), open = pageOf(A, fA, d), secret = edit(edit(d, "part=gutter", { bundled: true, group: "material", unitPriceCents: 900 }), "work=corner_cut", { bundled: true, group: "labor", unitPriceCents: 500 });
    const pg = pageOf(A, fA, secret);
    expect(JSON.stringify(open)).toMatch(/K-Style/);
    expect(JSON.stringify(pg.parts)).not.toMatch(/K-Style|238/);
    expect(pg.parts.flatMap((x) => x.rows).filter((r) => r.title.startsWith("Other"))).toEqual([{ title: "Other labor", b: true }, { title: "Other materials", b: true }]);
    expect(pg.parts.flatMap((x) => x.rows.map((r) => r.title))).not.toContain("Corners");
    expect([pg.phone.items, pg.only]).toEqual([open.phone.items, open.only]);
    expect(layoutDiffs(secret, "m1", A)[0]!.diffs).toEqual(layoutDiffs(d, "m1", A)[0]!.diffs);
    // the page is made anew when a line is hidden
    expect(factLines(secret, "m1")).not.toEqual(factLines(edit(edit(secret, "part=gutter", { bundled: undefined }), "work=corner_cut", { bundled: undefined }), "m1"));
  });
  it("дом A: слова и числа одобренного макета", () => {
    const pg = pageOf(A, fA, undefined, { where: "14 Oak St", rough: true });
    const [left, right, also] = pg.parts;
    expect(left!.rows.map((r) => [r.title, r.value, r.sign])).toEqual([["Gutter", "238 ft", undefined], ["1st story", "86 ft", { t: "line", ink: "story1", look: "plain" }], ["2nd story", "152 ft", { t: "line", ink: "story2", look: "core" }]]);
    expect(left!.rows[0]!.note).toBe("5″ · K-Style · Aluminum · White");
    expect(right!.rows[0]).toMatchObject({ title: "Downspouts", note: "2×3 · Square · White", value: "6", more: "90 ft" });
    expect(right!.rows[0]!.sub).toBe("1st story: D1–D3 · 2nd story: D4–D6");
    expect(right!.rows[1]).toMatchObject({ title: "Corners", value: "8" });
    expect(right!.rows[1]!.sub).toBe("7 outside · 1 inside");
    expect(also).toMatchObject({ title: "Also included", wide: true, rows: [{ title: "Splash Guard", value: "1" }] });
    expect([pg.only, ...pg.notes]).toEqual(["Only the marked edges are included in this estimate.", "Lengths measured from a photo, approximate."]);
  });

  it("наружу не уходит ничего внутреннего: ни id линий и downspout, ни цветов, ни адресов", () => {
    const s = JSON.stringify(pageOf(B, frame(1, 0, 96, 81)));
    for (const id of [...B.runs, ...B.downspouts].map((x) => x.id)) expect(s).not.toContain(`"${id}"`);
    expect(s).not.toMatch(/"(id|of|key|optionId|lineId|diffs|others)":|#[0-9a-f]{6}|https?:|<svg/i);
  });

  it("длине нет места: номер на чертеже залит, а не белый; его строка — таблицей; чему нет и номера — отдельно", () => {
    // the same shapes as in gutterPhotoLayout5555: teeth (a number still fits), a page with no room at all
    const comb: [number, number][] = [[0, 0]];
    for (let i = 0; i < 12; i++) comb.push([i * 9 + 5, 0], [i * 9 + 5, i % 2 ? 4 : -4], [i * 9 + 9, i % 2 ? 4 : -4], [i * 9 + 9, 0]);
    const teeth = house([[2, false, comb], [1, false, [[108, 2], [108, 40]]], [1, false, [[108, 40], [0, 40]]]], [[2, 0, 2], [50, 0, 2], [108, 20, 1], [54, 40, 1]]);
    const crowd = house(Array.from({ length: 9 }, (_, i) => [1, false, [[0, i], [30, i]]] as const));
    const made = ([[teeth, frame(-16, 50, 142, 90), PHOTO_SHEETS.phone, "Lengths by number"], [crowd, { x: 0, y: 6, w: 360, h: 110 }, { ...PHOTO_SHEETS.phone, w: 200 }, "No room on the drawing"]] as const).map(([d, f, sh, title]) => {
      const l = photoLayout(d, f, sh), pg = { ...pageOf(d, f), ...(sh.w === PHOTO_SHEETS.phone.w ? {} : { phone: sheetAt(d, f, sh.w) }) }, p = pg.phone.parts!;
      expect(l.unplaced.length, title).toBeGreaterThan(0);
      expect(p.find((x) => x.title === title)?.rows.length, title).toBe(l.unplaced.filter((u) => u.marked === (title === "Lengths by number")).length);
      expect(p.flatMap((x) => x.rows), title).toHaveLength(l.unplaced.length);
      return pg;
    });
    const pg = made[0]!;
    const words = pg.phone.items.flatMap((i) => (i.t === "word" ? [i] : []));
    expect(words.filter((w) => w.full).every((w) => /^D?\d+$/.test(w.s)) && words.filter((w) => !w.full).every((w) => w.s.endsWith("′"))).toBe(true);
  });

  it("«на выбор» — своей таблицей с номерами D и этажом; в «Also included» — только входящее; нулей нет", () => {
    const d = named(docOf(A)), last = (pg: PhotoPage) => pg.parts[pg.parts.length - 1]!, title = "Optional — added only if you choose it";
    const c = pageOf(A, fA, edit(d, "work=corner_cut", { optional: true }));
    expect(c.parts[1]!.rows.map((r) => r.title)).toEqual(["Downspouts"]);
    expect(last(c)).toMatchObject({ title, wide: true, rows: [{ title: "Corners", value: "8", sign: { t: "dot", ink: "corner", opt: true } }] });
    const two = pageOf(A, fA, edit(edit(d, "work=downspout", { optional: true }, "story=2"), "part=splash_guard", { optional: true }));
    expect(two.parts.some((p) => p.title === "Also included")).toBe(false);
    expect(last(two).rows.map((r) => [r.title, r.value, r.sub])).toEqual([["Downspouts", "3", "2nd story: D4–D6"], ["Splash Guard", "1", undefined]]);
    for (const pg of [c, two, pageOf(A, fA, edit(edit(d, "part=gutter", { optional: true }), "work=install", { optional: true }))]) for (const r of pg.parts.flatMap((p) => p.rows)) for (const x of [r.value, r.more, r.sub]) expect(x ?? "").not.toMatch(/^0\b|\bmore\b/);
    const r = pageOf(A, fA, edit(d, "part=gutter", { name: "Copper · by hand" })).parts[0]!.rows[0]!;
    expect([r.title, r.note]).toEqual(["Gutter", "Copper · by hand"]);
  });

  it("чертёж = состав сметы: этажа нет — его линий и D нет, номера прежние; «на выбор» — пустым знаком", () => {
    const upper = named(docOf({ runs: A.runs.filter((r) => r.attrs.story === 2), downspouts: A.downspouts.slice(3) })), pg = pageOf(A, fA, upper);
    for (const s of [pg.phone, pg.paper]) {
      expect(new Set(s.items.flatMap((i) => (i.t === "line" ? [i.ink] : [])))).toEqual(new Set(["story2"]));
      expect(s.items.flatMap((i) => (i.t === "word" && i.s.startsWith("D") ? [i.s] : [])).sort()).toEqual(["D4", "D5", "D6"]);
    }
    const all = named(docOf(A)), opt = pageOf(A, fA, { ...all, options: all.options.map((o) => ({ ...o, lines: o.lines.map((l) => ({ ...l, optional: true })) })) } as EstimateDoc);
    expect(opt.phone.items.filter((i) => i.t !== "lead" && i.t !== "word" && !i.opt)).toEqual([]);
    expect(opt.only).toBeUndefined();
    const fills = drawPhoto([{ t: "dot", x: 9, y: 9, r: 4, ink: "corner", opt: true }]).flatMap((f) => (f.k === "circle" ? [f.fill] : []));
    expect(fills).toEqual([P.photo.corner, P.paper]);
  });

  it("соответствие не доказано — фразы «Only the marked edges…» нет, в данных признак", () => {
    const d = named(docOf(A)), ok = pageOf(A, fA, d), no = pageOf(A, fA, edit(d, "part=gutter", { quantity: "250" }));
    expect([ok.unproven, ok.only]).toEqual([undefined, "Only the marked edges are included in this estimate."]);
    expect([no.unproven, no.only]).toEqual([true, undefined]);
  });

  it("часть строк вида скрыта — вид назван, числа нет", () => {
    const d = named(docOf(A)), h: EstimateDoc = { ...d, options: d.options.map((o) => ({ ...o, lines: o.lines.map((l) => (/^(?=.*work=downspout)(?=.*story=2)/.test((l as unknown as { source: { key: string } }).source.key) ? { ...l, clientVisible: false, unitPriceCents: 0 } : l)) })) } as EstimateDoc;
    const r = pageOf(A, fA, h).parts[1]!.rows[0]!;
    expect([r.title, r.value, r.more, r.sub]).toEqual(["Downspouts", "90 ft", undefined, undefined]);
    expect(JSON.stringify(pageOf(A, fA, h))).not.toMatch(/undefined|NaN/);
    expect(pageOf(A, fA, h).unproven).toBe(true);
    // fewer corners than are marked: no number, no marks, no sign
    const c = pageOf(A, fA, edit(d, "work=corner_cut", { quantity: "6" }));
    expect(c.parts[1]!.rows[1]).toEqual({ title: "Corners", b: true });
    expect(c.phone.items.some((i) => i.t === "dot")).toBe(false);
    expect(pagesOf(A, fA, edit(d, "part=gutter", { quantity: "100" }))).toEqual([]);
  });

  it("варианты сметы разные — у каждого своя страница под его именем; одинаковые — одна, без имени", () => {
    const d = named(docOf(A)), o = d.options[0]!, two = (lines: typeof o.lines) => ({ ...d, options: [{ ...o, name: "Good" }, { ...o, id: "o2", name: "Better", lines }] }) as EstimateDoc;
    expect(pagesOf(A, fA, two(o.lines)).map((p) => p.option)).toEqual([undefined]);
    const p = pagesOf(A, fA, two(o.lines.filter((l) => !keyOf(l).includes("work=corner_cut"))));
    expect(p.map((x) => x.option)).toEqual([{ id: "o1", name: "Good" }, { id: "o2", name: "Better" }]);
    expect(p.map((x) => x.phone.items.filter((i) => i.t === "dot").length)).toEqual([8, 0]);
    expect(photoPageHtml(p[1]!)).toContain("Better");
  });

  it("бумага: портретное фото 60×130 ft — один лист A4 и Letter; слова не мельче 10 pt", () => {
    const tall = house([[2, true, [[10, 10], [50, 10], [50, 120], [10, 120]]]], [[10, 20, 2], [50, 110, 2]]);
    for (const pg of [pageOf(tall, frame(0, 0, 60, 130)), pageOf(A, fA), pageOf(B, frame(1, 0, 96, 81))]) {
      expect(pg.paper.h).toBeLessThanOrEqual(photoRoom({ parts: [...pg.parts, ...(pg.paper.parts ?? [])], only: pg.only, notes: pg.notes }) + 1);
      for (const i of pg.paper.items) if (i.t === "word") expect(i.fs).toBeGreaterThanOrEqual(10);
    }
    // a very tall photo of a house with many gutters: the picture keeps a width its words have room on, the lengths that have none stand in one line
    const h = 96 / 0.47, slim = pageOf(B, frame(1, -(h - 81) / 2, 96, h));
    expect(slim.paper.w).toBeGreaterThanOrEqual(150);
    expect(slim.paper.h).toBeLessThanOrEqual(photoRoom({ ...slim, parts: [...slim.parts, ...(slim.paper.parts ?? [])] }));
    const w = pageOf(tall, frame(0, 0, 60, 130)).paper.w;
    expect(w).toBeLessThan(P.photo.paper.w);
    // it is not stretched back to the whole width: the words would grow, the picture go over to the next sheet
    expect(photoPageHtml(pageOf(tall, frame(0, 0, 60, 130)))).toContain(`width:${Math.round((w / P.photo.paper.w) * 1e4) / 100}%`);
  });

  it("#5555 PR 5: таблица «на выбор» — по две строки рядом, картинка крупнее: лист не пустует внизу", () => {
    const d = named(docOf(A)), pg = pageOf(A, ownFrame(A)!, edit(edit(edit(d, "work=corner_cut", { optional: true }), "work=downspout", { optional: true }, "story=2"), "part=splash_guard", { optional: true }));
    const more = pg.parts.find((p) => p.wide)!, room = (p: PhotoPage["parts"]) => photoRoom({ ...pg, parts: p });
    expect(more.rows).toHaveLength(3);
    expect(photoPageHtml(pg)).toContain('<div class="two"><div class="row');
    // three rows take two lines, not three
    expect(room(pg.parts) - room([...pg.parts.filter((p) => !p.wide), ...more.rows.map((r, i) => ({ ...(i ? {} : { title: more.title! }), wide: true as const, rows: [r] }))])).toBeGreaterThan(20);
    // it fills the sheet: to the side edges or to the bottom
    expect(Math.max(pg.paper.w / P.photo.paper.w, pg.paper.h / room(pg.parts))).toBeGreaterThan(0.96);
    expect(pg.paper.h).toBeLessThanOrEqual(room(pg.parts));
  });

  it("слова: без «Gutter (Gutter)»; пятый этаж — «4th story and up»; точка не висит в конце строки", () => {
    const d = docOf(A), g = pageOf(A, fA, edit(d, "part=gutter", { name: "Gutter", source: { ...(d.options[0]!.lines.find((l) => keyOf(l).includes("part=gutter")) as unknown as { source: object }).source, name: "Gutter" } })).parts[0]!.rows[0]!;
    expect([g.title, g.note]).toEqual(["Gutter", undefined]);
    const high = (n: number) => { const h = house([[n, false, [[4, 4], [40, 4]]]]); return JSON.stringify(pageOf(h, frame(0, 0, 60, 40))); };
    expect(high(5)).toContain("4th story and up");
    expect(high(4)).not.toContain("and up");
    const html = photoPageHtml(pageOf(A, fA));
    expect(html).toContain("<span>1st story: D1–D3</span><span>2nd story: D4–D6</span>");
  });

  it("страница модуля проходит правило документа: варианты, «на выбор», не доказано — отправителю, не клиенту", () => {
    const d = named(docOf(A)), o = d.options[0]!, doc = { ...d, options: [edit(d, "work=corner_cut", { optional: true }).options[0]!, { ...edit(d, "part=gutter", { quantity: "250" }).options[0]!, id: "o2", name: "Better" }, { ...o, id: "o3", name: "Best" }] } as EstimateDoc;
    const ps = pagesOf(A, fA, doc).map((p) => docPhoto(p, "0b9a2c1e-5555-4000-8000-00000000abcd"));
    expect(ps.map(photoProblem)).toEqual([false, false, false]);
    expect(ps.map((p) => [p.option?.id, !!p.only, !!p.unproven])).toEqual([["o1", true, false], ["o2", false, true], ["o3", true, false]]);
    expect(ps[0]!.phone.items.some((i) => i.t === "dot" && i.opt)).toBe(true);
    expect(clientPhoto(ps[1])).not.toHaveProperty("unproven");
  });

  it("одного цвета линии — вместе: край одной не режет цвет соседней; край не толще, чем сказано", () => {
    const f = drawPhoto([line("story1", 0), line("story1", 9), line("story2", 0)]);
    expect(f.map((x) => (x.k === "line" ? [x.color, x.w] : []))).toEqual([[P.photo.edge, 5], [P.photo.edge, 5], [P.photo.story[0], 3.5], [P.photo.story[0], 3.5], [P.photo.edge, 5], [P.photo.story[1], 3.5]]);
  });

  it("цвета — только из токенов, у каждого имени свой; четыре этажа различимы без цвета", () => {
    expect(new Set(PHOTO_INKS.map(photoColor)).size).toBe(6);
    const looks = (["plain", "core", "dots", "dashes"] as const).map((look) => JSON.stringify(drawSign({ t: "line", ink: "story1", look })));
    expect(new Set(looks).size).toBe(4);
  });

  it("бумага: слова экранированы, фото — только картинка или https; нет фото — тот же чертёж на белом", () => {
    const pg = { ...pageOf(A, fA), title: "<b>x", where: "a\"b" }, bare = photoPageHtml(pg);
    expect(bare).toContain("&lt;b&gt;x");
    expect(bare).not.toMatch(/<b>x|<image/);
    expect((bare.match(/<text /g) ?? []).length).toBe(pg.paper.items.filter((i) => i.t === "word").length);
    const jpg = "data:image/jpeg;base64,AAAA";
    expect(photoPageHtml(pg, { src: jpg })).toContain(`<image href="${jpg}"`);
    expect(photoSrc("https://x.test/a.jpg?t=1")).toBe("https://x.test/a.jpg?t=1");
    for (const bad of ["javascript:alert(1)", "data:image/svg+xml;base64,AAAA", "http://x.test/a.jpg", "https://x.test/\"onload=1", "data:image/png;base64,AA\"><script>"]) expect(photoSrc(bad), bad).toBeUndefined();
  });

  it("экран: бумажная раскладка — только там, где её слова выходят не мельче 12 px", () => {
    const pg = pageOf(B, frame(1, 0, 96, 81)), from = (pg.paper.w * P.photo.phone.fs) / P.photo.paper.fs;
    expect([358, pg.paper.w, from - 1].map((w) => sheetFor(pg, w) === pg.phone)).toEqual([true, true, true]);
    expect(sheetFor(pg, Math.ceil(from))).toBe(pg.paper);
    // the paper of a tall photo is a narrow one: a phone does not take it
    const h = 96 / 0.47, slim = pageOf(B, frame(1, -(h - 81) / 2, 96, h));
    for (const w of [358, 800]) expect(sheetFor(slim, w)).toBe(slim.phone);
  });

  it("экран: чертёж своим слоем над фото (на вебе непозиционированный слой ложится под него)", () => {
    const s = readFileSync(new URL("../src/features/PhotoPageView.tsx", import.meta.url), "utf8");
    expect(s).toContain("photoSrc(raw)");
    expect(s).toMatch(/photo-page-photo[\s\S]*photo-page-drawing"\} style=\{\{ position: "absolute"/);
  });
});
