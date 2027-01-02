/**
 * e2e 5507 — the new names of Gutters' parts (#5457, founder 25.12: «я тебя просил переименовать эти названия позиций прайса для деталей»).
 * Every view; by testID.
 * - С1: a company's price-list item still named as the module named it is shown with the new name, its price as it was, one item; a name a
 *   person typed stays;
 * - С2: a draft estimate written before says nothing about names and has no button: opening it renames nothing (the recount writes them);
 * - С4: two items that read the same say the thickness; the search takes words in any order and the name of before;
 * - С3: a sent estimate reads word for word as it was, with no word about names.
 * #5571: a draft is its editor — its lines are read from the editor's rows.
 */
const { enableGutters } = require("../gutters.cjs");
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
const NEW = { outlet: "Outlet · 2×3" };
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
  const plain = (x) => x.replace(/\u00a0/g, " ");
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
  h.expect(shown.replace(/\u00a0/g, " ") === NEW.outlet, `С1: the item is shown under the new name (${shown})`);
  await h.shot("item");
  const item = (await db()).catalog.filter((it) => it.attributes?.part === "outlet");
  h.expect(item.length === 1 && item[0].priceCents === 777 && item[0].costCents === 333, "С1: one item, its price and cost as they were");

  // С4: two items that read the same say what differs; the search takes words in any order and the name of before
  const s2 = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const cap = (id, gauge) => ({ id, kind: "material", name: `5″ K-Style End Cap · Aluminum · ${gauge === ".027" ? "0.027″" : "0.032″"} · White`, unit: "ea", priceCents: 500, attributes: { ...paint, gauge, part: "end_cap", profile: "k", size: "5" } });
  s2.db.catalog = [...s2.db.catalog.filter((it) => it.attributes?.part !== "end_cap"), cap("e2e-5507-cap27", ".027"), cap("e2e-5507-cap32", ".032"),
    // the search field shows from 10 items
    ...Array.from({ length: 10 }, (_, i) => ({ id: `e2e-5507-f${i}`, kind: "service", name: `Filler ${i}`, unit: "ea", priceCents: 100 }))];
  await h.seed(KEY, s2);
  await h.go("/catalog");
  const row = (id) => tid(`catalog-row-${id}`);
  await row("e2e-5507-cap27").waitFor({ timeout: 8000 });
  h.expect(plain(await row("e2e-5507-cap27").innerText()).includes("White · 0.027″") && plain(await row("e2e-5507-cap32").innerText()).includes("White · 0.032″"), "С4: the two read apart");
  // #5562: the header's magnifier (390 / 820), FilterBar's own row (1280)
  await p.locator('[data-testid="catalog-search"], [data-testid="filter-search-toggle"]').locator("visible=true").first().click();
  const search = p.getByPlaceholder("Поиск в каталоге").locator("visible=true").first();
  for (const q of ["0.032 k style cap", "5″ K-Style End Cap · Aluminum · 0.032″"]) {
    await search.fill(q);
    await waitFor(async () => (await row("e2e-5507-cap32").count()) === 1 && (await row("e2e-5507-item").count()) === 0, `С4: found by «${q}»`);
  }
  await h.shot("search");

  // С3: the sent estimate — word for word, no word about names
  await h.go(`/estimate/${SENT}`);
  await tid("est-client-line-g").waitFor({ timeout: 8000 });
  h.expect((await card("g")).includes("5″ K-Style Gutter"), `С3: the sent line reads as sent (${await card("g")})`);
  h.expect((await tid("module-gutters-names").count()) === 0, "С3: a sent estimate says nothing about names");

  // С2: the draft
  await h.go(`/estimate/${DRAFT}`);
  await tid("est-line-g").waitFor({ timeout: 8000 });
  // no word about names and no button: a draft takes the new names with its recount, never by itself on opening
  h.expect((await tid("module-gutters-names").count()) === 0, "С2: a draft says nothing about names and has no button");
  const inEditor = async () => (await tid("est-line-g").innerText()).replace(/\s+/g, " ");
  h.expect((await inEditor()).includes("5″ K-Style Gutter"), `С2: opening renames nothing (${await inEditor()})`);
  await h.shot("draft");
  h.expect((await linesOf(DRAFT)).map((l) => l.name).join(" | ") === [OLD.gutter, OLD.outlet, mine].join(" | "), "С2: the stored names are as they were");
  h.expect((await linesOf(SENT)).map((l) => l.name).join(" | ") === [OLD.gutter, OLD.outlet, mine].join(" | "), "С3: the sent estimate is not touched");
};
