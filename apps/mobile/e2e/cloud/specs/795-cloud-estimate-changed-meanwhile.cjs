/**
 * e2e 795 (cloud) — two phones, one estimate (#795 PR-1, #2390), against a real Supabase: the phone edited the estimate
 * without the network; another phone saved it meanwhile; the queue goes — the save made from the older version is refused
 * for good (save_estimate_version, 9 arguments: row_version_conflict), the other phone's edit stays on the server, and the
 * phone's edits are kept on a card «Смету изменили на другом телефоне…» with «Что с правками?» («Сделать копию»).
 * The data is this run's own (rule 19): a client, a place and an estimate of company A made through psql (DB_URL, as 2657);
 * «another phone» is a write of the version through psql (its row_version moves, as a save does).
 */
const { execFileSync } = require("node:child_process");
const { signIn, seedOutbox, waitRows } = require("../signIn.cjs");
const openSync = require("../openSync.cjs");

const uuid = () => "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

// the refused save is a 4xx in the browser's console: here it is the test's own
exports.allowConsole = [/status of 40\d/, /Failed to load resource/];

exports.run = async (h, { seed, admin }) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const a1 = seed.users.a1;
  const A = a1.companyId;
  const run = Date.now().toString(36);
  if (!process.env.DB_URL) throw new Error("795: set DB_URL (supabase status -o env)");
  const psql = (sql) => execFileSync("psql", [process.env.DB_URL, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-c", sql], { stdio: ["ignore", "ignore", "inherit"] });
  const C = uuid(); const P = uuid(); const E = uuid(); const V = uuid();
  const title = `Nightly 795 ${run}`;
  psql(`
    insert into public.customers (id, company_id, display_name) values ('${C}', '${A}', 'Nightly 795 ${run}');
    insert into public.properties (id, company_id, customer_id, address_line1, address_city) values ('${P}', '${A}', '${C}', '795 Cloud St', 'Pasadena');
    insert into public.estimates (id, company_id, customer_id, property_id, title) values ('${E}', '${A}', '${C}', '${P}', '${title}');
    insert into public.estimate_versions (id, company_id, estimate_id, version_no) values ('${V}', '${A}', '${E}', 1);
    update public.estimates set current_version_id = '${V}' where id = '${E}';`);
  // the version as the phone read it
  const [{ row_version: rv }] = await waitRows(admin, `estimate_versions?id=eq.${V}&select=row_version`, (r) => r.length === 1, "the version", 15000);
  // another phone saves it meanwhile: its document, a newer row_version
  psql(`update public.estimate_versions set calc_inputs = '{"mark": "other phone ${run}"}'::jsonb where id = '${V}';`);

  await signIn(h, a1);
  const owner = { userId: a1.userId, companyId: A };
  const doc = {
    options: [{ id: uuid(), name: "Good", lines: [{ id: uuid(), name: "Nightly 795 line", group: "labor", quantity: "1", unit: "hr", unitPriceCents: 9900 }] }],
    settings: { discount: null, tax: { enabled: false, rateBps: 0, groups: { service: true, labor: true, material: true } }, deposit: { kind: "none" }, caHic: false },
  };
  const at = new Date(Date.now() - 60_000).toISOString();
  await seedOutbox(h, [{
    id: "q-795", owner, at, tries: 4,
    op: { k: "estimate.save", id: E, versionId: uuid(), base: { versionId: V, rowVersion: rv }, customerId: C, propertyId: P, title: `${title} mine`, doc, costs: {}, totalCents: 9900, depositCents: 0, marginPct: null },
  }]);
  await h.go("/settings/profile");
  await openSync(h);
  await p.evaluate(() => window.dispatchEvent(new Event("online")));

  // the card itself, by testID (CHECKS §9 №3): our words, the edits kept for «Сделать копию»
  await tid("rejected-q-795").waitFor({ timeout: 30000 });
  const card = await tid("rejected-q-795").innerText();
  h.expect(/Смету изменили на другом телефоне/.test(card), `the card says another phone changed it (${card})`);
  h.expect((await p.getByTestId("rejected-choose-q-795").locator("visible=true").count()) === 1, "«Что с правками?» is there: the edits can become a copy");
  await h.shot("profile");
  // the other phone's edit stays on the server; the title is not the phone's
  const [ver] = await admin(`estimate_versions?id=eq.${V}&select=calc_inputs`);
  h.expect(ver && ver.calc_inputs && ver.calc_inputs.mark === `other phone ${run}`, `the other phone's document stays (${JSON.stringify(ver)})`);
  const [est] = await admin(`estimates?id=eq.${E}&select=title,status`);
  h.expect(est && est.title === title && est.status === "draft", `the estimate is not written over (${JSON.stringify(est)})`);
};
