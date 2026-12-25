/**
 * e2e 5481 — the PDF of what the client signed prints the head of that day (#5384), every view, by testID:
 * - an estimate signed at the job; then the company, the place, the client and the language of documents change: «PDF» at the office and on
 *   the client's page prints the kept letterhead, address, name and language; the page itself shows today's company;
 * - a signed change order at the office: the same;
 * - the same two without what was kept (signed before): today's cards, as before.
 * The kept head is the server's (demo has none): put into the phone's data as the load puts it.
 */
const { watchPrint, printCount, openedDoc, closeDoc } = require("../docView.cjs");

const KEY = "octo.db.v5";
const HEAD = {
  title: "Kept title 5481", clientName: "Ann Kept", lang: "en", property: { address: "7 Kept Ave", city: "Troy, NY 12180" },
  company: { name: "Kept Gutters 5481", phone: "5550199999", address: "9 Old St", timezone: "America/New_York", licenses: [{ kind: "cslb", number: "7654321", classes: [] }], contacts: [] },
};
const KEPT = ["Kept Gutters 5481", "9 Old St", "7654321", "7 Kept Ave", "Kept title 5481", "Ann Kept", '<html lang="en"'];
const TODAY = ["Today Co 5481", "12 Today Ave", "Bob Today", '<html lang="es"'];

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const change = async (fn, arg) => {
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    fn(raw.db, arg);
    await h.seed(KEY, raw);
  };
  const doc = async (press) => {
    await watchPrint(p);
    await press();
    const html = await openedDoc(p);
    h.expect((await printCount(p)) === 0, "nothing printed by itself");
    await closeDoc(p);
    return html;
  };
  const prints = (html, yes, no, what) => {
    const lost = yes.filter((x) => !html.includes(x));
    const extra = no.filter((x) => html.includes(x));
    h.expect(!lost.length && !extra.length, `${what} (not there: ${lost.join(", ") || "—"}; should not be: ${extra.join(", ") || "—"})`);
  };
  const estimatePdf = async () => {
    await h.go("/estimate/e6");
    await tid("est-act-pdf").waitFor({ timeout: 8000 });
    return doc(() => tid("est-act-pdf").click());
  };
  const changeOrderPdf = async () => {
    await h.go("/change-order/co-demo-1");
    await tid("co-main").waitFor({ timeout: 8000 });
    return doc(() => tid("co-main").click());
  };

  await h.go("/estimate/e6");
  await tid("onsite-sign").waitFor({ timeout: 8000 });
  await h.sign("Ann Kept");
  await tid("signed-copy-send").waitFor({ timeout: 6000 });
  // every card changes after the signature
  await change((db, head) => {
    const e = db.estimates.find((x) => x.id === "e6");
    e.approval.signedHead = head;
    const co = db.changeOrders.find((x) => x.id === "co-demo-1");
    Object.assign(co, { approvalMethod: "on_site", signed: true, signedVia: "on_site", signedHead: head });
    const job = db.jobs.find((x) => x.id === co.jobId);
    db.company = { ...db.company, name: "Today Co 5481", dba: undefined, docLanguage: "es", licenses: [] };
    for (const c of db.customers) if (c.id === e.customerId || c.id === job.customerId) Object.assign(c, { name: "Bob Today", people: [] });
    for (const x of db.properties) if (x.id === e.propertyId || x.id === job.propertyId) x.address = "12 Today Ave";
  }, HEAD);

  prints(await estimatePdf(), KEPT, TODAY, "the office, the signed estimate: the head of that day");
  await h.shot("estimate");
  const token = (await h.db()).estimates.find((e) => e.id === "e6").token;
  await h.go(`/p/${token}`);
  await tid("portal-pdf").waitFor({ timeout: 8000 });
  const page = await h.text();
  h.expect(page.includes("Today Co 5481") && !page.includes("Kept Gutters 5481"), "the client's page itself: today's company");
  prints(await doc(() => tid("portal-pdf").getByRole("button").click()), KEPT, TODAY, "the client's page: the PDF of that day");
  prints(await changeOrderPdf(), KEPT, TODAY, "the office, the signed change order: the head of that day");
  await h.shot("change-order");

  // signed before it was kept
  await change((db) => {
    delete db.estimates.find((x) => x.id === "e6").approval.signedHead;
    delete db.changeOrders.find((x) => x.id === "co-demo-1").signedHead;
  });
  prints(await estimatePdf(), TODAY, ["Kept Gutters 5481", "7 Kept Ave"], "an old signature, the estimate: today's cards");
  prints(await changeOrderPdf(), TODAY, ["Kept Gutters 5481", "7 Kept Ave"], "an old signature, the change order: today's cards");
};
