/**
 * e2e 483 (#2017) — the message to the client about an invoice (story map S9 «Счёт», S20 «Напоминание»). Six views (h.layout).
 * С1 ДАНО the demo company has no payment method, КОГДА the director opens an unpaid invoice and «Напомнить», ТОГДА the card
 *    and the sheet say the methods are missing (the common banner, over «Напомнить», #5305), the text has no «Как оплатить: —», and «Заполнить способы оплаты» closes the
 *    sheet and opens the company's payment settings; a dispatcher (read-only settings) sees, on the card and in the sheet, no button but what to do — ask the director (#5305, rule 33).
 * С2 ДАНО the invoice's job comes from the client's signed estimate with a link, ТОГДА the text carries the link /p/<token>.
 * С3 ДАНО the client speaks es, ТОГДА the text and its link line are in Spanish.
 * The demo's own data, changed in the local base from a page without the app (h.seed).
 */
const { sheetGone } = require("../sheet.cjs");
const { invRemind } = require("../invoiceMenu.cjs");

exports.run = async (h) => {
  const p = h.page;
  await h.go("/more");
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const db = raw.db;
  const inv = db.invoices.find((i) => i.totalCents - i.paidCents > 0 && i.jobId);
  const est = db.estimates.find((e) => e.token && !e.linkRevokedAt);
  h.expect(!!inv && !!est, `the demo has an unpaid invoice (${inv && inv.id}) and an estimate with a link (${est && est.token})`);
  const job = db.jobs.find((j) => j.id === inv.jobId);
  job.estimateId = est.id;
  // the client's own signed estimate (another client's or an unsigned one gives no link — unit test invoiceMessage)
  est.customerId = inv.customerId;
  est.status = "approved";
  db.company.payment = {};
  // the client speaks Spanish and can be reached
  db.customers = db.customers.map((c) => {
    if (c.id !== inv.customerId) return c;
    const people = c.people && c.people.length ? c.people.map((x, i) => (i === 0 ? { ...x, language: "es" } : x)) : [{ id: "m483", name: c.name, role: "main", phones: [], emails: [], language: "es" }];
    return { ...c, phone: c.phone || "(818) 555-0483", people };
  });
  await h.seed("octo.db.v5", raw);

  const at = () => new URL(p.url()).pathname;
  await h.go(`/invoice/${inv.id}`);
  await p.getByTestId("invoice-no-how").locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("invoice-no-how-action").locator("visible=true").count()) > 0, `С1 ${JSON.stringify(h.layout)}: the director has «Заполнить способы оплаты»`);
  // #5305: the common banner — the title, the hint — and it stands over the reminder row
  const banner = p.getByTestId("invoice-no-how").locator("visible=true").first();
  const bannerText = await banner.innerText();
  h.expect(/Способы оплаты не заполнены/.test(bannerText) && /В сообщении клиент не увидит, как оплатить/.test(bannerText), `the banner's title and hint (${bannerText})`);
  const reminder = p.getByTestId("invoice-reminder").locator("visible=true").first();
  await reminder.waitFor({ timeout: 5000 }); // i1 is overdue: the row is there
  const b = await banner.boundingBox();
  const r = await reminder.boundingBox();
  h.expect(b.y + b.height <= r.y, `the warning stands over «Напомнить» (${Math.round(b.y + b.height)} ≤ ${Math.round(r.y)})`);
  await invRemind(p);
  const sheet = h.sheet();
  const msg = sheet.getByTestId("remind-text");
  await msg.getByText(new RegExp(`/p/${est.token}`)).first().waitFor({ timeout: 8000 });
  const text = await msg.innerText();
  h.expect(!/cómo pagar|как оплатить|how to pay/i.test(text) && !/:\s*—/.test(text), `С1 ${JSON.stringify(h.layout)}: no «How to pay: —» (${text.slice(0, 160)})`);
  h.expect(/Ver y pagar: \S+\/p\//.test(text), `С2/С3 ${JSON.stringify(h.layout)}: the client page link, in Spanish`);
  h.expect(/factura/.test(text), `С3 ${JSON.stringify(h.layout)}: the text is in Spanish`);
  await sheet.getByTestId("remind-no-how").waitFor({ timeout: 5000 });
  await h.shot("remind-no-how");
  await sheet.getByTestId("remind-no-how-action").getByRole("button").click();
  await sheetGone(p);
  await p.waitForFunction(() => location.pathname.startsWith("/company/documents"), null, { timeout: 8000 });
  h.expect(at().startsWith("/company/documents"), `С1 ${JSON.stringify(h.layout)}: the company's payment settings (${at()})`);

  // #5305: «Принять $1,410.00» on the phone's bottom bar stands in ONE line
  const big = JSON.parse(await p.evaluate(() => localStorage.getItem("octo.db.v5")));
  big.db.invoices = big.db.invoices.map((i) => (i.id === "i2" ? { ...i, totalCents: 141000, paidCents: 0 } : i));
  await h.seed("octo.db.v5", big);
  await h.go("/invoice/i2");
  await p.getByTestId("invoice-screen").locator("visible=true").first().waitFor({ timeout: 8000 });
  if (h.layout.width === 390) {
    const take = p.getByTestId("invoice-take-payment").locator("visible=true").first();
    await take.waitFor({ timeout: 8000 });
    const lines = await take.evaluate((el) => {
      const words = [...el.querySelectorAll("*")].find((n) => !n.children.length && /\$1,410\.00/.test(n.textContent));
      if (!words) return 0;
      const range = document.createRange();
      range.selectNodeContents(words);
      return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
    });
    h.expect(lines === 1, `the step with its amount stands in one line (${lines}: ${await take.innerText()})`);
  }

  // a dispatcher: the note, no button (the settings are read-only to it)
  await h.seed("octo.role.v1", "dispatcher");
  await h.go(`/invoice/${inv.id}`);
  await p.getByTestId("invoice-no-how").locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("invoice-no-how-action").count()) === 0, `С1 dispatcher ${JSON.stringify(h.layout)}: no «Заполнить способы оплаты»`);
  // #5305 (rule 33): no button — the words say what to do, on the card and in the sheet
  const ask = /Попросите директора заполнить их/;
  const note = await p.getByTestId("invoice-no-how").locator("visible=true").first().innerText();
  h.expect(ask.test(note), `the dispatcher's card says to ask the director (${note})`);
  await invRemind(p);
  await h.sheet().getByTestId("remind-no-how").waitFor({ timeout: 5000 });
  const inSheet = await h.sheet().getByTestId("remind-no-how").innerText();
  h.expect(ask.test(inSheet) && (await p.getByTestId("remind-no-how-action").count()) === 0, `the dispatcher's sheet says to ask the director, no button (${inSheet})`);
};
