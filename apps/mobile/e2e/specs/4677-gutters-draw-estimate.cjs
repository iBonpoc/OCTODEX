/**
 * e2e 4677 — с чертежа сразу смета (founder 18.12, #4669; spec 33-gutters-estimate П23.8в). Every view.
 * - С1: a lead → «Замер» → a run: the header's main button is «Сделать смету», «Готово» is in «⋯»; the press → the estimate's
 *   editor, the estimate has the measurement's lines;
 * - С2: another run → «Обновить смету» → the same estimate, the gutter grew;
 * - С3: nothing changed → «Открыть смету» → the editor, nothing written;
 * - С4: a drawing with no lead or client → «Готово» stays the main button;
 * - С5: a second measurement of the lead gets an estimate of its own (#5509): before it, its card says «Без сметы» and names no other estimate.
 * Finds things by testID; waits on what it checks (CHECKS §9).
 */
const { skipLength, savedOnce, enableGutters, freeLead, pickTool } = require("../gutters.cjs");
const { pressEscUntilClosed } = require("../sheet.cjs");
const { settle } = require("../settle.cjs");
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const waitFor = async (ok, what, tries = 60) => {
    let v = await ok();
    // between two looks: the page goes quiet (a sign, not a fixed sleep — e2eWaitGuard)
    for (let i = 0; i < tries && !v; i++) { await settle(p, { quietMs: 100, maxMs: 400 }); v = await ok(); }
    h.expect(!!v, what);
  };
  const drawRun = async (at) => {
    await tid("draw-surface").waitFor({ timeout: 8000 });
    const b = await p.getByTestId("draw-surface").boundingBox();
    const y = b.y + b.height * at;
    const a = [b.x + b.width * 0.25, y], z = [b.x + b.width * 0.7, y];
    await pickTool(p, "line");
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((z[0] - a[0]) * i) / 12, y);
    await p.mouse.up();
    await skipLength(p);
  };
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db, DB_KEY);
  const ofM = (l, mid) => l.source && l.source.module === "gutters" && l.source.measurementId === mid;
  const estimatesOf = async (mid) => ((await db())?.estimates ?? []).filter((e) => (e.doc?.options ?? []).some((o) => o.lines.some((l) => ofM(l, mid))));
  const gutterQty = async (mid) => {
    const e = (await estimatesOf(mid))[0];
    const g = e?.doc?.options?.[0]?.lines?.find((l) => ofM(l, mid) && l.source.section === "gutter");
    return g ? Number(g.quantity) : 0;
  };
  const toEditor = async () => {
    await p.waitForURL((u) => /^\/estimate\/(?!new$)[^/]+$/.test(u.pathname), { timeout: 8000 }); // a draft opens on its own address (#5571)
    return new URL(p.url()).pathname.split("/").pop();
  };

  await h.go("/today");
  const lead = freeLead(await db());
  h.expect(!!lead, "the demo has a lead with no estimate of its own");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitFor(async () => !!(await db())?.company?.modules?.gutters?.enabled, "the trial is on");

  // С1: «Сделать смету» is the main button, «Готово» is in «⋯»
  await h.go(`/lead/${lead.id}`);
  await tid("module-gutters-measure").getByRole("button").click();
  await drawRun(0.4);
  // from the first run — before the first write too (crm-review №1): never «Готово» first
  await tid("draw-estimate-make").waitFor({ timeout: 8000 });
  await savedOnce(p);
  await waitFor(() => !!new URL(p.url()).searchParams.get("m"), "saved: the address names the measurement");
  const mid = new URL(p.url()).searchParams.get("m");
  h.expect(/Смета/.test(await tid("draw-estimate-make").innerText()), "С1: the main button is one word «Смета»");
  h.expect((await tid("draw-estimate-make").getByRole("button", { name: "Сделать смету" }).count()) === 1, "С1: its full words are its name (a11y)");
  h.expect((await tid("draw-done").count()) === 0, "С1: «Готово» is not in the header");
  await tid("draw-who").getByRole("button").click();
  const menu = p.getByRole("menu").locator("visible=true").first();
  await menu.waitFor({ timeout: 5000 });
  // #4787 (founder 19.12): five rows — «Просмотр замера» is not one of them (the plate, «Готово», the list and the lead's card open it)
  h.expect((await tid("draw-who-done").count()) === 0 && !(await menu.getByRole("menuitem").allInnerTexts()).some((x) => /Просмотр замера/.test(x)), "С1: no «Просмотр замера» row in «⋯»");
  await h.shot("menu");
  await pressEscUntilClosed(p, menu);
  await h.shot("make");
  await tid("draw-estimate-make").getByRole("button").click();
  const eid = await toEditor();
  await waitFor(async () => (await estimatesOf(mid)).some((e) => e.id === eid), "С1: the editor is the measurement's estimate");
  const q1 = await gutterQty(mid);
  h.expect(q1 > 0, "С1: the estimate has the gutter line");

  // С2: the drawing changes → «Обновить смету» → the same estimate, the gutter grew
  await h.go(`/module/gutters/draw?m=${encodeURIComponent(mid)}`);
  await drawRun(0.7);
  await tid("draw-estimate-update").waitFor({ timeout: 8000 });
  h.expect((await tid("draw-estimate-update").getByRole("button", { name: "Обновить смету" }).count()) === 1, "С2: «Обновить смету» (a11y)");
  await tid("draw-estimate-update").getByRole("button").click();
  h.expect((await toEditor()) === eid, "С2: the same estimate");
  await waitFor(async () => (await gutterQty(mid)) > q1, "С2: the gutter grew");
  h.expect((await estimatesOf(mid)).length === 1, "С2: one estimate of the measurement");

  // С3: nothing changed → «Открыть смету», nothing written
  const before = JSON.stringify((await estimatesOf(mid))[0].doc);
  await h.go(`/module/gutters/draw?m=${encodeURIComponent(mid)}`);
  await tid("draw-estimate-open").waitFor({ timeout: 8000 });
  await tid("draw-estimate-open").getByRole("button").click();
  h.expect((await toEditor()) === eid, "С3: the same estimate opens");
  h.expect(JSON.stringify((await estimatesOf(mid))[0].doc) === before, "С3: nothing written");

  // С5: a second measurement of the lead: the first one's estimate is not its — its card says «Без сметы», and nothing of the other
  await h.go(`/module/gutters/draw?lead=${encodeURIComponent(lead.id)}`);
  await drawRun(0.5);
  await waitFor(async () => { const m = new URL(p.url()).searchParams.get("m"); return !!m && m !== mid; }, "С5: a second measurement");
  const mid2 = new URL(p.url()).searchParams.get("m");
  await waitFor(async () => ((await db())?.moduleData?.gutters?.elements ?? []).some((e) => e.measurementId === mid2 && !e.deletedAt), "С5: saved");
  await h.go(`/module/gutters/view?m=${encodeURIComponent(mid2)}`);
  await tid("view-screen").waitFor({ timeout: 8000 });
  // the header's status (ObjectHeader `view-head-status`) and the card's chip (`view-state`)
  const said = await p.locator('[data-testid="view-head-status"], [data-testid="view-state"]').locator("visible=true").allInnerTexts();
  h.expect(said.some((x) => /Без сметы/i.test(x)), `С5: it has no estimate yet: ${JSON.stringify(said)}`);
  h.expect(!/Уже есть смета/.test(await p.locator("body").innerText()) && (await tid("view-open-other").count()) === 0, "С5: the other measurement's estimate is not offered here");

  // С4: no lead, no client → «Готово» stays the main button
  await h.go("/module/gutters/draw");
  await drawRun(0.4);
  await savedOnce(p);
  await tid("draw-done").waitFor({ timeout: 8000 });
  h.expect((await p.locator('[data-testid^="draw-estimate-"]').locator("visible=true").count()) === 0, "С4: no estimate button without a lead or a client");
};
