/**
 * e2e 4301 — the supplier order of a Gutters job (#4301, founder 13.12: «я покупаю катушку — мне нужна общая длина»; coil in feet,
 * never pounds; the waste fixed). Every view.
 * - the demo's price list has its items (#4533: the founder's starting costs — nothing to make), the demo measurement (Gutter № 1 · 34′, Gutter № 2 · 22′, an outside
 *   corner, one downspout) makes its estimate — the client's gutter line is 56 ft (С6: the estimate as before);
 * - the job of that estimate → «Заказ поставщику»: the gutter item is ONE line in the coil's feet (more than 56 — the corner; no waste
 *   by default since #4704, the 10 ft one is the unit test's), it is called «Coil 11 7/8″ …» (#5483), its note says «for 5″ gutter» and the runs «34′ · 22′» (С1); the downspout — whole 10′ pieces (С4); no pounds anywhere.
 * - #495 (б): the demo's downspout without a kind of its own is priced as plain (the founder's price), not a sample.
 * Finds things by testID / stored data; waits on what it checks.
 */
const { objSection } = require("../objectScreen.cjs");
exports.moduleDemo = "on";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const frame = () => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
  const dbWhen = async (ok, what) => {
    let db = await h.db();
    for (let i = 0; i < 400 && !ok(db); i++) { await frame(); db = await h.db(); }
    h.expect(ok(db), what);
    return db;
  };

  // the price list's items: the demo has them (#4533)
  await h.go("/module/gutters/prices");
  await dbWhen((d) => (d.catalog || []).some((c) => c.attributes && c.attributes.part === "gutter"), "the gutter item is made");

  // the measurement's estimate: the client's gutter line is the drawn 56 ft
  await h.go("/module/gutters/view?m=gm-demo-1&estimate=1");
  await tid("view-estimate-ask-action").getByRole("button").first().click();
  let db = await dbWhen((d) => (d.estimates || []).some((e) => (e.doc?.options || []).some((o) => (o.lines || []).some((l) => l.source && l.source.module === "gutters"))), "the estimate of the measurement");
  const est = db.estimates.find((e) => (e.doc?.options || []).some((o) => (o.lines || []).some((l) => l.source && l.source.module === "gutters")));
  const gutterItem = db.catalog.find((c) => c.attributes && c.attributes.part === "gutter" && c.attributes.profile);
  const lines = est.doc.options[0].lines;
  // #4373: «Создать позиции сразу» now makes the parts of every drawn measurement too — several downspout items: the one this estimate uses
  const dsItem = db.catalog.find((c) => c.attributes && c.attributes.part === "downspout" && lines.some((l) => l.catalogItemId === c.id));
  const estGutter = lines.find((l) => l.catalogItemId === gutterItem.id);
  h.expect(estGutter && Number(estGutter.quantity) === 56, `С6: the client's gutter line is 56 ft, as drawn (${estGutter && estGutter.quantity})`);
  h.expect(!lines.some((l) => /coil/i.test(l.name)), "С6: no coil in the client's estimate");
  // #495 (б): the demo's downspout has no kind of its own (drawn before the kind was asked) — it is plain: the founder's plain pipe price,
  // never a sample or the corrugated one
  const dsLine = lines.find((l) => l.catalogItemId === dsItem.id);
  h.expect(!!dsLine && !dsItem.placeholder && dsItem.attributes.dsStyle !== "corrugated" && dsLine.unitPriceCents === dsItem.priceCents && dsLine.unitPriceCents > 0,
    `#495 б: the kind-less downspout takes a plain item at the founder's price (${JSON.stringify({ item: dsItem.attributes, placeholder: dsItem.placeholder, price: dsLine && dsLine.unitPriceCents })})`);

  // the job of that estimate → the supplier order
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  // a job with no supplier order yet (a draft there would open instead of a new one)
  const busy = new Set((raw.db.purchaseOrders || []).map((o) => o.jobId));
  const job = raw.db.jobs.find((j) => !busy.has(j.id) && j.status !== "done") || raw.db.jobs.find((j) => !busy.has(j.id));
  raw.db.jobs = raw.db.jobs.map((j) => (j.id === job.id ? { ...j, estimateId: est.id } : j));
  // #5314: a colour not chosen — no order: the button says what to choose and leads there
  const open = JSON.parse(JSON.stringify(raw));
  for (const x of open.db.moduleData.gutters.elements) if (x.measurementId === "gm-demo-1" && x.kind === "run") Object.assign(x.attrs, { tbd: "color", tbdWork: `color=${x.attrs.color}`, color: "TBD" });
  await h.seed("octo.db.v5", open);
  await h.go(`/job/${job.id}`);
  await objSection(p, "job-screen", "money");
  await tid("job-orders-hold").waitFor({ timeout: 5000 });
  await h.shot("order-hold");
  await tid("job-orders-make").locator('[role="button"]').first().click();
  await p.getByText(/^Чтобы заказать, выберите: /).locator("visible=true").first().waitFor({ timeout: 5000 });
  await tid("open-sheet").waitFor({ timeout: 8000 });
  h.expect(!((await h.db()).purchaseOrders || []).some((o) => o.jobId === job.id), "nothing ordered while the colour is open");
  // …and the list of materials says the same: what is not chosen and the way to choose, no «Сделать заказы»
  await h.go(`/job/plan?jobId=${job.id}`);
  await tid("mat-hold").waitFor({ timeout: 6000 });
  h.expect(!(await p.getByTestId("mat-make").count()), "no order from the list either");
  await h.shot("plan-hold");
  await tid("mat-hold-action").click();
  await tid("open-sheet").waitFor({ timeout: 8000 });

  await h.seed("octo.db.v5", raw);
  await h.go(`/job/${job.id}`);
  await objSection(p, "job-screen", "money");
  await tid("job-orders").waitFor({ timeout: 5000 });
  await tid("job-orders-make").locator('[role="button"]').first().click();
  await p.waitForURL(/\/job\/plan/, { timeout: 8000 });
  await tid("mat-make").click();
  db = await dbWhen((d) => (d.purchaseOrders || []).some((o) => o.jobId === job.id), "the draft order");
  const coil = db.purchaseOrders.find((o) => o.jobId === job.id && o.lines.some((l) => l.catalogItemId === gutterItem.id));
  await h.go(`/purchase-order/${coil.id}`);
  const all = db.purchaseOrders.filter((o) => o.jobId === job.id).flatMap((o) => o.lines);
  const g = all.filter((l) => l.catalogItemId === gutterItem.id);
  const gq = Number(g[0] && (g[0].bomQty || g[0].qty));
  h.expect(g.length === 1 && gq > 56, `С1: one gutter line in the coil's feet, more than the drawn 56 (${JSON.stringify(g.map((x) => [x.qty, x.bomQty, x.unit]))})`);
  h.expect(/^Coil 11 7\/8″ · Aluminum · 0\.027″ · White$/.test((g[0].name || "").replace(/\u00a0/g, " ")) && /^for 5″ gutter · runs/.test(g[0].note || "") && /runs 34′ · 22′/.test(g[0].note || "") && !/waste/.test(g[0].note || ""), `С1, #5483: the line is the coil the supplier sells, the note — what it is for and the runs; no waste by default (#4704) (${g[0].name} / ${g[0].note})`);
  const d = all.find((l) => l.catalogItemId === dsItem.id);
  h.expect(d && /10′ pieces: \d+/.test(d.note || "") && Number(d.bomQty || d.qty) % 10 === 0, `С4: the downspout in whole 10′ pieces (${d && [d.qty, d.bomQty, d.note]})`);
  h.expect(!all.some((l) => /\blb\b/.test(`${l.unit} ${l.note || ""}`)), "no pounds");
  // the screen shows the note under the gutter line
  await p.waitForFunction(() => /runs 34′ · 22′/.test(document.body.innerText), null, { timeout: 5000 }).catch(() => h.expect(false, "the order's screen shows the runs under the coil line"));
  await h.shot("order");
};
