/**
 * e2e 5460 — #5381 PR 3 (orchestrator 25.12). Every view; finds by testID.
 * А a press on a line of an estimate's card opens the editor on it; on a signed one and on the client's sheet (with the
 * signature pad) the line only opens in place.
 * Б the sent estimate's step is «Отправить снова»; «＋ Добавить» holds the four ways to add.
 * В one group — nothing under the list; a drawing's section of two kinds reads «Материалы $…» / «Работа $…», the data untouched.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const count = (sel) => p.locator(sel).locator("visible=true").count();
  const KEY = "octo.db.v5";

  // А: signed — the line opens in place
  await h.go("/estimate/e1");
  const signed = p.locator('[data-testid^="est-client-line-"]').locator("visible=true").first();
  await signed.waitFor({ timeout: 8000 });
  await signed.getByRole("button").first().click();
  await p.waitForFunction(() => !!document.querySelector('[data-testid^="est-client-line-"] [aria-expanded="true"]'), null, { timeout: 3000 });
  h.expect(!/\/estimate\/new/.test(p.url()), "a signed estimate: the line does not open the editor");

  // a drawing's section of two kinds in the sent estimate
  await h.go("/estimate/e4");
  const s = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const e = s.db.estimates.find((x) => x.id === "e4");
  const line = (id, name, group, cents) => ({ id, name, group, quantity: "1", unit: "ea", unitPriceCents: cents, sectionId: "s-g", source: { module: "gutters", key: id, section: "gutter", qty: "1", priceCents: cents, name, unit: "ea" } });
  e.doc.options = [{ ...e.doc.options[0], sections: [{ id: "s-g", kind: "module", module: "gutters", title: "Drawing" }], lines: [line("g1", "Gutter", "material", 54600), line("g2", "Gutter installation", "labor", 37800), line("g3", "Hanger", "material", 7560)] }];
  await h.seed(KEY, s);
  await h.go("/estimate/e4");
  await tid("est-client-line-g2").waitFor({ timeout: 8000 });
  // the sheet that can be signed is the client's (before the consent too): the line opens in place, never the editor with costs
  await tid("sign-client-doc").waitFor({ timeout: 8000 });
  await tid("est-client-line-g2").getByRole("button").first().click();
  await tid("est-client-line-g2-open").waitFor({ timeout: 3000 });
  h.expect(!/\/estimate\/new/.test(p.url()), "the client's sheet: a press on a line does not open the editor");

  // no signature pad (a line without a price: the sheet cannot be signed) — the press opens the editor on the line
  const d = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const g3 = d.db.estimates.find((x) => x.id === "e4").doc.options[0].lines.find((l) => l.id === "g3");
  Object.assign(g3, { unitPriceCents: 0, source: { ...g3.source, priceCents: 0, noPrice: true } });
  await h.seed(KEY, d);
  await h.go("/estimate/e4");
  await tid("est-client-line-g2").waitFor({ timeout: 8000 });
  await tid("est-client-line-g2").getByRole("button").first().click();
  await tid("est-name-g2").waitFor({ timeout: 8000 });
  h.expect(/line=g2/.test(p.url()), `the editor on the pressed line: ${p.url()}`);

  // В: subheadings, materials first (the sent estimate with its prices again)
  await h.seed(KEY, s);
  await h.go("/estimate/new?id=e4&line=g2");
  await tid("est-name-g2").waitFor({ timeout: 8000 });
  const mat = await tid("est-sec-kind-material").innerText();
  const lab = await tid("est-sec-kind-labor").innerText();
  h.expect(/Материалы/.test(mat) && /\$621\.60/.test(mat), `«Материалы $621.60»: ${mat}`);
  h.expect(/Работа/.test(lab) && /\$378\.00/.test(lab), `«Работа $378.00»: ${lab}`);
  const stored = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).db.estimates.find((x) => x.id === "e4").doc.options[0].lines.map((l) => l.id), KEY);
  h.expect(stored.join() === "g1,g2,g3", `the data keeps its order: ${stored.join()}`);
  h.expect((await count('[data-testid^="est-add-row-"]')) === 0, "one group: nothing under the list");

  // Б
  if (h.layout.width < 600) h.expect((await tid("est-bar-send").innerText()).trim() === "Отправить снова", "«Отправить снова»");
  await tid("est-add").click();
  for (const k of ["new", "catalog", "section", "template"]) await tid(`est-add-menu-${k}`).waitFor({ timeout: 3000 });
  await h.shot("5460-add-menu");
  await tid("est-add-menu-new").click();
  await p.waitForFunction(() => document.querySelectorAll('[data-testid^="est-line-"]').length === 4, null, { timeout: 5000 });
};
