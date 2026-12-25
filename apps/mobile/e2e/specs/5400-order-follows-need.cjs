/**
 * #5318 PR 90-3 (docs/specs/90 §3.9): a job → «Заказать» → a draft; the estimate changed → «Заказать» brings the same draft to the new
 * number; sent, then more is needed → a new draft with the rest, the sent one as it was.
 * By testID; the data is read from the phone's store, the screen's fields where they show it.
 */
const { objSection } = require("../objectScreen.cjs");
const { openedDoc, closeDoc } = require("../docView.cjs");

exports.run = async (h) => {
  const p = h.page;
  /** the job's orders once the phone's store holds what is expected: `want` — [status, quantity of the bracket] of each (it is written a
   *  moment after the tap) */
  const when = async (want, what) => {
    const read = (w) => {
      const list = (JSON.parse(localStorage.getItem("octo.db.v5")).db.purchaseOrders ?? []).filter((o) => o.jobId === "j2" && o.status !== "cancelled");
      const have = list.map((o) => [o.status, o.lines.find((l) => l.catalogItemId === "cat-bracket")?.qty]).sort();
      return w === null || JSON.stringify(have) === JSON.stringify(w) ? { list, have } : null;
    };
    const got = await p.waitForFunction(read, want, { timeout: 8000 }).then((x) => x.jsonValue()).catch(() => null);
    if (!got) h.expect(false, `${what}: ${JSON.stringify((await p.evaluate(read, null)).have)}`);
    return got.list;
  };
  const tap = (id) => p.getByTestId(id).locator("visible=true").first().locator('[role="button"]').first().click();
  const need = async (quantity) => {
    const box = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
    box.db.jobs.find((j) => j.id === "j2").estimateId = "e6";
    const doc = box.db.estimates.find((e) => e.id === "e6").doc;
    if (quantity) for (const o of doc.options) for (const l of o.lines) if (l.catalogItemId === "cat-bracket") l.quantity = quantity;
    await h.seed("octo.db.v5", box);
  };
  const order = async () => {
    await h.go("/job/j2");
    await objSection(p, "job-screen", "money");
    await tap("job-orders-make");
    await p.getByTestId("job-materials").locator("visible=true").first().waitFor({ timeout: 5000 });
    const make = p.getByTestId("mat-make").locator("visible=true");
    const open = p.getByTestId("mat-open-draft").locator("visible=true");
    await make.or(open).first().waitFor({ timeout: 5000 });
    if (await make.count()) await make.first().click();
    await open.first().click();
  };

  await h.go("/today");
  await need("");
  await order();
  await p.waitForURL(/\/purchase-order\//, { timeout: 5000 });
  const [first] = await when([["draft", "12"]], "the draft with the job's materials");

  await need("20");
  await order();
  await p.waitForURL(new RegExp(`/purchase-order/${first.id}`), { timeout: 5000 });
  const [same] = await when([["draft", "20"]], "the estimate grew: the new number");
  h.expect(same.id === first.id, "…in the same draft");
  await p.getByTestId("po-qty-0").locator("visible=true").first().waitFor({ timeout: 5000 });
  await h.shot("followed");

  // sent: 20 of it are ordered; 26 are needed — 6 more in a new draft
  await tap("po-send");
  await when([["sent", "20"]], "sent");
  await openedDoc(p);
  await closeDoc(p);
  await need("26");
  await order();
  await p.waitForURL(/\/purchase-order\//, { timeout: 5000 });
  const after = await when([["draft", "6"], ["sent", "20"]], "only what is missing, in a new draft; the sent order as it was");
  const draft = after.find((o) => o.status === "draft");
  h.expect(draft.lines.length === 1, "nothing else is ordered again");
  h.expect(after.find((o) => o.status === "sent").id === first.id, "the sent order is the first one");
};
