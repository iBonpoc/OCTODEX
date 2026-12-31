/**
 * e2e 4153 — «Новый чертёж» (#4153, founder 10.12: «когда я открываю новый чертеж… должны открыться обязательные вопросы»; spec
 * 33-gutters-canvas-ui «Новый чертёж спрашивает вид»). Every view.
 * - С1: a NEW drawing opens with the sheet «Новый чертёж»: Gutter and Downspout, nothing filled in, the material not asked; «Начать» with
 *   no answers shows what is missing (#5314); Fascia 4″ and a round downspout picked → drawn so;
 * - С2: the same drawing opened again (`?m=`) asks nothing;  С3: ✕ leaves the drawing — nothing is made (#4402);
 * - С4: the downspout is drawn as picked: Brown 2×3 on a White 6″ gutter (#5319);
 * - С5: «Решить всё позже» — drawn and stored as not chosen; the measurement's screen says so; «Не выбрано» answers for the whole drawing.
 * Finds things by testID / stored elements; waits on what it checks.
 */
const { skipLength, closeDsMenu, pickAttr, enableGutters, pickTool } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.askNew = true; // the question is this spec's own (the runner switches it off for the others)

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const els = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt), KEY);
  const waitEls = (fn, what) => p.waitForFunction(([k, f]) => new Function("xs", `return (${f})(xs)`)(((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt)), [KEY, fn.toString()], { timeout: 8000 })
    .catch(async () => h.expect(false, `${what}: ${JSON.stringify((await els()).map((e) => ({ kind: e.kind, attrs: e.attrs })))}`));
  const stroke = async (a, b) => {
    await pickTool(p, "line");
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12);
    await p.mouse.up();
    await skipLength(p);
  };
  const sheetGone = () => p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="draw-ask"]')].some((e) => e.getClientRects().length > 0), null, { timeout: 5000 });

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });

  const start = () => tid("draw-ask-start").getByRole("button").click();
  const box = async () => {
    const b = await p.getByTestId("draw-surface").boundingBox();
    return { y: b.y + b.height * 0.35, x0: b.x + b.width * 0.15, x1: b.x + b.width * 0.6 };
  };
  const ask = async () => {
    await h.go("/module/gutters/draw");
    await tid("draw-ask").waitFor({ timeout: 8000 });
  };

  // С1: a new drawing asks everything, nothing filled in; «Начать» is always on and shows what is missing
  await ask();
  h.expect((await tid("open-run").count()) === 1 && (await tid("open-ds").count()) === 1, "the sheet has the groups Gutter and Downspout");
  h.expect((await p.getByTestId("draw-ask").locator("visible=true").locator('[aria-checked="true"]').count()) === 0, "nothing is picked for the person");
  h.expect(/Aluminum/.test(await tid("draw-ask-material").innerText()), "the material is not asked: a quiet line from the settings");
  h.expect(!(await tid("draw-ask-start").getByRole("button").isDisabled()), "«Начать» is always on");
  await h.shot("ask");
  await start();
  await p.getByText("Выберите или «Решим позже»", { exact: true }).locator("visible=true").first().waitFor({ timeout: 5000 });
  h.expect((await tid("draw-ask").count()) === 1, "with no answers the window stays and shows what to choose");
  await h.shot("ask-errors");
  await pickAttr(p, "open-profile", "fascia");
  await pickAttr(p, "open-size", "4");
  await pickAttr(p, "open-color", "white");
  await pickAttr(p, "open-ds-kind", "roundPlain"); // i18n-old: ok
  await pickAttr(p, "open-ds-size", "3");
  await pickAttr(p, "open-ds-color", "@run");
  await start();
  await sheetGone();
  let { y, x0, x1 } = await box();
  await stroke([x0, y], [x1, y]);
  await waitEls((xs) => xs.some((e) => e.kind === "run" && e.attrs.profile === "fascia" && e.attrs.size === "4" && !e.attrs.tbd), "С1: the line drawn is Fascia, 4″ (the answer)");
  await pickTool(p, "ds");
  await p.mouse.click((x0 + x1) / 2, y + 2);
  await closeDsMenu(p);
  await waitEls((xs) => xs.some((e) => e.kind === "downspout" && e.attrs.shape === "round" && e.attrs.color === "white"), "С1: the downspout put is round, its gutter's colour");
  h.expect((await tid("draw-open").count()) === 0, "everything is chosen: no «Не выбрано»");

  // С2: opened again — no question
  const url = new URL(p.url());
  h.expect(!!url.searchParams.get("m"), `the address names the measurement (${p.url()})`);
  await h.go(`${url.pathname}${url.search}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await tid("draw-story").waitFor({ timeout: 8000 });
  h.expect((await tid("draw-ask").count()) === 0, "С2: a drawing opened again asks nothing");

  // С3 (#4402, crm-review): ✕ — the drawing is left, nothing is made
  const runs0 = (await els()).filter((e) => e.kind === "run").length;
  await ask();
  await p.getByTestId("sheet-panel").locator("visible=true").getByRole("button", { name: "Закрыть", exact: true }).click();
  await p.waitForFunction(() => !location.pathname.includes("/gutters/draw"), null, { timeout: 8000 });
  h.expect((await els()).filter((e) => e.kind === "run").length === runs0, "С3: left without an answer — no line was made");

  // С4: the downspout's own answers — 2×3 and Brown on a White 6″ K-Style
  await ask();
  await pickAttr(p, "open-profile", "k");
  await pickAttr(p, "open-size", "6");
  await pickAttr(p, "open-color", "white");
  await pickAttr(p, "open-ds-kind", "rectPlain"); // i18n-old: ok
  await pickAttr(p, "open-ds-size", "2x3");
  await pickAttr(p, "open-ds-color", "brown");
  await start();
  await sheetGone();
  const n0 = (await els()).filter((e) => e.kind === "run").length;
  ({ y, x0, x1 } = await box());
  await stroke([x0, y], [x1, y]);
  await waitEls(new Function("xs", `return xs.filter((e) => e.kind === "run").length === ${n0 + 1} && xs.some((e) => e.kind === "run" && e.attrs.profile === "k" && e.attrs.size === "6")`), "С4: the line is K-style, 6″");
  const rects = async () => (await els()).filter((e) => e.kind === "downspout" && e.attrs.shape === "rect").length;
  const ds0 = await rects();
  await pickTool(p, "ds");
  await p.mouse.click((x0 + x1) / 2, y + 2);
  await closeDsMenu(p);
  await waitEls(new Function("xs", `const ds = xs.filter((e) => e.kind === "downspout" && e.attrs.shape === "rect"); return ds.length === ${ds0 + 1} && ds.every((e) => e.attrs.size === "2x3" && e.attrs.color === "brown");`), `#5314: one more downspout on the 6″ gutter (${ds0} + 1), every one Brown 2×3, as picked`);

  // С5 (#5314): «Решить всё позже» — drawn at once; what is stored says TBD, never a working value; «Выбрать» answers for the whole drawing
  await ask();
  await tid("draw-ask-later").click();
  await h.shot("ask-later");
  await start();
  await sheetGone();
  ({ y, x0, x1 } = await box());
  await stroke([x0, y], [x1, y]);
  await waitEls((xs) => xs.some((e) => e.kind === "run" && e.attrs.tbd === "profile size color" && e.attrs.size === "TBD" && e.attrs.color === "TBD"), "С5: the line is stored as not chosen");
  await tid("draw-open").first().waitFor({ timeout: 5000 });
  await h.shot("draw-open");
  const mid = new URL(p.url()).searchParams.get("m");
  // the measurement's screen says it too, with no working value and no sum
  await h.go(`/module/gutters/view?m=${encodeURIComponent(mid)}`);
  await tid("view-open").first().waitFor({ timeout: 8000 });
  h.expect((await tid("view-total-noprice").count()) === 0, "С5: not «нет цены» — the choice is what is missing");
  await h.shot("view-open");
  await h.go(`/module/gutters/draw?m=${encodeURIComponent(mid)}&choose=1`);
  await tid("open-sheet").waitFor({ timeout: 8000 });
  await tid("open-save").getByRole("button").click();
  await p.getByText("Выберите", { exact: true }).locator("visible=true").first().waitFor({ timeout: 5000 });
  await h.shot("choose-errors");
  await pickAttr(p, "open-profile", "k");
  await pickAttr(p, "open-size", "5");
  await pickAttr(p, "open-color", "brown");
  await tid("open-save").getByRole("button").click();
  await waitEls((xs) => !xs.some((e) => e.kind === "run" && e.attrs.tbd) && xs.some((e) => e.kind === "run" && e.attrs.profile === "k" && e.attrs.size === "5" && e.attrs.color === "brown"), "С5: chosen for the whole drawing — no mark is left");
};
