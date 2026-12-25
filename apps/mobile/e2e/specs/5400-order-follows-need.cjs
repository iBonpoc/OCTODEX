/**
 * #5318 PR 90-3 (docs/specs/90 §3.9): a job → «Заказать» → a draft; the estimate changed → «Заказать» brings the same draft to the new
 * number; sent, then more is needed → a new draft with the rest, the sent one as it was.
 * By testID; the data is read from the phone's store, the screen's fields where they show it.
 */
const { objSection } = require("../objectScreen.cjs");
const { openedDoc, closeDoc } = require("../docView.cjs");

exports.run = async (h) => {
  const p = h.page;
  const orders = async () => (((await h.db()).purchaseOrders) ?? []).filter((o) => o.jobId === "j2" && o.status !== "cancelled");
  const when = async (ok, what) => {
    let list = await orders();
    for (let i = 0; i < 40 && !ok(list); i++) { await p.waitForTimeout(150); list = await orders(); }
    h.expect(ok(list), `${what}: ${JSON.stringify(list.map((o) => [o.status, o.lines.map((l) => [l.catalogItemId, l.qty])]))}`);
    return list;
  };
  const tap = (id) => p.getByTestId(id).locator("visible=true").first().locator('[role="button"]').first().click();
  const need = (quantity) => p.evaluate((q) => {
    const k = "octo.db.v5";
    const s = JSON.parse(localStorage.getItem(k));
    s.db.jobs = s.db.jobs.map((j) => (j.id === "j2" ? { ...j, estimateId: "e6" } : j));
    if (q) s.db.estimates = s.db.estimates.map((e) => (e.id !== "e6" ? e : {
      ...e, doc: { ...e.doc, options: e.doc.options.map((o) => ({ ...o, lines: o.lines.map((l) => (l.catalogItemId === "cat-bracket" ? { ...l, quantity: q } : l)) })) },
    }));
    localStorage.setItem(k, JSON.stringify(s));
  }, quantity);
  const order = async () => {
    await h.go("/job/j2");
    await objSection(p, "job-screen", "money");
    await tap("job-orders-make");
  };
  const qty = (o, item) => o.lines.find((l) => l.catalogItemId === item)?.qty;

  await h.go("/today");
  await need("");
  await order();
  await p.waitForURL(/\/purchase-order\//, { timeout: 5000 });
  const [first] = await when((l) => l.length === 1 && qty(l[0], "cat-bracket") === "12", "the draft with the job's materials");

  await need("20");
  await order();
  await p.waitForURL(new RegExp(`/purchase-order/${first.id}`), { timeout: 5000 });
  await when((l) => l.length === 1 && l[0].id === first.id && qty(l[0], "cat-bracket") === "20", "the estimate grew: the same draft, the new number");
  await p.getByTestId("po-qty-0").locator("visible=true").first().waitFor({ timeout: 5000 });
  await h.shot("followed");

  // sent: 20 of it are ordered; 26 are needed — 6 more in a new draft
  await tap("po-send");
  await when((l) => l.length === 1 && l[0].status === "sent", "sent");
  await openedDoc(p);
  await closeDoc(p);
  await need("26");
  await order();
  await p.waitForURL(/\/purchase-order\//, { timeout: 5000 });
  const after = await when((l) => l.length === 2, "a new draft beside the sent order");
  const draft = after.find((o) => o.status === "draft");
  h.expect(draft.lines.length === 1 && qty(draft, "cat-bracket") === "6", "only what is missing");
  h.expect(qty(after.find((o) => o.id === first.id), "cat-bracket") === "20", "the sent order is as it was");
};
