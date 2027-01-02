/** Настройки модуля Gutters у компании (docs/specs/33-gutters-settings.md П22, M7b): чтение, умолчания, шторка от выбора компании. */
import { describe, expect, it } from "vitest";
import { computeGutterParts } from "@octo/estimating-engine";
import { changeDs, changeRun, COLORS, hangerKitsFor, MATERIALS, OFFERED_PROFILES, SIZES_BY_PROFILE, smallerSizes, wallKitsFor, wallOf, withCurrent } from "../src/modules/gutters/canvas/attrs";
import { setCornerMethod, setDsAttrs, setRunAttrs } from "../src/modules/gutters/canvas/edit";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS, fromElements, toElements } from "../src/modules/gutters/canvas/model";
import { cornerChoiceOf, findCorners, toMeasurement, type Drawing } from "../src/modules/gutters/geometry";
import {
  choicesFor, colorName, DEFAULT_PALETTE, MAX_PALETTE, PALETTE_ALL, MODULE_CHOICES, MODULE_OFFER, newDsAttrs, newRunAttrs, PALETTES, readPalette, readRules, readUse, RULE_NUMS, setPath, WASTE_ON_FT, settingsFit, toggleOffer, toRulesOverride, rulesOfVersion } from "../src/modules/gutters/settings";

describe("чтение настроек", () => {
  it("пустые настройки = то, что шторка предлагала до M7 (e2e 148 и старые рисунки не меняются)", () => {
    for (const raw of [undefined, null, {}, [], "x", 5]) {
      const ch = choicesFor(raw);
      expect(ch.offer).toEqual(MODULE_OFFER);
      expect(ch.palette).toEqual([...DEFAULT_PALETTE]);
    }
    expect(MODULE_OFFER.profiles).toEqual(OFFERED_PROFILES); // #5538: Euro is not offered
    expect(MODULE_OFFER.materials).toEqual([...MATERIALS]);
    // новая линия и даунспот без настроек — как раньше (DEFAULT_RUN_ATTRS / DEFAULT_DS_ATTRS)
    expect(newRunAttrs(MODULE_CHOICES)).toEqual({ ...DEFAULT_RUN_ATTRS, finish: "painted" });
    // #4335 (the founder 13.12): a new downspout is on stucco by default
    expect(newDsAttrs(MODULE_CHOICES)).toEqual({ ...DEFAULT_DS_ATTRS, dsStyle: "plain", finish: "painted", gauge: ".027", wall: "stucco" });
  });
  it("мусор не роняет и не протекает: чужие значения отбрасываются, пустой список = умолчание модуля", () => {
    const ch = choicesFor({
      // «off» — what the company does not install; unknown values (a newer version's) are ignored
      off: { profiles: ["half_round", "fascia", "box", "euro", "roofing", 7], sizes: { k: ["9"], half_round: "6" }, materials: MATERIALS, gauges: { aluminum: [".027", ".099"] }, hangers: ["nope"], dsSizes: { rect: ["2x3", "4x5", "1x1"] }, bottoms: ["extension", "splash_block", "flex", "lower_roof", "none"] },
      palette: ["  Musket   Brown ", "musket brown", "", "x".repeat(41), "bad\u0007", 12, "Clay"],
      run: { profile: "roofing", size: 99, color: "Nope" },
      hangerByMount: { k: { fascia: "hr_shank_fascia", rafter: "spike" } },
    });
    expect(ch.offer.profiles).toEqual(["k"]);
    expect(ch.offer.sizes.k).toEqual([...SIZES_BY_PROFILE.k]); // «9» не размер K — список модуля
    expect(ch.offer.materials).toEqual([...MATERIALS]); // all off — a broken store: all on
    expect(ch.offer.gauges.aluminum).toEqual([".032"]);
    expect(ch.offer.gauges.zinc).toEqual([]);
    expect(ch.offer.hangers).toEqual(MODULE_OFFER.hangers);
    expect(ch.offer.dsSizes.rect).toEqual(["2x2", "3x4"]); // #495 а: 2×2 is new — not among the turned-off ones
    expect(ch.offer.bottoms).toEqual(["drain"]);
    // #4463: the stored palette is not read — the one big list for everyone
    expect(ch.palette).toEqual([...DEFAULT_PALETTE]);
    // умолчания всегда из того, что компания ставит
    expect(ch.run.profile).toBe("k");
    expect(ch.run.size).toBe("5");
    expect(ch.run.gauge).toBe(".032");
    expect(ch.run.color).toBe("white");
    // крепление другого семейства (shank на K) не принимается: «обычное» K — по старой таблице для лобовой доски → умолчание Hidden
    expect(ch.hangerUsual.k).toBe("hidden");
    // #4463 PR-Б С3: старая таблица читается запасом для края, который был у новых gutter (run.mount) — spike
    expect(choicesFor({ run: { mount: "rafter" }, hangerByMount: { k: { rafter: "spike" } } }).hangerUsual.k).toBe("spike");
    expect(ch.ds.size).toBe("3x4");
    expect(ch.ds.bottom).toBe("drain");
  });
  it("палитра: имя 1–40 знаков, без повторов (регистр не важен), не больше 60; пусто — слова модуля", () => {
    expect(colorName("  Dark   Bronze ")).toBe("Dark Bronze");
    expect(colorName("")).toBeNull();
    expect(colorName("a\nb")).toBeNull();
    expect(colorName("x".repeat(41))).toBeNull();
    expect(readPalette(["Black", "BLACK", "black "])).toEqual(["Black"]);
    // #2983: no palette of its own — the module's words first (the defaults keep «white»), then the founder's full list, each name once
    expect(DEFAULT_PALETTE.slice(0, COLORS.length)).toEqual([...COLORS]);
    expect(DEFAULT_PALETTE.length).toBeGreaterThan(30);
    expect(DEFAULT_PALETTE.length).toBeLessThanOrEqual(MAX_PALETTE);
    for (const n of PALETTE_ALL) expect(DEFAULT_PALETTE.some((o) => o.toLowerCase() === n.toLowerCase())).toBe(true);
    expect(new Set(DEFAULT_PALETTE.map((o) => o.toLowerCase())).size).toBe(DEFAULT_PALETTE.length);
    expect(readPalette(Array.from({ length: 80 }, (_, i) => `C${i}`))).toHaveLength(MAX_PALETTE);
    expect(readPalette([])).toEqual([...DEFAULT_PALETTE]);
    expect(PALETTES.berger).toHaveLength(8);
    expect(PALETTES.servicePartners).toHaveLength(24);
  });
  it("медь и цинк — без покраски и цвета; цинк без толщины", () => {
    const ch = choicesFor({ run: { material: "copper", color: "white", finish: "painted" }, ds: { material: "zinc", gauge: ".027" } });
    expect(ch.run).toMatchObject({ material: "copper", finish: "mill", gauge: "16oz" });
    expect(ch.run.color).toBeUndefined();
    expect(ch.ds.gauge).toBeUndefined();
    expect(ch.ds.color).toBeUndefined();
  });
});

