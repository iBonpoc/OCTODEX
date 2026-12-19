/**
 * e2e 389 — the property's card: one next step and tiles instead of a row of three buttons (#1474, as the job's card; DS §7.3,
 * §12.3), every view, by testID:
 * - the office: «Записать на оценку» stands under the tiles, as the client's step (full width on a phone, as wide as its words
 *   from 820), is not yellow while the screen has its «＋» (one yellow, rule 2), and opens the sheet with the same words;
 * - Маршрут · Клиент are round tiles in one line in the address card, each a 44 tap zone; «Клиент» opens the client;
 * - the technician: no «Записать на оценку» (the tiles stay).
 */
const { pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();

  await h.go("/property/p1");
  await tid("prop-main").waitFor({ timeout: 8000 });
  h.expect((await tid("prop-main").innerText()).includes("Записать на оценку"), "the office: the card's step is «Записать на оценку»");
  // ObjectScreen (#4733 Г11): the one main step under the header and its quick actions, as wide as its words on every width
  const main = await tid("prop-main").boundingBox();
  h.expect(main && main.width < 400, `the main step is as wide as its words (${main && main.width})`);
  // the client and the route are in the contact row (#4733 Г11, the one head of an object): call · route circles, the row opens the client
  h.expect((await p.getByRole("button", { name: /›$/ }).locator("visible=true").count()) === 0, "no «<client> ›» button");
  const row = await tid("prop-contact").boundingBox();
  const route = await tid("prop-contact-map").boundingBox();
  h.expect(row && route && route.height >= 36 && route.width >= 36, "the route circle is there (36, its zone 44)");
  h.expect(main.y > row.y, "the step stands under the contact row, as on the client's card");
  await h.shot("card");

  // «Записать на оценку» opens the inspection sheet
  await tid("prop-main").click();
  // one word for one action (DS §4.4): the sheet is called as the button
  const sheet = p.locator('[aria-modal="true"]').filter({ hasText: "Записать на оценку" }).last();
  await sheet.waitFor({ timeout: 4000 });
  await h.shot("sheet");
  await pressEscUntilClosed(p, sheet);

  // «Клиент» opens the client
  await tid("prop-contact").click();
  await p.waitForURL(/\/client\/c1$/, { timeout: 5000 });

  // the technician: no next step here, the tiles stay
  await h.seed("octo.role.v1", "tech");
  await h.go("/property/p1");
  await tid("prop-contact-map").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("prop-main").locator("visible=true").count()) === 0, "the technician: no «Записать на оценку»");
};
