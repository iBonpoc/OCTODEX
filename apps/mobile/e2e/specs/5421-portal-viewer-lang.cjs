/**
 * e2e 5421 — #5378 (rule 7): the document view over the client's page `/p/` speaks the CLIENT's language (es) — «Imprimir / PDF»,
 * «Ampliar», «Cerrar» for the screen reader — while the app and the browser are English; the company's own «PDF» in the app stays
 * in the app's language (#4962).
 */
const { openedDoc, closeDoc } = require("../docView.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const KEY = "octo.db.v5";
  const words = async (print, zoom, close, where) => {
    await openedDoc(p);
    h.expect((await tid("doc-view-print").innerText()).trim() === print, `${where}: «${print}» (${await tid("doc-view-print").innerText()})`);
    // «Zoom in» stands only where the sheet is smaller than the paper (a phone)
    if (h.layout.width === 390) h.expect((await tid("doc-view-mode").innerText()).trim() === zoom, `${where}: «${zoom}» (${await tid("doc-view-mode").innerText()})`);
    h.expect((await tid("doc-view-close").getAttribute("aria-label")) === close, `${where}: «✕» is read as «${close}»`);
  };

  await h.go("/today");
  await h.seed("octo.lang.v1", "en");
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const c3 = raw.db.customers.find((c) => c.id === "c3");
  const people = c3.people?.length ? c3.people : [{ id: "c3-main", name: c3.name, role: "main", phones: [], emails: [] }];
  people[0] = { ...people[0], language: "es" };
  c3.people = people;
  const token = raw.db.estimates.find((e) => e.id === "e6").token;
  await h.seed(KEY, raw);

  await h.go(`/p/${token}`);
  await tid("portal-pdf").waitFor({ timeout: 8000 });
  await tid("portal-pdf").getByRole("button").click();
  await words("Imprimir / PDF", "Ampliar", "Cerrar", "the client's page");
  await h.shot("portal-doc");
  await closeDoc(p);

  await h.go("/estimate/e6");
  await tid("est-act-pdf").waitFor({ timeout: 8000 });
  await tid("est-act-pdf").click();
  await words("Print / PDF", "Zoom in", "Close", "the app");
};
