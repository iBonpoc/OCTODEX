/**
 * e2e 4102 — the client's row of a document shows only the street, whole (DS §12.13.0 ч.3 «Строка контакта», `contactStreet`;
 * #4102 п.1, design- and crm-reviewer 10.12: was «2207 Ocean …, Santa Monica» — the town whole, the street cut). Every view.
 * - #4259: the invoice INV-0102's row says «Клиент» (the client is the big title) — no phone, no address: they are in «⌄»;
 * - #4259 (DS §12.13.0 «Что в «⌄»»): the estimate's row is the name only — its address is in «⌄» (the route circle still takes it);
 * - the job's row is as before (only the street).
 * Finds things by testID; waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  // the row's address line: the last text under the row's words, its text and whether it is cut
  const line = (id) =>
    tid(id).evaluate((el) => {
      const lines = el.innerText.split("\n").map((x) => x.trim()).filter(Boolean);
      const last = lines[lines.length - 1];
      const a = [...el.querySelectorAll("*")].find((d) => d.childElementCount === 0 && d.textContent.trim() === last);
      return { text: last, cut: a ? a.scrollWidth > a.clientWidth + 1 : null, row: el.innerText };
    });
  await h.go("/estimate/e6");
  await p.locator('[data-testid="est-contact"], [data-testid="est-bar"]').locator("visible=true").first().waitFor({ timeout: 8000 });
  // 390: the bottom bar (#4692) holds the circles, no row
  if ((await p.getByTestId("est-contact").locator("visible=true").count()) > 0) {
    const est = await line("est-contact");
    h.expect(est.text === "Linda Alvarez" && !/Ocean Park|Santa Monica/.test(est.row), `#4259: the estimate's row — the name only, the address in «⌄» (${JSON.stringify(est)})`);
  }
  h.expect((await p.getByTestId("est-contact-map").locator("visible=true").count()) === 1, "#4259: the route circle stays in the estimate's row");
  await h.shot("estimate");
  await h.go("/invoice/i2");
  await p.locator('[data-testid="invoice-contact"], [data-testid="invoice-bar"]').locator("visible=true").first().waitFor({ timeout: 8000 }); // 390: the bottom bar (#4692)
  if ((await p.getByTestId("invoice-contact").locator("visible=true").count()) > 0) {
    const inv = await line("invoice-contact");
    h.expect(inv.text === "Клиент" && !/\d{3}|Ave|St\b|Blvd/.test(inv.row), `#4259: the invoice's row — «Клиент», no phone, no address (${JSON.stringify(inv)})`);
  }
};
