/**
 * e2e 5515 — #5481, review of #5497: in a row of fields every frame starts on one line — «Условия · Налог» of a supplier,
 * «Тип · Ед.» and «Цена · Налог» of a catalog item. (The downspout's «Этаж · Своя высота» — spec 148.)
 */
const { level } = require("../fieldRows.cjs");

exports.run = async (h) => {
  const p = h.page;
  await h.go("/catalog/new");
  await p.getByTestId("catalog-name-field").first().waitFor({ timeout: 15000 });
  await level(p, h, "a catalog item", 2);
  await h.go("/today");
  const sup = ((await h.db()).suppliers ?? [])[0];
  h.expect(!!sup, "the demo has a supplier");
  await h.go(`/suppliers/${sup.id}`);
  const row = p.getByTestId("sup-terms-tax");
  await row.waitFor({ timeout: 8000 });
  if (h.layout.width >= 390) await level(p, h, "a supplier's terms and tax", 1);
  await h.shot("supplier");
};
