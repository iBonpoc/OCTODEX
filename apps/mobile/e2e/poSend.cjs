/**
 * #5411: the sheet «Отправить поставщику» after `po-send` / `po-send-again` (features/PoSendSheet): a way, «Отправили?». A step
 * takes a press once it is not `aria-busy` (a double tap is not a choice) — waited for, never by seconds.
 */
const { openedDoc, closeDoc } = require("./docView.cjs");

const step = async (p, at) => {
  const s = p.locator(`[data-testid="po-way-${at}"]:not([aria-busy="true"])`).locator("visible=true").first();
  await s.waitFor({ timeout: 6000 });
  return s;
};
/** «Письмо» / «SMS» / «PDF» / «Уже заказал по телефону» */
const chooseWay = async (p, way) => {
  await step(p, "pick");
  await p.getByTestId(`po-way-${way}`).locator("visible=true").first().click();
};
/** «Отправили?» — «Да» / «Нет» */
const answer = async (p, yes) => {
  await step(p, "ask");
  await p.getByTestId(`po-way-${yes ? "yes" : "no"}`).locator("visible=true").first().locator('[role="button"]').first().click();
};
/** by the PDF, as the order was sent before #5411: the document is shown (`has` — a text it holds), closed, «Да»; its HTML */
const sendByPdf = async (p, has) => {
  await chooseWay(p, "pdf");
  const html = await openedDoc(p, has);
  await closeDoc(p);
  await answer(p, true);
  return html;
};

module.exports = { step, chooseWay, answer, sendByPdf };
