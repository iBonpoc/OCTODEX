/**
 * e2e 795 PR-2 (cloud) — two phones, one client, against a real Supabase: the phone edited the client's first name and its
 * people without the network; another phone changed the same first name and added a person meanwhile; the queue goes —
 * each edit made from the older copy is refused for good (update_customer_checked, save_customer_people with a base:
 * row_version_conflict), the other phone's edits stay on the server, a card «Клиента изменили на другом телефоне…» says so.
 * An edit of ANOTHER field (the last name) goes through: the server's own write and another field are no conflict.
 * The data is this run's own (rule 19): a client of company A made through psql (DB_URL, as 795 PR-1); «another phone» is
 * a write through psql.
 */
const { execFileSync } = require("node:child_process");
const { signIn, seedOutbox } = require("../signIn.cjs");

const uuid = () => "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

// the refused edits are 4xx in the browser's console: here they are the test's own
exports.allowConsole = [/status of 40\d/, /Failed to load resource/];

exports.run = async (h, { seed, admin }) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const a1 = seed.users.a1;
  const A = a1.companyId;
  const run = Date.now().toString(36);
  if (!process.env.DB_URL) throw new Error("795: set DB_URL (supabase status -o env)");
  const psql = (sql) => execFileSync("psql", [process.env.DB_URL, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-c", sql], { stdio: ["ignore", "ignore", "inherit"] });
  const C = uuid();
  const other = uuid();
  psql(`insert into public.customers (id, company_id, display_name, first_name) values ('${C}', '${A}', 'Nightly 795c ${run}', 'Ann');`);
  // another phone meanwhile: the first name, and a person added to the client
  psql(`update public.customers set first_name = 'Other ${run}' where id = '${C}';
        insert into public.contacts (id, company_id, customer_id, name, role, is_primary) values ('${other}', '${A}', '${C}', 'Other person', 'spouse', true);`);

  await signIn(h, a1);
  const owner = { userId: a1.userId, companyId: A };
  const at = new Date(Date.now() - 60_000).toISOString();
  const mine = { id: uuid(), name: "Mine person", role: "main", phones: [{ number: "+18185550795", label: "mobile", primary: true }], emails: [] };
  await seedOutbox(h, [
    { id: "q-795c", owner, at, tries: 4, op: { k: "customer.update", id: C, firstName: "Mine", was: { firstName: "Ann" } } },
    { id: "q-795l", owner, at, tries: 0, op: { k: "customer.update", id: C, lastName: `Lee ${run}`, was: { lastName: "" } } },
    { id: "q-795p", owner, at, tries: 4, op: { k: "customer.people", id: C, people: [mine], base: [] } },
  ]);
  await h.go("/settings/profile");
  await p.evaluate(() => window.dispatchEvent(new Event("online")));

  // the cards themselves, by testID (CHECKS §9 №3): our words
  await tid("rejected-q-795c").waitFor({ timeout: 30000 });
  await tid("rejected-q-795p").waitFor({ timeout: 30000 });
  const card = await tid("rejected-q-795c").innerText();
  h.expect(/Клиента изменили на другом телефоне/.test(card), `the card says another phone changed the client (${card})`);
  h.expect((await p.getByTestId("rejected-q-795l").count()) === 0, "the edit of another field is no conflict: no card");
  await h.shot("profile");
  // the other phone's edits stay; the last name (another field) is saved
  const [cust] = await admin(`customers?id=eq.${C}&select=first_name,last_name`);
  h.expect(cust && cust.first_name === `Other ${run}`, `the other phone's first name stays (${JSON.stringify(cust)})`);
  h.expect(cust && cust.last_name === `Lee ${run}`, `another field is saved (${JSON.stringify(cust)})`);
  const people = await admin(`contacts?customer_id=eq.${C}&deleted_at=is.null&select=id,name`);
  h.expect(people.length === 1 && people[0].id === other, `the other phone's person stays, mine is not written over it (${JSON.stringify(people)})`);
};
