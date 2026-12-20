/**
 * e2e 4961 (#4918 PR В) — the client's page of a change order /p/<link>: «What the job total is made of» (CA B&P §7159), the demo, by
 * testID, every view, in the CLIENT's language (rule 7):
 * - sent (#2 after the approved #1 of j4): the estimate, #1 +$180.00, this one +$90.00, «New job total, if approved» = the job's
 *   sum + $90.00; $200.00 of the final paid: «Paid $200.00», «Left to pay, if approved $…»; «If approved, the difference is
 *   paid: a separate invoice» (the final is being paid — Ф4);
 * - approved (#1): «New job total» (no «if»), «Left to pay $…», «How the difference is paid: with the final invoice INV-…».
 */
const KEY = "octo.db.v5";
const cents = (s) => Math.round(Number(String(s).replace(/[^\d.]/g, "")) * 100);

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const valueOf = async (id) => {
    const m = (await tid(id).innerText()).match(/[−+]?\$[\d,]+\.\d\d/g);
    return m ? m[m.length - 1] : "";
  };

  // the demo, written from a page without the app (h.seed, CHECKS §9 №12): j4 open again (a closed job takes no change order),
  // one more change order of it sent to the client
  await h.go("/today");
  {
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    raw.db.jobs = raw.db.jobs.map((j) => (j.id === "j4" ? { ...j, status: "scheduled" } : j));
    // the client paid $200.00 of the final already (so «Paid / Left to pay» stand beside the total)
    raw.db.invoices = raw.db.invoices.map((i) => (i.jobId === "j4" && (i.kind ?? "final") === "final" ? { ...i, paidCents: 20000 } : i));
    raw.db.changeOrders.push({ id: "cop-4918", jobId: "j4", seq: 2, number: "CO-0002", lines: [{ id: "l", name: "Trim touch-up", quantity: "2", unitPriceCents: 4500 }], amountCents: 9000, taxCents: 0, status: "sent", sentAt: new Date().toISOString() });
    await h.seed(KEY, raw);
  }
  const jobSum = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).db.jobs.find((j) => j.id === "j4").amountCents, KEY);

  await h.go("/p/demo-cop-4918");
  await tid("cop-job-total").waitFor({ timeout: 8000 });
  h.expect((await valueOf("cop-job-total-co-CO-0001")) === "+$180.00" && (await valueOf("cop-job-total-this")) === "+$90.00", "the approved #1 before it, then this one");
  h.expect(cents(await valueOf("cop-job-total-total")) === jobSum + 9000, `the new total, if approved = the job's sum + $90.00 (${await valueOf("cop-job-total-total")})`);
  h.expect(/if approved/i.test(await tid("cop-job-total-total").innerText()), "waiting: «New job total, if approved»");
  const pay = await tid("cop-job-pay").innerText();
  h.expect(/Paid\s+\$200\.00/.test(pay) && new RegExp(`Left to pay, if approved\\s+\\$${((jobSum + 9000 - 20000) / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`).test(pay), `waiting: «Paid $200.00», «Left to pay, if approved $…» (${pay})`);
  // the final is being paid already: the yes makes a separate invoice (spec 82 §14.3 Ф4)
  h.expect(/^If approved, the difference is paid: a separate invoice/.test(await tid("cop-job-how").innerText()), `waiting: how (${await tid("cop-job-how").innerText()})`);
  await h.shot("sent");

  await h.go("/p/demo-co-demo-1");
  await tid("cop-job-total").waitFor({ timeout: 8000 });
  h.expect((await valueOf("cop-job-total-this")) === "+$180.00" && cents(await valueOf("cop-job-total-total")) === jobSum, "approved: its own total, as of its approval");
  h.expect(!/if approved/i.test(await tid("cop-job-total-total").innerText()) && /Left to pay\s+\$/.test(await tid("cop-job-pay").innerText()) && !/if approved/i.test(await tid("cop-job-pay").innerText()), "approved: no «if approved»");
  h.expect(/^How the difference is paid: with the final invoice INV-\u2060?\d+/.test(await tid("cop-job-how").innerText()), `approved: with the final invoice, its number (${await tid("cop-job-how").innerText()})`);
  h.expect((await p.getByTestId("cop-job-total-co-CO-0001").locator("visible=true").count()) === 0, "no row of itself as an earlier part");
  await h.shot("approved");
};
