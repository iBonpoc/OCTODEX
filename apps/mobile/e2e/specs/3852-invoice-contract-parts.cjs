/**
 * e2e 3852 — the invoice shows what the job's sum is made of, and «Изменён» after a change order (spec 82 §14.3 Ф3, §14.4, С15),
 * every view, by testID:
 * - demo j4: the final INV-0102 sent a day ago; change order №1 approved before → the parts «Смета · Изменение заказа №1», no
 *   «Изменён», no «Отправить заново»;
 * - change order №2 +$450.00 approved AFTER the final was sent (as the server leaves it: the job and the same invoice grew) →
 *   «Изменён: +$450.00 (Изменение заказа №2)» and the step «Отправить заново»; it opens the SMS in the client's language with the
 *   change and the new sum, logs the message in the client's feed; the step is gone, «Изменён» stays;
 * - the client's page (/p/) of a signed estimate whose job has an approved change order: «Estimate EST-0006 · Change order #1
 *   · New price» in the client's language, adding up to the job's sum.
 */
const { waited } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();

  // С15, before: the parts, no change after the sending
  await h.go("/invoice/i2");
  await tid("invoice-parts").waitFor({ timeout: 8000 });
  const parts0 = await tid("invoice-parts").innerText();
  // the parts add up to the job's sum; no total row — the sum is said once, by «К оплате» (design review, П7)
  h.expect(/Изменение заказа №1/.test(parts0) && !parts0.includes("Новая цена"), `the parts: estimate + change order №1, no repeated total (${parts0.slice(0, 160)})`);
  h.expect(await tid("invoice-part-base").isVisible(), "the estimate's part");
  h.expect((await p.getByTestId("invoice-changed").locator("visible=true").count()) === 0, "approved before the sending: no «Изменён»");
  h.expect((await p.getByTestId("invoice-resend").locator("visible=true").count()) === 0, "no «Отправить заново»");
  await h.shot("parts");

  // a change order approved after the final was sent: the job and the same invoice grew by it (what the approval leaves)
  const db0 = await h.db();
  const inv0 = db0.invoices.find((i) => i.id === "i2");
  const job0 = db0.jobs.find((j) => j.id === "j4");
  await h.seed("octo.e2e.noop", 1);
  await p.evaluate(({ at }) => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    const d = raw.db;
    d.changeOrders = [
      ...(d.changeOrders ?? []).filter((c) => c.id !== "e2e-co-2"),
      { id: "e2e-co-2", jobId: "j4", seq: 2, number: "CO-0002", lines: [{ id: "l", name: "Outlet install", quantity: "5", unitPriceCents: 9000 }], amountCents: 45000, taxCents: 0, status: "approved", approvalMethod: "manual", approvedAt: at },
    ];
    d.jobs = d.jobs.map((j) => (j.id === "j4" ? { ...j, amountCents: j.amountCents + 45000 } : j));
    d.invoices = d.invoices.map((i) => (i.id === "i2" ? { ...i, totalCents: i.totalCents + 45000 } : i));
    localStorage.setItem("octo.db.v5", JSON.stringify(raw));
  }, { at: new Date().toISOString() });
  await h.go("/invoice/i2");
  await tid("invoice-changed").waitFor({ timeout: 8000 });
  h.expect((await tid("invoice-changed").innerText()).includes("Изменён: +$450.00 (Изменение заказа №2)"), "«Изменён: +$450.00 (Изменение заказа №2)»");
  h.expect(await tid("invoice-part-co-e2e-co-2").isVisible(), "the part of change order №2");
  // #5161: the longer name wraps — its number is never cut off
  const cut = await tid("invoice-part-co-e2e-co-2").evaluate((el) => [...el.querySelectorAll("*")].some((x) => !x.children.length && x.scrollWidth > x.clientWidth + 1));
  h.expect(!cut, "«Изменение заказа №2» of the invoice's parts is not cut");
  const step = tid("invoice-resend");
  h.expect(await waited(step.waitFor({ timeout: 4000 })), "the step «Отправить заново»");
  await h.shot("changed");

  // «Отправить заново»: the SMS with the change and the new sum, opened — nothing is logged until «Уже отправил» (#5646); then the step goes, «Изменён» stays
  await p.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; }; });
  const logged = async () => (await h.db()).activities.filter((a) => a.meta?.invoiceId === "i2" && a.meta?.reminder === "1").length;
  const n0 = await logged();
  await step.click();
  await h.expectText(/проверьте, что ушло/, "toast: opened, not «sent»");
  const opened = await p.evaluate(() => window.__opened);
  const txt = decodeURIComponent(opened[0] ?? "");
  h.expect(opened.length === 1 && /^sms:/.test(opened[0]) && /Change order #2/.test(txt) && txt.includes("+$450.00"), `SMS in the client's language with the change: ${txt.slice(0, 160)}`);
  // #5646: opening is not sending — the queue asks, «Уже отправил» writes it into the client's feed
  h.expect((await logged()) === n0, "nothing is logged by the opening");
  await h.go("/triage?id=inv-i2");
  await p.getByRole("button", { name: "Уже отправил" }).locator("visible=true").first().click();
  h.expect(await waited(p.waitForFunction(([n]) => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.activities ?? []).filter((a) => a.meta?.invoiceId === "i2" && a.meta?.reminder === "1").length === n + 1, [n0], { timeout: 4000 })), "logged in the client's feed");
  await h.go("/invoice/i2");
  await tid("invoice-changed").waitFor({ timeout: 8000 });
  h.expect(await waited(p.getByTestId("invoice-resend").locator("visible=true").first().waitFor({ state: "detached", timeout: 4000 })), "the step is gone after sending");
  h.expect(await tid("invoice-changed").isVisible(), "«Изменён» stays — a fact");
  h.expect(inv0.totalCents + 45000 === (await h.db()).invoices.find((i) => i.id === "i2").totalCents && !!job0, "the same invoice, the new sum");
  await h.shot("resent");

  // #5146: the technician — what to take, not the sums of the parts
  const his = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  his.db.visits.push({ ...his.db.visits.find((v) => v.id === "v1"), id: "v-5146", jobId: his.db.invoices.find((i) => i.id === "i2").jobId });
  await h.seed("octo.db.v5", his);
  await h.seed("octo.role.v1", "tech");
  await h.go("/invoice/i2");
  h.expect(await waited(tid("invoice-balance").waitFor({ timeout: 8000 })) && /\$\d/.test(await tid("invoice-balance").innerText()), "the tech: «к оплате» of the invoice stays");
  h.expect((await p.getByTestId("invoice-parts").count()) === 0 && (await p.getByTestId("invoice-changed").count()) === 0, "the tech: no sums of the estimate and the change orders");
  h.expect((await p.getByTestId("invoice-pdf").count()) === 0, "the tech: no PDF of the invoice — it lists the sums");
  h.expect(!/Сч[её]т \$/.test(await tid("invoice-balance").innerText()), "the tech: no total of the invoice beside it");
  await h.shot("tech");
  await h.seed("octo.role.v1", "director");

  // /p/: the demo estimate EST-0006 signed, its job with change order №1 +$450.00 (what the server sends: contract_total, change_orders)
  const TOKEN = "demo0handyman0estimate0000000001";
  await h.seed("octo.e2e.noop", 1);
  await p.evaluate((tok) => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    const d = raw.db;
    const e = d.estimates.find((x) => x.token === tok);
    const opt = e.doc.options[0].id;
    e.status = "approved";
    e.approval = { optionId: opt, addonIds: [], signerName: "Client", signature: "", at: new Date().toISOString(), channel: "portal", totalCents: e.totalCents, depositCents: 0 };
    d.jobs = [...d.jobs.filter((j) => j.id !== "e2e-j6"), { id: "e2e-j6", customerId: e.customerId, propertyId: e.propertyId, title: e.title, status: "scheduled", amountCents: e.totalCents + 45000, estimateId: e.id }];
    d.changeOrders = [...(d.changeOrders ?? []).filter((c) => c.id !== "e2e-co-6"), { id: "e2e-co-6", jobId: "e2e-j6", seq: 1, number: "CO-0009", lines: [], amountCents: 45000, taxCents: 0, status: "approved", approvalMethod: "manual", approvedAt: new Date().toISOString() }];
    localStorage.setItem("octo.db.v5", JSON.stringify(raw));
  }, TOKEN);
  await h.go(`/p/${TOKEN}`);
  const block = tid("portal-contract-parts");
  h.expect(await waited(block.waitFor({ timeout: 8000 })), "/p/: the parts of the job's sum");
  await block.scrollIntoViewIfNeeded();
  const bt = await block.innerText();
  h.expect(/Estimate EST-0006/.test(bt) && /Change order #1 · CO-0009/.test(bt) && bt.includes("+$450.00") && /New price/.test(bt), `/p/: in the client's language (${bt.slice(0, 200)})`);
  const db6 = await h.db();
  const total = db6.jobs.find((j) => j.id === "e2e-j6").amountCents;
  h.expect((await tid("portal-part-total").innerText()).includes(`$${(total / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`), "/p/: the total is the job's sum");
  // #3880: the estimate's big total is «Estimate total» here — not read as the job's sum next to «New price»
  h.expect((await p.getByText("Estimate total", { exact: true }).locator("visible=true").count()) === 1, "/p/: the estimate's total reads «Estimate total»");
  h.expect((await p.getByText("Total", { exact: true }).locator("visible=true").count()) === 0, "/p/: no bare «Total» next to the job's parts");
  await h.shot("portal");
};
