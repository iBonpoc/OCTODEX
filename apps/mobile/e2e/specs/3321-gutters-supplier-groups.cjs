/**
 * e2e 3321 — spec 51 §14 (#3321, founder 01.12.2026: «фильтры в одном месте, койлы в другом, крепежи в третьем»). Every view.
 * «Gutters → Цены и прайс → Поставщики по группам»:
 * - С4: the director gives «Сетка» a supplier while the group has no items yet (kept in the module's settings) → «Создать позиции
 *   сразу» → the new guard items have it, the others none;
 * - С1: «Gutters» → another supplier → its items have it, the row says it; «Вернуть» takes it off them and the module's choice in
 *   one step;
 * - the office sees the groups, read only (the module's settings are the owner's and the admin's on the server).
 * The core's order per supplier (С2) and «со своим поставщиком» along the screen's path (С3) — test/gutterSupplierGroups.test.ts.
 * Finds things by testID and the store; waits on what it checks.
 */
const { enableGutters } = require("../gutters.cjs");
const { sheetGone } = require("../sheet.cjs");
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
  /** a group's row → its sheet → «Поставщик ›» → the core's picker → the supplier */
  const pick = async (group, supplier) => {
    await tid(`gpr-sup-${group}`).first().click();
    await tid("gpr-sup-pick").first().waitFor({ timeout: 5000 });
    await tid("gpr-sup-pick").first().click();
    await tid(`sup-pick-${supplier}`).first().waitFor({ timeout: 5000 });
    await tid(`sup-pick-${supplier}`).first().click();
    await sheetGone(p);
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

  // С1: «Gutters» → Sherwin-Williams: its items, the row; «Вернуть» — all of them back
  await pick("gutter", "sup-sw");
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

  // the office: the groups as they are, no «›», a tap opens nothing
  await h.seed("octo.role.v1", "dispatcher");
  await h.go("/module/gutters/prices");
  await tid("gpr-sup-guards").filter({ hasText: "Home Depot" }).first().waitFor({ timeout: 5000 });
  await tid("gpr-sup-guards").first().click();
  const opened = await tid("gpr-sup-sheet").first().waitFor({ timeout: 1500 }).then(() => true, () => false);
  h.expect(!opened, "the office: a group's row opens nothing");
  await tid("gpr-sup").filter({ hasText: /владелец или админ/ }).first().waitFor({ timeout: 5000 });
  await h.shot("office");
};
