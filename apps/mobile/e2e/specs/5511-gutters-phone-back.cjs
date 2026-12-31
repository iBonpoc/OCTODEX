/**
 * e2e 5511 — the way out of the canvas as a phone has it (#5478; the founder 26.12: «кнопка назад не работает», «начал греться телефон»). Every view.
 * On a phone the canvas holds every «back» to write the drawing and its estimate first (`usePreventRemove`, #4472); the browser does not, so the hold
 * is turned on here by its key (draw/holdsBack.ts) — the router's own hold and queue, nothing made up. «‹» on the plan, «‹» in 3D, a «back» of the
 * system and the measurement deleted: each leaves the canvas in ONE pass — one estimate, the drawing as it was; its toast only when it is made.
 * It was: held again before the router came, the pass started anew by itself, some 80 times a second, the screen stayed.
 */
const { skipLength, savedOnce, freeLead, enableGutters, editDrawing, pickTool } = require("../gutters.cjs");
const { waited } = require("../sheet.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  p.on("dialog", (d) => d.accept()); // the browser's «leave the page?» of a held screen
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db, KEY);
  const stored = (ok, arg, what) => waited(p.waitForFunction(([k, f, a]) => new Function("db", "a", `return (${f})(db, a)`)(JSON.parse(localStorage.getItem(k) || "null")?.db ?? {}, a), [KEY, ok.toString(), arg], { timeout: 8000 })).then((x) => h.expect(x, what));
  // (a page that goes round for ever answers nothing: it is closed, or the run would wait for its picture)
  const at = async (path, what) => {
    const ok = await waited(p.waitForFunction((x) => location.pathname === x, path, { timeout: 8000 })), url = p.url();
    if (!ok) await p.close();
    h.expect(ok, `${what} (${url})`);
  };
  const press = (id) => tid(id).first().getByRole("button").first().click();
  /** the toasts that came since */
  const count = () => p.evaluate(() => {
    window.__toasts = [];
    window.__watch?.disconnect();
    const seen = new WeakSet();
    window.__watch = new MutationObserver(() => document.querySelectorAll('[data-testid="toast"]').forEach((e) => { if (!seen.has(e)) { seen.add(e); window.__toasts.push(e.innerText); } }));
    document.querySelectorAll('[data-testid="toast"]').forEach((e) => seen.add(e));
    window.__watch.observe(document.body, { childList: true, subtree: true });
  });
  const said = async (re) => (await p.evaluate(() => window.__toasts)).filter((x) => re.test(x)).length;
  const drawRun = async (part) => {
    const b = await tid("draw-surface").first().boundingBox(), y = b.y + b.height * part;
    await pickTool(p, "line");
    await p.mouse.move(b.x + b.width * 0.25, y);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.25 + (0.45 * i) / 12), y);
    await p.mouse.up();
    await skipLength(p);
    await savedOnce(p);
  };
  /** what the phone keeps: so many gutters, and one estimate of them (the copy is written a moment after the screen) */
  const kept = (mid, n, what) => stored((d, [m, k]) => d.moduleData.gutters.elements.filter((e) => e.measurementId === m && e.kind === "run").length === k && d.estimates.filter((e) => (e.doc?.options ?? []).some((o) => o.lines.some((l) => l.source?.module === "gutters" && l.source.measurementId === m))).length === 1, [mid, n], what);

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await stored((d) => !!d.company?.modules?.gutters?.enabled, null, "the module is on");
  await h.seed("octo.e2e.holdBack.v1", 1);
  const lead = freeLead(await (await h.go("/today"), db()));
  const home = `/lead/${lead.id}`;
  const canvas = async () => { await editDrawing(p); await tid("draw-svg").first().waitFor({ timeout: 8000 }); await count(); };

  // «‹» on the plan
  await h.go(home);
  await press("module-gutters-measure");
  await tid("draw-surface").first().waitFor({ timeout: 8000 });
  await drawRun(0.4);
  const mid = new URL(p.url()).searchParams.get("m");
  await count();
  await press("draw-back");
  await at(home, "«‹» on the plan: back on the lead");
  await kept(mid, 1, "one gutter, one estimate — made on the way out");
  h.expect((await said(/Смета из замера/)) === 1, `one pass: its toast came once (${JSON.stringify(await p.evaluate(() => window.__toasts))})`);

  // «‹» in 3D: the same way out
  const card = "/module/gutters/view";
  await h.go(`${card}?m=${mid}`);
  await canvas();
  await press("draw-3d-toggle");
  await tid("draw-3d-surface").first().waitFor({ timeout: 8000 });
  await press("draw-back");
  await at(card, "«‹» in 3D: back on the measurement");

  // «Смета» opens the estimate over the canvas; back on the canvas it holds the next «back» again: the gutter drawn since is written and counted
  await canvas();
  await press("draw-estimate-open");
  await waited(p.waitForFunction(() => /^\/estimate\//.test(location.pathname), null, { timeout: 8000 }));
  h.expect(/^\/estimate\//.test(new URL(p.url()).pathname), `«Смета» opened the estimate (${p.url()})`);
  await p.goBack();
  await at("/module/gutters/draw", "back on the canvas");
  await tid("draw-svg").first().waitFor({ timeout: 8000 });
  await drawRun(0.6);
  await count();
  await p.goBack();
  await at(card, "a «back» of the system: held, written, gone on with");
  await kept(mid, 2, "two gutters, the same estimate");
  // #5478, #5377 п.1: the draft brought up to the drawing by itself says nothing
  h.expect((await said(/Смета обновлена/)) === 0, `no toast about the estimate brought up by itself (${JSON.stringify(await p.evaluate(() => window.__toasts))})`);

  // the measurement deleted on the canvas: gone with it, to the list
  await canvas();
  await tid("draw-who").first().getByRole("button").click();
  await p.getByRole("menuitem", { name: "Удалить замер", exact: true }).click();
  await tid("m-delete-yes").first().getByRole("button").click();
  await at("/module/gutters/list", "deleted: the list");
  await stored((d, m) => !d.moduleData.gutters.measurements.some((x) => x.id === m), mid, "the measurement is deleted and stays so");
};