describe("запись настроек", () => {
  it("одна правка пишет одно поле поверх сырого объекта: чужие ключи, вложенные незнакомые значения и v не трогает (ревью #372 №2)", () => {
    const raw = { v: 2, rules: { wastePct: 6, future: 1 }, future: { x: 1 }, off: { profiles: ["roofing"], sizes: { k: ["9"] } }, run: { profile: "k", tomorrow: "x" } };
    const next = setPath(raw, ["run", "size"], "6");
    expect(next).toEqual({ ...raw, run: { profile: "k", tomorrow: "x", size: "6" } });
    expect(raw.run).toEqual({ profile: "k", tomorrow: "x" }); // не на месте
    expect(setPath(undefined, ["palette"], ["Black"])).toEqual({ v: 1, palette: ["Black"] });
    expect(setPath({ v: 1, palette: ["Black"] }, ["palette"], undefined)).toEqual({ v: 1 });
    expect(setPath(raw, ["hangerByMount", "k", "fascia"], "spike").hangerByMount).toEqual({ k: { fascia: "spike" } });
  });
  it("галочка: двигается только одно значение в списке «не ставим», незнакомые остаются (ревью #372 №2)", () => {
    const raw = { off: { sizes: { k: ["9"], box: ["8"] } } };
    const a = toggleOffer(raw, "sizes", "k", "7")!;
    expect(a.off).toEqual({ sizes: { k: ["9", "7"], box: ["8"] } });
    const b = toggleOffer(a, "sizes", "k", "7")!;
    expect(b.off).toEqual({ sizes: { k: ["9"], box: ["8"] } });
    expect(choicesFor(a).offer.sizes.k).toEqual(["4", "5", "6", "8"]); // #4402: 4″ есть у каждого вида
  });
  it("новые размеры модуля появляются сами: хранится только снятое (ревью #372 №3)", () => {
    // компания сняла K 7″; модуль потом добавит K 8″ — в «не ставим» его нет, значит он будет предложен
    const raw = toggleOffer({}, "sizes", "k", "7")!;
    expect(raw).toEqual({ v: 1, off: { sizes: { k: ["7"] } } });
    expect(JSON.stringify(raw)).not.toContain('"5"');
  });
  it("последнюю галочку списка снять нельзя — null; у креплений — по семейству", () => {
    let raw: Record<string, unknown> | null = {};
    for (const s of ["4", "5", "6", "7", "8"]) raw = toggleOffer(raw, "sizes", "fascia", s);
    expect(raw).toBeNull(); // fascia: 4–8 — пятый снять нельзя (#4402)
    const four = ["4", "5", "6", "7"].reduce<Record<string, unknown>>((r, s) => toggleOffer(r, "sizes", "fascia", s)!, {});
    expect(toggleOffer(four, "sizes", "fascia", "8")).toBeNull();
    let h: Record<string, unknown> | null = {};
    const hr = ["hr_shank_fascia", "hr_shank_rafter", "hr_shank_sheathing", "hr_shank_crown", "hr_shank_angled", "hr_rival_strap", "hr_regal_bar", "hr_face_clip"];
    for (const id of hr.slice(0, -1)) h = toggleOffer(h, "hangers", null, id, hr);
    expect(h).not.toBeNull();
    expect(toggleOffer(h, "hangers", null, hr[hr.length - 1]!, hr)).toBeNull();
  });
  it("размер: полная палитра 60 и все разделы влезают в 32 KB; огромное — нет", () => {
    const big = { off: { profiles: ["box"] }, palette: Array.from({ length: 60 }, (_, i) => `Color number ${i} long name xx`), run: MODULE_CHOICES.run, ds: MODULE_CHOICES.ds, hangerUsual: { k: "hidden", half_round: "hr_shank_fascia" }, wallKitByWall: MODULE_CHOICES.wallKitByWall };
    expect(settingsFit(big)).toBe(true);
    expect(settingsFit({ junk: "x".repeat(40000) })).toBe(false);
  });
});

