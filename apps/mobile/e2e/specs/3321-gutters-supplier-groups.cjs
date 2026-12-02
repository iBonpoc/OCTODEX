/**
 * e2e 3321 — spec 51 §14 (#3321, founder 01.12.2026: «фильтры в одном месте, койлы в другом, крепежи в третьем»). Every view.
 * «Gutters → Цены и прайс → Поставщики по группам»:
 * - С4: the director gives «Сетка» a supplier while the group has no items yet (kept in the module's settings) → «Создать позиции
 *   сразу» → the new guard items have it, the others none;
 * - С1: «Gutter и рулон» → another supplier → its items have it, the row says it; «Вернуть» takes it off them in one step.
 * The core's order per supplier (С2) and «со своим поставщиком» (С3) — test/gutterSupplierGroups.test.ts.
 * Finds things by testID and the store; waits on what it checks.
 */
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
  const pick = async (group, supplier) => {
    await tid(`gpr-sup-${group}`).first().click();
    await tid(`sup-pick-${supplier}`).first().waitFor({ timeout: 5000 });
    await tid(`sup-pick-${supplier}`).first().click();
    await sheetGone(p);
  };

  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules");
  await tid("module-gutters-enable").getByRole("button").click();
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
  await dbWhen(`(db) => db.catalog.filter((x) => x.attributes && x.attributes.part === "gutter").every((x) => !x.supplierId)`, "С4: the other groups' new items have no supplier");

  // С1: «Gutter и рулон» → Sherwin-Williams: its items, the row; «Вернуть» — all of them back
  await pick("gutter", "sup-sw");
  await dbWhen(
    `(db) => { const g = db.catalog.filter((x) => x.attributes && x.attributes.part === "gutter"); return g.length > 0 && g.every((x) => x.supplierId === "sup-sw"); }`,
    "С1: the gutter items have Sherwin-Williams",
  );
  await tid("gpr-sup-gutter").filter({ hasText: "Sherwin-Williams" }).first().waitFor({ timeout: 5000 });
  await dbWhen(`(db) => db.catalog.filter((x) => x.attributes && x.attributes.guard).every((x) => x.supplierId === "sup-hd")`, "С1: another group is not touched");
  await h.shot("set");
  h.expect(await undo(h), "С1: the toast has «Вернуть»");
  await dbWhen(`(db) => db.catalog.filter((x) => x.attributes && x.attributes.part === "gutter").every((x) => !x.supplierId)`, "С1: «Вернуть» takes the supplier off the gutter items");
};
