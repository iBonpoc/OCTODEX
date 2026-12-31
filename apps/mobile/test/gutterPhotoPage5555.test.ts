/** #5555, PR 2: the client's page with the drawing over the photo — the module's words and shapes, and how the core draws them */
import { readFileSync } from "node:fs";
import { print as P } from "@octo/design-tokens";
import { describe, expect, it } from "vitest";
import type { EstimateDoc } from "../src/data/types";
import { drawPhoto, drawSign, PHOTO_INKS, photoColor, photoPageHtml, photoSrc, type PhotoShape } from "../src/features/photoPage";
import { tFor } from "../src/i18n/translate";
import { layoutFacts } from "../src/modules/gutters/view/layoutFacts";
import { PHOTO_SHEETS, photoLayout, type PhotoFrame } from "../src/modules/gutters/view/photoLayout";
import { photoPage } from "../src/modules/gutters/view/photoPage";
import type { Drawing } from "../src/modules/gutters/geometry";
import { A, B, docOf, house } from "./gutterPhotoHouses";

const t = tFor("en") as Parameters<typeof photoPage>[0];
const frame = (x: number, y: number, w: number, h: number): PhotoFrame => ({ x: x * 12, y: -y * 12, w: w * 12, h: h * 12 });
/** the lines as the app names them: «Gutter · 5″ · …» */
const named = (d: EstimateDoc): EstimateDoc => ({ ...d, options: d.options.map((o) => ({ ...o, lines: o.lines.map((l) => { const n = l.name.startsWith("gutter.") ? "Gutter\u00a0· 5″ · K-Style · Aluminum · White" : l.name.startsWith("ds.") ? "Downspout\u00a0· 2×3 · Square · White" : l.name.startsWith("guard.") ? "Gutter Guard\u00a0· 5″ · mesh" : l.name; return { ...l, name: n, source: { ...(l as unknown as { source: object }).source, name: n } }; }) })) }) as unknown as EstimateDoc;
const pageOf = (d: Drawing, f: PhotoFrame, doc = named(docOf(d)), o = {}) => photoPage(t, layoutFacts(doc, "m1", d), { phone: photoLayout(d, f, PHOTO_SHEETS.phone), paper: photoLayout(d, f, PHOTO_SHEETS.paper) }, o);
const fA = frame(2, 2, 92, 76), plain = (s?: string) => s?.replace(/\u00a0/g, " ").replace(/\u2060/g, "");
const line = (ink: "story1" | "story2", x: number): PhotoShape => ({ t: "line", x1: x, y1: 0, x2: x + 9, y2: 0, sw: 5, edge: 0.75, ink, look: "plain" });

