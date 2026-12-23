/**
 * e2e 3321 — spec 51 §14 (#3321, founder 01.12.2026: «фильтры в одном месте, койлы в другом, крепежи в третьем»). Every view.
 * «Gutters → Цены и прайс → Поставщики по группам»:
 * - С4: the director gives «Сетка» a supplier while the group has no items yet (kept in the module's settings) → «Создать позиции
 *   сразу» → the new guard items have it, the others none;
 * - С1: «Gutters» → another supplier → its items have it, the row says it; «Вернуть» takes it off them and the module's choice in
 *   one step;
 * - С5 (#4798, founder 19.12: «Или это просто лишний шаг?»): a press on a group opens the supplier picker AT ONCE — two presses from the
 *   group to the chosen supplier; some items with their own supplier — one question after the pick, «Только остальным» leaves them;
 * - the office sees the groups, read only (the module's settings are the owner's and the admin's on the server).
 * The core's order per supplier (С2) and «со своим поставщиком» along the screen's path (С3) — test/gutterSupplierGroups.test.ts.
 * Finds things by testID and the store; waits on what it checks.
 */
const { enableGutters, stands } = require("../gutters.cjs");
const { undo } = require("../estimateLine.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  /** the stored db once the check `src` (a function of the db, as text) holds — a page expression, waits on what it checks */
  const dbWhen = (src, what) =>
    p
      .waitForFunction(`(() => { const db = (JSON.parse(localStorage.getItem(${JSON.stringify(KEY)}) || "null") || {}).db; return !!db && (${src})(db); })()`, null, { timeout: 8000 })
      .then(() => true, () => h.expect(false, what));
  /** #4798: a group's row → the core's picker at once → the supplier (two presses) */
  const pick = async (group, supplier) => {
    // a row that is still moving (a toast leaving, the page settling) drops the press: pressed when it stands, once more if nothing came
    const row = tid(`gpr-sup-${group}`).first();
    for (let i = 0; i < 3; i++) {
      await stands(row);
      await row.click();
      if (await tid(`sup-pick-${supplier}`).first().waitFor({ timeout: 2500 }).then(() => true, () => false)) break;
    }
    await tid(`sup-pick-${supplier}`).first().waitFor({ timeout: 5000 });
    h.expect((await p.getByTestId("gpr-sup-sheet").count()) === 0, `С5: no sheet of the group between the row and the picker (${group})`);
    await tid(`sup-pick-${supplier}`).first().click();
    // the picker gone (the question of С3 may come next — a modal of its own, so not «no sheet at all»)
    await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid^="sup-pick-"]')].some((e) => e.getClientRects().length > 0), null, { timeout: 5000 });
  };

  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });
  await h.go("/module/gutters/prices");
  await tid("gpr-sup").waitFor({ timeout: 5000 });
  await h.shot("groups");

  // С4: a group with no items yet — the choice is kept for the items made later
  await pick("guards", "sup-hd");
  await dbWhen(`(db) => db.company.modules.gutters.settings?.suppliers?.guards === "sup-hd"`, "С4: the module keeps «Сетка → Home Depot»");
  await tid("gpr-missing-n-action").getByRole("button").click();
  await dbWhen(
    `(db) => { const g = db.catalog.filter((x) => x.attributes && x.attributes.guard); return g.length > 0 && g.every((x) => x.supplierId === "sup-hd" && x.vendor === "Home Depot"); }`,
    "С4: the new guard items have Home Depot",
  );
  await dbWhen(`(db) => { const g = db.catalog.filter((x) => x.attributes && x.attributes.part === "gutter"); return g.length > 0 && g.every((x) => !x.supplierId); }`, "С4: the other groups' new items have no supplier");

  // #5157: this supplier's tax would move the client's prices — the question first; «Да, с налогом» keeps them
  const answer = async (id) => {
    await tid(`gpr-sup-tax-${id}`).first().waitFor({ timeout: 5000 });
    const at = tid(`gpr-sup-tax-${id}`).first();
    await (id === "set" ? at.getByRole("button") : at).click();
    await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="gpr-sup-tax"]')].some((e) => e.getClientRects().length > 0), null, { timeout: 5000 });
  };
  // С1: «Gutters» → Sherwin-Williams: its items, the row; «Вернуть» — all of them back
  await pick("gutter", "sup-sw");
  await answer("with");
  await dbWhen(
    `(db) => { const g = db.catalog.filter((x) => x.attributes && x.attributes.part === "gutter"); return g.length > 0 && g.every((x) => x.supplierId === "sup-sw"); }`,
    "С1: the gutter items have Sherwin-Williams",
  );
  await tid("gpr-sup-gutter").filter({ hasText: "Sherwin-Williams" }).first().waitFor({ timeout: 5000 });
  await dbWhen(`(db) => db.catalog.filter((x) => x.attributes && x.attributes.guard).every((x) => x.supplierId === "sup-hd")`, "С1: another group is not touched");
  await h.shot("set");
  h.expect(await undo(h), "С1: the toast has «Вернуть»");
  await dbWhen(
    `(db) => { const g = db.catalog.filter((x) => x.attributes && x.attributes.part === "gutter"); return g.length > 0 && g.every((x) => !x.supplierId) && !(db.company.modules.gutters.settings.suppliers || {}).gutter; }`,
    "С1: «Вернуть» takes the supplier off the gutter items and the module's choice",
  );

  // С5 (#4798, С3): one gutter item with its own supplier (Home Depot) — choosing Sherwin-Williams for «Gutters» asks once; «Только
  // остальным» leaves that item as it is, the others take Sherwin-Williams
  await pick("gutter", "sup-sw"); // the group's supplier first (no item of its own yet: no question)
  h.expect((await p.getByTestId("gpr-sup-ask").locator("visible=true").count()) === 0, "С5: nobody has their own supplier — no question");
  await answer("with");
  await dbWhen(`(db) => db.catalog.filter((x) => x.attributes && x.attributes.part === "gutter").every((x) => x.supplierId === "sup-sw")`, "С5: Gutters → Sherwin-Williams");
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const ownIt = st.db.catalog.find((x) => x.attributes && x.attributes.part === "gutter");
  ownIt.supplierId = "sup-hd";
  ownIt.vendor = "Home Depot";
  const own = ownIt.id;
  await h.seed(KEY, st);
  await h.go("/module/gutters/prices");
  await tid("gpr-sup").waitFor({ timeout: 5000 });
  // another supplier (ABC Supply) for «Gutters»: one choice in a sheet, the item named with whose it is; «Только остальным» leaves it
  await pick("gutter", "sup-abc");
  await tid("gpr-sup-ask").first().waitFor({ timeout: 5000 });
  const asked = await tid("gpr-sup-ask").first().innerText();
  h.expect(/Home Depot/.test(asked) && (await p.getByText(/свой поставщик/).locator("visible=true").count()) > 0, `С5: the question names the item and whose it is (${asked})`);
  await h.shot("ask-own");
  await tid("gpr-sup-ask-rest").first().click();
  await dbWhen(
    `(db) => { const g = db.catalog.filter((x) => x.attributes && x.attributes.part === "gutter"); return g.length > 0 && g.filter((x) => x.id !== ${JSON.stringify(own)}).every((x) => x.supplierId === "sup-abc") && g.find((x) => x.id === ${JSON.stringify(own)}).supplierId === "sup-hd"; }`,
    "С5: «Только остальным» — the own item keeps Home Depot, the rest have ABC Supply",
  );
  // the group's own supplier picked again: nothing else to change — only «Поставить и им (N)» (no empty «Только остальным»)
  await pick("gutter", "sup-abc");
  await tid("gpr-sup-ask").first().waitFor({ timeout: 5000 });
  h.expect((await p.getByTestId("gpr-sup-ask-rest").locator("visible=true").count()) === 0, "С5: the same supplier again — no «Только остальным»");
  await tid("gpr-sup-ask-all").first().click();
  await answer("set"); // ABC Supply has 0 %, the item 9.5 %: its price moves — said before it is written
  await dbWhen(`(db) => db.catalog.filter((x) => x.attributes && x.attributes.part === "gutter").every((x) => x.supplierId === "sup-abc")`, "С5: «Поставить и им» — every gutter item has ABC Supply");

  // the office: the groups as they are, no «›», a tap opens nothing
  await h.seed("octo.role.v1", "dispatcher");
  await h.go("/module/gutters/prices");
  await tid("gpr-sup-guards").filter({ hasText: "Home Depot" }).first().waitFor({ timeout: 5000 });
  await tid("gpr-sup-guards").first().click();
  const opened = await p.locator('[data-testid^="sup-pick-"]').locator("visible=true").first().waitFor({ timeout: 1500 }).then(() => true, () => false);
  h.expect(!opened, "the office: a group's row opens nothing");
  await tid("gpr-sup").filter({ hasText: /владелец или администратор/ }).first().waitFor({ timeout: 5000 });
  await h.shot("office");
};
