/**
 * e2e 5500 — #5432 «удаление и архив»: the faults found by the founder's question. Every view, the director.
 * - «Это нельзя отменить» is not said before a step that gives «Вернуть» or asks by its own sheet (close a lead, cancel a job, void);
 * - a voided invoice is not gone: «Счета» → «Аннулированные» (in no sum), the search finds it with its word, the client keeps «Счета»;
 * - a cancelled job is found with «Отменена»; a document number offers no «Создать клиента»;
 * - «нельзя» says why: a debtor's «В архив», a done job's «Отменить работу» — pale, the press tells.
 */
const { objMore, objMoreHas } = require("../objectScreen.cjs");
const { invAct } = require("../invoiceMenu.cjs");
const { pressEscUntilClosed, sheetGone } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();
  const saved = (fn, arg) =>
    p.waitForFunction(
      ([src, a]) => {
        const db = JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db;
        return !!db && new Function("db", "a", `return (${src})(db, a)`)(db, a);
      },
      [fn.toString(), arg],
      { timeout: 6000 },
    );

  await h.go("/");
  const seed = await h.db();
  const free = (i) => i.paidCents === 0 && !seed.payments.some((x) => x.invoiceId === i.id) && !(seed.creditNotes ?? []).some((n) => n.jobId === i.jobId);
  const inv = seed.invoices.find(free);
  h.expect(!!inv, "the demo has an invoice without money on it");
  const openLead = seed.leads.find((l) => !["won", "lost", "declined"].includes(l.status));
  const doneJob = seed.jobs.find((j) => j.status === "done");
  const debtor = seed.customers.find((c) => c.phone && (c.status ?? "active") === "active" && seed.invoices.some((i) => i.customerId === c.id && i.totalCents > i.paidCents));
  h.expect(!!openLead && !!doneJob && !!debtor, "the demo has an open lead, a done job and a debtor");

  // 1) «Закрыть лид»: its own sheet at once — no «…? Это нельзя отменить» before it
  await h.go(`/lead/${openLead.id}`);
  await tid("lead-more").getByRole("button").first().click();
  await tid("lead-act-close").click();
  await h.sheet().waitFor({ timeout: 5000 });
  await p.getByTestId("menu-items").locator("visible=true").first().waitFor({ state: "hidden", timeout: 3000 });
  h.expect((await count("tpl-confirm-yes")) === 0 && !(await h.sheet().innerText()).includes("Это нельзя отменить"), "close a lead: one question, its own");
  await h.shot("lead-close");
  await pressEscUntilClosed(p);

  // 2) «Аннулировать…»: the reason sheet at once, no «Аннулировать…?»
  await h.go(`/invoice/${inv.id}`);
  await invAct(p, "void");
  h.expect((await count("tpl-confirm-yes")) === 0, "void: no template question before the reason");
  await h.sheet().getByTestId("invoice-void-reason").locator("input, textarea").fill("Wrong amount");
  await h.sheet().getByTestId("invoice-void-confirm").getByRole("button").click();
  await saved((db, id) => (db.voidInvoices ?? []).some((i) => i.id === id), inv.id);
  await sheetGone(p);

  // 3) «Счета»: not among the debts; «Аннулированные» shows it, with no sum on the group
  await h.go("/invoice");
  await tid("money-tile-void").waitFor({ timeout: 8000 });
  h.expect((await count(`invoice-row-${inv.id}`)) === 0, "the voided one is not in the default list");
  await tid("money-tile-void").click();
  await tid(`invoice-row-${inv.id}`).waitFor({ timeout: 5000 });
  const group = await tid("invoice-list-group-void").innerText();
  h.expect(/Аннулированные · 1/.test(group) && /Аннулирован\b|Аннулирован/.test(group) && /Wrong amount/.test(group), `the group: the count, the word, the reason (${group})`);
  h.expect(!/Аннулированные · \$/.test(group), "no sum for the voided");
  await h.shot("voided-list");
  await tid("money-tile-void").click();
  await tid(`invoice-row-${inv.id}`).waitFor({ state: "hidden", timeout: 5000 }).catch(() => {});
  h.expect((await count(`invoice-row-${inv.id}`)) === 0, "pressed again — back to the debts");

  // 4) the search finds it with its word and offers no «Создать клиента» for a number
  await h.go(`/search?q=${inv.number}`);
  await tid("search-hit").waitFor({ timeout: 8000 });
  h.expect((await tid("search-hit").innerText()).includes("Аннулирован"), "the hit says «Аннулирован»");
  await h.shot("search-voided");
  await h.go("/search?q=INV-9999");
  await p.getByText("INV-9999").locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await count("search-new-client")) === 0, "no «Создать клиента „INV-9999“»");
  await h.go("/search?q=Zzyzx");
  await tid("search-new-client").waitFor({ timeout: 8000 });

  // 5) the client keeps «Счета» though the only invoice is voided
  const after = await h.db();
  const mine = (i) => i.customerId === inv.customerId;
  await h.seed("octo.db.v5", {
    ...(await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")))),
    db: { ...after, invoices: after.invoices.filter((i) => !mine(i)), payments: after.payments.filter((x) => !mine(x)), estimates: after.estimates.filter((e) => !mine(e)), jobs: after.jobs.map((j) => (j.customerId === inv.customerId ? { ...j, amountCents: 0 } : j)), advances: [], creditNotes: [] },
  });
  await h.go(`/client/${inv.customerId}`);
  await tid("client-screen-sections-money").click();
  await tid(`client-void-${inv.id}`).waitFor({ timeout: 8000 });
  h.expect(true, "the client's «Счета» is there with the voided one");
  await h.shot("client-voided");

  // 6) a done job: «Отменить работу…» pale, the press says why
  await h.go(`/job/${doneJob.id}`);
  h.expect(await objMoreHas(p, "job-screen", "job-act-cancel"), "a done job keeps «Отменить работу…»");
  await objMore(p, "job-screen", "job-act-cancel", { confirm: false });
  await p.getByText("Выполненную работу отменить нельзя").locator("visible=true").first().waitFor({ timeout: 5000 });
  h.expect((await count("job-cancel-confirm")) === 0, "no sheet for a done job");
  await h.shot("job-done-why");

  // 7) a job cancelled: «⋯» opens its sheet at once; then the search finds it with «Отменена»
  const openJob = seed.jobs.find((j) => j.id === "j6");
  await h.go(`/job/${openJob.id}`);
  await objMore(p, "job-screen", "job-act-cancel", { confirm: false });
  await h.sheet().getByTestId("job-cancel-reason").waitFor({ timeout: 5000 });
  h.expect((await count("tpl-confirm-yes")) === 0, "cancel a job: one question, its own");
  await h.sheet().getByTestId("job-cancel-reason").locator("input, textarea").fill("Client changed his mind");
  await h.sheet().getByTestId("job-cancel-confirm").getByRole("button").click();
  await saved((db, id) => (db.cancelledJobs ?? []).some((j) => j.id === id), openJob.id);
  await sheetGone(p);
  await h.go(`/search?q=${openJob.number}`);
  await tid("search-hit").waitFor({ timeout: 8000 });
  h.expect((await tid("search-hit").innerText()).includes("Отменена"), "the cancelled job is found, «Отменена»");
  await h.shot("search-cancelled");

  // 8) a debtor in the list: «В архив» is there, pale; the press says why and changes nothing
  await h.go("/clients");
  const row = tid(`client-row-${debtor.id}`);
  await row.waitFor({ timeout: 8000 });
  await row.scrollIntoViewIfNeeded();
  const box = await row.boundingBox();
  await p.mouse.move(box.x + box.width / 3, box.y + box.height / 2);
  await p.mouse.down();
  await tid("menu-items").waitFor({ timeout: 3000 });
  await p.mouse.up();
  await h.shot("debtor-menu");
  await tid(`client-row-swipe-archive-${debtor.id}-menu`).click();
  await p.getByText(/Должен \$[\d,.]+ — неактивным после оплаты/).locator("visible=true").first().waitFor({ timeout: 5000 });
  h.expect(((await h.db()).customers.find((c) => c.id === debtor.id).status ?? "active") === "active", "the debtor stays active");
};
