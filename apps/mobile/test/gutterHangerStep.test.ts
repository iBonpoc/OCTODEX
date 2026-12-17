/**
 * #4463 PR-Б (К1, этап 0 — #4463 коммент 7785603131, «да» руководителя 16.12): шаг у каждого крепления, «обычное» крепление семьи
 * вместо таблицы «край × крепление», край крыши крепление не меняет, таблица «стена × крепёж» читается запасом (поправка С5).
 * Номера сценариев — С1…С7 этапа 0 (спека 33-gutters-settings П22.11).
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts, DEFAULT_HANGER_KITS, type MeasurementInput } from "@octo/estimating-engine";
import { GOLDEN } from "../../../packages/estimating-engine/test/fixtures/gutterGoldenInputs";
import { changeRun } from "../src/modules/gutters/canvas/attrs";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { toMeasurement, type Drawing } from "../src/modules/gutters/geometry";
import { demoDrawing } from "../src/modules/gutters/demo";
import { choicesFor, newDsAttrs, newRunAttrs, readRules, toRulesOverride, withHangerStep, withUsualHanger } from "../src/modules/gutters/settings";
import { hangerStepText } from "../src/modules/gutters/view/shop/job";

const qty = (m: MeasurementInput, raw: unknown) =>
  Object.fromEntries(computeGutterParts(m, toRulesOverride(raw)).parts.map((p) => [p.key, String(p.qty)]));
const INPUTS: Record<string, MeasurementInput> = { demo: toMeasurement(demoDrawing()), rich: GOLDEN.rich, outlets: GOLDEN.outlets };
/** the override the app wrote before PR-Б: the one step to every kit */
const oldOverride = (step: number) => ({ ...toRulesOverride({}), hangerSpacingIn: Object.fromEntries(Object.keys(DEFAULT_HANGER_KITS).map((id) => [id, step])) });

describe("#4463 PR-Б: шаг у каждого крепления", () => {
  it("С1: старые настройки (общий шаг) — тот же шаг у каждого крепления, смета та же", () => {
    for (const step of [24, 30]) {
      const raw = { rules: { hangerSpacingIn: step } };
      expect(new Set(Object.values(readRules(raw).hangerStepIn))).toEqual(new Set([step]));
      expect(toRulesOverride(raw).hangerSpacingIn).toEqual(oldOverride(step).hangerSpacingIn);
      for (const m of Object.values(INPUTS))
        expect(qty(m, raw)).toEqual(Object.fromEntries(computeGutterParts(m, oldOverride(step)).parts.map((p) => [p.key, String(p.qty)])));
    }
  });
  it("С2: шаг Spike 30″ меняет только spike-участки (эталон rich: spike и ferrule 6 → 5); демо и outlets — без изменений", () => {
    const raw = withHangerStep({}, "spike", 30);
    expect(readRules(raw).hangerStepIn.spike).toBe(30);
    expect(readRules(raw).hangerStepIn.hidden).toBe(24);
    const was = qty(GOLDEN.rich, {}), now = qty(GOLDEN.rich, raw);
    const changed = Object.keys(was).filter((k) => was[k] !== now[k]);
    expect(changed.sort()).toEqual(["ferrule.aluminum.k.6", "spike.aluminum.k.6"]);
    expect([was["spike.aluminum.k.6"], now["spike.aluminum.k.6"]]).toEqual(["6", "5"]);
    expect(qty(INPUTS.demo!, raw)).toEqual(qty(INPUTS.demo!, {}));
    expect(qty(GOLDEN.outlets, raw)).toEqual(qty(GOLDEN.outlets, {}));
  });
  it("старый общий шаг пишется = шагу обычного K-Style (старое приложение на другом телефоне считает как раньше)", () => {
    const a = withHangerStep({}, "spike", 30);
    expect((a.rules as Record<string, unknown>).hangerSpacingIn).toBe(24);
    const b = withHangerStep(a, "hidden", 18);
    expect((b.rules as Record<string, unknown>).hangerSpacingIn).toBe(18);
    expect(readRules(b).hangerStepIn.spike).toBe(30);
    // ревью №1: шаг обычного K меняет только его — остальные крепления держат свой (24)
    const c = withHangerStep({ rules: { hangerSpacingIn: 24 } }, "hidden", 30);
    expect(readRules(c).hangerStepIn).toMatchObject({ hidden: 30, spike: 24, hangfast: 24, hr_shank_fascia: 24 });
    expect((c.rules as Record<string, unknown>).hangerSpacingIn).toBe(30);
    expect(new Set(Object.entries(toRulesOverride(c).hangerSpacingIn ?? {}).filter(([k]) => k !== "hidden").map(([, v]) => v))).toEqual(new Set([24]));
    // вне диапазона — не читается, остаётся старый общий шаг
    expect(readRules({ rules: { hangerSpacingIn: 20, hangerStepIn: { spike: 99 } } }).hangerStepIn.spike).toBe(20);
  });
  it("рабочий чертёж: шаг своего крепления; разные — через «/»", () => {
    const r = { hangerSpacingIn: 24, hangerStepIn: { hidden: 24, spike: 30 } };
    expect(hangerStepText(r, ["spike"])).toBe("30");
    expect(hangerStepText(r, ["spike", "hidden", "spike"])).toBe("24/30");
    expect(hangerStepText({ hangerSpacingIn: 24 }, [])).toBe("24");
  });
});

