/**
 * e2e 296 — #1246 (spec 33-gutters-ds-auto А1–А3, founder 12.11: «на каждом водостоке по-любому должен быть даунспот»): a downspout
 * stands on a new gutter by itself, 3 ft (#1473; was 12″) from the end it was finished at; a gutter that goes on from its end (a corner) is the same
 * chain — still one; a separate gutter has its own; one taken off by hand is not put back. Every view. Finds things by testID /
 * stored elements; waits on what it checks (no pauses). The money: the review's total is a whole-dollar sum only when every line is priced
 * (#4331) — the spec prices them all, so it reads a sum.
 */
const { openSetPage, skipLength, closeDsMenu, viewTotal, enableGutters, DS_MARK, pickTool } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.autoDs = true; // this spec is about them (the runner switches them off for the others)

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const svg = () => p.getByTestId("draw-svg").first();
  const els = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt).map((e) => ({ id: e.id, kind: e.kind, geom: e.geom, attrs: e.attrs })), KEY);
  const dsOf = async () => (await els()).filter((e) => e.kind === "downspout");
  const runsOf = async () => (await els()).filter((e) => e.kind === "run");
  const waitDs = (n, what) => p.waitForFunction(([k, want]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind === "downspout").length === want, [KEY, n], { timeout: 8000 }).catch(async () => h.expect(false, `${what}: ${JSON.stringify((await dsOf()).map((s) => s.geom))}`));
  const stroke = async (a, b) => {
    await pickTool(p, "line");
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12);
    await p.mouse.up();
    await skipLength(p);
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  // the money below needs a price list (#4133: the card's total is the estimate's own lines — the demo has no Gutters items, so $0 is
  // right there): the prices screen makes the missing items, then each gets a real price (as spec 152) — the total stays under check
  await h.go("/module/gutters/prices");
  await tid("gpr-screen").waitFor({ timeout: 8000 });
  const gutterItems = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.catalog || []).filter((x) => x.attributes && Object.keys(x.attributes).length).length, KEY);
  await tid("gpr-missing-n-action").getByRole("button").click();
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.catalog || []).filter((x) => x.attributes && Object.keys(x.attributes).length).length > 10, KEY, { timeout: 8000 });
  h.expect((await gutterItems()) > 10, "the Gutters items are made");
  // written from a page without the app (h.seed — CHECKS §9 №12): the app would write its own copy over it on pagehide
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  st.db.catalog = st.db.catalog.map((x) => (x.attributes && Object.keys(x.attributes).length ? { ...x, placeholder: false, priceCents: x.priceCents || 100 } : x));
  await h.seed(KEY, st);
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();

  // one gutter → one downspout by itself, 3 ft (36″) from the end the line was finished at (b), marked "auto"
  const y = b.y + b.height * 0.24;
  await stroke([b.x + b.width * 0.1, y], [b.x + b.width * 0.5, y]);
  await waitDs(1, "a new gutter has a downspout by itself");
  const r1 = (await runsOf())[0];
  const L1 = Math.round(Math.hypot(r1.geom.b[0] - r1.geom.a[0], r1.geom.b[1] - r1.geom.a[1]));
  const d1 = (await dsOf())[0];
  h.expect(d1.attrs.auto === true, "it is marked auto");
  h.expect(d1.geom.runId === r1.id && Math.abs(d1.geom.atIn - (L1 - 36)) <= 2, `3 ft (36″) from the end it was finished at (${d1.geom.atIn} of ${L1})`);
  h.expect((await svg().locator(DS_MARK).count()) >= 1, "the downspout is on the drawing");

  // a gutter that goes on from its end (a corner) is the same chain: still one downspout
  const caps = await svg().locator('[id^="cap:"]').evaluateAll((gs) => gs.map((g) => { const r = g.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
  const right = caps.sort((u, v) => v[0] - u[0])[0];
  await stroke(right, [right[0], right[1] + 120]);
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).length === 2, KEY, { timeout: 8000 });
  await waitDs(1, "a corner of two gutters has ONE downspout");
  // …and it is put again where it belongs: 36″ from a FREE end — on the gutter drawn last, not left at the corner (review Б1)
  const r2 = (await runsOf()).find((r) => r.id !== r1.id);
  const L2 = Math.round(Math.hypot(r2.geom.b[0] - r2.geom.a[0], r2.geom.b[1] - r2.geom.a[1]));
  await p.waitForFunction(([k, id, want]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => !e.deletedAt && e.kind === "downspout" && e.geom.runId === id && Math.abs(e.geom.atIn - want) <= 2), [KEY, r2.id, L2 - 36], { timeout: 8000 });

  // a separate gutter has its own
  const y3 = b.y + b.height * 0.78;
  await stroke([b.x + b.width * 0.1, y3], [b.x + b.width * 0.45, y3]);
  await waitDs(2, "a separate gutter has its own downspout");
  const runs = await runsOf();
  const third = runs.find((r) => r.id !== r1.id && Math.abs(r.geom.a[1] - r.geom.b[1]) < 3 && r.geom.a[1] !== r1.geom.a[1]);
  const own = (await dsOf()).filter((s) => s.geom.runId === third.id);
  h.expect(own.length === 1 && own[0].attrs.auto === true, "the separate gutter's downspout is its own");
  await h.shot("auto");

  // taken off by hand: it is not put back (not by the next change either)
  await closeDsMenu(p);
  await pickTool(p, "line");
  const circles = await svg().locator(DS_MARK).evaluateAll((cs) => cs.map((c) => { const r = c.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
  const target = circles.sort((u, v) => v[1] - u[1])[0]; // the lowest: the third gutter's
  // the money (К1): the automatic downspout is in the estimate — taking it off lowers the total (downspout, its outlet, elbows)
  const withDs = (await viewTotal(p)).total;
  h.expect(withDs !== null && withDs > 0, `the drawing has a total (#4331: every line priced — a whole-dollar sum) with its automatic downspouts (${withDs})`);
  await p.mouse.click(target[0], target[1]);
  await tid("draw-delete").getByRole("button").click();
  await waitDs(1, "the downspout is taken off");
  const withoutDs = (await viewTotal(p)).total;
  h.expect(withoutDs !== null && withoutDs < withDs, `…and taking one off lowers it (${withDs} → ${withoutDs})`);
  await p.getByTestId("toast-undo").locator("visible=true").last().waitFor({ timeout: 3000 }); // the toast: it is undoable
  // another change, on a free row above the toast: «Удалено · Вернуть» stands over the summary plate, and since #3596 the plate has a
  // second row («Проверить 1» — the gutter now lacks a downspout), so the toast is higher and covers the third gutter's row — a stroke
  // started on it never reaches the canvas (#3840)
  const y4 = b.y + b.height * 0.62;
  await stroke([b.x + b.width * 0.55, y4], [b.x + b.width * 0.8, y4 - 4]);
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).length >= 4, KEY, { timeout: 8000 });
  const after = await dsOf();
  h.expect(!after.some((s) => s.geom.runId === third.id), "the downspout taken off by hand is not put back on its gutter");

  // the company's setting (Gutters → Правила): off — a new line has no downspout by itself
  const have = (await dsOf()).length;
  await openSetPage(h, "measure");
  await tid("gset-rule-dsAuto").scrollIntoViewIfNeeded();
  await tid("gset-rule-dsAuto").click();
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.settings?.rules?.dsAuto) === false, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const nRuns = (await runsOf()).length;
  const b2 = await p.getByTestId("draw-surface").boundingBox();
  await stroke([b2.x + b2.width * 0.55, b2.y + b2.height * 0.12], [b2.x + b2.width * 0.9, b2.y + b2.height * 0.12]);
  await p.waitForFunction(([k, want]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).length === want, [KEY, nRuns + 1], { timeout: 8000 });
  h.expect((await dsOf()).length === have, "setting off: the new line has no downspout by itself");
};
