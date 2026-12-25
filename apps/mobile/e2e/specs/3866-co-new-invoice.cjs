/**
 * e2e 3866 — a change order's new invoice (#3865, #3866; spec 82 §14.3 Ф3, Ф4, С16, С17), every view, by testID:
 * - «Настройки компании → Документы»: «Срок оплаты счёта» (#4987, founder 20.12) — «Сразу» by default, «15 дней» chosen and saved;
 * - demo j4 (opened again: «Завершена» is #3868), its final INV-0102 sent, not paid, not due yet (Ф3): the sheet's step says nothing of a new invoice (the
 *   final grows);
 * - the final paid $100.00 (Ф4): over «Добавить · +$X» the note «Будет новый счёт на $X — отправить его можно из счёта» (rule 5: seen before the tap);
 *   «Добавить» → the final as it was, a new invoice of the change order — sent, due today + 15 (the company's day), titled
 *   «… #N …» in the client's language, never «CO-0001»;
 * - the client's page of the change order (/p/demo-<id>): the new invoice — its title, sum and «Pay» to the estimate's page.
 */
const { sheetGone, waited } = require("../sheet.cjs");
const { addDays, dayKey } = require("../companyTime.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const kept = (fn, arg) => p.waitForFunction(fn, arg, { timeout: 4000 });

  // С17: the company's terms
  await h.go("/company/documents");
  // #4740: «Срок оплаты счёта · Сразу ⌄» — a field with its menu
  await tid("co-invoice-due-button").waitFor({ timeout: 8000 });
  await h.shot("terms-default");
  await tid("co-invoice-due-button").click();
  await tid("co-invoice-due-15").click();
  await h.click("Сохранить");
  h.expect(await waited(kept(() => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.company?.payment?.invoiceDueDays === 15)), "«Срок оплаты счёта» 15 дней is saved");

  // the final of j4: not paid, not due yet (rule 19: a date the calendar never passes)
  const raw0 = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  raw0.db.invoices = raw0.db.invoices.map((i) => (i.id === "i2" ? { ...i, paidCents: 0, dueDate: "2999-12-31" } : i));
  raw0.db.payments = (raw0.db.payments ?? []).filter((x) => x.invoiceId !== "i2");
  // the demo's j4 is done: change orders there are #3868 — here an open job of the same final
  // …and of a signed estimate with a client link (the demo's j4 has none): the client pays the new invoice there
  raw0.db.jobs = raw0.db.jobs.map((j) => (j.id === "j4" ? { ...j, status: "scheduled", estimateId: "e6" } : j));
  await h.seed("octo.db.v5", raw0);
  const openSheet = async () => {
    await h.go("/job/j4");
    await tid("job-screen-create").waitFor({ timeout: 8000 });
    await tid("job-screen-create").getByRole("button").first().click();
    await tid("menu-items").waitFor({ timeout: 3000 });
    await tid("job-create-changeOrder").click();
    await tid("chg-sheet").waitFor({ timeout: 4000 });
    await tid("chg-from-catalog").click();
    await p.locator('[data-testid^="chg-cat-"]').locator("visible=true").first().click();
    await tid("chg-lines").waitFor({ timeout: 4000 });
  };
  // Ф3: the final grows — no new invoice to tell of
  await openSheet();
  const note0 = (await p.getByTestId("chg-add-reason").locator("visible=true").count()) ? await tid("chg-add-reason").innerText() : "";
  h.expect(!/новый счёт/i.test(note0), `Ф3: no «новый счёт» over the step (${note0})`);
  await h.shot("f3-no-note");

  // Ф4: the final paid $100.00
  const raw1 = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  raw1.db.invoices = raw1.db.invoices.map((i) => (i.id === "i2" ? { ...i, paidCents: 10000 } : i));
  await h.seed("octo.db.v5", raw1);
  const db0 = await h.db();
  const fin0 = db0.invoices.find((i) => i.id === "i2").totalCents;
  const ids0 = (db0.changeOrders ?? []).map((c) => c.id);
  await openSheet();
  const note = await tid("chg-add-reason").innerText();
  const label = await tid("chg-add").innerText();
  const sum = (label.match(/\+(\$[\d,.]+)/) || [])[1];
  h.expect(!!sum && note.includes(`Будет новый счёт на ${sum} — отправить его можно из счёта`), `Ф4: «Будет новый счёт на ${sum}…» over «${label}» (${note})`);
  await h.shot("f4-note");
  await tid("chg-add").click();
  await sheetGone(p);
  const approved = () => kept(([ids]) => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.changeOrders ?? []).some((c) => c.jobId === "j4" && c.status === "approved" && c.billedInvoiceId && !ids.includes(c.id)), [ids0]);
  h.expect(await waited(approved()), "Ф4: approved, with its own invoice");
  const db1 = await h.db();
  const co = db1.changeOrders.find((c) => c.jobId === "j4" && !ids0.includes(c.id));
  const inv = db1.invoices.find((i) => i.id === co.billedInvoiceId);
  h.expect(db1.invoices.find((i) => i.id === "i2").totalCents === fin0, "С16: the final paid in part is not changed");
  h.expect(inv && inv.totalCents === co.amountCents && !!inv.sentAt && inv.paidCents === 0, "С16: the new invoice of the change order, sent");
  // the page's clock (E2E_NOW may move it), the company's day
  const today = dayKey(await p.evaluate(() => Date.now()));
  h.expect(inv.dueDate === addDays(today, 15), `С17: due the day of approval + 15 (${inv.dueDate})`);
  h.expect(/(Change order #|Изменение заказа №|Orden de cambio n\.º )\d+/.test(inv.title) && !/CO-\d/.test(inv.title), `the title in the client's language (${inv.title})`);
  // the client's page of the change order (spec 82 §14.3: the yes by the link — the new invoice with it): its title, sum,
  // due date and «Pay» — the estimate's page, where invoices are paid
  const estToken = db1.estimates.find((e) => e.id === "e6").token;
  await h.go(`/p/demo-${co.id}`);
  const card = tid("cop-invoice");
  h.expect(await waited(card.waitFor({ timeout: 8000 })), "/p/: the new invoice is on the change order's page");
  const cardText = await card.innerText();
  h.expect(cardText.includes(inv.title) && cardText.includes("$"), `/p/: its title and sum (${cardText.slice(0, 120)})`);
  await h.shot("portal-invoice");
  await tid("cop-invoice-pay").getByRole("button").first().click();
  h.expect(await waited(p.waitForURL((u) => u.pathname === `/p/${estToken}`, { timeout: 6000 })), "«Pay» opens the estimate's page, where the invoice is paid");
  await h.go(`/invoice/${inv.id}`);
  h.expect(await waited(p.getByText(inv.title).locator("visible=true").first().waitFor({ timeout: 6000 })), "the new invoice opens with its title");
  await h.shot("new-invoice");
};