describe("шторка и новые элементы по настройкам компании", () => {
  const KEEP_HANGERS = ["hidden", "spike", "rafter", "hr_shank_fascia"];
  const KEEP_WALL = ["ds_strap_made", "ds_strap", "sickle_hook", "brick_hook", "hinged_hook", "pipe_cleat"];
  const ch = choicesFor({
    off: {
      profiles: ["fascia", "box", "euro"],
      sizes: { k: ["5", "7"] },
      hangers: MODULE_OFFER.hangers.filter((id) => !KEEP_HANGERS.includes(id)),
      wallKits: MODULE_OFFER.wallKits.filter((id) => !KEEP_WALL.includes(id)),
    },
    // #4463: a company's own palette is not read any more (rule 16 step 1) — the one big list
    palette: ["Musket Brown", "Black"],
    run: { profile: "k", size: "6", material: "aluminum", gauge: ".032", color: "black", mount: "fascia" },
    hangerByMount: { k: { fascia: "spike" } },
    wallKitByWall: { rect: { wood: "sickle_hook" }, round: { wood: "pipe_cleat" } },
    ds: { shape: "rect", size: "3x4", color: "black", wall: "wood" },
  });
  it("новая линия — профиль, размер, толщина, цвет и крепление компании", () => {
    expect(newRunAttrs(ch, 2)).toMatchObject({ profile: "k", size: "6", gauge: ".032", color: "black", finish: "painted", mount: "fascia", hanger: "spike", story: 2 });
  });
  it("новый даунспот — набор к стене компании записан явно, движок считает его", () => {
    const d = newDsAttrs(ch);
    expect(d).toMatchObject({ shape: "rect", size: "3x4", color: "black", wall: "sickle_hook" });
    const D: Drawing = { runs: [{ id: "r", a: [0, 0], b: [240, 0], attrs: newRunAttrs(ch) }], downspouts: [{ ...d, id: "d", runId: "r", atIn: 120 }] };
    const parts = computeGutterParts(toMeasurement(D)).parts;
    expect(parts.some((p) => p.attrs.part === "sickle_hook")).toBe(true);
    expect(parts.some((p) => p.attrs.part === "ds_strap")).toBe(false);
    expect(parts.some((p) => p.attrs.hanger === "spike" || p.attrs.part === "spike")).toBe(true);
  });
  it("списки шторки — только то, что ставим; своё значение элемента остаётся (не стираем)", () => {
    expect(hangerKitsFor("k", ch)).toEqual(["hidden", "spike", "rafter"]);
    expect(hangerKitsFor("half_round", ch)).toEqual(["hr_shank_fascia"]);
    // набор компании для стены — первым
    expect(wallKitsFor("rect", "wood", ch)).toEqual(["sickle_hook", "ds_strap_made", "ds_strap"]);
    expect(withCurrent(ch.palette, "white")).toEqual([...DEFAULT_PALETTE]);
    expect(withCurrent(ch.offer.profiles, "box")).toEqual(["k", "half_round", "box"]);
    expect(withCurrent(ch.offer.profiles, "k")).toEqual(["k", "half_round"]);
  });
  it("старая линия с размером и цветом, которых компания больше не ставит, правится без потери", () => {
    const old = { ...DEFAULT_RUN_ATTRS, profile: "k" as const, size: "5", color: "white" };
    const n = changeRun(old, { story: 2 }, ch);
    expect(n).toMatchObject({ size: "5", color: "white", story: 2 });
  });
  it("смена профиля: замена из того, что ставит компания; смена края крепление не меняет (#4463 PR-Б С4)", () => {
    const r = changeRun({ ...DEFAULT_RUN_ATTRS, profile: "half_round", size: "5" }, { profile: "k" }, ch);
    expect(r.size).toBe("5"); // 5″ — размер K, остаётся
    const box = changeRun({ ...DEFAULT_RUN_ATTRS }, { profile: "fascia" }, ch);
    expect(box.size).toBe("5"); // 5″ есть и у fascia (#4402: 4–8 у всех видов) — размер остаётся
    // #4463 PR-Б С4: край крыши крепление не трогает
    const m = changeRun({ ...DEFAULT_RUN_ATTRS, hanger: "hidden" }, { mount: "rafter" }, ch);
    expect(m.hanger).toBe("hidden");
    const f = changeRun({ ...DEFAULT_RUN_ATTRS, hanger: "rafter", mount: "rafter" }, { mount: "fascia" }, ch);
    expect(f.hanger).toBe("rafter");
    // новый профиль — крепление из того, что компания ставит для него (ревью #372 №6)
    const hr = changeRun({ ...DEFAULT_RUN_ATTRS, hanger: "hidden" }, { profile: "half_round" }, ch);
    expect(hr.hanger).toBe("hr_shank_fascia");
    const toK = changeRun({ ...DEFAULT_RUN_ATTRS, profile: "box", size: "6", hanger: "hidden_clip" }, { profile: "k" }, ch);
    expect(toK.hanger).toBe("spike"); // hidden_clip годится K, но компания его не ставит
    // без настроек — как раньше (M5c)
    expect(changeRun({ ...DEFAULT_RUN_ATTRS, hanger: "rafter", mount: "rafter" }, { mount: "fascia" }).hanger).toBe("rafter");
  });
  it("покраска после меди — цвет компании; стена — набор компании", () => {
    const r = changeRun({ ...DEFAULT_RUN_ATTRS, material: "copper", finish: "mill", color: undefined }, { material: "aluminum", finish: "painted" }, ch);
    expect(r.color).toBe("black");
    const d = changeDs({ ...DEFAULT_DS_ATTRS, wall: "brick" }, { wall: "wood" }, ch);
    expect(d.wall).toBe("sickle_hook");
    expect(wallOf(d.shape, d.wall)).toEqual({ wall: "wood", kit: "sickle_hook" });
    // набор модуля по умолчанию (хомут из coil, #5445) — записывается типом стены, как раньше
    expect(changeDs({ ...DEFAULT_DS_ATTRS }, { wall: "brick" }, ch).wall).toBe("brick");
    // смена формы: стена остаётся, набор — компании для новой формы (ревью #372 №6)
    const round = changeDs({ ...DEFAULT_DS_ATTRS, wall: "sickle_hook" }, { shape: "round" }, ch);
    expect(round.wall).toBe("pipe_cleat");
    expect(changeDs({ ...DEFAULT_DS_ATTRS }, { shape: "round" }, ch).wall).toBe("pipe_cleat");
    expect(changeDs({ ...DEFAULT_DS_ATTRS, wall: "brick" }, { shape: "round" }, ch).wall).toBe("brick");
  });
  it("правка рисунка берёт выбор компании", () => {
    const D: Drawing = { runs: [{ id: "r", a: [0, 0], b: [240, 0], attrs: { ...DEFAULT_RUN_ATTRS, mount: "rafter", hanger: "rafter" } }], downspouts: [{ ...DEFAULT_DS_ATTRS, id: "d", runId: "r", atIn: 120 }] };
    expect(setRunAttrs(D, "r", { profile: "half_round" }, ch).runs[0]!.attrs.hanger).toBe("hr_shank_fascia");
    expect(setRunAttrs(D, "r", { mount: "fascia" }, ch).runs[0]!.attrs.hanger).toBe("rafter");
    expect(setDsAttrs(D, "d", { wall: "wood" }, ch).downspouts[0]!.wall).toBe("sickle_hook");
  });
});

