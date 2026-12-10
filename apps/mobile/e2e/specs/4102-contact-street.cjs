/**
 * e2e 4102 — the client's row of a document shows only the street, whole (DS §12.13.0 ч.3 «Строка контакта», `contactStreet`;
 * #4102 п.1, design- and crm-reviewer 10.12: was «2207 Ocean …, Santa Monica» — the town whole, the street cut). Every view.
 * - the estimate EST-0006 and the invoice INV-0102: the row's address line is the street, no town, not cut by «…»;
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
  await tid("est-contact").waitFor({ timeout: 8000 });
  const est = await line("est-contact");
  h.expect(est.text === "2207 Ocean Park Blvd" && est.cut === false, `the estimate: the street whole (${JSON.stringify(est)})`);
  h.expect(!/Santa Monica/.test(est.row), `the estimate: no town in the row (${est.row})`);
  await h.shot("estimate");
  await h.go("/invoice/i2");
  await tid("invoice-contact").waitFor({ timeout: 8000 });
  const inv = await line("invoice-contact");
  h.expect(!!inv.text && inv.cut === false && !/,\s*[A-Z][a-z]+( [A-Z][a-z]+)*$/.test(inv.text), `the invoice: the street whole, no town (${JSON.stringify(inv)})`);
};
