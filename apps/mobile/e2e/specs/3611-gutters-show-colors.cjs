/**
 * e2e 3611 — «Показать цвета клиенту» (#3611; founder 02.12: «из меню троеточие на чертеже — подходит»; «такой же… и наоборот»). Every view.
 * ДАНО a drawing with a gutter and a downspout. КОГДА «⋯ → Show colors to client» — ТОГДА the sheet in the CLIENT's language (a draft
 * without a client: the company's, English — rule 7, #3646) with «Gutters | Downspouts» and the arc. КОГДА the client chooses for Gutters —
 * ТОГДА it goes on to Downspouts and «Same as Gutters · <colour>» is there; pressed — both chosen. КОГДА «Done» — ТОГДА the gutter and the
 * downspout have the colour, a toast with «Вернуть»; «Вернуть» — the colours as before. The second way in: the gutter's window →
 * «Цвет» → «Показать клиенту ›» first in the list — the same sheet.
 * Finds things by testID; waits on what it checks.
 */
const { skipLength, pressWhenStill, pressUndo, sheetGone, openProps } = require("../gutters.cjs");
const KEY = "octo.db.v5";
// the downspout the canvas puts by itself (#1246) — the showing colours it too
exports.autoDs = true;

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const elements = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt), KEY);
  const waitFor = async (ok, what, tries = 400) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r()))); v = await ok(); }
    h.expect(!!v, what);
  };

  await h.go("/company/modules");
  await tid("module-gutters-status").first().waitFor({ timeout: 8000 });
  const en = tid("module-gutters-enable");
  if (await en.count()) await en.first().getByRole("button").click();
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 8000 });

  // a gutter and a downspout at its end
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.4;
  await p.mouse.move(b.x + b.width * 0.2, y);
  await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(b.x + b.width * (0.2 + (0.5 * i) / 10), y);
  await p.mouse.up();
  await skipLength(p);
  await waitFor(async () => (await elements()).some((e) => e.kind === "run") && (await elements()).some((e) => e.kind === "downspout"), "the gutter and its downspout are saved");
  const before = (await elements()).find((e) => e.kind === "run").attrs.color;

  // «⋯ → Show colors to client»
  await pressWhenStill(tid("draw-who").getByRole("button"));
  await p.getByTestId("draw-who-show").locator("visible=true").first().click();
  await tid("show-colors").waitFor({ timeout: 5000 });
  h.expect(/Pick your colors/.test(await p.locator("body").innerText()), "the sheet speaks the client's language (no client: the company's, English)");
  await h.shot("sheet");

  // the client chooses for Gutters: the centre colour, «Choose …»
  await tid("show-arc-gutters").waitFor({ timeout: 5000 });
  // the arc opens at the first colour — the drawing's own white: two colours on (the web's arrows step the arc)
  const said = async () => ((await tid("show-arc-gutters-row").getAttribute("aria-valuetext")) || "").split(",")[0].trim();
  const first = await said();
  await tid("show-arc-gutters-row").focus();
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("ArrowRight");
  await waitFor(async () => (await said()) !== first, "the arc turned");
  const colour = await said();
  await tid("show-arc-gutters-choose").click();
  // on to Downspouts, «Same as Gutters · <colour>» there
  await tid("show-arc-downspouts").waitFor({ timeout: 5000 });
  await tid("show-same").waitFor({ timeout: 5000 });
  h.expect((await tid("show-same").innerText()).includes(`Same as Gutters · ${colour}`), `«Same as Gutters · ${colour}» (${await tid("show-same").innerText()})`);
  await h.shot("same-as");
  await tid("show-same").getByRole("button").click();
  await waitFor(async () => (await tid("show-same").count()) === 0, "the same now: no button");
  h.expect((await tid("show-summary").innerText()).split(colour).length === 3, `both chosen (${await tid("show-summary").innerText()})`);

  // «Done»: the drawing takes them, a toast with «Вернуть»
  await tid("show-done").getByRole("button").click();
  await sheetGone(p);
  // the colour is stored by its id (a built-in colour) or its name (the company's own): a new one, the same for the gutter and the downspout
  await waitFor(async () => { const r = (await elements()).find((e) => e.kind === "run"); return !!r && r.attrs.color !== before && r.attrs.finish === "painted"; }, "the gutter has the client's colour");
  const now = (await elements()).find((e) => e.kind === "run").attrs.color;
  h.expect((await elements()).filter((e) => e.kind === "downspout").every((e) => e.attrs.color === now), `the downspout too (${now})`);
  await tid("toast").filter({ hasText: /Цвета клиента записаны/ }).waitFor({ timeout: 5000 });
  await pressUndo(p);
  await waitFor(async () => (await elements()).find((e) => e.kind === "run").attrs.color === before, "«Вернуть»: the colour as before");

  // the second way in: the gutter's window → «Цвет» → «Показать клиенту ›» (first in the list, ColorField topAction)
  if (h.layout.width <= 390 && !(await tid("attr-panel").count())) await openProps(p);
  await tid("attr-panel").waitFor({ timeout: 5000 });
  await tid("attr-color").getByRole("button").first().click();
  await tid("attr-color-show").waitFor({ timeout: 5000 });
  h.expect(/Показать клиенту/.test(await tid("attr-color-show").innerText()), "«Показать клиенту ›» first in the colour list (the contractor's words)");
  await h.shot("colour-list");
  await tid("attr-color-show").click();
  await tid("show-colors").waitFor({ timeout: 8000 });
  h.expect((await tid("attr-color-picker").count()) === 0, "one sheet at a time: the list has gone");
};
