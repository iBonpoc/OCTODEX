/**
 * e2e 5520 — #5509 (the founder 26.12), #873: a second measurement made for the client's address is on the lead of that address too, with an
 * estimate of its own («делается второй замер, делается отдельная смета сразу… Не вместе»). Every view.
 * С1: a lead's one measurement — «Чертёж» opens it at once, no choice;
 * С2: a second one for the same address, without the lead («Gutters → Клиент → адрес») gets its own estimate at once, nothing asked; the lead's «Чертёж»
 *     is a choice of both, the newest first, each with what is measured and the day; a row opens its measurement;
 *     each row says its address; a measurement at another address of the same client (a general contractor's) is in the choice too;
 * С3: the address and the client offer the same two;
 * С4: the lead shows both estimates, told apart by their titles;
 * С5: the Gutters list — two sums, each measurement's own;
 * С6: the first estimate sent, the second a draft — the lead's step is «Отправить смету» of the second;
 * С7: a job made from the first estimate — its «Чертёж» is the first measurement's, not the newest of the address;
 * С8: «Новый замер» beside «Чертёж»: the lead's and the client's ask which address (/new), the address's goes to its canvas.
 * Finds things by testID; waits on what it checks.
 */
const { skipLength, savedOnce, freeLead, enableGutters, openView, autoEstimateOf, pickTool } = require("../gutters.cjs");
const { objCreate } = require("../objectScreen.cjs");
const { settle } = require("../settle.cjs");
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db, DB_KEY);
  const qp = (k) => new URL(p.url()).searchParams.get(k);
  /** the drawing on the canvas, saved; `part` — how much of the canvas's width the gutter takes */
  const draw = async (part) => {
    await tid("draw-surface").waitFor({ timeout: 8000 });
    const b = await p.getByTestId("draw-surface").boundingBox();
    const y = b.y + b.height * 0.4;
    await pickTool(p, "line");
    await p.mouse.move(b.x + b.width * 0.25, y);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.25 + (part * i) / 12), y);
    await p.mouse.up();
    await skipLength(p);
    await savedOnce(p);
    await p.waitForURL((u) => !!u.searchParams.get("m"), { timeout: 8000 });
    const id = qp("m");
    await openView(p);
    return id;
  };
  const opensView = (id) => p.waitForURL((u) => u.pathname === "/module/gutters/view" && u.searchParams.get("m") === id, { timeout: 8000 });

  await h.go("/today");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, DB_KEY, { timeout: 8000 });
  const free = freeLead(await db());
  h.expect(!!free, "the demo has a lead with no estimate");

  // С1: the lead's own measurement
  await h.go(`/lead/${free.id}`);
  await tid("module-gutters-measure").getByRole("button").click();
  const first = await draw(0.45);
  const est = await autoEstimateOf(p, first, false);
  // the lead got its client and address with the estimate (S3)
  const lead = (await db()).leads.find((l) => l.id === free.id);
  h.expect(!!lead.propertyId && !!lead.customerId, "the lead has a client and an address now");
  await h.go(`/lead/${lead.id}`);
  await tid("module-gutters-measure").waitFor({ timeout: 8000 });
  h.expect((await tid("module-gutters-measure-new").count()) === 1, "С1: «Новый замер» beside «Чертёж» (#5509)");
  await tid("module-gutters-measure").getByRole("button").click();
  await opensView(first);

  // С2: another one of the same address, without the lead — as «Gutters → Клиент → адрес» makes it
  await h.go(`/module/gutters/draw?property=${encodeURIComponent(lead.propertyId)}`);
  const second = await draw(0.3);
  h.expect(second !== first, "a measurement of its own");
  const est2 = await autoEstimateOf(p, second, false);
  h.expect(est2 !== est, "С2: an estimate of its own, nothing asked (#5509)");
  const of = (e) => [...new Set(e.doc.options.flatMap((o) => o.lines.map((l) => l.source?.measurementId)))];
  const made = (await db()).estimates;
  h.expect(JSON.stringify([est, est2].map((id) => of(made.find((e) => e.id === id)))) === JSON.stringify([[first], [second]]), "С2: each estimate has its own measurement's lines only");
  const row = (await db()).moduleData.gutters.measurements.find((m) => m.id === second);
  h.expect(row.propertyId === lead.propertyId && !row.leadId, "С2: it is of the address, no lead in it");
  await h.go(`/lead/${lead.id}`);
  await tid("module-gutters-measure").waitFor({ timeout: 8000 });
  await tid("module-gutters-measure").getByRole("button").click();
  const pick = (id) => tid(`module-gutters-measure-pick-${id}`);
  await pick(second).waitFor({ timeout: 8000 });
  const a = await pick(second).innerText();
  const b = await pick(first).innerText();
  h.expect([a, b].every((x) => /\d+ ft · \d+ downspout/.test(x) && /Изменён сегодня/.test(x)), `С2: each says what is measured and the day (${JSON.stringify([a, b])})`);
  h.expect(a.match(/\d+ ft/)[0] !== b.match(/\d+ ft/)[0], "С2: they are told apart by their feet");
  h.expect((await pick(second).boundingBox()).y < (await pick(first).boundingBox()).y, "С2: the newest first");
  await pick(first).click();
  await opensView(first);

  // С2: another house of the same client — in the lead's choice with its address; the lead's step stays
  const two = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  const home = two.db.properties.find((x) => x.id === lead.propertyId);
  two.db.properties.push({ ...home, id: "e2e5520-p", address: "77 Test Rd" });
  const g = two.db.moduleData.gutters;
  g.measurements.push({ ...g.measurements.find((m) => m.id === second), id: "e2e5520-m", propertyId: "e2e5520-p", updatedAt: new Date(Date.now() - 86_400_000 * 3).toISOString() });
  g.elements.push(...g.elements.filter((x) => x.measurementId === second).map((x) => ({ ...x, id: `${x.id}-e2e`, measurementId: "e2e5520-m" })));
  await h.seed(DB_KEY, two);
  await h.go(`/lead/${lead.id}`);
  await tid("module-gutters-measure").waitFor({ timeout: 8000 });
  await tid("module-gutters-measure").getByRole("button").click();
  await pick("e2e5520-m").waitFor({ timeout: 8000 });
  h.expect(/^77 Test Rd\n/.test(await pick("e2e5520-m").innerText()), `С2: the other house says its address (${await pick("e2e5520-m").innerText()})`);
  for (const id of [first, second]) h.expect((await pick(id).innerText()).startsWith(home.address), "С2: this house's rows say theirs");
  await settle(p); // the sheet has come up
  await h.shot("lead-pick");
  await pick(first).click();
  await opensView(first);

  // С3: the address
  await h.go(`/property/${lead.propertyId}`);
  await tid("module-gutters-measure").getByRole("button").click();
  await pick(second).waitFor({ timeout: 8000 });
  await pick(second).click();
  await opensView(second);

  // С4: both estimates on the lead
  await h.go(`/lead/${lead.id}?section=estimates`);
  if (!(await tid(`lead-estimate-${est}`).count())) await p.getByRole("tab", { name: /^Сметы/ }).locator("visible=true").first().click();
  const said4 = [];
  for (const id of [est, est2]) {
    await tid(`lead-estimate-${id}`).waitFor({ timeout: 8000 });
    said4.push(await tid(`lead-estimate-${id}`).innerText());
  }
  // the number comes from the server: before it, and offline, the titles differ
  const titles = said4.map((x) => x.split("\n")[0]);
  h.expect(titles.filter((x) => /^Gutters \(2\) — /.test(x)).length === 1 && titles.filter((x) => /^Gutters — /.test(x)).length === 1, `С4: the two estimates are told apart (${JSON.stringify(said4)})`);
  await h.shot("lead-estimates");

  // С5: the sums — known prices on the lines (the demo's price list has none): the first's lines $10 each, the second's $3
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  const sums = {};
  for (const [m, id, price] of [[first, est, 1000], [second, est2, 300]]) {
    const e = st.db.estimates.find((x) => x.id === id);
    sums[m] = 0;
    for (const l of e.doc.options[0].lines) {
      l.unitPriceCents = price;
      l.source.noPrice = undefined;
      sums[m] += Math.floor(Number(l.quantity) * price + 0.5);
    }
    e.doc.settings.tax = { ...e.doc.settings.tax, enabled: false };
    e.totalCents = sums[m];
  }
  // a client with no job yet opens as his lead: for the client's own card he is a client now
  st.db.customers.find((c) => c.id === lead.customerId).status = "active";
  // С5–С7: the numbers as the server gives them; the first one sent, a job made from it
  const E = (id) => st.db.estimates.find((x) => x.id === id);
  const at = new Date(Date.now() - 86_400_000).toISOString();
  E(est).number = "EST-0101";
  E(est2).number = "EST-0102";
  Object.assign(E(est), { status: "sent", sentAt: at, lastSentAt: at });
  st.db.leads.find((l) => l.id === lead.id).status = "estimate_sent";
  st.db.jobs.push({ ...st.db.jobs[0], id: "e2e5520-j", number: "J-5520", title: "First house", estimateId: est, propertyId: lead.propertyId, customerId: lead.customerId, leadId: lead.id });
  await h.seed(DB_KEY, st);
  await h.go("/module/gutters/list");
  const money = (c) => `$${Math.round(c / 100).toLocaleString("en-US")}`;
  h.expect(sums[first] > 0 && sums[second] > 0 && money(sums[first]) !== money(sums[second]), `the two sums differ (${JSON.stringify(sums)})`);
  for (const id of [first, second]) {
    await tid(`measurement-${id}`).waitFor({ timeout: 8000 });
    const text = await tid(`measurement-${id}`).innerText();
    const said = text.split("\n").join(" | ");
    h.expect(text.split("\n").includes(money(sums[id])), `С5: the row says ${money(sums[id])}, its own estimate («${said}»)`);
  }
  await h.shot("list-sums");

  // С3: the client
  await h.go(`/client/${lead.customerId}`);
  await objCreate(p, "client-screen", "client-measure");
  await pick(first).waitFor({ timeout: 8000 });
  h.expect((await pick(second).count()) === 1, "С3: the client offers both too");
  await pick(second).click();
  await opensView(second);

  // С6: the lead's step is the second estimate, never sent
  await h.go(`/lead/${lead.id}`);
  await tid("lead-next-send").waitFor({ timeout: 8000 });
  await tid("module-gutters-measure").getByRole("button").click();
  await pick(second).waitFor({ timeout: 8000 });
  h.expect(/ · EST-0102$/.test((await pick(second).innerText()).trim()), `the choice names the estimate (${await pick(second).innerText()})`);
  h.expect((await pick("e2e5520-m").boundingBox()).y > (await pick(first).boundingBox()).y, "this house first, then the client's others");
  await settle(p);
  await h.shot("lead-pick-numbers");
  await pick(second).click();
  await opensView(second);
  await h.go(`/lead/${lead.id}`);
  await tid("lead-next-send").waitFor({ timeout: 8000 });
  await h.shot("lead-step-send");
  const send = tid("lead-next-send");
  await ((await send.getByRole("button").count()) ? send.getByRole("button") : send).first().click();
  await p.waitForURL((u) => u.pathname === `/estimate/${est2}`, { timeout: 8000 });

  // С7: the job of the first estimate
  await h.go("/job/e2e5520-j");
  await objCreate(p, "job-screen", "module-gutters-measure");
  await opensView(first);

  // С8: «Новый замер» — which address is asked where it is not known
  await h.go(`/lead/${lead.id}`);
  await tid("module-gutters-measure-new").getByRole("button").click();
  await p.waitForURL((u) => u.pathname === "/module/gutters/new" && u.searchParams.get("lead") === lead.id, { timeout: 8000 });
  await h.go(`/client/${lead.customerId}`);
  await objCreate(p, "client-screen", "client-measure-new");
  await p.waitForURL((u) => u.pathname === "/module/gutters/new" && u.searchParams.get("customer") === lead.customerId, { timeout: 8000 });
  await h.go(`/property/${lead.propertyId}`);
  await tid("module-gutters-measure-new").getByRole("button").click();
  await p.waitForURL((u) => u.pathname === "/module/gutters/draw" && u.searchParams.get("property") === lead.propertyId, { timeout: 8000 });
};