describe("M7c: правила и расходники компании → движок", () => {
  // L-образный дом: две линии 40 ft с наружным углом, даунспот на первой
  const D: Drawing = {
    runs: [
      { id: "r1", a: [0, 0], b: [480, 0], attrs: { ...DEFAULT_RUN_ATTRS } },
      { id: "r2", a: [480, 0], b: [480, -480], attrs: { ...DEFAULT_RUN_ATTRS } },
    ],
    downspouts: [{ ...DEFAULT_DS_ATTRS, id: "d1", runId: "r1", atIn: 10 }],
  };
  const parts = (raw: unknown, d: Drawing = D) => {
    const r = readRules(raw);
    return computeGutterParts(toMeasurement(d, { method: r.corner }), toRulesOverride(raw)).parts;
  };
  const qty = (ps: ReturnType<typeof parts>, pred: (p: ReturnType<typeof parts>[number]) => boolean) => ps.filter(pred).reduce((s, p) => s + Number(p.qty), 0);

  it("пустые настройки считают как движок по умолчанию — кроме #4334 и #4335: стыки на цветных саморезах, шурупы и пластиковые дюбели крепежа downspout к стене — в смете", () => {
    // #4335: with the wall's screws for the order only — exactly the engine's default
    // #4704: a wood wall takes anchors too now — the app's default anchor is plastic (#4335), the engine's «any» (masonry)
    // #5445: 3 ft of the coil for trimming is the app's default, the engine's is none
    expect(parts({ rules: { wasteFt: 0 }, use: { wallInEstimate: false, dsJoin: "rivet", joinInEstimate: false, anchor: "masonry" } })).toEqual(computeGutterParts(toMeasurement(D)).parts);
    // the default: the same parts, only the wall kit's wood screw is an estimate line under its own key
    const norm = (ps: ReturnType<typeof parts>) => ps.map((p) => (p.attrs.fastens === "ds" ? { ...p, key: p.key.replace(/\.ds(\.|$)/, "$1"), use: "purchase" as const, attrs: Object.fromEntries(Object.entries(p.attrs).filter(([k]) => k !== "fastens")) } : p));
    const strip = (ps: ReturnType<typeof parts>) => ps.map(({ why: _w, ...p }) => p);
    const merged = (ps: ReturnType<typeof parts>) => Object.values(strip(norm(ps)).reduce<Record<string, ReturnType<typeof strip>[number]>>((m, p) => { const c = m[p.key]; m[p.key] = c ? { ...c, qty: String(Number(c.qty) + Number(p.qty)) } : p; return m; }, {})).sort((a, b) => a.key.localeCompare(b.key));
    expect(merged(parts({ rules: { wasteFt: 0 }, use: { dsJoin: "rivet", joinInEstimate: false, anchor: "masonry" } }))).toEqual(merged(computeGutterParts(toMeasurement(D)).parts));
    expect(parts({}).some((p) => p.attrs.fastens === "ds" && p.use === "both")).toBe(true);
    // #4334: the joints on coloured screws in the estimate, no rivets
    expect(parts({}).some((p) => p.attrs.part === "screw" && p.attrs.screw === "8x0.5" && p.use === "both")).toBe(true);
    expect(parts({}).some((p) => p.attrs.part === "rivet")).toBe(false);
    expect(parts({ rules: "junk", use: [1] })).toEqual(parts({}));
  });
  it("чужие и вне диапазона значения — умолчание", () => {
    const r = readRules({ rules: { storyFt: 99, wastePct: -1, hangerSpacingIn: 24.5, dsStickFt: 11, corner: "glue", rainBasis: "x" } });
    expect(r).not.toHaveProperty("rainBasis"); // #4463: nothing read it
    expect(r).toMatchObject({ storyFt: 10, wasteFt: 6, cutCornerOutIn: 14, cutCornerIn: 6, hangerSpacingIn: 24, dsStickFt: 10, corner: "cut" });
    const u = readUse({ use: { joints: { endcap: { rivets: 99 } }, pointsPerTube: 0 } });
    expect(u.joints.endcap).toEqual({ rivets: 0, sealant: 1, solder: 1 }); // #5149: a clip, no fasteners
    expect(u.pointsPerTube).toBe(20);
    // #5149: what a company saved itself stays — the new defaults never move it
    const own = readUse({ use: { joints: { endcap: { rivets: 2, sealant: 1 }, outlet: { rivets: 4, sealant: 1 }, corner_cut: { rivets: 5, sealant: 2 } }, pointsPerTube: 8 } });
    expect([own.joints.endcap.rivets, own.joints.outlet.rivets, own.joints.corner_cut.sealant, own.pointsPerTube]).toEqual([2, 4, 2, 8]);
  });
  it("запас 30 ft и шаг креплений 18″ меняют рулон и крепления", () => {
    const base = parts({});
    const p = parts({ rules: { wasteFt: 30, hangerSpacingIn: 18 } });
    expect(qty(p, (x) => x.key.startsWith("coil."))).toBeGreaterThan(qty(base, (x) => x.key.startsWith("coil.")));
    expect(qty(p, (x) => x.attrs.part === "hanger")).toBe(2 * (Math.floor(480 / 18) + 1));
    expect(qty(base, (x) => x.attrs.part === "hanger")).toBe(2 * (Math.floor(480 / 24) + 1));
  });
  it("высота этажа 12 ft — даунспот 12 ft; крюк по краям по умолчанию, выключается", () => {
    // 144″ of downspout; the estimate's line goes up to 20 ft (Д1, each downspout up to 10 ft) and says why
    const tall = parts({ rules: { storyFt: 12 } }).filter((x) => x.section === "downspouts" && x.unit === "ft");
    expect(tall.reduce((s, x) => s + Number(x.qty), 0)).toBe(10); // #5149: exactly 10 ft a storey, whatever its height
    expect(tall[0]!.why?.params.lengthIn).toBe(144);
    expect(readRules({}).hangerExtra).toBe(true); // not set in the stored settings → the default: yes
    expect(qty(parts({}), (x) => x.attrs.part === "hanger")).toBe(2 * 21);
    expect(qty(parts({ rules: { hangerExtra: false } }), (x) => x.attrs.part === "hanger")).toBe(2 * 20);
  });
  it("метод угла компании strip → strip miter; на углу своё (prefab) сильнее компании", () => {
    const strip = parts({ rules: { corner: "strip" } });
    expect(strip.some((x) => x.key.startsWith("stripmiter."))).toBe(true);
    const own = setCornerMethod(D, findCorners(D)[0]!, "prefab");
    // хранится на обеих линиях, каждая — на своём конце
    expect(own.runs[0]!.attrs.cornerMethod).toEqual({ b: "prefab" });
    expect(own.runs[1]!.attrs.cornerMethod).toEqual({ a: "prefab" });
    const p = parts({ rules: { corner: "strip" } }, own);
    expect(p.some((x) => x.key.startsWith("corner.out."))).toBe(true);
    expect(p.some((x) => x.key.startsWith("stripmiter."))).toBe(false);
    // в движок cornerMethod не уходит; null — снова умолчание
    expect(toMeasurement(own).runs.every((r) => !("cornerMethod" in r))).toBe(true);
    expect(setCornerMethod(own, findCorners(own)[0]!, null).runs.every((r) => !r.attrs.cornerMethod)).toBe(true);
    expect(setCornerMethod(D, findCorners(D)[0]!, null)).toBe(D);
  });
  it("расходники: заклёпки у заглушки, точек на тубу, соединение даунспота винтами", () => {
    const base = parts({});
    const p = parts({ use: { joints: { endcap: { rivets: 4 } }, pointsPerTube: 4, dsJoin: "screw" } });
    const rivets = (ps: typeof p) => qty(ps, (x) => x.key.startsWith("rivet."));
    expect(rivets(p)).toBeLessThan(rivets(base) + 4); // заглушек 2 × (+2), а даунспот ушёл на винты
    expect(qty(p, (x) => x.key.startsWith("sealant"))).toBeGreaterThanOrEqual(qty(base, (x) => x.key.startsWith("sealant")));
    expect(toRulesOverride({ use: { joints: { endcap: { rivets: 4 } } } }).joints?.endcap).toEqual({ rivets: 4, sealant: 1, solder: 1 });
  });
  it("кусок сетки 6 ft вместо 4 ft — меньше кусков", () => {
    const g: Drawing = { ...D, runs: D.runs.map((r) => ({ ...r, attrs: { ...r.attrs, guardsIn: 480 } })) };
    const pieces = (raw: unknown) => qty(parts(raw, g), (x) => x.key.startsWith("guardpiece."));
    expect(pieces({})).toBe(2 * 10);
    expect(pieces({ use: { guardPieceFt: { micromesh: 6 } } })).toBe(2 * Math.ceil(480 / 72));
  });
});

