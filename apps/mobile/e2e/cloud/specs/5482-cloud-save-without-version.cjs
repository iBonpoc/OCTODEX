/**
 * e2e 5482 (cloud) — an estimate's save that names no version (an old draft, the editor of a new estimate opened before the first sync) never goes
 * over another person's edit (#5249, docs/specs/49 §14), against a real Supabase. The queue is put on the device as the store writes it.
 * - С1 ДАНО смета сохранена этим человеком; КОГДА её исправил другой, а отсюда ушло сохранение без версии; ТОГДА чужой документ цел, введённое в карточке
 *   с «Что с правками?»;
 * - С2 ДАНО последним её записал этот человек; КОГДА ушло сохранение без версии; ТОГДА оно записано, карточки нет.
 * The data is this run's own (rule 19), made through psql (DB_URL, as 795); who wrote a version is the JWT's person (t10, updated_by).
 */
const { execFileSync } = require("node:child_process");
const { signIn, seedOutbox, waitRows } = require("../signIn.cjs");

const uuid = () => "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

// the refused save is a 4xx in the browser's console: here it is the test's own
exports.allowConsole = [/status of 40\d/, /Failed to load resource/];

exports.run = async (h, { seed, admin }) => {
  const p = h.page;
  const a1 = seed.users.a1;
  const A = a1.companyId;
  const run = Date.now().toString(36);
  if (!process.env.DB_URL) throw new Error("5482: set DB_URL (supabase status -o env)");
  const psql = (sql) => execFileSync("psql", [process.env.DB_URL, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-c", sql], { stdio: ["ignore", "ignore", "inherit"] });
  const C = uuid(); const P = uuid();
  const theirs = { id: uuid(), v: uuid(), title: `Nightly 5482 theirs ${run}` };
  const mine = { id: uuid(), v: uuid(), title: `Nightly 5482 mine ${run}` };
  psql(`
    insert into public.customers (id, company_id, display_name) values ('${C}', '${A}', 'Nightly 5482 ${run}');
    insert into public.properties (id, company_id, customer_id, address_line1, address_city) values ('${P}', '${A}', '${C}', '5482 Cloud St', 'Pasadena');` + [theirs, mine].map((e) => `
    insert into public.estimates (id, company_id, customer_id, property_id, title) values ('${e.id}', '${A}', '${C}', '${P}', '${e.title}');
    insert into public.estimate_versions (id, company_id, estimate_id, version_no, created_by) values ('${e.v}', '${A}', '${e.id}', 1, '${a1.userId}');
    update public.estimates set current_version_id = '${e.v}' where id = '${e.id}';`).join("")
    // another person's phone saves the first one
    + `update public.estimate_versions set calc_inputs = '{"mark": "other person ${run}"}'::jsonb, updated_by = '${uuid()}' where id = '${theirs.v}';`);

  await signIn(h, a1);
  const save = (e, id) => ({
    id, owner: { userId: a1.userId, companyId: A }, at: new Date(Date.now() - 60_000).toISOString(), tries: 0,
    op: {
      k: "estimate.save", id: e.id, versionId: uuid(), customerId: C, propertyId: P, title: `${e.title} edited`, costs: {}, totalCents: 9900, depositCents: 0, marginPct: null, // i18n-old: ok — a column, not the label
      doc: {
        savedAt: new Date().toISOString(),
        options: [{ id: uuid(), name: "Good", lines: [{ id: uuid(), name: "Nightly 5482 line", group: "labor", quantity: "1", unit: "hr", unitPriceCents: 9900 }] }],
        settings: { discount: null, tax: { enabled: false, rateBps: 0, groups: { service: true, labor: true, material: true } }, deposit: { kind: "none" }, caHic: false },
      },
    },
  });
  await seedOutbox(h, [save(theirs, "q-5482-theirs"), save(mine, "q-5482-mine")]);
  await h.go("/settings/profile");
  await p.evaluate(() => window.dispatchEvent(new Event("online")));

  // С1: the card at once, the edits kept for «Сделать копию»; the other person's document stays
  await p.getByTestId("rejected-q-5482-theirs").locator("visible=true").first().waitFor({ timeout: 30000 });
  const card = await p.getByTestId("rejected-q-5482-theirs").locator("visible=true").first().innerText();
  h.expect(/Смету изменили на другом телефоне/.test(card), `С1 the card says who is in the way (${card})`);
  h.expect((await p.getByTestId("rejected-choose-q-5482-theirs").locator("visible=true").count()) === 1, "С1 «Что с правками?» is there");
  const [ver] = await admin(`estimate_versions?id=eq.${theirs.v}&select=calc_inputs`);
  h.expect(ver?.calc_inputs?.mark === `other person ${run}`, `С1 the other person's document stays (${JSON.stringify(ver)})`);
  const [est] = await admin(`estimates?id=eq.${theirs.id}&select=title`);
  h.expect(est?.title === theirs.title, `С1 the title too (${JSON.stringify(est)})`);

  // С2: this person's own estimate — saved, no card
  await waitRows(admin, `estimates?id=eq.${mine.id}&select=title`, (r) => r[0]?.title === `${mine.title} edited`, "С2 the save of my own estimate");
  h.expect((await p.getByTestId("rejected-q-5482-mine").count()) === 0, "С2 no card for my own estimate");
  await h.shot("profile");
};
