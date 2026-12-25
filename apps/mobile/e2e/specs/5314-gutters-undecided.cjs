/**
 * e2e 5314 — the gutter is not chosen yet (docs/specs/89-gutters-undecided.md §3, §5). Every view.
 * A lead → «Замер» → «Решить всё позже» → a run → «Готово»: the estimate is made, says «Сумма не посчитана», and is not sent — the main
 * action is «Выбрать …»; a price typed by hand on every line does not open the sending; the list of estimates has the words, no sum;
 * chosen in «Не выбрано» → the estimate is counted again: a sum, «Отправить», no mark on any line.
 * Finds things by testID / stored data; waits on what it checks.
 */
const { freeLead, autoEstimateOf, skipLength, openView, savedOnce, enableGutters, pickAttr } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.askNew = true; // the question is this spec's own (the runner switches it off for the others)

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db, KEY);
  const lines = async (id) => (await db()).estimates.find((e) => e.id === id).doc.options.flatMap((o) => o.lines);
  /** `fn(db, arg)` of the stored data comes true */
  const waitDb = (fn, arg, what) => p.waitForFunction(([k, f, x]) => new Function("db", "x", `return (${f})(db, x)`)((JSON.parse(localStorage.getItem(k) || "null") || {}).db, x), [KEY, fn.toString(), arg], { timeout: 9000 })
    .catch(() => h.expect(false, what));

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitDb((db) => !!db?.company?.modules?.gutters?.enabled, null, "the trial is on");
  const lead = freeLead(await db());
  await h.go(`/lead/${lead.id}`);
  await tid("module-gutters-measure").getByRole("button").click();
  await tid("draw-ask").waitFor({ timeout: 8000 });
  await tid("draw-ask-later").click();
  await tid("draw-ask-start").getByRole("button").click();
  await tid("draw-ask").waitFor({ state: "hidden", timeout: 5000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.4, x0 = b.x + b.width * 0.25, x1 = b.x + b.width * 0.7;
  await p.mouse.move(x0, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(x0 + ((x1 - x0) * i) / 12, y);
  await p.mouse.up();
  await skipLength(p);
  await savedOnce(p);
  await p.waitForFunction(() => new URL(location.href).searchParams.has("m"), null, { timeout: 9000 });
  const mid = new URL(p.url()).searchParams.get("m");
  await openView(p);
  const eid = await autoEstimateOf(p, mid);
  h.expect((await lines(eid)).some((l) => l.source?.open?.length), "the estimate's lines wait for the choice");

  await h.go(`/estimate/${eid}`);
  await tid("est-choose").first().waitFor({ timeout: 8000 });
  h.expect((await p.getByText("Сумма не посчитана", { exact: true }).locator("visible=true").count()) >= 1, "the estimate says «Сумма не посчитана»");
  h.expect((await tid("est-send").count()) === 0, "no «Отправить»: the main action is the choice");
  await h.shot("estimate-open");

  // a price typed by hand on every line — still not sent
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  for (const o of st.db.estimates.find((x) => x.id === eid).doc.options) for (const l of o.lines) l.unitPriceCents = 1500;
  await h.seed(KEY, st);
  await h.go(`/estimate/${eid}`);
  await tid("est-choose").first().waitFor({ timeout: 8000 });
  h.expect((await tid("est-send").count()) === 0 && (await tid("sign-check-force").count()) === 0, "a price by hand opens neither the sending nor the signature");
  await h.go("/estimates");
  await p.getByText("Сумма не посчитана").locator("visible=true").first().waitFor({ timeout: 8000 });
  await h.shot("estimates-list");

  // the editor has no total either
  await h.go(`/estimate/new?id=${eid}`);
  await p.getByText("Сумма не посчитана").locator("visible=true").first().waitFor({ timeout: 8000 });
  await h.shot("editor");
  // «Отправить» there: refused, «Всё равно» is not offered — the estimate stays a draft
  await tid("est-bar-send").first().click();
  await tid("send-check").first().waitFor({ timeout: 8000 });
  h.expect((await tid("send-check-force").count()) === 0, "the check offers no «Всё равно»");
  h.expect((await db()).estimates.find((e) => e.id === eid).status === "draft", "the estimate is not sent");
  await h.shot("send-refused");

  // chosen: counted again
  await h.go(`/estimate/${eid}`);
  await tid("est-choose").first().click();
  await tid("open-sheet").waitFor({ timeout: 8000 });
  await h.shot("choose");
  await pickAttr(p, "open-profile", "k");
  await pickAttr(p, "open-size", "5");
  await pickAttr(p, "open-color", "white");
  if (await tid("open-ds").count()) {
    await pickAttr(p, "open-ds-kind", "rectPlain");
    await pickAttr(p, "open-ds-size", "2x3");
    await pickAttr(p, "open-ds-color", "@run");
  }
  await tid("open-save").getByRole("button").click();
  await waitDb((db, id) => db.estimates.find((e) => e.id === id).doc.options.every((o) => o.lines.every((l) => !l.source?.open)), eid, "chosen: no line waits");
  await h.go(`/estimate/${eid}`);
  await tid("est-send").first().waitFor({ timeout: 8000 });
  h.expect((await p.getByText("Сумма не посчитана", { exact: true }).locator("visible=true").count()) === 0, "the sum is counted");
  await h.shot("estimate-chosen");
};