describe("M7c: редкие поля даунспота", () => {
  it("переход в размер другой формы снимается при смене формы; высота, смещения, верх — в движке", () => {
    const d = changeDs({ ...DEFAULT_DS_ATTRS, size: "3x4", reducers: [{ to: "2x3", qty: 1 }] }, { shape: "round" });
    expect(d.reducers).toBeUndefined();
    const ds = { ...DEFAULT_DS_ATTRS, id: "d", runId: "r", atIn: 10, heightIn: 216, offsets: [{ lengthIn: 2, qty: 2 }], head: "conductor" as const, diverter: true };
    const D2: Drawing = { runs: [{ id: "r", a: [0, 0], b: [240, 0], attrs: { ...DEFAULT_RUN_ATTRS } }], downspouts: [ds] };
    const p = computeGutterParts(toMeasurement(D2)).parts;
    // 216″ (18 ft) → 20 ft in the estimate (Д1)
    expect(p.filter((x) => x.section === "downspouts" && x.unit === "ft").reduce((s, x) => s + Number(x.qty), 0)).toBe(20);
    expect(p.some((x) => x.key.startsWith("offset.2."))).toBe(true);
    expect(p.some((x) => x.key.startsWith("leaderhead."))).toBe(true);
    expect(p.some((x) => x.key.startsWith("diverter."))).toBe(true);
  });
});