describe("#4463 PR-Б: «обычное» крепление семьи, край крыши — только спецификация", () => {
  it("С3: «обычное» из старой таблицы для края, который был у новых gutter; своё — главнее", () => {
    expect(choicesFor({}).hangerUsual).toMatchObject({ k: "hidden", fascia: "hidden", box: "hidden", half_round: "hr_shank_fascia", euro: "hr_shank_fascia" });
    expect(newRunAttrs(choicesFor({ hangerByMount: { k: { fascia: "hangfast" } } })).hanger).toBe("hangfast");
    expect(newRunAttrs(choicesFor({ run: { mount: "rafter" }, hangerByMount: { k: { rafter: "spike" } } })).hanger).toBe("spike");
    expect(newRunAttrs(choicesFor({ hangerUsual: { k: "spike" }, hangerByMount: { k: { fascia: "hangfast" } } })).hanger).toBe("spike");
    // крепление другой семьи «обычным» не становится
    expect(choicesFor({ hangerUsual: { k: "hr_shank_fascia" } }).hangerUsual.k).toBe("hidden");
  });
  it("новый gutter — всегда на лобовой доске", () => {
    expect(newRunAttrs(choicesFor({ run: { mount: "tile" } })).mount).toBe("fascia");
  });
  it("С4: смена края крепление не меняет; смена семьи профиля — «обычное» новой семьи", () => {
    const ch = choicesFor({ hangerUsual: { half_round: "hr_rival_strap" } });
    const a = { ...DEFAULT_RUN_ATTRS, hanger: "hidden" };
    expect(changeRun(a, { mount: "rafter" }, ch).hanger).toBe("hidden");
    expect(changeRun(a, { mount: "tile" }).hanger).toBe("hidden");
    expect(changeRun(a, { profile: "half_round" }, ch).hanger).toBe("hr_rival_strap");
    expect(changeRun(a, { profile: "box" }, ch).hanger).toBe("hidden");
  });
  it("С4 деньги: край «Стропила» на gutter 34′ демо-замера — крепления те же (Hidden 30), строк сметы не прибавилось", () => {
    const d = demoDrawing();
    const edged: Drawing = { ...d, runs: [{ ...d.runs[0]!, attrs: changeRun(d.runs[0]!.attrs, { mount: "rafter" }, choicesFor({})) }, d.runs[1]!] };
    expect(qty(toMeasurement(edged), {})).toEqual(qty(toMeasurement(d), {}));
  });
  it("С6: «Сделать обычным» пишет всю семью одной записью (K-Style, Fascia, Box)", () => {
    const raw = withUsualHanger({ v: 1, rules: { hangerStepIn: { rafter: 30 } } }, "rafter", "box");
    expect(raw.hangerUsual).toEqual({ k: "rafter" });
    // старый общий шаг = шагу нового обычного K (старое приложение); шаги остальных записаны и не сдвинулись
    expect((raw.rules as Record<string, unknown>).hangerSpacingIn).toBe(30);
    expect(readRules(raw).hangerStepIn).toMatchObject({ rafter: 30, hidden: 24, spike: 24 });
    expect(choicesFor(raw).hangerUsual).toMatchObject({ k: "rafter", fascia: "rafter", box: "rafter", half_round: "hr_shank_fascia" });
    expect(withUsualHanger(raw, "hr_regal_bar", "euro").hangerUsual).toEqual({ k: "rafter", half_round: "hr_regal_bar" });
  });
});

describe("#4463 PR-Б: крепёж стены (поправка С5)", () => {
  it("С5: компания со «штукатурка → U-bracket» — новый downspout получает её крепёж, смета та же", () => {
    const raw = { wallKitByWall: { rect: { stucco: "u_bracket_masonry" } } };
    expect(newDsAttrs(choicesFor(raw)).wall).toBe("u_bracket_masonry");
    expect(newDsAttrs(choicesFor({})).wall).toBe("stucco");
    const d: Drawing = { runs: [{ id: "r", a: [0, 0], b: [240, 0], attrs: { ...DEFAULT_RUN_ATTRS } }], downspouts: [{ ...DEFAULT_DS_ATTRS, ...newDsAttrs(choicesFor(raw)), id: "d", runId: "r", atIn: 120 }] };
    const parts = qty(toMeasurement(d), raw);
    expect(Object.keys(parts).some((k) => k.startsWith("u_bracket."))).toBe(true);
  });
});
