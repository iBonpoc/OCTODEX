/**
 * e2e 386 — the invoice's head as every object's (DS §12.13.0, #4015 PR 4; was #3012/#2995 «a row of icons»), an owed invoice of a
 * client with a phone and an email, as the director, every view, by testID:
 * - the client's row (`ContactRow`): ☎ · SMS round icons with VoiceOver labels; the e-mail is not in the head (sending is in «⋯»);
 * - the summary under it: «К оплате» and the sum once, then the pair «Напомнить» · «Принять оплату» (the column on 390, main on top)
 *   — the button never names the sum;
 * - «⋯»: «Отправить по SMS» / «Отправить на почту» (#4278), ссылка, PDF — and «Аннулировать…» red and last; «Напомнить» is the pair's, not «⋯»'s;
 * - «Напомнить» of the pair opens its sheet.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();

  await h.go("/invoice");
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  // sent, owed and not due yet: its next step is «Принять оплату» (an overdue one's is «Напомнить» — InvoiceCard invoiceStep)
  const now = new Date().toISOString();
  const inv = raw.db.invoices.find((i) => i.totalCents > i.paidCents && i.sentAt && i.dueDate > now && raw.db.customers.some((c) => c.id === i.customerId && c.phone));
  h.expect(inv, "demo has a sent, owed, not yet due invoice of a client with a phone");
  // the client gets an email too: every way to send is offered
  const cust = raw.db.customers.find((c) => c.id === inv.customerId);
  cust.email = cust.email || "e2e386@example.com";
  await h.seed("octo.db.v5", raw);

  await h.go(`/invoice/${inv.id}`);
  await tid("invoice-screen-more").waitFor({ timeout: 8000 });
  // the client's row: ☎ · SMS, each a labelled round icon, in one row; no e-mail circle in the head
  // 390: the card's bottom bar (#4692) holds the circles; 820/1280: the client's row
  await p.locator('[data-testid="invoice-contact"], [data-testid="invoice-bar"]').locator("visible=true").first().waitFor({ timeout: 8000 });
  const barOn = (await p.getByTestId("invoice-bar").locator("visible=true").count()) > 0;
  const icons = [];
  for (const id of ["invoice-contact-call", "invoice-contact-sms"]) {
    await tid(id).waitFor({ timeout: 3000 });
    const label = await tid(id).getAttribute("aria-label");
    h.expect(label && label.length > 2, `«${id}» is an icon with a VoiceOver label (${label})`);
    icons.push(await tid(id).boundingBox());
  }
  h.expect(icons[0].x < icons[1].x && Math.abs(icons[0].y - icons[1].y) <= 2, "☎ · SMS stand in one row, in that order");
  h.expect((await p.getByTestId("invoice-contact-email").count()) === 0, "no e-mail circle in the head");
  h.expect((await p.getByTestId("invoice-call").count()) + (await p.getByTestId("invoice-screen-actions").count()) === 0, "the old row of icons is gone");

  // the summary: the sum once, then the pair — «Принять оплату» (no sum on it) and «Напомнить» beside it
  await tid("invoice-take-payment").waitFor({ timeout: 3000 });
  const word = (await tid("invoice-take-payment").innerText()).trim();
  // 390 (#4692): the bar's button is the template's short «Принять $680.00» (154 wide); 820/1280: the step word, never the sum
  if (barOn) h.expect(/^Принять/.test(word), `the bar's main button says the step (${word})`);
  else h.expect(/Принять оплату/.test(word) && !/\$/.test(word), `the main button says the step, never the sum (${word})`);
  h.expect((await p.getByTestId("invoice-take-payment").locator("visible=true").count()) === 1, "one main button");
  const pay = await tid("invoice-take-payment").boundingBox();
  const bal = await tid("invoice-balance").boundingBox();
  const row = barOn ? null : await tid("invoice-contact").boundingBox();
  // 390 / 820: the summary under the client's row; 1280: both in the right column, the row over the summary (DS §12.12 «Десктоп»,
  // #4114 п.1; it was the row on the left, the summary beside it — #4015, spec 4064)
  const order = barOn ? true : h.layout.width >= 1280 ? row.y < bal.y && Math.abs(row.x - bal.x) < 24 : row.y < bal.y;
  if (barOn) h.expect(pay.y > bal.y + bal.height, `390 (#4692): the step is the bottom bar's button, under the summary (step ${Math.round(pay.y)}; summary ${Math.round(bal.y)})`);
  else h.expect(order && pay.y > bal.y && pay.y < bal.y + bal.height, `the client's row, then the summary with the step in it (row ${Math.round(row.x)},${Math.round(row.y)}; summary ${Math.round(bal.x)},${Math.round(bal.y)}; step ${Math.round(pay.y)})`);
  // 390 (#4692): the bar holds the one step; «Напомнить» is in «⋯» (one step — one place)
  if (!barOn) {
    await tid("invoice-remind-main").waitFor({ timeout: 3000 });
    const rem = await tid("invoice-remind-main").boundingBox();
    // the pair's own rule (ButtonPair, DS §7.3–§7.4): in a row «Напомнить» left of «Принять оплату»; labels too long for halves
    // (390) — the column, the main on top
    const inRow = Math.abs(rem.y - pay.y) <= 2;
    h.expect(inRow ? rem.x < pay.x : pay.y < rem.y, `the pair: ${inRow ? "«Напомнить» left of «Принять оплату»" : "«Принять оплату» over «Напомнить»"}`);
  }
  await h.shot("card");

  // «⋯»: the document's actions; «Аннулировать…» red and the last
  await tid("invoice-screen-more").getByRole("button").first().click();
  await tid("menu-items").waitFor({ timeout: 3000 });
  const inMenu = await p.evaluate(() =>
    [...document.querySelectorAll('[data-testid="menu-items"] [data-testid]')].filter((e) => e.offsetParent !== null).map((e) => e.getAttribute("data-testid")).filter((x) => /^invoice-/.test(x)),
  );
  for (const id of ["invoice-act-email", "invoice-act-sms"]) h.expect(inMenu.includes(id), `«⋯» has «${id}» (${inMenu.join(", ")})`);
  // #4278: a verb with the way — «Отправить по SMS» / «Отправить на почту», not a bare «SMS» / «Email»
  for (const [id, w] of [["invoice-act-sms", "Отправить по SMS"], ["invoice-act-email", "Отправить на почту"]]) {
    const said = (await tid(id).innerText()).trim();
    h.expect(said.includes(w), `«${w}» in «⋯» (${said})`);
  }
  // #4093 п.б (founder 11.12): the PDF is the summary's round «PDF», not in «⋯»
  h.expect(!inMenu.includes("invoice-act-pdf"), `«⋯» has no «PDF» (${inMenu.join(", ")})`);
  // 390 (#4692): the bottom bar holds the one step, the second step («Напомнить») is in «⋯»; 820/1280: the pair's
  if (!barOn) h.expect(!inMenu.some((x) => /^invoice-remind/.test(x)), `«Напомнить» is the pair's, not «⋯»'s (${inMenu.join(", ")})`);
  h.expect(inMenu[inMenu.length - 1] === "invoice-void-item", `«Аннулировать…» is the last (${inMenu.join(", ")})`);
  await h.shot("menu");
  await pressEscUntilClosed(p);
  // «Напомнить» of the pair opens its sheet
  // 390 (#4692): «Напомнить» is in «⋯» (the bottom bar holds the one step)
  if (barOn) await tid("invoice-screen-more").getByRole("button").first().click();
  await tid("invoice-remind-main").click();
  const remindSheet = p.locator('[aria-modal="true"]').filter({ hasText: "Напомнить клиенту" }).last();
  await remindSheet.waitFor({ timeout: 4000 });
};