describe("перечитка элементов", () => {
  it("цинк и некрашеное с умолчаний компании после перечитки остаются без толщины и цвета (ревью M7b №2)", () => {
    const ch = choicesFor({ run: { material: "zinc" }, ds: { material: "aluminum", finish: "mill" } });
    const D: Drawing = { runs: [{ id: "r", a: [0, 0], b: [240, 0], attrs: newRunAttrs(ch) }], downspouts: [{ ...newDsAttrs(ch), id: "d", runId: "r", atIn: 10 }] };
    expect(D.runs[0]!.attrs.gauge).toBeUndefined();
    const back = fromElements(toElements(D, "m"));
    expect(back.runs[0]!.attrs).toEqual(D.runs[0]!.attrs);
    expect(back.downspouts[0]).toEqual(D.downspouts[0]);
    expect(back.runs[0]!.attrs.color).toBeUndefined();
    expect(back.downspouts[0]!.color).toBeUndefined();
  });
});

describe("M7c: правки по ревью", () => {
  const L: Drawing = {
    runs: [
      { id: "a", a: [0, 0], b: [480, 0], attrs: { ...DEFAULT_RUN_ATTRS } },
      { id: "b", a: [480, 0], b: [480, -480], attrs: { ...DEFAULT_RUN_ATTRS } },
    ],
    downspouts: [],
  };
  it("№1: таблица стен компании не уходит в движок — шторка и движок считают один набор, старые рисунки не меняются", () => {
    expect(toRulesOverride({ wallKitByWall: { rect: { wood: "sickle_hook" } } }).wallKitByWall).toBeUndefined();
    const old: Drawing = { runs: [L.runs[0]!], downspouts: [{ ...DEFAULT_DS_ATTRS, id: "d", runId: "a", atIn: 10 }] };
    const parts = computeGutterParts(toMeasurement(old), toRulesOverride({ wallKitByWall: { rect: { wood: "sickle_hook" } } })).parts;
    expect(parts.some((x) => x.attrs.part === "ds_strap_made")).toBe(true);
    expect(wallOf("rect", undefined).kit).toBe("ds_strap_made");
  });
  it("№3: переход — только в меньший размер своей формы", () => {
    expect(smallerSizes("rect", "3x4")).toEqual(["2x2", "2x3"]); // #495 а: 2×2 the smallest
    expect(smallerSizes("rect", "2x3")).toEqual(["2x2"]);
    expect(smallerSizes("rect", "2x2")).toEqual([]);
    expect(smallerSizes("round", "4")).toEqual(["3"]);
    expect(changeDs({ ...DEFAULT_DS_ATTRS, size: "2x3" }, { reducers: [{ to: "3x4", qty: 1 }] }).reducers).toBeUndefined();
    expect(changeDs({ ...DEFAULT_DS_ATTRS, size: "3x4" }, { reducers: [{ to: "2x3", qty: 1 }] }).reducers).toEqual([{ to: "2x3", qty: 1 }]);
    expect(changeDs({ ...DEFAULT_DS_ATTRS, size: "3x4", reducers: [{ to: "2x3", qty: 1 }] }, { size: "2x3" }).reducers).toBeUndefined();
  });
  it("№4: удалили линию — метод угла не переходит на новый угол на том же конце", () => {
    const own = setCornerMethod(L, findCorners(L)[0]!, "strip");
    expect(cornerChoiceOf(own, findCorners(own)[0]!)).toEqual({ method: "strip" });
    // b удалена, нарисована c из того же конца: у a на конце b остался strip, у c — ничего
    const redrawn: Drawing = { ...own, runs: [own.runs[0]!, { id: "c", a: [480, 0], b: [480, 480], attrs: { ...DEFAULT_RUN_ATTRS } }] };
    const f = findCorners(redrawn)[0]!;
    expect(cornerChoiceOf(redrawn, f)).toBeUndefined();
    expect(computeGutterParts(toMeasurement(redrawn, { method: "cut" })).parts.some((x) => x.key.startsWith("stripmiter."))).toBe(false);
  });
});

