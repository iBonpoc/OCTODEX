/**
 * e2e 4093 — the PDF and «Подписать здесь» are found at once (#4093 п.б; founder 11.12: «нигде нет места, где я могу поставить
 * подпись… кнопка PDF… я не могу её найти. Как мне открыть PDF, когда я сделал подпись?»). Every view.
 * - the estimate and the invoice: «PDF» is a round button at the end of the summary's pair (the word «PDF» in it), not a «⋯» item;
 * - a sent estimate, the director: «Подписать здесь» stands in the pair and works;
 * - a draft on the technician's phone (no step of its own — the office sends): «Подписать здесь» still stands, greyed, the reason
 *   under the pair («…после того, как офис отправит смету»); the «PDF» beside it works.
 * Finds things by testID; waits on what it checks.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();

  // the estimate, sent, the director
  await h.go("/estimate/e6");
  await tid("est-pdf").waitFor({ timeout: 8000 });
  // 390 (#4692): no step left in the summary — the PDF is the one button the whole width, its words «Открыть PDF» (HeadSummary)
  h.expect(/PDF/.test((await tid("est-pdf").innerText()).trim()), "the estimate: the button says «PDF»");
  h.expect((await tid("est-pdf").getAttribute("aria-label")) === "Открыть PDF", "VoiceOver: «Открыть PDF»");
  // 390 (#4692): one step — one place: the bar holds the step, «Подписать здесь» is the strip's tab «Подпись на месте»
  const barOn = (await count("est-bar")) > 0;
  if (barOn) h.expect((await count("estimate-screen-sections-sign")) === 1, "«Подписать здесь» stands: the strip's tab");
  else h.expect(!(await tid("est-sign-here").isDisabled()), "«Подписать здесь» stands and works on a sent estimate");
  h.expect((await count("est-summary-reason")) === 0, "nothing greyed — no reason line");
  await tid("estimate-screen-more").getByRole("button").first().click();
  await tid("menu-items").waitFor({ timeout: 3000 });
  h.expect((await count("est-act-pdf")) === 0, "«⋯» has no «PDF» any more");
  await h.shot("estimate");
  await pressEscUntilClosed(p);

  // the invoice
  await h.go("/invoice/i1");
  await tid("invoice-pdf").waitFor({ timeout: 8000 });
  // 390 (#4692): no step left in the summary — the PDF is the one button, the whole width (its words)
  h.expect(/PDF/.test((await tid("invoice-pdf").innerText()).trim()), "the invoice: the button says «PDF»");

  // a draft on the technician's phone: «Подписать здесь» greyed with the reason, the PDF beside it
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const e = raw.db.estimates.find((x) => x.id === "e6");
  e.status = "draft";
  delete e.sentAt;
  delete e.token;
  await h.seed("octo.db.v5", raw);
  await h.seed("octo.role.v1", "tech");
  await h.go("/estimate/e6");
  if ((await count("est-bar")) > 0) await tid("estimate-screen-sections-sign").waitFor({ timeout: 8000 });
  else {
    await tid("est-sign-here").waitFor({ timeout: 8000 });
    h.expect(await tid("est-sign-here").isDisabled(), "the technician's draft: «Подписать здесь» is there, greyed");
    h.expect(/после того, как офис отправит смету/.test(await tid("est-summary-reason").innerText()), "the reason under the pair");
  }
  h.expect((await count("est-pdf")) === 1, "the PDF beside it");
  await h.shot("tech-draft");
};
