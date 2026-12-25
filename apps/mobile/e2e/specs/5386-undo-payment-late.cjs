/**
 * e2e 5386 — «Отменить оплату» on the receipt of «Принять оплату» (#5386), every view, by testID and the store:
 * С1. ДАНО оплата только что записана; КОГДА «Отменить оплату»; ТОГДА её нет, окно снова на вводе суммы.
 * С2. ДАНО другое окно записало ещё одну оплату этого счёта (отмена уже не проходит — тот же ответ стора «поздно», что и у оплаты, ушедшей
 *     на сервер: в демо ничего не отправляется); КОГДА «Отменить оплату»; ТОГДА квитанция этой оплаты на месте, обе оплаты записаны, сказано
 *     почему, «Отменить оплату» больше нет, ввода суммы нет — второй раз не записать; «Открыть квитанцию» ведёт на неё, там возврат.
 * С4. ДАНО то же у диспетчера (вернуть деньги не может); ТОГДА сказано, к кому обратиться, кнопки в тупик нет.
 * The server's side of «поздно» (sent, being sent) — unit:undoOwnStore and the cloud spec 103.
 */
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const owes = (i) => Math.max(0, i.totalCents - i.paidCents);
  const paysOf = async (id) => (await h.db()).payments.filter((x) => x.invoiceId === id);
  const count = (id, n) => p.waitForFunction(([k, inv, m]) => (JSON.parse(localStorage.getItem(k) || "null")?.db?.payments ?? []).filter((x) => x.invoiceId === inv).length === m, [DB_KEY, id, n], { timeout: 5000 });

  const record = async () => {
    await h.sheet().locator('input[inputmode="decimal"]').fill("50");
    await vis("pay-method-button").last().click();
    await vis("pay-method-cash").last().click();
    await vis("pay-record").last().getByRole("button").click();
    await vis("pay-receipt").last().waitFor({ timeout: 5000 });
  };
  const openPay = async (inv) => {
    await h.go(`/invoice/${inv.id}`);
    await p.locator('[data-testid="invoice-take-payment"], [data-testid="invoice-act-pay"]').locator("visible=true").first().click();
    await vis("pay-sheet").last().waitFor({ timeout: 5000 });
  };
  /** another window records $20 on the same invoice while the receipt stands here */
  const otherWindowPays = async (inv, n) => {
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
    const mine = raw.db.payments.find((x) => x.invoiceId === inv.id && x.amountCents === 5000);
    raw.db.payments = [{ ...mine, id: `other-window-${inv.id}`, amountCents: 2000, receiptNumber: "RCT-9999", at: new Date(Date.parse(mine.at) + 1000).toISOString() }, ...raw.db.payments];
    raw.db.invoices = raw.db.invoices.map((i) => (i.id === inv.id ? { ...i, paidCents: i.paidCents + 2000 } : i));
    const left = owes(raw.db.invoices.find((i) => i.id === inv.id));
    await h.seedFromOtherWindow(DB_KEY, raw);
    // the receipt here has heard it: what is left counts both
    const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(left / 100);
    await vis("pay-receipt").last().getByText(usd).waitFor({ timeout: 5000 });
    await count(inv.id, n);
    return mine;
  };

  await h.go("/invoice");
  const [a, b] = (await h.db()).invoices.filter((i) => owes(i) > 20000 && i.kind !== "deposit");
  h.expect(!!a && !!b, "two invoices owe more than $200");
  const hadA = (await paysOf(a.id)).length;
  const hadB = (await paysOf(b.id)).length;

  // С1
  await openPay(a);
  await record();
  await count(a.id, hadA + 1);
  await vis("pay-receipt-undo").last().getByRole("button").click();
  await vis("pay-sheet").last().waitFor({ timeout: 5000 });
  await count(a.id, hadA);
  h.expect((await vis("pay-receipt").count()) === 0, "С1: taken back — the sheet is at the sum, no receipt");
  await h.shot("s1-back-at-the-sum");

  // С2
  await record();
  await count(a.id, hadA + 1);
  const mine = await otherWindowPays(a, hadA + 2);
  h.expect(/\$50\.00/.test(await vis("pay-receipt-amount").last().innerText()), "С2: the receipt is still of the payment recorded here");
  await vis("pay-receipt-undo").last().getByRole("button").click();
  await vis("pay-receipt-late").last().waitFor({ timeout: 5000 });
  h.expect((await vis("pay-receipt").count()) === 1 && (await vis("pay-sheet").count()) === 0, "С2: the receipt stays, no sum to record again");
  h.expect((await vis("pay-receipt-undo").count()) === 0, "С2: «Отменить оплату» is not offered again");
  h.expect((await paysOf(a.id)).length === hadA + 2, "С2: both payments are kept");
  await h.shot("s2-too-late");
  await vis("pay-receipt-open").last().click();
  await p.waitForURL(new RegExp(`/receipt/${mine.id}`), { timeout: 5000 });
  await vis("rcpt-more").last().click();
  await vis("rcpt-refund").last().waitFor({ timeout: 5000 });

  // С4
  await h.seed("octo.role.v1", "dispatcher");
  await openPay(b);
  await record();
  await count(b.id, hadB + 1);
  await otherWindowPays(b, hadB + 2);
  await vis("pay-receipt-undo").last().getByRole("button").click();
  await vis("pay-receipt-late").last().waitFor({ timeout: 5000 });
  h.expect(/владелец или администратор/.test(await vis("pay-receipt-late").last().innerText()), "С4: who can give the money back is said");
  h.expect((await vis("pay-receipt-open").count()) === 0 && (await vis("pay-receipt-undo").count()) === 0, "С4: no button to nowhere");
  await h.shot("s4-dispatcher");
};
