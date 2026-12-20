/**
 * e2e 4093 — the PDF and «Подписать здесь» are found at once (#4093 п.б; founder 11.12: «нигде нет места, где я могу поставить
 * подпись… кнопка PDF… я не могу её найти. Как мне открыть PDF, когда я сделал подпись?»). Every view.
 * - the estimate: «Открыть PDF» is a cell of the row of actions (#4822 п.Б), not a «⋯» item; the invoice: the round «PDF» of its summary;
 * - a sent estimate, the director: the on-site signature stands at the end of the estimate;
 * - a draft on the technician's phone (no step of its own — the office sends): the signature's place still stands at the end, with the
 *   reason («…после того, как офис отправит смету»); «Открыть PDF» in the row.
 * Finds things by testID; waits on what it checks.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (id) => p.getByTestId(id).locator("visible=true").count();

  // the estimate, sent, the director
  await h.go("/estimate/e6");
  await tid("est-act-pdf").waitFor({ timeout: 8000 });
  // #4822 п.Б: «Открыть PDF» — a cell of the row of actions (its words under the circle)
  h.expect(/PDF/.test((await tid("est-act-pdf").innerText()).trim()), "the estimate: the cell says «PDF» (one line)");
  h.expect((await tid("est-act-pdf").getAttribute("aria-label")) === "Открыть PDF", "VoiceOver: «Открыть PDF»");
  // the signature is always there: at the end of the estimate (no «Подписать здесь» button, no tab)
  h.expect((await count("onsite-sign")) === 1, "the on-site signature stands at the end of the estimate");
  await tid("estimate-screen-more").getByRole("button").first().click();
  await tid("menu-items").waitFor({ timeout: 3000 });
  h.expect((await tid("menu-items").getByTestId("est-act-pdf").count()) === 0, "«⋯» has no «PDF» any more");
  await h.shot("estimate");
  await pressEscUntilClosed(p);

  // the invoice
  await h.go("/invoice/i1");
  await tid("invoice-pdf").waitFor({ timeout: 8000 });
  // 390 (#4692): no step left in the summary — the PDF is the one button, the whole width (its words)
  // 820 / 1280 (#4872): the PDF is a square icon-only button — its name is the aria-label
  const pdfName = ((await tid("invoice-pdf").innerText()).trim() || (await tid("invoice-pdf").getAttribute("aria-label")) || "").trim();
  h.expect(/PDF/.test(pdfName), "the invoice: the button says «PDF»");

  // a draft on the technician's phone: «Подписать здесь» greyed with the reason, the PDF beside it
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const e = raw.db.estimates.find((x) => x.id === "e6");
  e.status = "draft";
  delete e.sentAt;
  delete e.token;
  await h.seed("octo.db.v5", raw);
  await h.seed("octo.role.v1", "tech");
  await h.go("/estimate/e6");
  // the signature's place is there, greyed with the reason (#4093 п.б: never hidden) — at the end of the estimate
  await tid("sign-after-send").waitFor({ timeout: 8000 });
  h.expect(/после того, как офис отправит смету/.test(await tid("sign-after-send").innerText()), "the reason at the signature's place");
  h.expect((await count("est-act-pdf")) === 1, "the PDF in the row of actions");
  await h.shot("tech-draft");
};
