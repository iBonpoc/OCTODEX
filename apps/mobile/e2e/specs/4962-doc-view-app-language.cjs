/**
 * e2e 4962 — the document view's buttons speak the APP's language, the document inside — the client's (#4962, rule 7; DS Б11).
 * ДАНО app in Russian, a client whose documents are in Spanish (then English). КОГДА «PDF» of his estimate. ТОГДА «Печать / PDF»,
 * «Увеличить» (390; from 820 the sheet fits, no button) and «Закрыть» are Russian; the document itself is `<html lang="es">` / `"en"`.
 */
const { estAct } = require("../estimateMenu.cjs");
const { openedDoc, closeDoc } = require("../docView.cjs");
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/today");
  const db = await h.db();
  const est = db.estimates.find((e) => e.doc && e.customerId && e.status !== "draft" && e.doc.options?.[0]?.lines?.length);
  h.expect(!!est, "a sent estimate with lines in the demo");
  for (const lang of ["es", "en"]) {
    // the client's language is his main person's (`docLanguageFor`)
    const c = db.customers.find((x) => x.id === est.customerId);
    c.people = c.people?.length ? c.people.map((x) => ({ ...x, language: lang })) : [{ id: `${c.id}-main`, name: c.name, role: "main", phones: [], emails: [], language: lang }];
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
    await h.seed(DB_KEY, { ...raw, db: { ...raw.db, customers: db.customers } });
    await h.go(`/estimate/${est.id}`);
    await estAct(p, "pdf");
    const html = await openedDoc(p);
    h.expect(new RegExp(`<html[^>]*lang="${lang}"`).test(html), `the document is in the client's language (${lang})`);
    h.expect((await vis("doc-view-print").innerText()).includes("Печать / PDF"), `the print button is Russian, the document ${lang}`);
    h.expect((await p.getByRole("button", { name: "Закрыть", exact: true }).locator("visible=true").count()) > 0, "«Закрыть» is Russian");
    if (h.layout.width === 390) h.expect((await vis("doc-view-mode").innerText()).includes("Увеличить"), `«Увеличить» is Russian, the document ${lang}`);
    await h.shot(lang);
    await closeDoc(p);
  }
};
