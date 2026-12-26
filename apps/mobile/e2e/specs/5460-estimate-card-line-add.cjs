/**
 * e2e 5460 — #5381 PR 3 (orchestrator 25.12). Every view; finds by testID.
 * А a press on a line of an estimate's card opens the editor on it; a signed one's line only opens in place.
 * Б the sent estimate's step is «Отправить снова»; on a phone «＋ Добавить» holds the four ways to add, from 820 the four stand under
 *   the lines.
 * В a phone, one group — nothing under the list; a drawing's section of two kinds reads «Материалы $…» / «Работа $…», the data untouched.
 * Г the signature has begun (the consent ticked; a variant picked) — a line opens in place, the editor (with the costs) is not opened.
 * Д a phone: the editor opened on a line of «Крыша» — «＋ Добавить» adds to «Крыша», not to the lines with no section.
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
  await tid("est-client-line-g2").getByRole("button").first().click();
  await tid("est-name-g2").waitFor({ timeout: 8000 });
  h.expect(/line=g2/.test(p.url()), `the editor on the pressed line: ${p.url()}`);

  // В: subheadings, materials first
  const mat = await tid("est-sec-kind-material").innerText();
  const lab = await tid("est-sec-kind-labor").innerText();
  h.expect(/Материалы/.test(mat) && /\$621\.60/.test(mat), `«Материалы $621.60»: ${mat}`);
  h.expect(/Работа/.test(lab) && /\$378\.00/.test(lab), `«Работа $378.00»: ${lab}`);
  const stored = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).db.estimates.find((x) => x.id === "e4").doc.options[0].lines.map((l) => l.id), KEY);
  h.expect(stored.join() === "g1,g2,g3", `the data keeps its order: ${stored.join()}`);
  // Б
  const phone = h.layout.width < 600;
  if (phone) {
    h.expect((await count('[data-testid^="est-add-row-"]')) === 0, "one group: nothing under the list");
    h.expect((await tid("est-bar-send").innerText()).trim() === "Отправить снова", "«Отправить снова»");
    await tid("est-add").click();
    for (const k of ["new", "catalog", "section", "template"]) await tid(`est-add-menu-${k}`).waitFor({ timeout: 3000 });
    await h.shot("5460-add-menu");
    await tid("est-add-menu-new").click();
  } else {
    h.expect((await count('[data-testid="est-add"]')) === 0, "from 820 no second «＋ Добавить» after the totals");
    await tid("est-add-new").waitFor({ timeout: 3000 });
    // one look at the page (the pressed line scrolls into view meanwhile): the lowest line, the row of the four, the totals
    const at = await p.evaluate(() => {
      const seen = (sel) => [...document.querySelectorAll(sel)].filter((x) => x.offsetParent !== null).map((x) => x.getBoundingClientRect());
      const [row] = seen('[data-testid^="est-add-row-"]');
      const [totals] = seen('[data-testid="est-totals"]');
      const bottom = Math.max(...seen('[data-testid^="est-line-"]').map((r) => r.bottom));
      return { row: { x: row.x, y: row.y, w: row.width, h: row.height }, totals: { x: totals.x, y: totals.y }, bottom };
    });
    h.expect(at.row.y >= at.bottom - 1 && at.row.y - at.bottom < 60, `the four stand right under the lines (${Math.round(at.bottom)} → ${Math.round(at.row.y)})`);
    h.expect(at.row.x + at.row.w <= at.totals.x + 1 || at.row.y + at.row.h <= at.totals.y + 1, "before the totals, not after them");
    await tid("est-add-new").getByRole("button").click();
  }
  await p.waitForFunction(() => document.querySelectorAll('[data-testid^="est-line-"]').length === 4, null, { timeout: 5000 });

  // Г: the consent ticked — the phone is the client's
  const opensInPlace = async (id, what) => {
    await tid(`est-client-line-${id}`).getByRole("button").first().click();
    await p.waitForFunction((x) => [...document.querySelectorAll(`[data-testid="est-client-line-${x}"] [aria-expanded="true"]`)].length > 0, id, { timeout: 3000 });
    h.expect(!/\/estimate\/new/.test(p.url()), `${what}: the editor is not opened (${p.url()})`);
  };
  // (a copy under its own id each time: the edits left in the editor above must not come back with it)
  let copies = 0;
  const seeded = async (options) => {
    const id = `e4-${++copies}`;
    await h.seed(KEY, { ...s, db: { ...s.db, estimates: s.db.estimates.map((x) => (x.id === "e4" ? { ...x, id, doc: { ...x.doc, options } } : x)) } });
    await h.go(`/estimate/${id}`);
  };
  // lines of one's own (no drawing behind them): nothing stops the signature
  const own = (id, name, sectionId) => ({ id, name, group: "service", quantity: "1", unit: "ea", unitPriceCents: 1000, ...(sectionId ? { sectionId } : {}) });
  const one = { ...e.doc.options[0], sections: [], lines: [own("g1", "Gutter"), own("g2", "Gutter installation")] };
  await seeded([one]);
  await tid("sign-consent").waitFor({ timeout: 8000 });
  await tid("sign-consent").click();
  await tid("sign-form").waitFor({ timeout: 3000 });
  await opensInPlace("g2", "consent ticked");

  // Г: a variant picked before the consent
  const better = { ...one, id: "o-better", name: "Better", recommended: false, lines: one.lines.map((l) => ({ ...l, id: `b-${l.id}` })) };
  await seeded([{ ...one, name: "Good", recommended: true }, better]);
  await p.getByText("Better", { exact: true }).locator("visible=true").first().click();
  await tid("est-client-line-b-g2").waitFor({ timeout: 3000 });
  await opensInPlace("b-g2", "a variant picked");

  // Д
  if (!phone) return;
  await seeded([{ ...one, sections: [{ id: "s-roof", title: "Крыша" }, { id: "s-yard", title: "Двор" }], lines: [own("r1", "Flashing", "s-roof"), own("y1", "Drain", "s-yard"), own("n1", "Trip", undefined)] }]);
  await tid("est-client-line-r1").getByRole("button").first().click();
  await tid("est-name-r1").waitFor({ timeout: 8000 });
  await tid("est-add").click();
  const said = (await tid("est-add-menu-new").innerText()).trim();
  h.expect(/«Крыша»/.test(said), `«＋ Добавить» adds where the pressed line is: ${said}`);
};
