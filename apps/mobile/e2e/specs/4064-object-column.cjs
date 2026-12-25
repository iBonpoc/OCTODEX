/**
 * e2e 4064 — an object's columns (DS §12.13.0 «Ширины», #4015; templates/ObjectScreen + objectColumns), the director, every view,
 * by testID. The invoice is the first screen with the summary slot:
 * - 1280: the summary (`invoice-balance`) stands in the right column `invoice-screen-side`, `layout.sidePanel` 360 wide, and only
 *   there (not repeated on the left); «Принять оплату» is in the first screen and stays seen after the body scrolls to its end;
 * - 390 / 820: one column — no side column; the person's row, the summary and the first card under them end on one right edge
 *   (вариант Б: no «лесенка» of 560 and the whole column on 820). i1: overdue, no receipts — its «how to pay» card (`invoice-no-how`)
 *   is the card below (#3009: the auto-reminders stub card is gone).
 */
const SIDE = 360;
const CARD_PAD = 16;

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const visCount = (id) => p.getByTestId(id).locator("visible=true").count();
  const box = async (id) => {
    const b = await tid(id).boundingBox();
    h.expect(!!b, `${h.layout.width}: ${id} is on the page`);
    return b;
  };
  await h.go("/invoice/i1");
  await tid("invoice-screen").waitFor({ timeout: 8000 });
  await tid("invoice-balance").waitFor({ timeout: 5000 });
  const w = h.layout.width;
  // #3009: no «Автонапоминания» switch — it was a stub (kept nothing, sent nothing); «Напомнить» is the step
  h.expect((await p.getByTestId("invoice-auto-remind").count()) === 0, `${h.layout.width}: no auto-reminders stub on the invoice`);
  const pay = ["invoice-take-payment", "invoice-act-pay", "invoice-take-payment-second"];
  const payBox = async () => {
    for (const id of pay) if ((await visCount(id)) > 0) return tid(id).boundingBox();
    return null;
  };

  if (w < 1280) {
    h.expect((await p.getByTestId("invoice-screen-side").count()) === 0, `${w}: one column, no side column`);
    const right = (b) => Math.round(b.x + b.width);
    // the inner right edge of each block (a card's padding is the same): the row's last round button, the summary, a card below
    const barOn = (await visCount("invoice-bar")) > 0; // 390 (#4692): the bottom bar holds the circles, no client row
    const contact = barOn ? null : await box("invoice-contact");
    // #4259: the route is the row's last circle now (call · SMS · route on every object)
    const contactEnd = await box("invoice-contact-map"); // the bar's or the row's route button
    const sum = await box("invoice-balance");
    // #5305: the warning is the common banner — its testID is the card's outer box, the edge inside it is a card's padding less
    const banner = await box("invoice-no-how");
    const card = { ...banner, width: banner.width - CARD_PAD };
    if (!barOn) h.expect(Math.abs(right(contactEnd) - right(card)) <= 1, `${w}: the person's row ends where the cards do (${right(contactEnd)} vs ${right(card)})`);
    h.expect(Math.abs(right(sum) - right(card)) <= 1, `${w}: the summary ends where the cards do (${right(sum)} vs ${right(card)})`);
    // DS §12.13.0 п.4 (#4020): the step pair is the whole width of the summary — «Принять оплату» ends at its right edge (never «by words»)
    const pb0 = await payBox();
    const pdf0 = await box("invoice-pdf");
    const rowEnd = pb0 ? right(pb0) : null;
    // 390 (#4692, #5105): the step is the bar's; «PDF» stands under the name, over the summary, at the column's right edge
    if (barOn) h.expect(pdf0 && pdf0.y < sum.y && Math.abs(right(pdf0) - right(pb0)) <= 1, `${w}: «PDF» under the name ends at the column's edge, as the bar's step (${pdf0 ? right(pdf0) : "none"} vs ${pb0 ? right(pb0) : "none"})`);
    else h.expect(rowEnd !== null && Math.abs(rowEnd - right(sum)) <= 1, `${w}: the pair is the whole width (${rowEnd ?? "none"} vs ${right(sum)})`);
    if (!barOn) h.expect(sum.y > contact.y, `${w}: the summary stands under the person's row`);
    await h.shot("one-column");
    return;
  }

  const side = await box("invoice-screen-side");
  h.expect(Math.abs(side.width - SIDE) <= 1, `1280: the side column is ${SIDE} wide (${Math.round(side.width)})`);
  const sum = await box("invoice-balance");
  h.expect(sum.x >= side.x - 1 && sum.x + sum.width <= side.x + side.width + 1, "1280: the summary stands inside the side column");
  h.expect((await visCount("invoice-balance")) === 1, "1280: the summary is not repeated on the left");
  // #4259: «Связано» went into «⌄» — the body is read by its «how to pay» card (#3009: the auto-reminders stub is gone)
  const body = await box("invoice-no-how");
  h.expect(body.x + body.width <= side.x + 1, "1280: the body stands left of the side column");
  const vh = p.viewportSize().height;
  const pb = await payBox();
  h.expect(!!pb && pb.y >= 0 && pb.y + pb.height <= vh, "1280: «Принять оплату» is in the first screen");
  await h.shot("columns");
  // the body scrolls to its end — the side column stays where it is (its own scroll)
  await p.mouse.move(body.x + body.width / 2, Math.min(vh - 40, body.y + 20));
  for (let i = 0; i < 6; i++) await p.mouse.wheel(0, 1200);
  const after = await payBox();
  h.expect(!!after && Math.abs(after.y - pb.y) <= 1, `1280: «Принять оплату» stays seen after the body scrolls (${Math.round(pb.y)} → ${after ? Math.round(after.y) : "gone"})`);
  // a paid invoice: the column stays, no payment button in it
  await h.go("/invoice/i3");
  await tid("invoice-screen").waitFor({ timeout: 8000 });
  await tid("invoice-screen-side").waitFor({ timeout: 5000 });
  h.expect(!(await payBox()), "i3 (paid): no «Принять оплату»");
};
