/**
 * e2e 5149 (10 ft of downspout a storey, the founder 23.12: «В смете считай 10 фит даунспота на этаж»). Every view.
 * A house 40 × 30 of one storey with 4 downspouts bent on site: the plate says 40′ (it was 50); the window — «В смету: 10 ft», a typed
 * 14 ft — 20; the review — 40′ on the right, 10′ each; a typed
 * 14 ft — «20′ · длина 14′». On the canvas each downspout says its length inside its mark, «D1 · 10′», no «90°» (the founder 24.12: «не был бы захламлён»); the picked one — its fittings beside it, a picked gutter — its angles. From the 1st storey «Onto lower roof» is not offered; one drawn so is said in «Проверка чертежа», its row opens the downspout.
 * The same drawing with a SIGNED estimate of version 15: all as it was then — the card's bigger sum, 46′ in the review, 50′ on the canvas's
 * plate, no «В смету» in the window.
 */
const { attrKeys, enableGutters, pastDoubleTap, showSection, editing, openDsMenu, turnView } = require("../gutters.cjs");
const { settle } = require("../settle.cjs");
const { waited } = require("../sheet.cjs");
const KEY = "octo.db.v5";
const M = "e2e5149ft";
/** the demo's price list — the card says a sum */
exports.moduleDemo = "on";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  st.db.moduleData = st.db.moduleData || {};
  const g = st.db.moduleData.gutters || { measurements: [], elements: [] };
  g.measurements = [...(g.measurements || []), { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  const c = [[0, 0], [480, 0], [480, 360], [0, 360]];
  g.elements = [
    ...(g.elements || []),
    ...c.map((a, i) => ({ id: `${M}-w${i}`, measurementId: M, kind: "run", geom: { a, b: c[(i + 1) % 4] }, attrs: { story: 1 }, confidence: "drawn" })),
    ...c.map((_, i) => ({ id: `${M}-d${i}`, measurementId: M, kind: "downspout", geom: { runId: `${M}-w${i}`, atIn: 60 }, attrs: { shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", bottom: { kind: "none" } }, confidence: "drawn" })),
  ];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);
  const says = async (id, re, what) => {
    const ok = await p.waitForFunction(([i, s]) => [...document.querySelectorAll(`[data-testid="${i}"]`)].some((e) => e.getClientRects().length && new RegExp(s).test((e.textContent || "").replace(/\u00a0/g, " "))), [id, re], { timeout: 6000 }).then(() => true, () => false);
    h.expect(ok, `${what} (${JSON.stringify(await tid(id).allInnerTexts())})`);
  };

  /** what is written in the marks */
  const dsWords = () => p.evaluate(() => [...document.querySelectorAll('[data-testid="draw-svg"] [id^="lbl-ds:"]')].filter((e) => e.getClientRects().length).map((g) => [...g.querySelectorAll("text")].map((x) => (x.textContent || "").replace(/\u00a0/g, " ").trim()).join(" · ")));

  // the review: what is ordered on the right, each one's length with the bends in its row
  await h.go(`/module/gutters/view?m=${M}`);
  await tid("view-screen").first().waitFor({ timeout: 8000 });
  await showSection(p, "view-house");
  await tid("view-house-ds-0").first().waitFor({ timeout: 8000 });
  await says("view-house-ds-0", "[^\\d]40′", "the review: 40′");
  await tid("view-house-ds-0").first().click();
  await says("view-house-ds-0-0", "10′$", "each one: 10′, no length beside (nobody typed one)");
  await tid("view-house-ds-0").first().scrollIntoViewIfNeeded();
  await h.shot("review");

  // a signed estimate of the count before: the card and the review say ITS number
  const sum = async () => Number(((await tid("view-total").first().innerText()).match(/\$([\d,]+)/) || ["", "0"])[1].replace(/,/g, ""));
  const signed = async (engineVersion) => {
    const s = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    const was = s.db.estimates.filter((e) => e.id !== "e2e5149est");
    const line = { id: "l1", name: "Downspout", kind: "material", group: "material", quantity: "80", unit: "ft", unitPriceCents: 850, taxable: false, source: { module: "gutters", measurementId: M, key: "k", qty: "80", priceCents: 850, engineVersion, at: "2026-12-20T00:00:00.000Z" } };
    s.db.estimates = engineVersion ? [...was, { ...was[0], id: "e2e5149est", number: "EST-5149", status: "approved", approval: undefined, doc: { ...was[0].doc, options: [{ id: "o", name: "Option", lines: [line] }] } }] : was;
    await h.seed(KEY, s);
    await h.go(`/module/gutters/view?m=${M}`);
    await tid("view-screen").first().waitFor({ timeout: 8000 });
    await tid("view-total").first().waitFor({ timeout: 8000 });
    const cents = await sum();
    await showSection(p, "view-house");
    await tid("view-house-ds-0").first().waitFor({ timeout: 8000 });
    return cents;
  };
  const today = await signed("16");
  await says("view-house-ds-0", "[^\\d]40′", "signed by today's rule: 40′");
  const before = await signed("15");
  await says("view-house-ds-0", "[^\\d]46′", "signed before 10 ft a storey: 46′, as it said then");
  h.expect(today > 0 && before > today, `the card's sum is the signed estimate's count (${before} against ${today}; ${await tid("view-total").first().innerText()})`);
  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await says("draw-summary", "140′.*50′", "the plate of a signed older estimate: 50′, as then");
  h.expect(![...(await dsWords())].some((w) => /\d′/.test(w)), "…and no length at its downspouts: its feet were counted by another rule");
  await signed(null);

  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await says("draw-summary", "140′.*40′", "the plate: 40′ of downspout");
  // the founder 23.12: «даунспоты должны быть туда подписаны длиной» — each says its own feet; together they are the plate's 40′
  // (#5521: on a phone the whole house says the numbers alone beside the small marks, their feet — as it comes nearer or is picked)
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="draw-svg"] [id^="lbl-ds:"]').length >= 4, null, { timeout: 6000 });
  /** px to a foot: the 40-ft wall on the screen (DS §19а: the feet are said from 13 on) */
  const scale = () => p.evaluate((id) => { const e = [...document.querySelectorAll(`[data-testid="draw-svg"] [id="${id}"]`)].find((x) => x.getClientRects().length).getBoundingClientRect(); return e.width / 40; }, `run-${M}-w0`);
  const far = (await scale()) <= 13;
  h.expect((await dsWords()).join() === [1, 2, 3, 4].map((i) => `D${i}${far ? "" : " · 10′"}`).join(), `${(await scale()).toFixed(1)} px to a foot: every downspout says ${far ? "its number" : "its feet"} beside its mark (${await dsWords()})`);
  if (far) {
    // nearer — its feet
    const m = await p.getByTestId("draw-svg").first().locator(`[id="mark-${M}-d0"]`).first().boundingBox();
    await p.mouse.move(m.x + m.width / 2, m.y + m.height / 2);
    for (let i = 0; i < 20 && (await scale()) <= 13.5; i++) { await p.keyboard.down("Control"); await p.mouse.wheel(0, -60); await p.keyboard.up("Control"); await settle(p); }
    h.expect((await dsWords()).includes("D1 · 10′") && (await dsWords()).every((w) => /^D\d · 10′$/.test(w)), `nearer (${(await scale()).toFixed(1)} px to a foot): each with its feet (${await dsWords()})`);
    await h.go(`/module/gutters/draw?m=${M}`);
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="draw-svg"] [id^="lbl-ds:"]').length >= 4, null, { timeout: 6000 });
  }
  const degrees = () => p.locator('[data-testid="draw-svg"]:visible [id^="lbl-corner:"] text').allTextContents();
  h.expect((await degrees()).length === 0, `no «90°» while nothing is picked (${await degrees()})`);
  await h.shot("canvas-lengths");

  const mark = await p.getByTestId("draw-svg").first().locator(`[id="mark-${M}-d0"]`).first().boundingBox();
  await editing(p); // a drawing opened is for looking (#5546)
  await openDsMenu(p, [mark.x + mark.width / 2, mark.y + mark.height / 2]);
  await tid("attr-panel").first().waitFor({ timeout: 5000 });
  // its name stands where it stood; the feet and the fittings — about it, or by the mark where there is no room (#5546)
  const picked = await p.evaluate((m) => [...document.querySelectorAll(`[data-testid="draw-svg"] [id="lbl-ds:${m}-d0"] text, [data-testid="draw-svg"] [id="lbl-fit:${m}-d0"] text`)].filter((e) => e.getClientRects().length).map((e) => e.textContent.replace(/\u00a0/g, " ")).join(" · "), M);
  h.expect(/D1/.test(picked) && /10′/.test(picked) && /Гиб по месту × 3/.test(picked), `the picked one says its fittings, in words, and its feet (${picked})`);
  h.expect(!(await dsWords()).some((w) => !/D1/.test(w) && /elbow|Гиб/.test(w)), `…it alone (${await dsWords()})`);
  await h.shot("canvas-picked");
  await says("attr-ds-order", "В смету: 10 ft", "the window: 10 ft in the estimate");
  // #5521: one number of one part — the window beside says the same bends, and no elbow bought
  await says("attr-ds-bends", "Гиб по месту × 3", "the window: the same bends as on the canvas");
  await tid("attr-ds-order").first().scrollIntoViewIfNeeded();
  await h.shot("window");
  await tid("attr-ds-length").first().locator("input").fill("14");
  await says("attr-ds-order", "В смету: 20 ft", "a typed 14 ft: 20 in the estimate");
  await h.shot("window-own");

  // from the 1st storey there is no lower roof to pick
  const options = await attrKeys(p, "attr-bottom");
  h.expect(options.includes("extension") && !options.includes("lower_roof"), `«Onto lower roof» is not offered from the 1st storey (${options})`);

  // two taps on the words are two taps on the part (#5521): «D1» — the downspout's window, «90°» — the corner's
  const fresh = async () => { await h.go(`/module/gutters/draw?m=${M}`); await tid("draw-surface").waitFor({ timeout: 8000 }); await p.locator(`[id="mark-${M}-d0"]:visible`).first().waitFor({ timeout: 6000 }); await editing(p); };
  const tapOn = async (sel) => { const b = await p.locator(`[data-testid="draw-svg"]:visible ${sel}`).first().boundingBox(); await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); return [b.x + b.width / 2, b.y + b.height / 2]; };
  await fresh();
  await tapOn(`[id="mark-${M}-d0"]`);
  await p.locator(`[id="lbl-ds:${M}-d0"]:visible`).first().waitFor({ timeout: 5000 });
  await pastDoubleTap(p); // (this tap is one on the words)
  await p.mouse.click(...(await tapOn(`[id="lbl-ds:${M}-d0"]`)));
  h.expect(await tid("attr-panel").first().waitFor({ timeout: 5000 }).then(() => true, () => false), "two taps on the picked downspout's words open its window");
  await fresh();
  const w0 = await p.locator(`[data-testid="draw-svg"]:visible [id="run-${M}-w0"]`).first().boundingBox();
  await p.mouse.click(w0.x + w0.width * 0.7, w0.y + w0.height / 2);
  await p.locator('[data-testid="draw-svg"]:visible [id^="lbl-corner:"]').first().waitFor({ timeout: 5000 });
  await pastDoubleTap(p);
  await p.mouse.click(...(await tapOn('[id^="lbl-corner:"]')));
  h.expect(await tid("corner-sheet").first().waitFor({ timeout: 5000 }).then(() => true, () => false), "two taps on «90°» of the picked gutter open the corner's window");

  // the compass round and back: the whole drawing stands as it opened (the review 25.12)
  await fresh();
  await settle(p);
  const where = () => p.evaluate((m) => [0, 1, 2, 3].flatMap((i) => { const r = [...document.querySelectorAll(`[id="mark-${m}-d${i}"]`)].find((e) => e.getClientRects().length).getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)]; }), M);
  const at0 = await where();
  for (const side of ["восток", "юг", "запад", "север"]) {
    await turnView(p);
    if (side === "север") await p.getByTestId("draw-north").waitFor({ state: "detached", timeout: 5000 }); // north up: no compass (#5523)
    else await p.waitForFunction((w) => [...document.querySelectorAll('[data-testid="draw-north"] [role="button"]')].some((e) => e.getClientRects().length && (e.getAttribute("aria-valuetext") || "").includes(w)), side, { timeout: 5000 });
    await settle(p);
  }
  if (h.layout.width < 744 && (await tid("draw-fit").count())) { await tid("draw-fit").getByRole("button").click(); await settle(p); } // (fingers on a phone leave the view where they let it go)
  const at1 = await where();
  h.expect(at0.every((x, i) => Math.abs(x - at1[i]) <= 1), `a full round of the compass: the same view (${at0} / ${at1})`);

  // a mark taken by its figures: the downspout slides, no gutter is drawn or moved — the picked one (#5521)
  await fresh();
  await settle(p);
  { const d0 = await p.locator(`[data-testid="draw-svg"]:visible [id="mark-${M}-d0"]`).first().boundingBox(); await p.mouse.click(d0.x + d0.width / 2, d0.y + d0.height / 2); await tid("draw-selected").first().waitFor({ timeout: 5000 }); await pastDoubleTap(p); await settle(p); }
  const kept = () => p.evaluate(([k, m]) => { const e = JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.filter((x) => x.measurementId === m && !x.deletedAt); return { runs: JSON.stringify(e.filter((x) => x.kind === "run").map((x) => x.geom)), n: e.filter((x) => x.kind === "run").length, at: e.find((x) => x.id === `${m}-d0`).geom.atIn }; }, [KEY, M]);
  const was = await kept(), wideMark = await p.locator(`[data-testid="draw-svg"]:visible [id="mark-${M}-d0"]`).first().boundingBox();
  const from = [wideMark.x + wideMark.width - 4, wideMark.y + wideMark.height / 2];
  await p.mouse.move(...from);
  await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(from[0] + i * 5, from[1]);
  await p.mouse.up();
  await waited(p.waitForFunction(([k, m, at]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.find((x) => x.id === `${m}-d0`).geom.atIn > at + 12, [KEY, M, was.at], { timeout: 5000 }));
  const now = await kept();
  h.expect(now.n === 4 && now.runs === was.runs && now.at > was.at + 12, `dragged by «D1 · 10′» the downspout slides, the gutters stay (${was.at} → ${now.at}, ${now.n} gutters)`);

  // drawn so before: the check says it and leads to the downspout; a typed length is said in the review
  const M2 = "e2e5149rf";
  const st2 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const g2 = st2.db.moduleData.gutters;
  g2.measurements = [...g2.measurements, { ...g2.measurements.find((x) => x.id === M), id: M2 }];
  g2.elements = [
    ...g2.elements,
    { id: `${M2}-w`, measurementId: M2, kind: "run", geom: { a: [0, 0], b: [360, 0] }, attrs: { story: 1 }, confidence: "drawn" },
    { id: `${M2}-d0`, measurementId: M2, kind: "downspout", geom: { runId: `${M2}-w`, atIn: 60 }, attrs: { shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", bottom: { kind: "lower_roof" } }, confidence: "drawn" },
    { id: `${M2}-d1`, measurementId: M2, kind: "downspout", geom: { runId: `${M2}-w`, atIn: 300 }, attrs: { shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", bottom: { kind: "none" }, heightIn: 168 }, confidence: "drawn" },
  ];
  await h.seed(KEY, st2);
  await h.go(`/module/gutters/view?m=${M2}`);
  await tid("view-screen").first().waitFor({ timeout: 8000 });
  await showSection(p, "view-house");
  await tid("view-house-ds-0").first().waitFor({ timeout: 8000 });
  await tid("view-house-ds-0").first().click();
  await says("view-house-ds-0-1", "20′ · длина 14′", "a typed 14 ft in the review");
  await tid("view-house-ds-0").first().scrollIntoViewIfNeeded();
  await h.shot("review-typed");
  await h.go(`/module/gutters/draw?m=${M2}&checks=1`);
  const row = tid(`draw-check-ds_roof_first:${M2}-d0`).first();
  await row.waitFor({ timeout: 8000 });
  await says(`draw-check-ds_roof_first:${M2}-d0`, "крыши ниже нет[^]*До земли, 10 ft", "the check says it");
  await h.shot("roof-first");
  await row.click();
  await tid("attr-panel").first().waitFor({ timeout: 8000 });
  await says("attr-ds-order", "В смету: 10 ft", "its window: to the ground");
};
