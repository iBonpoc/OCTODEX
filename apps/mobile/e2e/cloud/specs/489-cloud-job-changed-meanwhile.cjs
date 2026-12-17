/**
 * e2e 489 (cloud, #795 PR-3) — two phones, one job, against a real Supabase: the phone set the job's tax and its tags
 * without the network (the ops as the app makes them); another phone set a tax and added a tag meanwhile, and the server moved the
 * job on its own (a status, the contract total); the queue goes — each edit made from the older copy is refused for good
 * (update_job_checked, set_job_tags with a base: row_version_conflict), the other phone's edits stay, a card «Работу
 * изменили на другом телефоне…» says so. An edit of ANOTHER field (the category) goes through — the server's own writes and
 * another field are no conflict.
 * The data is this run's own (rule 19): a client, a place and a job of company A made through psql (DB_URL, as 491).
 */
const { execFileSync } = require("node:child_process");
const { signIn, seedOutbox, waitRows } = require("../signIn.cjs");

const uuid = () => "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

// the refused edits are 4xx in the browser's console: here they are the test's own
exports.allowConsole = [/status of 40\d/, /Failed to load resource/];

exports.run = async (h, { seed, admin }) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const a1 = seed.users.a1;
  const A = a1.companyId;
  const run = Date.now().toString(36);
  if (!process.env.DB_URL) throw new Error("489: set DB_URL (supabase status -o env)");
  const psql = (sql) => execFileSync("psql", [process.env.DB_URL, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-c", sql], { stdio: ["ignore", "ignore", "inherit"] });
  const C = uuid(); const P = uuid(); const J = uuid();
  psql(`
    insert into public.customers (id, company_id, display_name) values ('${C}', '${A}', 'Nightly 489 ${run}');
    insert into public.properties (id, company_id, customer_id, address_line1, address_city) values ('${P}', '${A}', '${C}', '489 Cloud St', 'Pasadena');
    insert into public.jobs (id, company_id, title, customer_id, property_id, status, description) values ('${J}', '${A}', 'Nightly 489 ${run}', '${C}', '${P}', 'draft', 'Old text');`);
  // the category the job has now (the server may give it the company's only one) and another one to move it to
  const [{ service_category_id: catNow }] = await admin(`jobs?id=eq.${J}&select=service_category_id`);
  const cats = await admin(`service_categories?company_id=eq.${A}&archived_at=is.null&select=id`);
  const catNext = (cats.find((c) => c.id !== catNow) || { id: null }).id;
  const [tag] = await admin(`tags?company_id=eq.${A}&is_active=eq.true&select=id&limit=1`);
  h.expect(!!tag && catNext !== catNow, "company A has an active tag and a category to move to");
  // another phone meanwhile: a tax of 9 % and a tag; the server on its own: a status and the total
  psql(`
    update public.jobs set tax_enabled = true, tax_rate_ppm = 90000, status = 'scheduled', contract_total_cents = 4890 where id = '${J}';
    insert into public.job_tags (company_id, job_id, tag_id) values ('${A}', '${J}', '${tag.id}');`);

  await signIn(h, a1);
  const owner = { userId: a1.userId, companyId: A };
  const at = new Date(Date.now() - 60_000).toISOString();
  // tries 0: the card comes at once, not after five tries
  await seedOutbox(h, [
    { id: "q-489d", owner, at, tries: 0, op: { k: "job.update", id: J, taxEnabled: true, taxRateBps: 888, taxRatePpm: 88750, was: { taxEnabled: false, taxRateBps: 0 } } },
    { id: "q-489t", owner, at, tries: 0, op: { k: "job.tags", id: J, tagIds: [], base: [] } },
    { id: "q-489c", owner, at, tries: 0, op: { k: "job.category", id: J, serviceCategoryId: catNext, was: { serviceCategoryId: catNow } } },
  ]);
  await h.go("/settings/profile");
  await p.evaluate(() => window.dispatchEvent(new Event("online")));

  // the cards themselves, by testID (CHECKS §9 №3): our words
  await tid("rejected-q-489d").waitFor({ timeout: 30000 });
  await tid("rejected-q-489t").waitFor({ timeout: 30000 });
  const card = await tid("rejected-q-489d").innerText();
  h.expect(/Работу изменили на другом телефоне/.test(card), `the card says another phone changed the job (${card})`);
  h.expect((await p.getByTestId("rejected-q-489c").count()) === 0, "the edit of another field is no conflict: no card");
  await h.shot("profile");
  // the other phone's edits stay; the category (another field) is saved — from what the job had, to another one
  const [job] = await waitRows(admin, `jobs?id=eq.${J}&select=tax_rate_ppm,tax_rate_bps,service_category_id`, (r) => r.length === 1 && r[0].service_category_id === catNext, "the category saved", 15000);
  h.expect(job.tax_rate_ppm === 90000 && job.tax_rate_bps === 900, `the other phone's 9 % stays (${JSON.stringify(job)})`);
  const tags = await admin(`job_tags?job_id=eq.${J}&select=tag_id`);
  h.expect(tags.length === 1 && tags[0].tag_id === tag.id, `the other phone's tag stays, mine (none) is not written over it (${JSON.stringify(tags)})`);
};
