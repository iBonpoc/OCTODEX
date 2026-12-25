/**
 * e2e 4153 — «Новый чертёж» (#4153, founder 10.12: «когда я открываю новый чертеж… должны открыться обязательные вопросы»; spec
 * 33-gutters-canvas-ui «Новый чертёж спрашивает вид»). Every view.
 * - С1: a NEW drawing opens with the sheet «Новый чертёж»: the groups Gutter and Downspout, filled by the company's settings; Fascia and
 *   a round downspout picked → «Начать» → the line drawn is Fascia, the downspout put is round;
 * - С2: the same drawing opened again (`?m=`) asks nothing;
 * - С3: ✕ with no answer to the size leaves the drawing — nothing is made (#4402); С4: with the size answered — K-style of that size.
 * - #4402 (founder 14.12): the first question is «Какой размер, дюймов?» — 4–8″ and NO answer picked; «Начать» waits for it.
 * - #5314: the downspout is drawn as picked: Brown 2×3 on a White 6″ gutter (not the gutter's colour, not its 3×4).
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

  // С1: a new drawing asks first
  await h.go("/module/gutters/draw");
  await tid("draw-ask").waitFor({ timeout: 8000 });
  h.expect((await tid("draw-ask-run").count()) === 1 && (await tid("draw-ask-ds").count()) === 1, "the sheet has the groups Gutter and Downspout");
  h.expect((await p.getByTestId("draw-ask").locator("visible=true").getByTestId("attr-profile-k").getAttribute("aria-checked")) === "true", "filled by the company's settings: K-style");
  // #4402: the size question first, 4–8″, nothing picked; «Начать» does not answer until a size is
  h.expect(/Выберите размер|Pick a size|Elija/.test(await tid("draw-ask-size-pick-button").innerText()), "the size field says «pick a size»: nothing picked");
  h.expect(await tid("draw-ask-start").getByRole("button").isDisabled(), "«Начать» waits for the size");
  h.expect((await tid("draw-ask-size").count()) === 1 && (await p.getByTestId("draw-ask").locator("visible=true").getByTestId("attr-size").count()) === 0, "the size is asked once: no second size field below");
  await h.shot("ask");
  await tid("draw-ask-size-pick-button").click();
  const sizeItem = (sz) => p.locator(`[data-testid="draw-ask-size-pick-${sz}"], [data-testid="draw-ask-size-pick-picker-${sz}"]`).locator("visible=true");
  await sizeItem("4").first().waitFor({ timeout: 5000 });
  for (const sz of ["4", "5", "6", "7", "8"]) h.expect((await sizeItem(sz).count()) >= 1, `the size ${sz}″ is offered`);
  await sizeItem("4").first().click(); // the answer: 4″ — the field is asked once, before the profile (any profile has 4–8″)
  await pickAttr(p, "attr-profile", "fascia");
  await pickAttr(p, "attr-ds-kind", "roundPlain");
  await tid("draw-ask-start").getByRole("button").click();
  await sheetGone();
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.35, x0 = b.x + b.width * 0.15, x1 = b.x + b.width * 0.6;
  await stroke([x0, y], [x1, y]);
  await waitEls((xs) => xs.some((e) => e.kind === "run" && e.attrs.profile === "fascia" && e.attrs.size === "4"), "С1: the line drawn is Fascia, 4″ (the answer)");
  await pickTool(p, "ds");
  await p.mouse.click((x0 + x1) / 2, y + 2);
  await closeDsMenu(p);
  await waitEls((xs) => xs.some((e) => e.kind === "downspout" && e.attrs.shape === "round"), "С1: the downspout put is round");

  // С2: opened again — no question
  const url = new URL(p.url());
  h.expect(!!url.searchParams.get("m"), `the address names the measurement (${p.url()})`);
  await h.go(`${url.pathname}${url.search}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await tid("draw-story").waitFor({ timeout: 8000 });
  h.expect((await tid("draw-ask").count()) === 0, "С2: a drawing opened again asks nothing");

  // С3 (#4402, crm-review): ✕ with no size answered — the drawing is left, nothing is made (no dead end, no line without a size)
  const runs0 = (await els()).filter((e) => e.kind === "run").length;
  await h.go("/module/gutters/draw");
  await tid("draw-ask").waitFor({ timeout: 8000 });
  await p.getByTestId("sheet-panel").locator("visible=true").getByRole("button", { name: "Закрыть", exact: true }).click();
  await p.waitForFunction(() => !location.pathname.includes("/gutters/draw"), null, { timeout: 8000 });
  h.expect((await els()).filter((e) => e.kind === "run").length === runs0, "С3: left without an answer — no line was made");

  // С4: answered — «Начать»: the company's K-style of that size
  await h.go("/module/gutters/draw");
  await tid("draw-ask").waitFor({ timeout: 8000 });
  await pickAttr(p, "draw-ask-size-pick", "6");
  // #5314: the downspout's own answers — 2×3 and Brown
  const dsAsk = tid("draw-ask-ds");
  h.expect(/3×4/.test(await dsAsk.getByTestId("attr-ds-size-button").innerText()), "#5314: on 6″ the window shows 3×4 — what would be put");
  await pickAttr(p, "attr-ds-size", "2x3");
  await dsAsk.getByTestId("attr-color-button").scrollIntoViewIfNeeded();
  await dsAsk.getByTestId("attr-color-button").click();
  const brown = p.locator('[data-testid="attr-color-brown"], [data-testid="attr-color-picker-brown"]').locator("visible=true").first();
  await brown.waitFor({ timeout: 5000 });
  await brown.click();
  await brown.waitFor({ state: "hidden", timeout: 5000 });
  await tid("draw-ask-start").getByRole("button").click();
  await sheetGone();
  const n0 = (await els()).filter((e) => e.kind === "run").length;
  await stroke([x0, y], [x1, y]);
  await waitEls(new Function("xs", `return xs.filter((e) => e.kind === "run").length === ${n0 + 1} && xs.some((e) => e.kind === "run" && e.attrs.profile === "k" && e.attrs.size === "6")`), "С4: after the answer — the line is the company's K-style, 6″");
  const rects = async () => (await els()).filter((e) => e.kind === "downspout" && e.attrs.shape === "rect").length;
  const ds0 = await rects();
  await pickTool(p, "ds");
  await p.mouse.click((x0 + x1) / 2, y + 2);
  await closeDsMenu(p);
  await waitEls(new Function("xs", `const ds = xs.filter((e) => e.kind === "downspout" && e.attrs.shape === "rect"); return ds.length === ${ds0 + 1} && ds.every((e) => e.attrs.size === "2x3" && e.attrs.color === "brown");`), `#5314: one more downspout on the 6″ gutter (${ds0} + 1), every one Brown 2×3, as picked`);
};
