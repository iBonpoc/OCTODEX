/**
 * e2e 4015-head-parts — DS §12.13.0 (#4015, PR 1): the one head's new parts in the showcase («Части» → объект). Every view.
 * ContactRow: a document's row — call and SMS circles, no route, no e-mail; the row itself is pressable (opens the person).
 * HeadSummary: the sum once, the steps as a pair (ButtonPair: a row — second left, main right; a column — main on top); no sum on the button.
 */
exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/settings/design-system/parts");
  const row = vis("showcase-contact-row");
  await row.waitFor({ timeout: 8000 });
  await row.scrollIntoViewIfNeeded();
  h.expect((await p.getByTestId("showcase-contact-row-call").locator("visible=true").count()) === 1, "ContactRow: the call circle");
  h.expect((await p.getByTestId("showcase-contact-row-sms").locator("visible=true").count()) === 1, "ContactRow: the SMS circle");
  h.expect((await p.getByTestId("showcase-contact-row-map").locator("visible=true").count()) === 1, "#4259: ContactRow: a document has its route too when there is an address (call · SMS · route)");
  h.expect((await p.getByTestId("showcase-contact-row-email").count()) === 0, "ContactRow: no e-mail in the head");

  const sum = vis("showcase-head-summary");
  await sum.scrollIntoViewIfNeeded();
  const text = await sum.innerText();
  h.expect((text.match(/\$1,840\.00/g) || []).length === 1, `HeadSummary: the sum once (${JSON.stringify(text)})`);
  const main = vis("showcase-head-main"), second = vis("showcase-head-second");
  const m = await main.boundingBox(), s = await second.boundingBox();
  // ButtonPair's own rule (DS §7.4): halves in a row when both words fit — the second left, the main right; else a column of two
  // full-width buttons, the main on top (390 RU: «Принять оплату» needs 163 of the 159 a half gives)
  const inRow = m && s && Math.abs(m.y - s.y) < 2;
  if (inRow) h.expect(s.x < m.x, `HeadSummary: in a row the second is left of the main (${JSON.stringify({ m, s })})`);
  else h.expect(m && s && m.y < s.y && Math.abs(m.width - s.width) < 2, `HeadSummary: in a column the main on top, both full width (${JSON.stringify({ m, s })})`);
  h.expect(!/\$/.test(await main.innerText()), "HeadSummary: the main button has no sum");
  await h.shot("head-parts");
};