describe("#1355: запас на угол по виду", () => {
  it("по умолчанию наружный угол 14″, внутренний 6″", () => {
    expect(readRules({})).toMatchObject({ cutCornerOutIn: 14, cutCornerIn: 6 });
    expect(toRulesOverride({})).toMatchObject({ cutCornerOutAllowanceIn: 14, cutCornerAllowanceIn: 6 });
  });
  it("диапазон: наружный (новое поле) 0–24″ — 14″ помещается, 25″ нет; внутренний (старое поле) остаётся 0–12″ (правило 16)", () => {
    expect(readRules({ rules: { cutCornerOutIn: 14 } }).cutCornerOutIn).toBe(14);
    expect(readRules({ rules: { cutCornerOutIn: 24 } }).cutCornerOutIn).toBe(24);
    expect(readRules({ rules: { cutCornerOutIn: 25 } }).cutCornerOutIn).toBe(14);
    // rule 16: the old field keeps its range 0–12 — a phone with the old app reads more than 12 as «out of range» and takes 6; the two devices must count the same
    expect(readRules({ rules: { cutCornerIn: 12 } }).cutCornerIn).toBe(12);
    expect(readRules({ rules: { cutCornerIn: 13 } }).cutCornerIn).toBe(6);
    expect(RULE_NUMS.cutCornerIn.max).toBe(12);
    expect(RULE_NUMS.cutCornerOutIn.max).toBe(24);
    expect(toRulesOverride({ rules: { cutCornerIn: 9 } })).toMatchObject({ cutCornerAllowanceIn: 9, cutCornerOutAllowanceIn: 14 });
  });
  it("сохранённые настройки без нового поля (до #1355) читаются: наружный 14″, остальное как было", () => {
    const old = { v: 2, rules: { storyFt: 11, wastePct: 5, cutCornerIn: 6 } };
    expect(readRules(old)).toMatchObject({ storyFt: 11, cutCornerIn: 6, cutCornerOutIn: 14 }); // the old percent stays in the data, it is not read (#1355)
  });
});


