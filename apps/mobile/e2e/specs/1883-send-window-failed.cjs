/**
 * e2e 1883 — #1883 C-03: an estimate is «sent» only once the SMS / mail window opened. The window fails (the browser refuses to
 * open it — as a phone with no messages app) → the estimate stays a draft and the toast says the link did not go; the window
 * opens → «sent». Both sides: the press and the estimate in the store. By testID; waits on what it checks.
 */
const DB_KEY = "octo.db.v5";
const EID = "e-e2e-1883";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const est = async () => ((await h.db())?.estimates ?? []).find((e) => e.id === EID);

  await h.go("/today");
  await p.evaluate(({ k, id }) => {
    const s = JSON.parse(localStorage.getItem(k));
    const base = s.db.estimates.find((e) => e.doc && e.customerId);
    const c = s.db.customers.find((x) => x.id === base.customerId);
    c.phone = "(555) 010-1883";
    const doc = JSON.parse(JSON.stringify(base.doc));
    doc.options = [{ ...doc.options[0], lines: [{ id: "l-own", group: "material", name: "Own line", quantity: "10", unit: "ft", unitPriceCents: 500 }] }];
    s.db.estimates.push({ ...base, id, doc, number: "EST-1883", status: "draft", token: undefined, sentAt: undefined, viewedAt: undefined, approval: undefined, countersign: undefined, linkRevokedAt: undefined, depositPaidAt: undefined });
    localStorage.setItem(k, JSON.stringify(s));
  }, { k: DB_KEY, id: EID });

  // the window will not open
  await h.go(`/estimate/${EID}`);
  await p.evaluate(() => {
    window.open = () => { throw new Error("blocked"); };
  });
  await p.getByTestId(require("../estimateLine.cjs").SEND).locator("visible=true").first().click();
  await tid("send-sms").waitFor({ timeout: 8000 });
  await tid("send-sms").click();
  await p.waitForFunction(() => /не отправилась/.test(document.querySelector('[data-testid="toast-text"]')?.textContent || ""), null, { timeout: 5000 });
  h.expect((await est())?.status === "draft", "the window did not open: the estimate stays a draft");
  h.expect(!(await est())?.sentAt, "no «sent» time");

  // the window opens (a fresh screen: the browser's own window.open is back)
  await h.go(`/estimate/${EID}`);
  await p.getByTestId(require("../estimateLine.cjs").SEND).locator("visible=true").first().click();
  await tid("send-sms").waitFor({ timeout: 8000 });
  await tid("send-sms").click();
  await p.waitForFunction(([k, id]) => JSON.parse(localStorage.getItem(k) ?? "{}")?.db?.estimates?.find((e) => e.id === id)?.status === "sent", [DB_KEY, EID], { timeout: 5000 });
  h.expect((await est())?.status === "sent", "the window opened: «sent»");
};
