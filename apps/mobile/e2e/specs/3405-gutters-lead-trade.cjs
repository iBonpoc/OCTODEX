/**
 * e2e 3405 — #3405 (этап 0 «Лиды», 02.12.2026): in a company with Gutters, a lead of another direction (Roofing) has no «Замер» row of the
 * module on its card — the module serves its own direction; a gutters lead and a lead without a direction keep it. Spec 33 П15, spec 76 п.4.
 * Every view. Finds things by testID; waits on what it checks.
 */
const { enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db, KEY);

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  // two directions of the company (presets) and three open leads: roofing, gutters, none
  const open = (await db()).leads.filter((l) => !["won", "lost", "declined"].includes(l.status)).slice(0, 3).map((l) => l.id);
  h.expect(open.length === 3, `three open leads in the demo (${open.length})`);
  const [roof, gut, none] = open;
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const cats = (raw.db.serviceCategories || []).filter((c) => c.id !== "e2e-roof" && c.id !== "e2e-gut");
  raw.db.serviceCategories = [...cats, { id: "e2e-roof", seedKey: "roofing", position: 90 }, { id: "e2e-gut", seedKey: "gutters", position: 91 }];
  raw.db.leads = raw.db.leads.map((l) => {
    if (l.id === roof) return { ...l, serviceCategoryId: "e2e-roof" };
    if (l.id === gut) return { ...l, serviceCategoryId: "e2e-gut" };
    if (l.id === none) { const { serviceCategoryId: _c, ...rest } = l; return rest; }
    return l;
  });
  await h.seed(KEY, raw);

  // a gutters lead: the module's row is there (the card is drawn — its row waited for)
  await h.go(`/lead/${gut}`);
  await tid("module-gutters-measure").waitFor({ timeout: 8000 });
  // a lead without a direction: as before — the row is there
  await h.go(`/lead/${none}`);
  await tid("module-gutters-measure").waitFor({ timeout: 8000 });
  // a roofing lead: the card is drawn (the lead's own row of the core), no «Замер» of Gutters, no group of the module's place
  await h.go(`/lead/${roof}`);
  await tid("lead-screen").waitFor({ timeout: 8000 });
  await p.waitForFunction(() => !!document.querySelector('[data-testid="lead-screen"]'), null, { timeout: 8000 });
  h.expect((await tid("module-gutters-measure").count()) === 0 && (await tid("module-place-lead").count()) === 0, "a roofing lead: no «Замер» of Gutters (#3405)");
  await h.shot("roofing-lead");
};
