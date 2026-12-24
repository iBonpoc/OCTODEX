/**
 * e2e 5360 — the technician does not see the prices of positions (#5146, founder 24.12), every view, by testID:
 * a job's lines, the price list, an estimate the office made (never «$0»: «Сумма скрыта», «—»); what he takes on the visit and an
 * estimate he made himself stay with their sums. The office sees everything as before.
 */
const { objMore, objMoreHas } = require("../objectScreen.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const seen = (id) => tid(id).waitFor({ timeout: 10000 });
  const text = async (id) => (await seen(id), tid(id).innerText());
  const line = "job-line-jl-j2-1";

  // the office: the prices are there
  await h.go("/job/j2");
  h.expect(/× \$[\d,.]+/.test(await text(line)), `the office: a line has its price (${await tid(line).innerText()})`);
  await h.go("/estimate/e5");
  h.expect(/\$\d/.test(await text("est-client-doc")), "the office: the estimate's document has sums");
  h.expect((await p.getByTestId("est-no-prices").count()) === 0, "the office: no word about hidden prices");

  await h.seed("octo.role.v1", "tech");
  await h.go("/job/j2");
  const l = await text(line);
  h.expect(l.trim().length > 2 && !l.includes("$"), `the tech: the line without a price (${l})`);
  await tid(line).scrollIntoViewIfNeeded();
  await h.shot("job");

  // PR 2: as the server gives it to a technician — the line without its price (priceHidden, the sums empty). Never «$0»; the job's sum
  // and what the visit takes are the job's own. Nobody changes such lines, the office's screen says no «$0.00» either
  const db0 = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const hid = JSON.parse(JSON.stringify(db0));
  hid.db.jobLines = hid.db.jobLines.map((x) => (x.jobId === "j2" ? { ...x, unitPriceCents: 0, totalCents: 0, taxable: false, catalogItemId: undefined, priceHidden: true } : x));
  hid.db.visits.find((v) => v.id === "v2").step = "signed";
  await h.seed("octo.db.v5", hid);
  await h.go("/job/j2");
  const hl = await text(line);
  h.expect(hl.trim().length > 2 && !hl.includes("$"), `the tech: a line the server gave without a price (${hl})`);
  await h.go("/visit/v2");
  h.expect(/\$[1-9]/.test(await text("visit-amount-due")), "the tech: hidden lines — the visit still takes its sum");
  await h.seed("octo.role.v1", "director");
  await h.go("/job/j2");
  const ol = await text(line);
  h.expect(ol.trim().length > 2 && !ol.includes("$"), `the office with lines not reloaded yet: no «$0.00» (${ol})`);
  h.expect((await p.getByTestId("job-lines-add").count()) === 0 && (await p.getByTestId("job-lines-total").count()) === 0, "and no change or total of them");
  // a job without lines: a word the technician understands
  hid.db.jobLines = hid.db.jobLines.filter((x) => x.jobId !== "j2");
  await h.seed("octo.db.v5", hid);
  await h.seed("octo.role.v1", "tech");
  await h.go("/job/j2");
  await p.getByText(/Офис не добавил позиций в эту работу/).locator("visible=true").first().waitFor({ timeout: 8000 });
  await h.seed("octo.db.v5", db0);

  // PR 3: change orders as the server gives them to a technician — no price of a line; the sum only while the client can sign it
  const cos = JSON.parse(JSON.stringify(db0));
  const co = (id, seq, more) => ({ id, jobId: "j2", seq, number: `CO-010${seq}`, reason: `Extra outlets ${seq}`, lines: [{ id: "a", name: "Outlet install", quantity: "2", unit: "ea", unitPriceCents: 0 }], amountCents: 0, taxCents: 0, rowVersion: 1, priceHidden: true, ...more });
  cos.db.changeOrders = [...cos.db.changeOrders, co("co-5360-a", 1, { status: "draft", amountCents: 10800 }),
    co("co-5360-b", 2, { status: "approved", approvalMethod: "on_site", approvedAt: new Date().toISOString(), amountHidden: true })];
  cos.db.visits.find((v) => v.id === "v2").step = "signed";
  await h.seed("octo.db.v5", cos);
  await h.go("/job/j2");
  const rows = await text("job-ov-co-rows");
  h.expect(rows.includes("CO-0101") && rows.includes("CO-0102") && !rows.includes("$"), `the tech: both change orders, no sum (${rows})`);
  await h.go("/visit/v2");
  h.expect(/\$[1-9]/.test(await text("visit-amount-due")), "the tech: a hidden sum of a change order — the visit still takes its money");
  await h.go("/change-order/co-5360-b");
  const signedOne = await text("co-screen");
  h.expect(signedOne.includes("Outlet install") && !signedOne.includes("$"), "the tech: a signed one — what and how much of it, no sum");
  h.expect((await p.getByTestId("co-main").locator("visible=true").count()) === 0, "the tech: nothing to sign on it");
  await h.go("/change-order/co-5360-a");
  h.expect(!(await text("co-screen")).includes("$"), "the tech: a draft — no sum on the card");
  await h.shot("change-order");
  await tid("co-main").click();
  h.expect(/\+\$108\.00/.test(await text("co-sign")), "#3744: at the signature the client sees the sum");
  await tid("co-sign").click({ trial: true }); // the sheet has come up and stands still (nothing is pressed)
  await h.shot("change-order-sign");
  // the office's screen before its first reload: no «$0.00» for what did not come
  await h.seed("octo.role.v1", "director");
  await h.go("/change-order/co-5360-b");
  h.expect(!(await text("co-screen")).includes("$"), "the office with a change order not reloaded yet: no «$0.00»");
  await h.go("/job/j2");
  h.expect(!/\$0\b/.test(await text("job-ov-co-rows")), "…nor in the job's list");
  await h.seed("octo.role.v1", "tech");
  await h.seed("octo.db.v5", db0);

  // PR 4: the office's estimate as the server gives it to a technician — marked, without prices, the deposit real; never «$0»
  const es = JSON.parse(JSON.stringify(db0));
  const bare = (e, more) => Object.assign(e, { createdBy: "m-ivan", pricesHidden: true, totalCents: 0, lines: (e.lines ?? []).map((l) => ({ ...l, totalCents: 0 })),
    doc: { ...e.doc, options: e.doc.options.map((o) => ({ ...o, lines: o.lines.map((l) => ({ ...l, unitPriceCents: 0, unitCostCents: undefined, catalogItemId: undefined })) })), settings: { ...e.doc.settings, discount: null, deposit: { kind: "none" } } } }, more);
  bare(es.db.estimates.find((e) => e.id === "e5"), { depositCents: 50000, depositPaidAt: undefined });
  bare(es.db.estimates.find((e) => e.id === "e4"), { status: "sent", depositCents: undefined });
  es.db.estimateTemplates = [{ id: "t-5360", name: "Six inch", hiddenPrices: ["tl"], doc: { options: [{ id: "o", name: "A", lines: [{ id: "tl", name: "Typed line", group: "labor", quantity: "1", unit: "ea", unitPriceCents: 0 }] }], settings: { discount: null, tax: { enabled: false, rateBps: 0, groups: { service: true, labor: true, material: true } }, deposit: { kind: "none" } } } }];
  // two drafts of extra work: the office's and his own — only his own can be deleted
  es.db.changeOrders = [...es.db.changeOrders, co("co-5360-c", 3, { status: "draft", amountCents: 10800 }), co("co-5360-d", 4, { status: "draft", amountCents: 10800, priceHidden: undefined })];
  await h.seed("octo.db.v5", es);
  await h.go("/estimate/e5");
  await seen("est-no-prices");
  const hdoc = await text("est-client-doc");
  h.expect(hdoc.length > 40 && !hdoc.includes("$"), `the tech: an estimate the server gave without prices — what, no sums (${hdoc.slice(0, 160)})`);
  h.expect((await text("est-deposit")).includes("$500"), "the tech: its deposit to take is there");
  await h.shot("estimate-hidden");
  await h.go("/estimate/e4");
  await seen("est-no-prices");
  h.expect((await p.getByTestId("est-open-sign").count()) === 0 && (await p.getByTestId("onsite-sign").count()) === 0, "the tech: no signature under sums that did not come");
  await h.go("/estimates");
  h.expect(!/\$0\b/.test(await text("est-row-e4")), "the list: hidden, not «$0»");
  await h.go("/estimate/templates");
  h.expect(!(await text("est-tpl-t-5360")).includes("$"), "the tech: a template without its sum");
  await h.shot("templates");
  for (const [id, may] of [["co-5360-c", false], ["co-5360-d", true]]) {
    await h.go(`/change-order/${id}`);
    await seen("co-screen");
    h.expect((await objMoreHas(p, "co-screen", "co-act-delete")) === may, `the tech: «Удалить» of ${id} — ${may ? "his own" : "not his"}`);
  }
  // PR 5: the job and its invoices as the server gives them — only what is still to take. The visit takes the same sum and the money
  await h.seed("octo.db.v5", db0);
  const v2 = db0.db.visits.find((v) => v.id === "v2");
  const j2 = JSON.parse(JSON.stringify(db0));
  j2.db.visits.find((v) => v.id === "v2").step = "signed";
  await h.seed("octo.db.v5", j2);
  await h.go("/visit/v2");
  const dueBefore = await text("visit-amount-due");
  const total = db0.db.invoices.find((i) => i.id === "i1").totalCents;
  Object.assign(j2.db.jobs.find((j) => j.id === v2.jobId), { amountHidden: true, amountCents: total });
  j2.db.invoices = j2.db.invoices.map((i) => (i.jobId === v2.jobId ? { ...i, amountHidden: true, payState: "unpaid", subtotalCents: undefined, taxCents: undefined } : i));
  // …and one paid before (his phone does not know how much), one whose money is on its way
  const more = (id, payState) => ({ id, number: `INV-${id}`, title: id === "p1" ? "Rough-in" : "Second stage", kind: "progress", customerId: "c2", jobId: v2.jobId, totalCents: 0, paidCents: 0, dueDate: "2999-01-01", sentAt: v2.start, amountHidden: true, payState });
  j2.db.invoices.push(more("p1", "paid"), more("p2", "unpaid"));
  await h.seed("octo.db.v5", j2);
  await h.go("/visit/v2");
  h.expect((await text("visit-amount-due")) === dueBefore, `the tech: the visit takes the same without the job's sum (${await text("visit-amount-due")} / ${dueBefore})`);
  await h.go("/job/j2?tab=money");
  h.expect(!/\$0\b/.test((await text("job-invoice-p2"))), `the tech: money on its way — not «$0» (${await text("job-invoice-p2")})`);
  h.expect(/Оплачено/.test(await text("job-invoice-p1")) && !(await text("job-invoice-p1")).includes("$"), `the tech: a paid invoice says so, no «$0» (${await text("job-invoice-p1")})`);
  await h.shot("job-hidden");
  await h.go("/invoice/i1");
  const card = await text("invoice-balance");
  h.expect(/\$[1-9]/.test(card) && (card.match(/\$/g) ?? []).length === 1, `the tech: an invoice — what to take, no total, nothing about what came in (${card})`);
  await h.shot("invoice-hidden");
  // #5303: on his visit he takes the money from the invoice's card too; the visit not started — the step leads to it, no «Принять»
  await seen("invoice-take-payment");
  h.expect((await p.getByTestId("invoice-open-visit").count()) === 0, "#5303 the tech on site: the step is the payment");
  await h.seed("octo.db.v5", db0);
  await h.go("/invoice/i1");
  await seen("invoice-open-visit");
  h.expect((await p.getByTestId("invoice-take-payment").count()) === 0, "#5303 the visit not started: no payment the server would refuse");
  h.expect(/когда вы на месте/.test(await text("invoice-pay-on-visit")), "#5303 …and why");
  await h.shot("invoice-visit-ahead");
  await tid("invoice-open-visit").click();
  await p.waitForURL(/\/visit\/v2/, { timeout: 8000 });
  // the job says the same: «Принять оплату» leads to the visit, not to an invoice that takes nothing
  await h.go("/job/j2");
  await objMore(p, "job-screen", "job-act-pay", { confirm: false });
  await p.waitForURL(/\/visit\/v2/, { timeout: 8000 });
  // a recurring invoice is never his, on site too: who takes the money is said, no dead end (without a visit the card is closed to him)
  const rec = JSON.parse(JSON.stringify(db0));
  rec.db.invoices.find((i) => i.id === "i1").kind = "recurring";
  rec.db.visits.find((v) => v.id === "v2").step = "signed";
  await h.seed("octo.db.v5", rec);
  await h.go("/invoice/i1");
  h.expect(/передайте их офису/.test(await text("invoice-office-pays")), "#5303 a recurring invoice: the office takes it");
  h.expect((await p.getByTestId("invoice-take-payment").count()) === 0 && (await p.getByTestId("invoice-open-visit").count()) === 0, "#5303 a recurring invoice: no step");
  await h.shot("invoice-office-pays");
  await h.seed("octo.db.v5", j2);
  await h.go("/invoice/p1");
  const paidCard = await text("invoice-balance");
  h.expect(!paidCard.includes("$") && /Сумма скрыта/.test(paidCard), `the tech: a paid invoice — paid, its sum hidden (${paidCard})`);
  // the office before its first reload: such a job is «—», not a sum of what is left
  await h.seed("octo.db.v5", es);
  // the office before its first reload: no «$0» for what did not come
  await h.seed("octo.role.v1", "director");
  await h.go("/estimate/e5");
  h.expect(!/\$0\b/.test(await text("est-client-doc")), "the office with an estimate not reloaded yet: no «$0»");
  await h.seed("octo.role.v1", "tech");
  await h.seed("octo.db.v5", db0);

  await h.go("/catalog");
  await seen("catalog-list");
  h.expect(!(await tid("catalog-list").innerText()).includes("$"), "the tech: no price in the price list");
  await h.shot("catalog");

  await h.go("/estimate/e5");
  await seen("est-no-prices");
  const doc = await text("est-client-doc");
  h.expect(doc.length > 40 && !doc.includes("$") && !doc.includes("—\n"), `the tech: the office's estimate — what, no sums (${doc.slice(0, 160)})`);
  h.expect((await p.getByTestId("est-act-pdf").locator("visible=true").count()) === 0, "the tech: no PDF of it (it has the sums)");
  h.expect((await p.getByTestId("est-act-edit").locator("visible=true").count()) === 0, "the tech: no change of it");
  await h.shot("estimate");

  // the editor by its address: not his; the list: no sum of it
  await h.go("/estimate/new?id=e5");
  await seen("no-access");
  h.expect((await p.getByTestId("ue-save").count()) === 0, "the tech: no editor of the office's estimate");

  // the deposit stays: he takes it
  const dep = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  Object.assign(dep.db.estimates.find((e) => e.id === "e5"), { depositCents: 50000, depositPaidAt: undefined });
  await h.seed("octo.db.v5", dep);
  await h.go("/estimate/e5");
  h.expect((await text("est-deposit")).includes("$500"), "the tech: the deposit to take is on the card");
  await h.shot("deposit");

  // one sent by the office: no sums on the card; «Подпись клиента» opens the client's document with them (the client reads what they sign)
  const sent = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  Object.assign(sent.db.estimates.find((e) => e.id === "e4"), { status: "sent", createdBy: "m-ivan" });
  await h.seed("octo.db.v5", sent);
  await h.go("/estimate/e4");
  h.expect(!(await text("est-client-doc")).includes("$"), "the tech: a sent estimate of the office has no sums on the card");
  h.expect((await p.getByTestId("onsite-sign").count()) === 0, "the tech: no signature under a document without its sums");
  await h.shot("sent");
  await tid("est-open-sign").click();
  h.expect(/\$\d/.test(await text("sign-client-doc")), "the client reads the document with its sums before signing");
  await seen("onsite-sign");
  await h.shot("sign");

  // the panel beside the list (1280): the same — no sums, the button opens the signature
  if (p.viewportSize().width >= 1280) {
    await h.go("/estimates?open=e4");
    h.expect(!(await text("est-client-doc")).includes("$"), "1280, the panel: no sums");
    h.expect(!(await text("est-row-e4")).includes("$"), "the list: no sum of the office's estimate");
    await tid("est-open-sign").click();
    await seen("onsite-sign");
  }

  // no right to sign: why there is no button
  const noRight = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const me = noRight.db.members.find((m) => m.id === noRight.db.me);
  me.canSignContracts = false;
  await h.seed("octo.db.v5", noRight);
  await h.go("/estimate/e4");
  h.expect(/с правом подписывать/.test(await text("est-no-prices")), "the tech without the right to sign: the card says who signs");
  h.expect((await p.getByTestId("est-open-sign").count()) === 0, "the tech without the right to sign: no button");
  me.canSignContracts = true;
  await h.seed("octo.db.v5", noRight);

  // the company's signature: he signs for the company — opened the same way, with the sums of what he signs
  const waits = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const e4 = waits.db.estimates.find((e) => e.id === "e4");
  Object.assign(e4, { status: "awaiting_countersign", approval: { optionId: e4.doc.options[0].id, addonIds: [], signerName: "Linda Alvarez", at: new Date().toISOString(), totalCents: e4.totalCents, depositCents: 0 } });
  await h.seed("octo.db.v5", waits);
  await h.go("/estimate/e4");
  h.expect(!(await text("est-client-doc")).includes("$"), "the tech: waiting for the company — no sums until he opens the signature");
  await tid("est-open-sign").click();
  await p.getByText(/\$\d/).locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect(/\$\d/.test(await text("est-client-doc")), "the tech signs for the company: the document has its sums");

  // what he takes stays
  const signed = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  signed.db.visits.find((v) => v.id === "v2").step = "signed";
  await h.seed("octo.db.v5", signed);
  await h.go("/visit/v2");
  h.expect(/\$[1-9]/.test(await text("visit-amount-due")), "the tech: the sum to take on the visit stays");
  await h.shot("pay");

  // his own estimate keeps its prices
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  raw.db.estimates.find((e) => e.id === "e5").createdBy = raw.db.me;
  await h.seed("octo.db.v5", raw);
  await h.go("/estimate/e5");
  h.expect(/\$\d/.test(await text("est-client-doc")), "the tech: his own estimate has its sums");
  h.expect((await p.getByTestId("est-no-prices").count()) === 0, "the tech: nothing is said to be hidden in his own");
};
