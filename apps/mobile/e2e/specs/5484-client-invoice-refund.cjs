/**
 * e2e 5484 — the client's page says what was given back, and opens the invoice's PDF (#5205; founder 25.12: «Что бы он не запутался когда читает
 * документ»). No network: the browser puts in the server's answer (portal_estimate). By testID, every view.
 * - the price went down after it was paid: the card says the new price, the refund by its way and day; «Still to be refunded» once, over the
 *   list; the job's parts do not take the reduction back;
 * - its PDF: the price before, the reduction, the new price, no «Overdue»;
 * - given back with the price as it was: the refund under the sum due, no «Overdue» on its PDF;
 * - an older server (no money of the invoice): no PDF button — never a dead one.
 */
const TOKEN = "tok_e2e5484_refund_012345678";
const SVG = "M0 0 L5 5";
const inv = (o) => ({ kind: "final", title: "Final balance", due_date: "2026-11-20", sent_at: "2026-11-05T18:00:00Z", closed_at: null, credited: 0, credits: [], credit_left: { refund: 0, next: 0, open: 0 }, ...o });
const pay = (o) => ({ at: "2026-11-10T18:00:00Z", method: "card", method_label: null, receipt_number: "RCT-0001", refunded: 0, refunded_note: 0, refund_on_way: 0, refunds: [], demo: false, ...o });
const portal = (invoices, o) => ({
  status: "approved", number: "EST-5484", title: "Interior painting", sent_at: "2026-11-01T18:00:00Z", doc_language: "en", company_today: "2026-12-25",
  company: { name: "Sunset Painting", phone: "(626) 555-0100", timezone: "America/Los_Angeles" },
  customer: { name: "Ann Client" }, property: { address: "1 Elm St", city: "Pasadena" },
  doc: {
    options: [{ id: "o1", name: "Standard", lines: [{ id: "l1", name: "Two rooms, two coats", group: "service", quantity: "1", unit: "job", unitPriceCents: 156000 }] }],
    settings: { discount: null, tax: { enabled: false, rateBps: 0, groups: { service: false, labor: false, material: true } }, deposit: { kind: "none" } },
  },
  approval: { option_id: "o1", selection: { addon_ids: [], total: 156000, deposit: 0 }, signer_name: "Ann Client", signed_at: "2026-11-02T18:00:00Z", signature_svg: SVG, channel: "portal" },
  countersign: { signer_name: "Sam Owner", signed_at: "2026-11-02T19:00:00Z", signature_svg: SVG },
  contract_total: 156000, invoices, simulated_pay: false, online_pay: false, pending: {}, ...o,
});
const CUT = portal(
  [inv({ id: "a1", number: "INV-0901", total: 156000, paid: 156000, closed_at: "2026-11-10T18:00:00Z", credit_left: { refund: 15000, next: 0, open: 0 },
    payments: [pay({ cents: 141000, refunded: 15000, refunded_note: 15000, refunds: [{ at: "2026-12-23T18:00:00Z", cents: 15000, on_way: false, method: "card" }] })] })],
  { contract_total: 126000, change_orders: [{ seq: 1, number: "CO-0001", cents: -30000, approved_at: "2026-12-22T18:00:00Z" }], credit_notes_total: 30000 },
);
const BACK = portal([inv({ id: "a2", number: "INV-0902", total: 156000, paid: 148000,
  payments: [pay({ method: "cash", cents: 148000, refunded: 8000, refunds: [{ at: "2026-12-23T18:00:00Z", cents: 8000, on_way: false, method: "cash" }] })] })]);

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  let answer = CUT;
  await p.route("**/rest/v1/rpc/portal_estimate*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(answer) }));
  const open = async (a) => {
    answer = a;
    await h.go(`/p/${TOKEN}`);
    await tid("portal-pdf").waitFor({ timeout: 10000 });
  };
  /** the paper's words, from the document view's frame; then back to the page */
  const paper = async (id, shot) => {
    await tid(`portal-invoice-pdf-${id}`).scrollIntoViewIfNeeded();
    await tid(`portal-invoice-pdf-${id}`).getByRole("button").click();
    const body = p.frameLocator("iframe").locator("body");
    await body.getByText("Bill to").waitFor({ timeout: 10000 });
    const text = (await body.innerText()).replace(/\s+/g, " ");
    await h.shot(shot);
    return text;
  };

  await open(CUT);
  await tid("portal-refund-a1").evaluate((e) => e.scrollIntoView({ block: "center" }));
  await h.shot("price-reduced");
  h.expect(/Paid \$1,560(\.00)? · 11\/10\/2026/.test(await tid("portal-paid-a1").innerText()), "what came, before what went back");
  h.expect(/Refunded to card · \$150(\.00)? · 12\/23\/2026/.test(await tid("portal-refund-a1").innerText()), "the refund: how, how much, when");
  h.expect(/Still to be refunded to you: \$150/.test(await tid("portal-still-yours").innerText()), "what is still the client's");
  h.expect((await p.getByTestId("portal-part-credit").count()) === 0, "the reduction is not taken back in the job's parts");
  let text = await paper("a1", "price-reduced-pdf");
  h.expect(/\$1,560\.00.*Price reduction · Change order #1 · CO-0001 · 12\/22\/2026.*−\$300\.00.*New price: Interior painting.*\$1,260\.00/.test(text), `the price before, the reduction, the new price (${text.slice(0, 600)})`);
  h.expect(!/Overdue|Reduced after/.test(text), "no «Overdue», no «+$300»");

  await open(BACK);
  await tid("portal-refund-a2").evaluate((e) => e.scrollIntoView({ block: "center" }));
  await h.shot("refunded");
  h.expect(/Paid \$1,560(\.00)? · 11\/10\/2026/.test(await tid("portal-paid-a2").innerText()), "the same with the price as it was");
  h.expect(/Refunded in cash · \$80(\.00)? · 12\/23\/2026/.test(await tid("portal-refund-a2").innerText()), "given back in cash");
  h.expect((await p.getByTestId("portal-still-yours").count()) === 0, "nothing is still the client's");
  text = await paper("a2", "refunded-pdf");
  h.expect(/Amount due \$80\.00 \$80\.00 was refunded on 12\/23\/2026/.test(text) && !/Overdue/.test(text), `the refund explains the sum due (${text.slice(0, 300)})`);

  await open(portal([{ id: "a3", number: "INV-0903", title: "Final", kind: "final", total: 156000, paid: 0, due_date: "2026-12-30" }]));
  h.expect((await p.getByTestId("portal-invoice-pdf-a3").count()) === 0, "an older server: no button that does nothing");
};
