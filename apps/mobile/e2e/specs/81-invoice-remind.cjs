// e2e 81: «Напомнить» on an invoice (S20, wave 8), every view
/**
 * - the office opens an overdue invoice of a Spanish-speaking client → «Напомнить» → the sheet says «Язык клиента: Español»
 *   and shows the text in Spanish (rule 7: client's language ≠ app language);
 * - «Напомнить по SMS» opens the phone's SMS with that text and logs the reminder in the client's feed (linked to the invoice);
 *   the invoice then says «Напомнили …»;
 * - the toast of a reminder has no «Вернуть»: the message has gone by the phone's SMS (rule 5, #3880) — a second one is logged too;
 * - the technician has no «Напомнить».
 */
const { invRemind, invRemindCount } = require("../invoiceMenu.cjs");

exports.run = async (h) => {
  const p = h.page;
  await h.go("/invoice");
  const db0 = await h.db();
  const owes = (i) => i.totalCents > i.paidCents;
  const inv = db0.invoices.find((i) => owes(i) && db0.customers.find((c) => c.id === i.customerId)?.phone);
  h.expect(inv, "demo has an owed invoice of a client with a phone");
  // the client speaks Spanish; the app stays in Russian
  await p.evaluate((cid) => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    // the client's main person speaks Spanish: the language lives on the person (docLanguageFor: person → client's main person → lead → company)
    const c = raw.db.customers.find((x) => x.id === cid);
    if (!c.people?.length) c.people = [{ id: `${c.id}-main`, name: c.name, role: "main", phones: [{ number: c.phone, label: "mobile", primary: true }], emails: [] }];
    for (const person of c.people) person.language = "es";
    localStorage.setItem("octo.db.v5", JSON.stringify(raw));
  }, inv.customerId);
  await h.go(`/invoice/${inv.id}`);
  await p.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; }; });
  const reminders = async () => (await h.db()).activities.filter((a) => a.meta?.reminder === "1" && a.meta?.invoiceId === inv.id);

  await invRemind(p);
  const sheet = p.locator('[aria-modal="true"]').filter({ hasText: "Напомнить клиенту" }).last();
  const st = await sheet.innerText();
  h.expect(st.includes("Язык клиента: Español"), "the sheet names the client's language");
  h.expect(/le recordamos/.test(st) && st.includes(inv.number), `Spanish text with the number: ${st.slice(0, 200)}`);
  h.expect(!/напоминаем/.test(st), "not in the app's language");
  await h.shot("sheet");
  await sheet.getByRole("button", { name: "Напомнить по SMS" }).click();
  await p.waitForTimeout(500);
  const opened = await p.evaluate(() => window.__opened);
  h.expect(opened.length === 1 && /^sms:/.test(opened[0]) && decodeURIComponent(opened[0]).includes("le recordamos"), `SMS opened with the Spanish text: ${opened[0]?.slice(0, 120)}`);
  await h.expectText(/Напоминание отмечено/, "toast");
  const r1 = await reminders();
  h.expect(r1.length === 1 && r1[0].subjectType === "customer" && r1[0].subjectId === inv.customerId && r1[0].kind === "sms" && r1[0].direction === "out", "logged in the client's feed, linked to the invoice");
  await h.go(`/invoice/${inv.id}`);
  await h.expectText(/Напомнили /, "the invoice shows when it was reminded");

  // a second reminder: its toast has no «Вернуть» (the message has gone — rule 5, #3880), it is logged
  await p.evaluate(() => { window.open = () => null; });
  await invRemind(p);
  await p.locator('[aria-modal="true"]').filter({ hasText: "Напомнить клиенту" }).last().getByRole("button", { name: "Напомнить по SMS" }).click();
  const toast = p.getByTestId("toast").locator("visible=true").filter({ hasText: "Напоминание отмечено" }).last();
  await toast.waitFor({ timeout: 4000 });
  h.expect((await toast.getByTestId("toast-undo").count()) === 0, "the reminder's toast has no «Вернуть» (rule 5)");
  await p.waitForFunction((id) => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.activities ?? []).filter((a) => a.meta?.reminder === "1" && a.meta?.invoiceId === id).length === 2, inv.id, { timeout: 4000 });
  h.expect((await reminders()).length === 2, "the second reminder is logged");

  // technician: no «Напомнить»
  await p.evaluate(() => localStorage.setItem("octo.role.v1", JSON.stringify("tech")));
  await h.go(`/invoice/${inv.id}`);
  // the summary is there (the sum once; #4015 PR 4 — the head has no row of icons any more)
  await p.getByTestId("invoice-balance").locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await invRemindCount(p)) === 0, "tech: no «Напомнить» (neither the main step nor the icon)");
};
