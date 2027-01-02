/**
 * e2e 5314 — the gutter is not chosen yet (docs/specs/89-gutters-undecided.md §3, §5). Every view.
 * A lead → «Замер» → «Решить всё позже» → a run → «Готово»: the estimate is made, says «Сумма не посчитана», and is not sent — the main
 * action is «Выбрать …»; a price typed by hand on every line does not open the sending; the list of estimates has the words, no sum;
 * the check of the send leads to the choice; «Как у gutter» alone is not an answer; the colour alone — the toast says what is left, «Вернуть»
 * gives the measurement's state back; chosen in «Не выбрано» → the estimate is counted again: a sum, «Отправить», no mark on any line.
 * A sent estimate whose colour is chosen later stays sent.
 * #5571: a draft's screen is its editor — the module's plate over the lines, `est-open` in the bar without a button, the main step `est-choose`;
 * the signature is «⋯ → Подписать сейчас», the send sheet asked by the address (`?send=1`).
 * Finds things by testID / stored data; waits on what it checks.
 */
const { freeLead, autoEstimateOf, skipLength, openView, savedOnce, enableGutters, pickAttr, pressUndo, toggle3 } = require("../gutters.cjs");
const line = require("../estimateLine.cjs");
const { settle } = require("../settle.cjs");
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
  // the house in 3D of a gutter with nothing chosen (#5149 came in beside this): it is there, as long as drawn, said by its number
  const press3 = () => toggle3(p);
  await press3();
  await tid("draw-3d-surface").first().waitFor({ timeout: 5000 });
  h.expect((await p.evaluate(() => new Set([...document.querySelectorAll('[id^="three-gutter:"]')].map((e) => e.id)).size)) === 1, "3D: the one gutter with nothing chosen is drawn");
  const at3 = await p.evaluate(() => { const r = [...document.querySelectorAll('[id^="three-gutter:"]')].pop().getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await p.mouse.click(at3.x, at3.y);
  await p.waitForFunction(() => (document.getElementById("three-word")?.textContent ?? "").length > 0, null, { timeout: 3000 });
  const word3 = await p.evaluate(() => document.getElementById("three-word")?.textContent ?? "");
  const feet3 = await p.evaluate(([k, m]) => { const g = JSON.parse(localStorage.getItem(k)).db.moduleData.gutters; const e = g.elements.find((x) => x.measurementId === m && x.kind === "run"); return Math.hypot(e.geom.b[0] - e.geom.a[0], e.geom.b[1] - e.geom.a[1]) / 12; }, [KEY, mid]);
  const m3 = /^№\s*1\D+(\d+)′(?:\s*(\d+)″)?$/.exec(word3.trim());
  h.expect(!!m3 && Math.abs(Number(m3[1]) + Number(m3[2] ?? 0) / 12 - feet3) < 0.1, `3D: its number and its feet (${word3}; drawn ${feet3.toFixed(1)}′)`);
  await press3();
  await tid("draw-surface").first().waitFor({ timeout: 5000 });
  await openView(p);
  const eid = await autoEstimateOf(p, mid);
  h.expect((await lines(eid)).some((l) => l.source?.open?.length), "the estimate's lines wait for the choice");

  await h.go(`/estimate/${eid}`);
  await tid("est-choose").first().waitFor({ timeout: 8000 });
  h.expect((await p.getByText("Сумма не посчитана", { exact: true }).locator("visible=true").count()) >= 1, "the estimate says «Сумма не посчитана»");
  h.expect((await p.getByTestId(line.SEND).locator("visible=true").count()) === 0, "no «Отправить»: the main action is the choice");
  await tid("module-gutters-open").first().waitFor({ timeout: 8000 });
  await tid("est-open").first().waitFor({ timeout: 8000 });
  h.expect((await tid("est-open").first().getByRole("button").count()) === 0, "the line in the bar has no button of its own: the main one is the choice");
  await h.shot("estimate-open");

  // #5381 (merge of the new editor): the phone's bar says the words alone — no «Итого» cut to «И..» beside them
  if (h.layout.width < 600) {
    await line.open(h, eid);
    await tid("est-bar-total").first().waitFor({ timeout: 8000 });
    const said = (await tid("est-bar-total").first().innerText()).trim();
    h.expect(said === "Сумма не посчитана", `the bar's total: «${said}»`);
    await h.go(`/estimate/${eid}`);
    await tid("est-choose").first().waitFor({ timeout: 8000 });
  }

  // a price typed by hand on every line — still not sent
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  for (const o of st.db.estimates.find((x) => x.id === eid).doc.options) for (const l of o.lines) l.unitPriceCents = 1500;
  await h.seed(KEY, st);
  await h.go(`/estimate/${eid}`);
  await tid("est-choose").first().waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId(line.SEND).locator("visible=true").count()) === 0, "a price by hand opens no sending");
  await line.signNow(h);
  await tid("sign-choose").first().waitFor({ timeout: 8000 });
  h.expect((await tid("sign-check-force").count()) === 0, "a price by hand opens no signature");
  await h.go("/estimates");
  await p.getByText("Без суммы", { exact: true }).locator("visible=true").first().waitFor({ timeout: 8000 });
  // a phone: the line of sums is whole, the client's name too — on 390 and on the narrow 375
  const size = p.viewportSize();
  if (size.width < 700) {
    for (const width of [375, 390]) {
      await p.setViewportSize({ ...size, width });
      const whole = await p.waitForFunction(() => {
        const seen = (x) => x.getClientRects().length > 0 && getComputedStyle(x).visibility !== "hidden";
        const line = [...document.querySelectorAll('[data-testid="money-tiles"]')].find(seen);
        // every item is there: what does not fit is dropped from the end of the line
        if (!line || !["money-tile-estimates", "money-tile-noSum", "money-tile-waitReply"].every((id) => line.querySelector(`[data-testid="${id}"]`))) return false;
        const word = [...document.querySelectorAll("div,span")].find((x) => seen(x) && x.childElementCount === 0 && x.textContent === "Без суммы");
        const card = word?.closest('[data-testid^="est-row-"]');
        // the client's name and the word: neither is cut
        return !!card && [...card.querySelectorAll("div,span")].filter((x) => x.childElementCount === 0 && (x === word || x.getBoundingClientRect().top <= word.getBoundingClientRect().bottom) && x.textContent).every((x) => x.scrollWidth <= x.clientWidth + 1);
      }, null, { timeout: 8000 }).then(() => true, () => false);
      h.expect(whole, `${width}: the sums' line and the row are whole`);
      await h.shot(`estimates-list-${width}`);
    }
    await p.setViewportSize(size);
  } else await h.shot("estimates-list");

  // the editor has no total either
  await line.open(h, eid);
  await p.getByText("Сумма не посчитана").locator("visible=true").first().waitFor({ timeout: 8000 });
  await tid("est-open").first().waitFor({ timeout: 8000 });
  h.expect((await p.getByText(/\$0\.00/).locator("visible=true").count()) === 0, "no «$0.00» of what is not chosen");
  await h.shot("editor");
  // «Как увидит клиент»: not chosen, no sum — as on the estimate's own screen
  await line.editorMenu(h, "est-menu-client");
  await tid("est-client-view").getByTestId("est-client-total").waitFor({ timeout: 8000 });
  await settle(p);
  const seen = await tid("est-client-view").innerText();
  h.expect(/Not chosen/.test(seen) && !/\$0(\.00)?\b/.test(seen) && !/\$/.test(await tid("est-client-view").getByTestId("est-client-total").innerText()), "the client's view: «Not chosen», no $0.00, no total");
  await h.shot("client-view");
  await tid("est-client-view").getByTestId("sheet-close").click();
  await p.getByTestId("est-client-view").waitFor({ state: "detached", timeout: 5000 });
  // «Отправить» there: refused, «Всё равно» is not offered — the estimate stays a draft
  h.expect((await tid("est-bar-send").count()) === 0, "the draft has no «Отправить» while something is not chosen");
  await h.go(`/estimate/${eid}?send=1`);
  await tid("send-check").first().waitFor({ timeout: 8000 });
  h.expect((await tid("send-check-force").count()) === 0, "the check offers no «Всё равно»");
  h.expect((await db()).estimates.find((e) => e.id === eid).status === "draft", "the estimate is not sent");
  await tid("send-check-choose").first().waitFor({ timeout: 5000 });
  await tid("send-check-choose").first().getByRole("button").click({ trial: true }); // the sheet stands still
  await h.shot("send-refused");

  // chosen: counted again
  await h.go(`/estimate/${eid}`);
  const status = async () => (await db()).moduleData.gutters.measurements.find((m) => m.id === mid).status;
  h.expect((await status()) === "ready", "the measurement is in step with its estimate");
  await p.evaluate(() => {
    const on = () => {
      const c = [...document.querySelectorAll('[data-testid="draw-summary"]')].find((x) => x.getClientRects().length);
      const e = [...document.querySelectorAll('[data-testid="draw-surface"]')].find((x) => x.getClientRects().length);
      const head = [...document.querySelectorAll('[data-testid="draw-back"]')].find((x) => x.getClientRects().length);
      if (c && head) window.__compass5314 = window.__compass5314 !== false && !!e && c.getBoundingClientRect().top >= head.getBoundingClientRect().bottom;
      requestAnimationFrame(on);
    };
    on();
  });
  await tid("est-choose").first().click();
  // the canvas under the window: the drawing is there, and the plate never over the header's buttons, from its first frame
  await p.waitForFunction(() => window.__compass5314 !== undefined, null, { timeout: 8000 });
  await tid("open-sheet").waitFor({ timeout: 8000 });
  await tid("draw-svg").waitFor({ timeout: 8000 });
  await settle(p);
  h.expect(await p.evaluate(() => window.__compass5314), "the compass is under the header whenever it is shown");
  await h.shot("choose");
  // the colour alone: saved, the toast says the truth; «Вернуть» gives the choice and the measurement's state back
  await pickAttr(p, "open-color", "brown");
  await tid("open-save").getByRole("button").click();
  await p.getByText(/^Цвет выбран, осталось: /).locator("visible=true").first().waitFor({ timeout: 8000 });
  await h.shot("colour-chosen");
  await waitDb((db, id) => db.moduleData.gutters.elements.every((x) => x.measurementId !== id || !/color/.test(x.attrs.tbd || "")), mid, "the colour is in the drawing");
  await pressUndo(p, "Цвет выбран");
  await waitDb((db, id) => db.moduleData.gutters.measurements.find((m) => m.id === id).status === "ready" && db.moduleData.gutters.elements.some((x) => x.measurementId === id && /color/.test(x.attrs.tbd || "")), mid, "«Вернуть»: open again, the measurement as it was");
  await h.go(`/estimate/${eid}`);
  await tid("est-choose").first().click();
  await tid("open-sheet").waitFor({ timeout: 8000 });
  await pickAttr(p, "open-profile", "k");
  await pickAttr(p, "open-size", "5");
  await pickAttr(p, "open-color", "white");
  if (await tid("open-ds").count()) {
    await pickAttr(p, "open-ds-kind", "rectPlain"); // i18n-old: ok
    await pickAttr(p, "open-ds-size", "2x3");
    await pickAttr(p, "open-ds-color", "@run");
  }
  await tid("open-save").getByRole("button").click();
  await waitDb((db, id) => db.estimates.find((e) => e.id === id).doc.options.every((o) => o.lines.every((l) => !l.source?.open)), eid, "chosen: no line waits");
  await h.go(`/estimate/${eid}`);
  await p.getByTestId(line.SEND).locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await p.getByText("Сумма не посчитана", { exact: true }).locator("visible=true").count()) === 0, "the sum is counted");
  h.expect((await lines(eid)).every((l) => !l.source?.gone), "nothing is «нет в замере»");
  await h.shot("estimate-chosen");

  // sent with the colour open: the client chooses it — the drawing takes it, what the client has in hand stays sent
  const s2 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  Object.assign(s2.db.estimates.find((x) => x.id === eid), { status: "sent", sentAt: new Date().toISOString() });
  // …and a downspout with its colour open too
  const run = s2.db.moduleData.gutters.elements.find((x) => x.measurementId === mid && x.kind === "run");
  s2.db.moduleData.gutters.elements.push({ id: "5314d5d5-0000-4000-8000-000000000001", measurementId: mid, kind: "downspout", geom: { runId: run.id, atIn: 40 }, attrs: { shape: "rect", dsStyle: "plain", size: "2x3", material: "aluminum", finish: "painted", color: "white", heightIn: 120 }, confidence: "drawn" });
  for (const x of s2.db.moduleData.gutters.elements) if (x.measurementId === mid && x.attrs.color) Object.assign(x.attrs, { tbd: "color", tbdWork: `color=${x.attrs.color}`, color: "TBD" });
  await h.seed(KEY, s2);
  await h.go(`/estimate/${eid}`);
  await tid("module-gutters-open").getByRole("button").first().click();
  await tid("open-sheet").waitFor({ timeout: 8000 });
  // «Как у gutter» while the gutter's colour is open chooses nothing: the window stays and says what is missing
  await pickAttr(p, "open-ds-color", "@run");
  await tid("open-save").getByRole("button").click();
  await p.getByText("Сначала выберите цвет gutter").locator("visible=true").first().waitFor({ timeout: 5000 });
  await h.shot("choose-missing");
  await pickAttr(p, "open-color", "brown");
  await tid("open-save").getByRole("button").click();
  await waitDb((db, id) => db.moduleData.gutters.elements.some((x) => x.measurementId === id && x.attrs.color === "brown"), mid, "the drawing has the colour");
  await tid("module-gutters-stale").first().waitFor({ timeout: 8000 });
  h.expect((await db()).estimates.find((e) => e.id === eid).status === "sent", "the sent estimate is not made a draft");
  await h.shot("sent-colour-chosen");
};
