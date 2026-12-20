/**
 * e2e 167 — C5b «замер изменился после сметы» (docs/specs/33-gutters-estimate.md П23.11). Every view.
 * The module answers the core through the registry (ModuleDef.estimateNotes); the core never knows a measurement.
 * - a lead → «Замер» → a run → «Смета»: the estimate has no word (the drawing is as estimated);
 * - another run on the canvas (the measurement is a draft again) → the estimate shows «Замер изменился после сметы»;
 *   «Отправить клиенту» and «PDF» ask first («Проверьте», «Всё равно …» — not a stop);
 * - the lead: «Сейчас» — «Обновить смету» with why under it «Замер изменился после сметы» (#4493);
 * - «Обновить из замера» → the review's «Перенести изменения в смету» → the same estimate, the quantity grew, the word is gone.
 * - #536 (П23.8б): a module line deleted in the editor («⋯ → Удалить», «Готово») does not come back at the next update
 *   (another run → «Обновить из замера» → «Перенести»), while the gutter line takes the new quantity.
 * Finds things by testID; waits on what it checks (CHECKS §9).
 */
const { estMore, estAct, estHas } = require("../estimateMenu.cjs");
const line = require("../estimateLine.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
const { freeLead, autoEstimateOf, skipLength, openView, savedOnce, enableGutters } = require("../gutters.cjs");
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const waitFor = async (ok, what, tries = 60) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await p.waitForTimeout(150); v = await ok(); }
    h.expect(!!v, what);
  };
  const drawRun = async (at) => {
    const b = await p.getByTestId("draw-surface").boundingBox();
    const y = b.y + b.height * at;
    const a = [b.x + b.width * 0.25, y], z = [b.x + b.width * 0.7, y];
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((z[0] - a[0]) * i) / 12, y);
    await p.mouse.up();
    await skipLength(p);
  };
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db, DB_KEY);
  const gutters = async () => (await db())?.moduleData?.gutters ?? { measurements: [], elements: [] };
  const ofM = (l, mid) => l.source && l.source.module === "gutters" && l.source.measurementId === mid;
  const estimatesOf = async (mid) => ((await db())?.estimates ?? []).filter((e) => (e.doc?.options ?? []).some((o) => o.lines.some((l) => ofM(l, mid))));
  const lineOf = async (estimateId, lineId) => {
    const e = ((await db())?.estimates ?? []).find((x) => x.id === estimateId);
    return e?.doc?.options?.[0]?.lines?.find((l) => l.id === lineId);
  };

  await h.go("/today");
  const lead = freeLead(await db()); // #3027: no open estimate of its own — «Готово» makes a new one
  h.expect(!!lead, "the demo has a lead");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitFor(async () => !!(await db())?.company?.modules?.gutters?.enabled, "the trial is on");

  // a measurement and its estimate
  await h.go(`/lead/${lead.id}`);
  await tid("module-gutters-measure").getByRole("button").click();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await drawRun(0.4);
  await savedOnce(p); // saved into the phone (no cloud mark any more, #1274)
  await waitFor(() => !!new URL(p.url()).searchParams.get("m"), "saved: the address names the measurement");
  const mid = new URL(p.url()).searchParams.get("m");
  // «Готово» → «Просмотр замера» → «Сделать смету» (#698 #699)
  await openView(p);
  // #3027: «Готово» made the estimate by itself
  const eid = await autoEstimateOf(p, mid);
  await waitFor(async () => (await gutters()).measurements.some((m) => m.id === mid && m.status === "ready"), "the measurement is ready");

  // hand prices on every line (the demo price list has no gutter items: «нет цены» would stop the send — C5, e2e 164)
  await p.evaluate(({ k, id }) => {
    const st = JSON.parse(localStorage.getItem(k));
    const e = st.db.estimates.find((x) => x.id === id);
    for (const o of e.doc.options) for (const l of o.lines) l.unitPriceCents = (l.unitPriceCents || 0) + 100;
    localStorage.setItem(k, JSON.stringify(st));
  }, { k: DB_KEY, id: eid });

  // nothing changed: no word on the estimate
  await h.go(`/estimate/${eid}`);
  await estMore(p);
  h.expect((await tid("module-gutters-stale").count()) === 0, "no «Замер изменился» while the drawing is as estimated");

  // the drawing changes after the estimate
  await h.go(`/module/gutters/view?m=${encodeURIComponent(mid)}`);
  await tid("view-action-open").waitFor({ timeout: 8000 });
  await h.go(`/module/gutters/draw?m=${encodeURIComponent(mid)}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await drawRun(0.6);
  // left WITHOUT «Готово» (a draft follows the drawing by itself only on «Готово», #3027): the estimate is behind the drawing
  await waitFor(async () => (await gutters()).measurements.some((m) => m.id === mid && m.status === "draft"), "the measurement changed");
  await h.go(`/module/gutters/view?m=${encodeURIComponent(mid)}`);
  await tid("view-action-update").waitFor({ timeout: 8000 });
  h.expect((await tid("view-stale").count()) === 1, "the review says the drawing changed after the estimate");
  // #4493: on the lead, «Сейчас» gives the module's step «Обновить смету» and says why under it
  await h.go(`/lead/${lead.id}`);
  await tid("lead-next-module-update").waitFor({ timeout: 8000 });
  h.expect(/Замер изменился после сметы/.test(await p.locator('[data-testid="lead-now"], [data-testid="lead-bar-hint"]').locator("visible=true").first().innerText()), `the step says why: ${await p.locator('[data-testid="lead-now"], [data-testid="lead-bar-hint"]').locator("visible=true").first().innerText()}`);
  await waitFor(async () => (await gutters()).measurements.some((m) => m.id === mid && m.status === "draft"), "the measurement changed");
  const g = (await estimatesOf(mid))[0].doc.options[0].lines.find((l) => ofM(l, mid) && l.source.section === "gutter");
  const q1 = Number(g.quantity);

  // the estimate says so; sending and the PDF ask first
  await h.go(`/estimate/${eid}`);
  await tid("module-gutters-stale").waitFor({ timeout: 8000 });
  // on site: the client signs what they would get by link — the same question first (DS #2350: the section «Подпись на месте»
  // of the estimate's strip `estimate-screen-sections`; the main step «Отправить» stands in «Смета»)
  await tid("estimate-screen-sections-sign").click();
  await tid("sign-check-module").waitFor({ timeout: 8000 });
  h.expect((await tid("sign-check-force").count()) === 1, "on-site signing: «Всё равно» (not a stop)");
  await h.shot("stale");
  await tid("estimate-screen-sections-doc").click();
  await tid("est-send").click(); // the MainStep: its testID is on the button itself
  await tid("send-check-module").waitFor({ timeout: 8000 });
  h.expect((await tid("send-check-review").count()) === 1, "«Проверьте перед отправкой», not a stop");
  for (const k of ["noPrice", "testPrice", "gone"]) h.expect((await tid(`send-check-${k}`).count()) === 0, `no ${k}: the word alone holds the send`);
  h.expect((await tid("send-copy").count()) === 0, "the send waits for «Всё равно отправить»");
  await h.shot("send-check");
  await tid("send-check-force").getByRole("button").click();
  await waitFor(async () => (await tid("send-copy").count()) === 1, "«Всё равно отправить» opens the send");
  await pressEscUntilClosed(p);
  await h.go(`/estimate/${eid}`);
  await estAct(p, "pdf");
  await tid("pdf-check-module").waitFor({ timeout: 8000 });
  await p.evaluate(() => {
    window.__pdf = null;
    const add = document.body.appendChild.bind(document.body);
    document.body.appendChild = (el) => {
      const r = add(el);
      if (el.tagName === "IFRAME") el.contentWindow.print = () => { window.__pdf = el.contentDocument.documentElement.outerHTML; };
      return r;
    };
  });
  await tid("pdf-check-force").getByRole("button").click();
  await p.waitForFunction(() => !!window.__pdf, null, { timeout: 5000 });

  // «Обновить из замера» → the review's «Перенести изменения в смету»: the same estimate, the quantity grows, the word is gone
  await h.go(`/estimate/${eid}`);
  await tid("module-gutters-stale-update").getByRole("button").click();
  // the review asks first: an estimate is changed only by a press (opening a link never writes)
  await tid("view-estimate-ask").waitFor({ timeout: 8000 });
  h.expect(Number((await lineOf(eid, g.id))?.quantity) === q1, "the link alone changed nothing: the quantity is the one before");
  await tid("view-estimate-ask-action").getByRole("button").click();
  await p.waitForURL(/\/estimate\/new\?id=/, { timeout: 8000 });
  h.expect(new URL(p.url()).searchParams.get("id") === eid, "the same estimate");
  await waitFor(async () => Number((await lineOf(eid, g.id))?.quantity) > q1, "the quantity grew");
  await waitFor(async () => (await gutters()).measurements.some((m) => m.id === mid && m.status === "ready"), "ready again");
  h.expect((await estimatesOf(mid)).length === 1, "one estimate of the measurement");
  await h.go(`/estimate/${eid}`);
  await estMore(p);
  h.expect((await tid("module-gutters-stale").count()) === 0, "the word is gone after the update");

  // #536 С1: a module line deleted by hand stays deleted at the next «Обновить»
  const lines1 = (await estimatesOf(mid))[0].doc.options[0].lines.filter((l) => ofM(l, mid));
  const victim = lines1.find((l) => l.source.section !== "gutter");
  h.expect(!!victim, "the estimate has a module line besides the gutter");
  const q2 = Number((await lineOf(eid, g.id))?.quantity);
  await h.go(`/estimate/new?id=${encodeURIComponent(eid)}`);
  await tid(`est-line-${victim.id}`).first().waitFor({ timeout: 8000 });
  await line.menu(h, victim.id);
  await tid(`est-act-delete-${victim.id}`).first().click();
  await p.waitForFunction((id) => !document.querySelector(`[data-testid="est-line-${id}"]`), victim.id, { timeout: 3000 });
  await line.save(h);
  await waitFor(async () => !(await lineOf(eid, victim.id)), "the deletion is saved");
  await h.go(`/module/gutters/draw?m=${encodeURIComponent(mid)}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await drawRun(0.8);
  await waitFor(async () => (await gutters()).measurements.some((m) => m.id === mid && m.status === "draft"), "the measurement changed again");
  await h.go(`/estimate/${eid}`);
  await tid("module-gutters-stale-update").getByRole("button").click();
  await tid("view-estimate-ask-action").getByRole("button").click();
  await p.waitForURL(/\/estimate\/new\?id=/, { timeout: 8000 });
  await waitFor(async () => Number((await lineOf(eid, g.id))?.quantity) > q2, "the gutter line took the new quantity");
  const lines2 = (await estimatesOf(mid))[0].doc.options[0].lines.filter((l) => ofM(l, mid));
  h.expect(!lines2.some((l) => l.source.key === victim.source.key), `the deleted part is not back (${victim.source.key})`);

  // #4839 (founder 19.12, #4832): the order the person put the measurement's lines in stays at the next «Перенести изменения» (the drag itself —
  // e2e 304): the module's last line dragged above the first by the gesture, the drawing changes again, the update — the same order, a new part at the end
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), "octo.db.v5");
  const o3 = raw.db.estimates.find((e) => e.id === eid).doc.options[0];
  const at = o3.lines.map((l, i) => (ofM(l, mid) ? i : -1)).filter((i) => i >= 0);
  // the gutter line (the earliest group) is taken out of the estimate AND out of what the section remembers: the next update brings it back as a NEW part
  const early = at.map((i) => o3.lines[i]).find((l) => l.source.section === "gutter");
  h.expect(!!early, "the estimate has a line of the earliest group (the gutter)");
  o3.lines = o3.lines.filter((l) => l.id !== early.id);
  const mod3 = (o3.sections || []).find((x) => x.kind === "module");
  if (mod3 && Array.isArray(mod3.keys)) mod3.keys = mod3.keys.filter((k) => k !== early.source.key);
  await h.seed("octo.db.v5", raw);
  // the order is put by hand, with the GESTURE (the shared drag of e2e 304): the second of the measurement's lines goes above the first, then «Готово» saves
  await h.go(`/estimate/new?id=${encodeURIComponent(eid)}`);
  const mine0 = (await estimatesOf(mid))[0].doc.options[0].lines.filter((l) => ofM(l, mid));
  const firstId = mine0[0].id, lastId = mine0[1].id; // the second one goes above the first (neighbours: both stay in the view at 390)
  await tid(`est-line-${firstId}`).waitFor({ timeout: 8000 });
  const drag = require("../estimateDrag.cjs").makeDrag(h, line);
  await line.toMiddle(h, await line.grip(h, `l:${lastId}`));
  await drag(`l:${lastId}`, async () => (await tid(`est-line-${firstId}`).boundingBox()).y + 2);
  await p.waitForFunction(([a, b]) => { const ids = [...document.querySelectorAll('[data-testid^="est-line-"]')].filter((e) => e.getClientRects().length > 0).map((e) => e.getAttribute("data-testid").replace("est-line-", "")); return ids.indexOf(a) >= 0 && ids.indexOf(a) < ids.indexOf(b); }, [lastId, firstId], { timeout: 5000 });
  await line.save(h);
  const idsTurned = (await waitFor(async () => (await estimatesOf(mid))[0].doc.options[0].lines.filter((l) => ofM(l, mid)).some((l, i, all) => l.id === lastId && i < all.findIndex((x) => x.id === firstId)), "the hand order is saved"), (await estimatesOf(mid))[0].doc.options[0].lines.filter((l) => ofM(l, mid)).map((l) => l.id));
  const q3 = Number((await lineOf(eid, g.id))?.quantity);
  await h.go(`/module/gutters/draw?m=${encodeURIComponent(mid)}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await drawRun(0.6);
  await waitFor(async () => (await gutters()).measurements.some((m) => m.id === mid && m.status === "draft"), "the measurement changed once more");
  await h.go(`/estimate/${eid}`);
  await tid("module-gutters-stale-update").getByRole("button").click();
  await tid("view-estimate-ask-action").getByRole("button").click();
  await p.waitForURL(/\/estimate\/new\?id=/, { timeout: 8000 });
  await waitFor(async () => (await estimatesOf(mid))[0].doc.options[0].lines.some((l) => ofM(l, mid) && l.source.key === early.source.key), "the gutter part came back as a new line");
  const afterLines = (await estimatesOf(mid))[0].doc.options[0].lines.filter((l) => ofM(l, mid));
  const after = afterLines.map((l) => l.id);
  h.expect(afterLines[afterLines.length - 1].source.key === early.source.key, "the new part of the earliest group stands LAST of the measurement's lines (a hand order: the end of the section)");
  h.expect(after.filter((id) => idsTurned.includes(id)).join(" ") === idsTurned.filter((id) => after.includes(id)).join(" "), "the update kept the hand order of the lines (the second one dragged to the top)");
};