describe("#1355, #4704: запас на отход — фиксированные футы на каждый вид желоба; по умолчанию 6 ft coil (#5712, основатель 02.01; было 3 с #5445, 0 с #4704)", () => {
  const one: Drawing = { runs: [{ id: "r1", a: [0, 0], b: [3600, 0], lengthIn: 3600, attrs: { ...DEFAULT_RUN_ATTRS } }], downspouts: [] }; // 300 ft
  const coil = (raw: unknown) => Number(computeGutterParts(toMeasurement(one), toRulesOverride(raw)).parts.find((p) => p.key.startsWith("coil."))!.qty);
  it("по умолчанию — 6 ft coil (#5712): на 300 ft это 306; своё у компании — своё; готовые секции — без запаса; прежние версии — как были: до 17 — 0, 17–19 — 3", () => {
    expect(readRules({})).toMatchObject({ wasteFt: 6 });
    expect(toRulesOverride({})).toMatchObject({ wasteFt: 6 });
    expect(coil({})).toBe(306);
    expect(readRules({ rules: { seamless: false } }).wasteFt).toBe(0);
    expect(readRules({ rules: { seamless: false, wasteFt: 10 } }).wasteFt).toBe(10);
    for (const v of ["14", "15", "16"]) expect([rulesOfVersion({}, v).wasteFt, rulesOfVersion({ rules: { wasteFt: 7 } }, v).wasteFt], v).toEqual([0, 7]);
    for (const v of ["17", "18", "19"]) expect([{}, { rules: { wasteFt: 7 } }, { rules: { wastePct: 0 } }, { rules: { wasteFt: 0 } }, { rules: { seamless: false } }].map((x) => rulesOfVersion(x, v).wasteFt), v).toEqual([3, 7, 0, 0, 0]);
    expect(rulesOfVersion({}, "20").wasteFt).toBe(6);
    expect(coil({ rules: { wasteFt: 10 } })).toBe(310);
    // «Запас» включают снова — 6 ft, если своих футов не было (переключатель не даёт 0)
    expect(WASTE_ON_FT).toBe(6);
  });
  it("С1 #5712: два отрезка по 25 ft — 50 ft и один запас 6 на вид gutter, не на отрезок; другой цвет — свой рулон и свой запас", () => {
    const two = (color?: string): Drawing => ({ runs: [0, 1].map((i) => ({ id: `r${i}`, a: [0, i * 600] as [number, number], b: [300, i * 600] as [number, number], lengthIn: 300, attrs: { ...DEFAULT_RUN_ATTRS, ...(i && color ? { color } : {}) } })), downspouts: [] });
    const coils = (d: Drawing) => computeGutterParts(toMeasurement(d), toRulesOverride({})).parts.filter((p) => p.key.startsWith("coil.")).map((p) => p.qty).sort();
    expect(coils(two())).toEqual(["56"]);
    expect(coils(two("brown"))).toEqual(["31", "31"]);
  });
  it("футы 0–100, меняется; 0 — «без запаса»", () => {
    expect(readRules({ rules: { wasteFt: 100 } }).wasteFt).toBe(100);
    expect(readRules({ rules: { wasteFt: 101 } }).wasteFt).toBe(6);
    expect(readRules({ rules: { wasteFt: 0 } }).wasteFt).toBe(0);
    expect(coil({ rules: { wasteFt: 0 } })).toBe(300);
    expect(coil({ rules: { wasteFt: 25 } })).toBe(325);
    expect(RULE_NUMS.wasteFt).toMatchObject({ min: 0, max: 100, def: 6 });
  });
  it("процент прежних настроек (`wastePct`) остаётся в данных (правило 16), но не считается: компания, сохранившая 8 %, получает умолчание, как все (6 ft с #5712)", () => {
    const saved = { v: 2, rules: { storyFt: 11, wastePct: 8 } };
    expect(readRules(saved)).toMatchObject({ storyFt: 11, wasteFt: 6 });
    expect(toRulesOverride(saved)).toMatchObject({ wasteFt: 6 });
    expect(coil(saved)).toBe(306);
    // …and the saved data itself is not touched by reading
    expect(JSON.stringify(saved)).toContain('"wastePct":8');
    // «без запаса», выбранный по-старому (`wastePct: 0`), остаётся выбором компании: не отменяется молча (ревью #1399)
    expect(readRules({ rules: { wastePct: 0 } }).wasteFt).toBe(0);
    expect(coil({ rules: { wastePct: 0 } })).toBe(300);
    // …а если футы уже записаны, они главнее
    expect(coil({ rules: { wastePct: 0, wasteFt: 10 } })).toBe(310);
  });
});

describe("#4463: цвет по умолчанию из старой палитры поставщика", () => {
  it("«Black» (Berger) — это «black» общего списка, не белый (ревью кода №2)", () => {
    const ch = choicesFor({ palette: ["Black"], run: { color: "Black" }, ds: { color: " LINEN " } });
    expect(ch.run.color).toBe("black");
    expect(ch.ds.color).toBe("linen");
    expect(choicesFor({ run: { color: "Nope" } }).run.color).toBe("white");
  });
});
