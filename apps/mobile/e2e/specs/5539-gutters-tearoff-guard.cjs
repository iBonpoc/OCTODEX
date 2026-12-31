/**
 * e2e 5539 — «Демонтаж» and «Guard» of a gutter (#5550, the founder 30.12.2026: «нажимаешь — и появляется селектор»; «если я поставил его на весь дом, то он весь выбирается… если
 * каждую секцию я ставил, тогда выбирается только секция»). Every view:
 * - the gutter's window: «Демонтаж» and «Guard» — two fields in one row, in words under them what they do, «?» in four parts;
 * - the removal of this gutter takes its downspout along; of the whole house — every gutter; one downspout may be kept;
 * - a guard on a part of the gutter asks its feet, «из 30′»; a wrong one is said and holds «Сохранить»;
 * - one tap on the sign picks it: put on the whole house — on every gutter, else on this one; 🗑 takes only it off, «Вернуть» puts it back;
 * - the splash guard is in the window of the inside corner, with its words.
 */
const { settle } = require("../settle.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
const { enableGutters, pastDoubleTap, canvasAt, pickTool, sheetGone, doubleTap, docsFor, stands } = require("../gutters.cjs");
const { openedDoc, closeDoc } = require("../docView.cjs");
const path = require("path");
const KEY = "octo.db.v5", M = "e2e5539";

exports.run = async (h) => {
  const p = h.page, phone = h.layout.width === 390;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const g = (st.db.moduleData = st.db.moduleData || {}).gutters || { measurements: [], elements: [] };
  const pts = [[0, 0], [44, 0], [44, 34], [30, 34], [30, 20], [0, 20]];
  g.measurements = [...g.measurements, { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  g.elements = [...g.elements,
    ...pts.map((a, i) => ({ id: `${M}-w${i}`, measurementId: M, kind: "run", geom: { a: a.map((x) => x * 12), b: pts[(i + 1) % 6].map((x) => x * 12) }, attrs: { story: 1 }, confidence: "drawn" })),
    ...[[0, 38], [4, 24], [5, 4]].map(([w, at], i) => ({ id: `${M}-d${i}`, measurementId: M, kind: "downspout", geom: { runId: `${M}-w${w}`, atIn: at * 12 }, attrs: { shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", bottom: { kind: "none" } }, confidence: "drawn" }))];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);
  await h.go(`/module/gutters/draw?m=${M}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="draw-svg"] [id^="lbl-len:"]').length > 2, null, { timeout: 6000 });
  await settle(p);
  await pickTool(p, "line");
  await settle(p);

  const kept = () => p.evaluate(([k, m]) => Object.fromEntries(JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.filter((x) => x.measurementId === m && !x.deletedAt).map((x) => [x.id.slice(m.length + 1), x.attrs])), [KEY, M]);
  const walls = (a) => Object.entries(a).filter(([k]) => k[0] === "w").map(([, v]) => v);
  /** the drawing as the phone keeps it comes to `f` (it is written a moment after the edit) */
  const is = async (f, what) => {
    const till = Date.now() + 5000;
    let ok = false;
    while (!(ok = !!f(await kept())) && Date.now() < till) await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
    h.expect(ok, ok ? what : `${what} (${JSON.stringify(Object.entries(await kept()).map(([k, { tearOff, tearOffBy, guardsIn, guardBy }]) => [k, tearOff, tearOffBy, guardsIn, guardBy]))})`);
  };
  const count = (sel) => p.locator(`[data-testid="draw-svg"]:visible ${sel}`).count();
  /** a place by a gutter: `k` of its length from its first end, `off` px to its face's side (away from the house: here — the plan's outside) */
  const by = (id, k, off = 0) => p.evaluate(([x, n, o]) => {
    const svg = [...document.querySelectorAll('[data-testid="draw-svg"]')].find((e) => e.getClientRects().length), l = svg.querySelector(`[id="run-${x}"]`), m = l.getScreenCTM(), v = (a) => l[a].baseVal.value;
    const q = (t) => new DOMPoint(v("x1") + (v("x2") - v("x1")) * t, v("y1") + (v("y2") - v("y1")) * t).matrixTransform(m), at = q(n), a = q(0), b = q(1), L = Math.hypot(b.x - a.x, b.y - a.y);
    return [at.x - ((b.y - a.y) / L) * o, at.y + ((b.x - a.x) / L) * o];
  }, [`${M}-${id}`, k, off]);
  const signOff = (sel, id) => p.evaluate(([s, x]) => { const svg = [...document.querySelectorAll('[data-testid="draw-svg"]')].find((e) => e.getClientRects().length), a = svg.querySelector(`[id="${s}-${x}"]`).getBoundingClientRect(), b = svg.querySelector(`[id="run-${x}"]`).getBoundingClientRect(); return Math.abs(a.y + a.height / 2 - b.y - b.height / 2); }, [sel, `${M}-${id}`]);
  const tap = async (at) => { await canvasAt(p, ...at); await p.mouse.click(...at); await pastDoubleTap(p); await settle(p); };
  const open = async (at) => { await doubleTap(p, ...at); await tid("attr-panel").first().waitFor({ timeout: 5000 }); await settle(p); };
  const save = async () => { await tid("attr-win-save").getByRole("button").first().click(); if (phone) await sheetGone(p); await pastDoubleTap(p); await settle(p); };
  const pick = async (field, label, shot) => {
    await tid(field).first().scrollIntoViewIfNeeded();
    await tid(field).first().click();
    const row = p.locator('[role="menuitem"], [role="menuitemradio"], [role="option"], [role="radio"]').filter({ hasText: new RegExp(`^${label}$`) }).locator("visible=true").first();
    await row.waitFor({ timeout: 4000 });
    await settle(p);
    if (shot) await h.shot(shot);
    await row.click();
    await row.waitFor({ state: "detached", timeout: 4000 });
    await settle(p);
  };
  const says = async (id, re) => h.expect(re.test((await tid(id).first().innerText()).replace(/\u00a0/g, " ")), `${id}: ${await tid(id).first().innerText()}`);

  await h.shot("0-house");
  await open(await by("w0", 0.3));
  await tid("attr-tearoff").first().scrollIntoViewIfNeeded();
  await settle(p);
  await h.shot("1-window");
  // «?»: four parts
  await tid(phone ? "sheet-help" : "attr-help").first().click();
  await p.getByText("Это окно одного gutter").locator("visible=true").first().waitFor({ timeout: 4000 });
  await settle(p);
  await h.shot("1b-help");
  if (phone) await p.getByRole("button", { name: "Назад" }).locator("visible=true").last().click(); else await pressEscUntilClosed(p, p.getByText("Это окно одного gutter").locator("visible=true").first());
  await p.getByText("Это окно одного gutter").locator("visible=true").first().waitFor({ state: "detached", timeout: 4000 });
  await settle(p);
  // this gutter: its downspout too
  await pick("attr-tearoff", "Этот gutter", "2-tearoff-open");
  await says("attr-tearoff-hint", /по всей этой линии/);
  await is((a) => a.w0.tearOff && !a.w0.tearOffBy && a.d0.tearOff && !a.w1.tearOff && !a.d1.tearOff, "the old gutter and its downspout come off, the rest of the house stays");
  // a part of it under a guard: half of it to begin with, its feet are asked
  await pick("attr-guard", "Часть", "3-guard-open");
  await is((a) => a.w0.guardsIn === 22 * 12 && a.w0.guardBy === "part", "«Часть» begins with half of the gutter");
  await h.shot("4-guard-part");
  const len = tid("attr-guard-len").locator("input").first();
  await len.fill("50"); await len.blur();
  await tid("attr-guard-len-bad").waitFor({ timeout: 3000 });
  await says("attr-guard-len-bad", /от 1 до 44 ft/);
  await tid("attr-guard-len-bad").first().scrollIntoViewIfNeeded();
  await h.shot("4b-guard-bad");
  await is((a) => a.w0.guardsIn === 22 * 12, "more than the gutter goes in nowhere, and it is said");
  await len.fill("15"); await len.blur();
  await is((a) => a.w0.guardsIn === 180, "15′ of it");
  await says("attr-guard-hint", /15′ из 44′/);
  await tid("attr-guard-len").first().scrollIntoViewIfNeeded();
  await settle(p);
  await h.shot("4c-guard-15");
  await save();
  h.expect(/guard 15′ из 44′/.test(await p.getByTestId("draw-svg").locator("visible=true").first().textContent()), "by the gutter: how much of it is under the guard");
  const plate = async () => (await tid("draw-legend").first().innerText()).replace(/\s+/g, " ");
  h.expect(/демонтаж 44′/.test(await plate()), `the plate says the feet that come off (${await plate()})`);
  await h.shot("5-one-gutter");
  // the sign of this one only
  await tap(await by("w0", 0.6, await signOff("old", "w0")));
  h.expect((await count('[id^="picked-old-"]')) === 1, `the tap on «×» picks it on this gutter alone (${await count('[id^="picked-old-"]')})`);
  await h.shot("6-sign-one");
  await tid("draw-delete").getByRole("button").click();
  await is((a) => !a.w0.tearOff && !a.d0.tearOff && a.w0.guardsIn === 180, "🗑 takes only the removal off: the gutter and its guard stay");
  await tid("toast").getByText("Вернуть").first().click();
  await is((a) => a.w0.tearOff && a.d0.tearOff, "«Вернуть» puts it back, the downspout's too");
  await pastDoubleTap(p); await settle(p);
  // the whole house
  await open(await by("w1", 0.7));
  // «Весь дом» by mistake, taken back in the same window: the other gutters have what they had
  await pick("attr-tearoff", "Весь дом");
  await says("attr-tearoff-hint", /«Нет» вернёт как было/);
  await is((a) => walls(a).every((x) => x.tearOff), "the whole house, for a moment");
  await pick("attr-tearoff", "Нет");
  await is((a) => a.w0.tearOff && !a.w0.tearOffBy && a.d0.tearOff && !a.w1.tearOff && !a.w2.tearOff && !a.d1.tearOff, "«Нет» in the same window: only the gutter marked before keeps its removal");
  await pick("attr-tearoff", "Весь дом");
  await pick("attr-guard", "Весь дом");
  await tid("attr-tearoff-hint").first().scrollIntoViewIfNeeded();
  await h.shot("7-all-window");
  await save();
  await is((a) => walls(a).every((x) => x.tearOff && x.tearOffBy === "all" && x.guardBy === "all") && a.d1.tearOff && a.d2.tearOff, "every gutter and downspout of the house");
  await h.shot("8-all-house");
  await tap(await by("w0", 0.5, await signOff("old", "w0")));
  h.expect((await count('[id^="picked-old-"]')) === 6, `put on the whole house, one tap picks it all (${await count('[id^="picked-old-"]')})`);
  await h.shot("9-sign-all");
  await tap(await by("w0", 0.5, (await signOff("guard", "w0")) + 1.5));
  h.expect((await count('[id^="picked-guard-"]')) === 6 && (await count('[id^="picked-old-"]')) === 0, "the mesh — the guard of the whole house, the removal is not picked any more");
  await h.shot("9b-guard-all");
  // the second tap on the sign opens the window of its gutter
  await open(await by("w0", 0.5, await signOff("old", "w0")));
  await says("attr-tearoff-hint", /«Нет» уберёт со всего дома/);
  await tid("attr-win-close").getByRole("button").first().click();
  if (phone) await sheetGone(p);
  await pastDoubleTap(p); await settle(p);
  h.expect(/демонтаж 156′/.test(await plate()), `the plate: the whole house (${await plate()})`);
  // from the whole house to this gutter: said what goes; «Закрыть» without a save changes nothing
  await open(await by("w0", 0.3));
  await pick("attr-tearoff", "Этот gutter");
  await says("attr-tearoff-hint", /останется только здесь, с остального дома уйдёт/);
  await h.shot("9c-only-here");
  await pick("attr-tearoff", "Весь дом");
  await save();
  if (phone) {
    // one old downspout is kept
    const m = await p.locator(`[data-testid="draw-svg"]:visible [id="mark-${M}-d1"]`).first().boundingBox();
    await open([m.x + m.width / 2, m.y + m.height / 2]);
    await tid("attr-ds-tearoff-hint").first().scrollIntoViewIfNeeded();
    await settle(p);
    await h.shot("10-downspout");
    await pick("attr-ds-tearoff", "Нет");
    await says("attr-ds-tearoff-hint", /оставляем/);
    await save();
    await is((a) => a.d1.tearOff === false && a.w4.tearOff, "its old downspout stays, the old gutter comes off");
  }
  const c = await by("w3", 1);
  await doubleTap(p, ...c);
  await tid("corner-sheet").first().waitFor({ timeout: 5000 });
  await tid("corner-splash").first().scrollIntoViewIfNeeded();
  await settle(p);
  await h.shot("11-corner");
  // the crew's sheet says in words what is not as its gutter (the downspout's window is the phone's here)
  if (!phone) return;
  await h.go(`/module/gutters/view?m=${M}`);
  await tid("view-screen").waitFor({ timeout: 8000 });
  await docsFor(p, "view-pdf-crew");
  const btn = tid("view-pdf-crew").first().getByRole("button");
  await stands(btn);
  await btn.click();
  const html = await openedDoc(p, "<svg"), paper = await p.context().newPage();
  h.expect(/D2[^<]*старый оставить/.test(html) && !/D1[^<]*старый оставить/.test(html), "the crew's sheet: the old downspout D2 stays, of the others nothing is said");
  await paper.setViewportSize({ width: 816, height: 1056 });
  await paper.setContent(html, { waitUntil: "load" });
  await paper.screenshot({ path: path.join(__dirname, "..", "out", `5539-gutters-tearoff-guard-390-${h.layout.theme ?? "x"}-12-crew-sheet.png`) });
  await paper.close();
  await closeDoc(p);
};
