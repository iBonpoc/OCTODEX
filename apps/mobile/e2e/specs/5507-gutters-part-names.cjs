/**
 * e2e 5507 — the new names of Gutters' parts (#5457, founder 25.12: «я тебя просил переименовать эти названия позиций прайса для деталей»).
 * Every view; by testID.
 * - С1: a company's price-list item still named as the module named it is shown with the new name, its price as it was, one item; a name a
 *   person typed stays;
 * - С2: a draft estimate written before says «Названия деталей изменились»; one press of «Обновить названия» — the module's lines take the
 *   new names, quantities and prices stay, a hand-typed name stays; «Вернуть» puts the old names back;
 * - С3: a sent estimate reads word for word as it was, with no word about names.
 */
const { enableGutters, pressUndo } = require("../gutters.cjs");
const { waited } = require("../sheet.cjs");
const { settle } = require("../settle.cjs");
const KEY = "octo.db.v5";
const DRAFT = "e2e-5507-draft";
const SENT = "e2e-5507-sent";
exports.moduleDemo = "on";

const paint = { color: "white", finish: "painted", gauge: ".027", material: "aluminum" };
const gutter = { ...paint, part: "gutter", profile: "k", size: "5" };
const outlet = { ...paint, part: "outlet", profile: "k", size: "2x3", gutterSize: "5", shape: "rect" };
const keyOf = (a) => ["ea", ...Object.keys(a).sort().map((k) => `${k}=${a[k]}`)].join("|");
const OLD = { gutter: "5″ K-Style Gutter · Aluminum · 0.027″ · White", outlet: "Outlet 2×3" };
const NEW = { gutter: "Gutter · 5″ · K-Style · Aluminum · 0.027″ · White", outlet: "Outlet · 2×3" };
const mine = "Outlet by the garage";
const line = (id, name, attrs, price, typed) => ({ id, group: "material", name: typed ?? name, quantity: "4", unit: "ea", unitPriceCents: price, sectionId: "S", source: { module: "gutters", measurementId: "e2e-5507-m", key: keyOf(attrs), name, qty: "4", unit: "ea", unitPriceCents: price } });

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db, KEY);
  const waitFor = async (ok, what, tries = 60) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await settle(p, { quietMs: 100, maxMs: 400 }); v = await ok(); }
    h.expect(!!v, what);
  };
  const linesOf = async (eid) => (await db()).estimates.find((e) => e.id === eid).doc.options[0].lines;
  const said = async () => (await linesOf(DRAFT)).map((l) => l.name).join(" | ");
  const card = async (id) => (await tid(`est-client-line-${id}`).innerText()).replace(/\s+/g, " ");

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitFor(async () => !!(await db())?.company?.modules?.gutters?.enabled, "the module is on");

  const s = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const base = s.db.estimates.find((e) => e.doc && e.customerId);
  const make = (id, status, number) => {
    const doc = JSON.parse(JSON.stringify(base.doc));
    doc.settings = { ...doc.settings, discount: null, tax: { ...doc.settings.tax, rateBps: 0, ratePpm: 0 } };
    doc.options = [{ ...doc.options[0], sections: [{ id: "S", title: "Gutters" }], lines: [line("g", OLD.gutter, gutter, 900), line("o", OLD.outlet, outlet, 700), line("t", OLD.outlet, outlet, 500, mine)] }];
    delete doc.pages;
    s.db.estimates.push({ ...base, id, title: `Gutters — ${number}`, totalCents: 8400, number, status, token: undefined, sentAt: status === "sent" ? new Date().toISOString() : undefined, viewedAt: undefined, approval: undefined, countersign: undefined, linkRevokedAt: undefined, depositPaidAt: undefined, leadId: undefined, doc });
  };
  make(DRAFT, "draft", "EST-5507");
  make(SENT, "sent", "EST-5508");
  s.db.catalog.push({ id: "e2e-5507-item", kind: "material", name: OLD.outlet, unit: "ea", priceCents: 777, costCents: 333, attributes: outlet });
  s.db.catalog = s.db.catalog.filter((it) => it.id === "e2e-5507-item" || it.attributes?.part !== "outlet");
  await h.seed(KEY, s);

  // С1: the price list
  await h.go("/catalog/e2e-5507-item");
  await p.getByTestId("catalog-name").locator("visible=true").first().waitFor({ timeout: 8000 });
  const nameField = p.getByTestId("catalog-name").locator("visible=true").first();
  const shown = await nameField.evaluate((e) => (e.matches("input") ? e : e.querySelector("input"))?.value ?? e.textContent);
  h.expect(shown === NEW.outlet, `С1: the item is shown under the new name (${shown})`);
  await h.shot("item");
  const item = (await db()).catalog.filter((it) => it.attributes?.part === "outlet");
  h.expect(item.length === 1 && item[0].priceCents === 777 && item[0].costCents === 333, "С1: one item, its price and cost as they were");

  // С3: the sent estimate — word for word, no word about names
  await h.go(`/estimate/${SENT}`);
  await tid("est-client-line-g").waitFor({ timeout: 8000 });
  h.expect((await card("g")).includes("5″ K-Style Gutter"), `С3: the sent line reads as sent (${await card("g")})`);
  h.expect((await tid("module-gutters-names").count()) === 0, "С3: a sent estimate says nothing about names");

  // С2: the draft
  await h.go(`/estimate/${DRAFT}`);
  await tid("module-gutters-names").waitFor({ timeout: 8000 });
  h.expect(/Названия деталей изменились/.test(await tid("module-gutters-names").innerText()), "С2: the draft says the names changed");
  h.expect((await card("g")).includes("5″ K-Style Gutter"), "С2: nothing is renamed before the press");
  await h.shot("draft-before");
  await tid("module-gutters-names-update").getByRole("button").click();
  await waitFor(async () => (await said()) === [NEW.gutter, NEW.outlet, mine].join(" | "), "С2: the module's lines take the new names, the typed one stays");
  const after = await linesOf(DRAFT);
  h.expect(after.map((l) => `${l.quantity}×${l.unitPriceCents}`).join() === "4×900,4×700,4×500", "С2: quantities and prices stay");
  h.expect(await waited(tid("module-gutters-names").first().waitFor({ state: "detached", timeout: 8000 })), "С2: no word after the update");
  await h.shot("draft-after");
  await pressUndo(p, "Названия обновлены");
  await waitFor(async () => (await said()) === [OLD.gutter, OLD.outlet, mine].join(" | "), "«Вернуть»: the old names are back");
  h.expect((await linesOf(SENT)).map((l) => l.name).join(" | ") === [OLD.gutter, OLD.outlet, mine].join(" | "), "С3: the sent estimate is not touched");
};
