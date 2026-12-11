/**
 * e2e 4153 — «Новый чертёж» (#4153, founder 10.12: «когда я открываю новый чертеж… должны открыться обязательные вопросы»; spec
 * 33-gutters-canvas-ui «Новый чертёж спрашивает вид»). Every view.
 * - С1: a NEW drawing opens with the sheet «Новый чертёж»: the groups Gutter and Downspout, filled by the company's settings; Fascia and
 *   a round downspout picked → «Начать» → the line drawn is Fascia, the downspout put is round;
 * - С2: the same drawing opened again (`?m=`) asks nothing;
 * - С3: Esc (as ✕) with no edit closes it — the drawing goes on with the company's gutter (K-style).
 * Finds things by testID / stored elements; waits on what it checks.
 */
const { skipLength, closeDsMenu, pickAttr, enableGutters } = require("../gutters.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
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
  await h.shot("ask");
  await pickAttr(p, "attr-profile", "fascia");
  await pickAttr(p, "attr-ds-kind", "roundPlain");
  await tid("draw-ask-start").getByRole("button").click();
  await sheetGone();
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.35, x0 = b.x + b.width * 0.15, x1 = b.x + b.width * 0.6;
  await stroke([x0, y], [x1, y]);
  await waitEls((xs) => xs.some((e) => e.kind === "run" && e.attrs.profile === "fascia"), "С1: the line drawn is Fascia");
  await tid("draw-tool-ds").getByRole("button").click();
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

  // С3: ✕ with no edit — closed, the company's gutter
  await h.go("/module/gutters/draw");
  await tid("draw-ask").waitFor({ timeout: 8000 });
  await pressEscUntilClosed(p, p.getByTestId("draw-ask").locator("visible=true")); // ✕, the swipe and Esc go one way (useSheetClose)
  await sheetGone();
  const n0 = (await els()).filter((e) => e.kind === "run").length;
  await stroke([x0, y], [x1, y]);
  await waitEls(new Function("xs", `return xs.filter((e) => e.kind === "run").length === ${n0 + 1} && xs.some((e) => e.kind === "run" && e.attrs.profile === "k")`), "С3: ✕ — the line is the company's K-style");
};
