/**
 * e2e 5536 — what a touch of a part does on the drawing (#5546, the founder 30.12: «у меня пропали некоторые настройки… удалить downspout, но оставить outlet… меню какое-то
 * попропадало»; «при перетаскивании downspout появляется увеличительное стекло… это не надо»). Every view:
 * - two taps on a downspout or an outlet — its mark or its word — opens its window, where «Убрать downspout, оставить outlet» is; 820/1280: the column, nothing over it;
 * - a drag right after the tap is a drag: no window comes over it; two taps open it once and press nothing in it;
 * - a gutter with both ends in corners: its window turns the face side, the toast's «Вернуть» puts it back.
 */
const { settle } = require("../settle.cjs");
const { enableGutters, pressUndo, pastDoubleTap, canvasAt, sheetGone } = require("../gutters.cjs");
const KEY = "octo.db.v5", M = "e2e5536";

exports.run = async (h) => {
  const p = h.page, wide = h.layout.width >= 820;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const g = (st.db.moduleData = st.db.moduleData || {}).gutters || { measurements: [], elements: [] };
  const pts = [[0, 0], [36, 0], [36, 30], [0, 30]], attrs = { shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", bottom: { kind: "none" } };
  g.measurements = [...g.measurements, { id: M, label: null, status: "draft", propertyId: null, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  g.elements = [...g.elements,
    ...pts.slice(0, 3).map((a, i) => ({ id: `${M}-w${i}`, measurementId: M, kind: "run", geom: { a: a.map((x) => x * 12), b: pts[i + 1].map((x) => x * 12) }, attrs: { story: 1 }, confidence: "drawn" })),
    { id: `${M}-d0`, measurementId: M, kind: "downspout", geom: { runId: `${M}-w0`, atIn: 14 * 12 }, attrs, confidence: "drawn" },
    { id: `${M}-o0`, measurementId: M, kind: "downspout", geom: { runId: `${M}-w2`, atIn: 14 * 12 }, attrs: { ...attrs, outletOnly: true }, confidence: "drawn" },
  ];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);
  const load = async () => {
    await h.go(`/module/gutters/draw?m=${M}`);
    await tid("draw-surface").waitFor({ timeout: 8000 });
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="draw-svg"] [id^="lbl-len:"]').length > 1, null, { timeout: 6000 });
    await settle(p);
  };
  await load();

  const middle = async (id) => { const b = await p.locator(`[data-testid="draw-svg"]:visible [id="${id}"]`).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const part = (id) => p.evaluate(([k, q]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.find((x) => x.id === q && !x.deletedAt), [KEY, id]);
  const says = async (re) => { const s = tid("attr-panel").first(); await s.waitFor({ timeout: 4000 }); const t = (await s.innerText()).replace(/\s+/g, " "); h.expect(re.test(t), `the window has ${re} (${t.slice(0, 160)})`); };
  const close = async () => { if (!wide) { await p.keyboard.press("Escape"); await sheetGone(p); } await pastDoubleTap(p); };

  // two taps: the mark, the word
  for (const [id, re, what] of [[`mark-${M}-d0`, /оставить outlet/, "a downspout's mark"], [`lbl-ds:${M}-d0`, /оставить outlet/, "a downspout's word"], [`mark-${M}-o0`, /Поставить downspout/, "an outlet's mark"], [`lbl-out:${M}-o0`, /Поставить downspout/, "an outlet's word"]]) {
    await load(); // nothing is picked
    const at = await middle(id);
    await canvasAt(p, ...at);
    await p.mouse.click(...at);
    await p.mouse.click(...at);
    await says(re);
    if (wide) h.expect((await p.locator('[aria-modal="true"]').locator("visible=true").count()) === 0, `${what}: the column beside the canvas, nothing over it`);
    await h.shot(`tap-${id.split("-")[0]}-${id.slice(-2)}`);
    await close();
  }

  // two taps: once, and nothing in the window is pressed by them
  await load();
  { const at = await middle(`lbl-out:${M}-o0`); await canvasAt(p, ...at); await p.mouse.click(...at); await p.mouse.click(...at); }
  await says(/Поставить downspout/);
  await settle(p);
  h.expect((await part(`${M}-o0`)).attrs.outletOnly === true && (await tid("toast").count()) === 0, "two taps on «O1» open its window — no downspout is put by them");
  await close();

  // a drag right after the tap: a drag
  await load();
  { const at = await middle(`mark-${M}-d0`), was = (await part(`${M}-d0`)).geom.atIn;
    await canvasAt(p, ...at);
    await p.mouse.click(...at);
    await p.mouse.move(...at); await p.mouse.down();
    for (let i = 1; i <= 8; i++) await p.mouse.move(at[0] + i * 6, at[1]);
    await p.mouse.up();
    await tid("toast").first().waitFor({ timeout: 4000 });
    h.expect(/D1 сдвинут/.test(await tid("toast").first().innerText()), "it went with the finger");
    await pastDoubleTap(p); await settle(p);
    if (!wide) h.expect((await tid("attr-panel").count()) === 0, "no window came over the drag");
    await p.waitForFunction(([k, q, v]) => JSON.parse(localStorage.getItem(k)).db.moduleData.gutters.elements.find((x) => x.id === q).geom.atIn !== v, [KEY, `${M}-d0`, was], { timeout: 5000 });
  }

  // the face side of a gutter with both ends in corners
  await load();
  /** the strokes to the house stand left (-1) or right (1) of the gutter */
  const houseAt = async () => Math.sign((await middle(`house-${M}-w1`))[0] - (await middle(`run-${M}-w1`))[0]);
  const house = async (side) => { for (let i = 0; i < 40 && (await houseAt()) !== side; i++) await settle(p, { quietMs: 100, maxMs: 400 }); return (await houseAt()) === side; };
  { const [x, y] = await middle(`run-${M}-w1`); await canvasAt(p, x, y + 30); await p.mouse.click(x, y + 30); }
  await tid("draw-selected").first().waitFor({ timeout: 4000 });
  if (!wide) { await pastDoubleTap(p); await tid("draw-summary").first().click(); }
  await says(/Повернуть лицевую сторону/);
  await tid("attr-face-flip").scrollIntoViewIfNeeded();
  await h.shot("gutter-face");
  const face0 = await houseAt();
  await tid("attr-face-flip").click();
  await sheetGone(p);
  await tid("toast").first().waitFor({ timeout: 4000 });
  h.expect(/Лицевая сторона повёрнута/.test(await tid("toast").first().innerText()), "the toast says it");
  h.expect(await house(-face0), "the house is on the other side");
  await h.shot("face-turned");
  await pressUndo(p, "Лицевая сторона");
  h.expect(await house(face0), "«Вернуть»: as it was");
};
