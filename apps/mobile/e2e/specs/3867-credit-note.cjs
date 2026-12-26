/**
 * e2e 3867 — «Возврат клиенту» (#3867; spec 82 §15.7, §15.9 С19.a, С19.b, С19.f, С19.j), every view, by testID:
 * - the office takes off more than is left to bill on demo j1 ($3,420.00, its deposit $342.00 paid): the sheet does not refuse —
 *   over the step «Клиенту причитается $22.00 — после одобрения выберете…»; approved, the job's sum $320.00, CN $22.00 waits,
 *   and once the approval's toast is gone the choice «Вернуть или зачесть» opens by itself (closed here — chosen later);
 * - the job's overview shows the credit note; «Требует действия» has «Возврат клиенту … — вернуть или зачесть?»; the client's
 *   «Деньги» — its row; the deposit's receipt «Вернуть» leads into the credit note (never a second refund — С19.j);
 * - the card: «Вернуть или зачесть» → «Вернуть» by the deposit's payment → the confirmation → done: the note closed, the
 *   deposit still paid (С19.b), its card says «Закрыт»;
 * - the tech sees no credit note on the job.
 */
const { MODAL, pressEscUntilClosed, sheetGone, waited } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const money = (c) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;

  // the office: a minus past what is billed — no refusal, the credit note said over the step
  await h.go("/job/j1");
  await tid("job-screen-create").waitFor({ timeout: 8000 });
  await tid("job-screen-create").getByRole("button").first().click();
  await tid("menu-items").waitFor({ timeout: 3000 });
  await tid("job-create-changeOrder").click();
  await tid("chg-sheet").waitFor({ timeout: 4000 });
  const db0 = await h.db();
  const job0 = db0.jobs.find((j) => j.id === "j1").amountCents;
  const billed = db0.invoices.filter((i) => i.jobId === "j1" && i.kind !== "standalone" && i.kind !== "recurring").reduce((s, i) => s + (i.kind === "final" ? Math.min(i.paidCents, i.totalCents) : i.totalCents), 0);
  const minus = job0 - billed + 2200; // $22.00 past what is left to bill
  await tid("chg-remove-line").click();
  const nameBox = p.locator('[data-testid^="est-name-"]:not([data-testid$="-label"]):not([data-testid$="-frame"])').locator("visible=true").last();
  await nameBox.waitFor({ timeout: 3000 });
  const lineId = (await nameBox.getAttribute("data-testid")).slice("est-name-".length);
  await nameBox.locator("textarea").fill("Client keeps the old vanity");
  await tid(`est-price-${lineId}`).locator("input").fill(String(minus / 100));
  const said = () => p.waitForFunction(() => /Клиенту причитается \$22\.00 — после одобрения/.test(document.body.innerText), null, { timeout: 4000 });
  h.expect(await waited(said()), "over the step: «Клиенту причитается $22.00 — после одобрения выберете…»");
  h.expect((await p.getByTestId("field-chg-limit-error").locator("visible=true").count()) === 0, "past what is billed: no error under the lines");
  await h.shot("sheet-credit");
  await tid("chg-add").click();
  await sheetGone(p);
  const made = () => p.waitForFunction(() => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.creditNotes ?? []).some((n) => n.jobId === "j1" && n.status === "open"), null, { timeout: 4000 });
  h.expect(await waited(made()), "С19.a approved: a credit note of the job waits for the choice");
  const db1 = await h.db();
  const note = db1.creditNotes.find((n) => n.jobId === "j1");
  h.expect(note.amountCents === 2200 && note.refundedCents === 0 && note.appliedCents === 0, `CN $22.00 (${note.amountCents})`);
  h.expect(db1.jobs.find((j) => j.id === "j1").amountCents === job0 - minus, "the job's sum dropped by the whole minus");
  h.expect(db1.invoices.find((i) => i.id === "i5").paidCents === 34200, "the paid deposit is untouched");
  h.expect(await waited(tid("cn-form").waitFor({ timeout: 12000 })), "the choice opens by itself after the toast");
  // closed by Esc (on 820/1280 its «Закрыть» may be under the approval's toast as it goes)
  await pressEscUntilClosed(p, p.locator(MODAL).last());
  await sheetGone(p);

  // the job's overview: the credit note under the change orders
  await h.go("/job/j1");
  await tid(`job-ov-cn-${note.id}`).waitFor({ timeout: 8000 });
  h.expect((await tid(`job-ov-cn-${note.id}`).innerText()).includes(note.number), "the job shows the credit note");
  await h.shot("job");

  // «Требует действия» (triage): its card
  await h.go("/triage");
  const card = () => p.waitForFunction((num) => document.body.innerText.includes(`Возврат клиенту ${num}`), note.number, { timeout: 8000 });
  h.expect(await waited(card()), "«Требует действия»: «Возврат клиенту CN-… — вернуть или зачесть?»");

  // the client's «Деньги»: its row
  await h.go("/client/c1?tab=money");
  h.expect(await waited(tid(`client-cn-${note.id}`).waitFor({ timeout: 8000 })), "the client's money: the credit note's row");

  // the deposit's receipt: «Вернуть» leads into the credit note (С19.j — never a second refund)
  await h.go("/receipt/pay5");
  await tid("rcpt-more").waitFor({ timeout: 8000 });
  await tid("rcpt-more").getByRole("button").first().click();
  await tid("rcpt-refund-cn").waitFor({ timeout: 3000 });
  h.expect((await p.getByTestId("rcpt-refund").locator("visible=true").count()) === 0, "С19.j no ordinary refund while the note is open");
  await tid("rcpt-refund-cn").click();

  // the card: «Вернуть или зачесть» → «Вернуть» by the deposit → confirm
  await tid("cn-screen").waitFor({ timeout: 8000 });
  h.expect((await tid("cn-card-left").innerText()).includes(money(2200)), "the card: $22.00 left");
  h.expect((await tid("cn-main").innerText()).includes(`Вернуть ${money(2200)}`), "the main step names what opens: «Вернуть $22.00»");
  await h.shot("card");
  await tid("cn-main").click();
  await tid("cn-form").waitFor({ timeout: 4000 });
  const way = p.getByTestId("cn-way-refund").locator("visible=true");
  if (await way.count()) await way.first().click();
  await tid("cn-source").waitFor({ timeout: 3000 });
  h.expect((await tid("cn-source").innerText()).includes(money(2200)), "the sheet: up to $22.00 back by the deposit's payment");
  await h.shot("choose");
  await tid("cn-next").getByRole("button").first().click();
  await tid("cn-confirm").waitFor({ timeout: 3000 });
  await tid("cn-do").getByRole("button").first().click();
  await sheetGone(p);
  const closed = () => p.waitForFunction((id) => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.creditNotes ?? []).some((n) => n.id === id && n.status === "closed"), note.id, { timeout: 4000 });
  h.expect(await waited(closed()), "С19.b refunded: the credit note closed");
  const db2 = await h.db();
  h.expect(db2.creditNotes.find((n) => n.id === note.id).refundedCents === 2200, "refunded $22.00");
  h.expect(db2.invoices.find((i) => i.id === "i5").paidCents === 34200, "С19.b the deposit stays paid");
  h.expect(db2.payments.find((x) => x.id === "pay5").refundedCents === 2200, "the payment gave back $22.00");
  h.expect(await waited(tid("cn-screen").getByText("Закрыт", { exact: true }).waitFor({ timeout: 4000 })), "the card says «Закрыт»");
  h.expect((await p.getByTestId("cn-main").locator("visible=true").count()) === 0, "closed: no «Вернуть или зачесть»");

  // the tech: no credit note on the job
  await h.seed("octo.role.v1", "tech");
  await h.go("/job/j1");
  h.expect(await waited(p.getByTestId("job-ov-co").locator("visible=true").first().waitFor({ timeout: 8000 })), "the tech: the job's change orders are there");
  h.expect((await p.getByTestId(`job-ov-cn-${note.id}`).locator("visible=true").count()) === 0, "the tech: no credit note");
  await h.seed("octo.role.v1", "director");
};
