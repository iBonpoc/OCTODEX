/**
 * #5318: +20′ agreed by a change order and +10′ drawn — two numbers. The bar says both and asks with two buttons in a row; the answer
 * makes the order right, «Вернуть» takes it back, the other number is one tap away, and the answer is there after a reload.
 */
const { settle } = require("../settle.cjs");
exports.moduleDemo = "on";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const store = () => p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const shot = async (name) => { await settle(p, { quietMs: 400 }); await h.shot(name); };

  await h.go("/module/gutters/prices");
  await p.waitForFunction(() => (JSON.parse(localStorage.getItem("octo.db.v5"))?.db.catalog || []).some((c) => c.attributes?.part === "gutter"), null, { timeout: 8000 });
  await h.go("/module/gutters/view?m=gm-demo-1&estimate=1");
  await tid("view-estimate-ask-action").locator('[role="button"]').first().click();
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("octo.db.v5")).db.estimates.some((e) => (e.doc?.options || []).some((o) => (o.lines || []).some((l) => l.source?.module === "gutters"))), null, { timeout: 8000 });

  const raw = await store();
  const est = raw.db.estimates.find((e) => (e.doc?.options || []).some((o) => (o.lines || []).some((l) => l.source?.module === "gutters")));
  const lines = est.doc.options[0].lines;
  const gutter = raw.db.catalog.find((c) => c.attributes?.part === "gutter" && lines.some((l) => l.catalogItemId === c.id));
  const busy = new Set((raw.db.purchaseOrders || []).map((o) => o.jobId));
  const job = raw.db.jobs.find((j) => !busy.has(j.id) && j.status !== "done").id;
  raw.db.jobs = raw.db.jobs.map((j) => (j.id === job ? { ...j, estimateId: est.id } : j));
  // signed: only then does the drawing count, and a change order is on top of what was signed
  raw.db.estimates = raw.db.estimates.map((e) => (e.id === est.id ? { ...e, status: "approved", approval: { optionId: e.doc.options[0].id, addonIds: [], signerName: "C", signature: "", at: new Date().toISOString(), channel: "on_site", totalCents: 0, depositCents: 0 } } : e));
  raw.db.changeOrders = [...(raw.db.changeOrders || []), { id: "co-5454", jobId: job, seq: 1, number: "CO-0001", status: "approved", amountCents: 3860, taxCents: 0, lines: [{ id: "co-5454-l", name: gutter.name, quantity: "20", unitPriceCents: 193, taxable: true, item: { id: gutter.id, unit: gutter.unit } }] }];
  // +10′ drawn: the second run is 32′ now, was 22′
  const run = raw.db.moduleData.gutters.elements.find((e) => e.id === "gr-demo-2");
  const grow = (o) => { for (const k of Object.keys(o || {})) { if (o[k] && typeof o[k] === "object") grow(o[k]); else if (o[k] === 264) o[k] = 384; } };
  grow(run);
  await h.seed("octo.db.v5", raw);

  const list = async () => {
    await h.go(`/job/plan?jobId=${job}`);
    await tid("job-materials").waitFor({ timeout: 6000 });
  };
  const bar = `mat-two-${gutter.id}`;
  await list();
  await tid(bar).waitFor({ timeout: 5000 }).catch(() => h.expect(false, "the bar asks which number"));
  const said = /По заказу (\d+) ft · по чертежу (\d+) ft/.exec(await tid(bar).innerText());
  h.expect(!!said, "both numbers in words");
  const [order, measured] = [Number(said[1]), Number(said[2])];
  h.expect(order - measured === 10, `+20 by the order, +10 by the drawing (${order} / ${measured})`);
  const [a, b] = [await tid(`${bar}-action`).boundingBox(), await tid(`${bar}-dismiss`).boundingBox()];
  h.expect(Math.abs(a.y - b.y) < 2 && b.x < a.x, "two buttons in a row, the decision left (#5562)");
  await shot("5454-01-two");
  await tid("mat-make").click();
  const bom = () => store().then((s) => s.db.purchaseOrders.filter((o) => o.jobId === job).flatMap((o) => o.lines).filter((l) => l.catalogItemId === gutter.id).reduce((n, l) => n + Number(l.bomQty ?? l.qty), 0));
  const ordered = async (n, what) => {
    await p.waitForFunction(([j, i, v]) => JSON.parse(localStorage.getItem("octo.db.v5")).db.purchaseOrders.filter((o) => o.jobId === j).flatMap((o) => o.lines).filter((l) => l.catalogItemId === i).reduce((s, l) => s + Number(l.bomQty ?? l.qty), 0) === v, [job, gutter.id, n], { timeout: 5000 });
    h.expect((await bom()) === n, `${what} (${await bom()})`);
  };
  await ordered(order, "until chosen the larger one is ordered");
  await list();
  await tid(`${bar}-dismiss`).getByRole("button").click();
  await ordered(measured, "by the drawing: the order follows");
  await tid(bar).waitFor({ state: "hidden", timeout: 5000 });
  await tid("toast").getByRole("button", { name: "Вернуть" }).click();
  await ordered(order, "«Вернуть»: as before");
  await tid(bar).waitFor({ timeout: 5000 });
  await tid(`${bar}-dismiss`).getByRole("button").click();
  await ordered(measured, "answered again");
  await list();
  h.expect(!(await p.getByTestId(bar).count()), "after a reload the answer is there: nothing asked");
  await tid(`mat-taken-${gutter.id}`).waitFor({ timeout: 5000 }).catch(() => h.expect(false, "the row says which number is taken"));
  await shot("5454-02-answered");
  await tid(`mat-other-${gutter.id}`).click();
  await ordered(order, "the other number, one tap");
  const kept = (await store()).db.jobMaterials.find((m) => m.jobId === job && m.catalogItemId === gutter.id);
  h.expect(kept?.pick?.by === "order", "kept on the phone");

  // the job is done: nothing is asked — there is nothing to choose with
  const done = await store();
  done.db.jobMaterials = done.db.jobMaterials.map((m) => { const { pick: _p, ...rest } = m; return m.jobId === job ? rest : m; });
  await h.seed("octo.db.v5", done);
  await list();
  h.expect(/Два числа/.test(await tid(`mat-row-${gutter.id}`).innerText()), "open job: the row asks");
  const closed = await store();
  closed.db.jobs = closed.db.jobs.map((j) => (j.id === job ? { ...j, status: "done" } : j));
  await h.seed("octo.db.v5", closed);
  await list();
  await tid("mat-job-closed").waitFor({ timeout: 5000 });
  h.expect(!/Два числа/.test(await tid(`mat-row-${gutter.id}`).innerText()), "a finished job: «Два числа — выберите» is not said");
};