describe("unit:gutterPhotoPage5555", () => {
  it("дом A: слова и числа одобренного макета", () => {
    const pg = pageOf(A, fA, undefined, { where: "14 Oak St", rough: true });
    const [left, right, also] = pg.parts;
    expect(left!.rows.map((r) => [r.title, r.value, r.sign])).toEqual([["Gutter", "238 ft", undefined], ["1st story", "86 ft", { t: "line", ink: "story1", look: "plain" }], ["2nd story", "152 ft", { t: "line", ink: "story2", look: "core" }]]);
    expect(left!.rows[0]!.note).toBe("5″ · K-Style · Aluminum · White");
    expect(right!.rows[0]).toMatchObject({ title: "Downspouts", note: "2×3 · Square · White", value: "6", more: "90 ft" });
    expect(plain(right!.rows[0]!.sub)).toBe("1st story: D1–D3 · 2nd story: D4–D6");
    expect(right!.rows[1]).toMatchObject({ title: "Corners", value: "8" });
    expect(plain(right!.rows[1]!.sub)).toBe("7 outside · 1 inside");
    expect(also).toMatchObject({ title: "Also included", wide: true, rows: [{ title: "Splash Guard", value: "1" }] });
    expect(pg.notes).toEqual(["Only the marked edges are included in this estimate.", "Lengths measured from a photo, approximate."]);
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
      const l = photoLayout(d, f, sh), pg = photoPage(t, layoutFacts(named(docOf(d)), "m1", d), { phone: l, paper: l }, {}), p = pg.phone.parts!;
      expect(l.unplaced.length, title).toBeGreaterThan(0);
      expect(p.find((x) => x.title === title)?.rows.length, title).toBe(l.unplaced.filter((u) => u.marked === (title === "Lengths by number")).length);
      expect(p.flatMap((x) => x.rows), title).toHaveLength(l.unplaced.length);
      return pg;
    });
    const pg = made[0]!;
    const words = pg.phone.items.flatMap((i) => (i.t === "word" ? [i] : []));
    expect(words.filter((w) => w.full).every((w) => /^D?\d+$/.test(w.s)) && words.filter((w) => !w.full).every((w) => w.s.endsWith("′"))).toBe(true);
  });

  it("«на выбор» сказано отдельно и в число не вошло; заменённая строка — своим именем", () => {
    const d = named(docOf(A)), edit = (has: string, x: object): EstimateDoc => ({ ...d, options: d.options.map((o) => ({ ...o, lines: o.lines.map((l) => ((l as unknown as { source: { key: string } }).source.key.includes(has) ? { ...l, ...x } : l)) })) }) as EstimateDoc;
    const c = pageOf(A, fA, edit("work=corner_cut", { optional: true })).parts[1]!.rows[1]!;
    expect([c.value, c.sub]).toEqual(["0", "8 more — optional"]);
    const g = pageOf(A, fA, edit("part=gutter", { optional: true })).parts[0]!.rows;
    expect(g.slice(0, 2)).toMatchObject([{ title: "Gutter", value: "0 ft" }, { title: "5″ · K-Style · Aluminum · White", value: "238 ft", sub: "Optional" }]);
    const r = pageOf(A, fA, edit("part=gutter", { name: "Copper · by hand" })).parts[0]!.rows[0]!;
    expect([r.title, r.note]).toEqual(["Gutter", "Copper · by hand"]);
  });

  it("часть строк вида скрыта — вид назван, числа нет", () => {
    const d = named(docOf(A)), h: EstimateDoc = { ...d, options: d.options.map((o) => ({ ...o, lines: o.lines.map((l) => (/^(?=.*work=downspout)(?=.*story=2)/.test((l as unknown as { source: { key: string } }).source.key) ? { ...l, clientVisible: false, unitPriceCents: 0 } : l)) })) } as EstimateDoc;
    const r = pageOf(A, fA, h).parts[1]!.rows[0]!;
    expect([r.title, r.value, r.more, r.sub]).toEqual(["Downspouts", "90 ft", undefined, undefined]);
    expect(JSON.stringify(pageOf(A, fA, h))).not.toMatch(/undefined|NaN/);
  });

  it("варианты сметы разные — таблицы каждого под его именем; одинаковые — один раз", () => {
    const d = named(docOf(A)), o = d.options[0]!, two = (lines: typeof o.lines) => ({ ...d, options: [{ ...o, name: "Good" }, { ...o, id: "o2", name: "Better", lines }] }) as EstimateDoc;
    expect(pageOf(A, fA, two(o.lines)).parts).toHaveLength(3);
    const p = pageOf(A, fA, two(o.lines.map((l) => (l.name.startsWith("Gutter\u00a0") ? { ...l, quantity: "250" } : l)))).parts;
    expect(p.filter((x) => x.rows.length === 1 && x.rows[0]!.b && !x.title).map((x) => x.rows[0]!.title)).toEqual(["Good", "Better"]);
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

  it("экран: чертёж своим слоем над фото (на вебе непозиционированный слой ложится под него)", () => {
    const s = readFileSync(new URL("../src/features/PhotoPageView.tsx", import.meta.url), "utf8");
    expect(s).toMatch(/photo-page-photo[\s\S]*photo-page-drawing" style=\{\{ position: "absolute"/);
  });
});
