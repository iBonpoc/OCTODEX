/**
 * e2e 491 (cloud, #795 PR-2) — two phones, one client, against a real Supabase: the phone edited the client's first name and its
 * people without the network; another phone changed the same first name and added a person meanwhile; the queue goes —
 * each edit made from the older copy is refused for good (update_customer_checked, save_customer_people with a base:
 * row_version_conflict), the other phone's edits stay on the server, a card «Клиента изменили на другом телефоне…» says so.
 * An edit of ANOTHER field (the last name) goes through; people saved from the server's own list (the phone's shape) too —
 * no false conflict on the real path.
 * #4601: «Сохранить мои» on each card — the card shows what the other phone wrote; the same edit goes again against the server's
 * values now and is saved over them; the card goes.
 * The data is this run's own (rule 19): a client of company A made through psql (DB_URL, as 795 PR-1); «another phone» is
 * a write through psql.
 */
const { execFileSync } = require("node:child_process");
const { signIn, seedOutbox, waitRows } = require("../signIn.cjs");
const openSync = require("../openSync.cjs");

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
  const C2 = uuid();
  const X = uuid();
  const Y = uuid();
  // the client's main person as the phone read it (peopleByCustomer: a contact without phone rows has its phone column)
  psql(`insert into public.customers (id, company_id, display_name, first_name) values ('${C}', '${A}', 'Nightly 795c ${run}', 'Ann'), ('${C2}', '${A}', 'Nightly 795d ${run}', null);
        insert into public.contacts (id, company_id, customer_id, name, role, is_primary, phone) values
          ('${X}', '${A}', '${C}', 'Ann', 'main', true, '+18185550795'), ('${Y}', '${A}', '${C2}', 'Bo', 'main', true, '+18185550796');`);
  const person = (id, name, number) => ({ id, name, role: "main", phones: [{ number, label: "mobile", primary: true }], emails: [] });
  // another phone meanwhile: the first name, and the main person renamed
  psql(`update public.customers set first_name = 'Other ${run}' where id = '${C}';
        update public.contacts set name = 'Ann other ${run}' where id = '${X}';`);

  await signIn(h, a1);
  const owner = { userId: a1.userId, companyId: A };
  const at = new Date(Date.now() - 60_000).toISOString();
  // tries 0: the card comes at once, not after five tries
  await seedOutbox(h, [
    { id: "q-795c", owner, at, tries: 0, op: { k: "customer.update", id: C, firstName: "Mine", was: { firstName: "Ann" } } },
    { id: "q-795l", owner, at, tries: 0, op: { k: "customer.update", id: C, lastName: `Lee ${run}`, was: { lastName: "" } } },
    { id: "q-795p", owner, at, tries: 0, op: { k: "customer.people", id: C, people: [person(X, "Ann mine", "+18185550795")], base: [person(X, "Ann", "+18185550795")] } },
    // the list the server has (in the phone's shape): no false conflict — saved
    { id: "q-795q", owner, at, tries: 0, op: { k: "customer.people", id: C2, people: [person(Y, `Bo ${run}`, "+18185550796")], base: [person(Y, "Bo", "+18185550796")] } },
  ]);
  await h.go("/settings/profile");
  await openSync(h);
  await p.evaluate(() => window.dispatchEvent(new Event("online")));

  // the cards themselves, by testID (CHECKS §9 №3): our words
  await tid("rejected-q-795c").waitFor({ timeout: 30000 });
  await tid("rejected-q-795p").waitFor({ timeout: 30000 });
  const card = await tid("rejected-q-795c").innerText();
  h.expect(/Клиента изменили на другом телефоне/.test(card), `the card says another phone changed the client (${card})`);
  h.expect((await p.getByTestId("rejected-q-795l").count()) === 0, "the edit of another field is no conflict: no card");
  h.expect((await p.getByTestId("rejected-q-795q").count()) === 0, "people saved from the server's own list: no card");
  await h.shot("profile");
  // the other phone's edits stay; the last name (another field) and the other client's people are saved
  const [cust] = await admin(`customers?id=eq.${C}&select=first_name,last_name`);
  h.expect(cust && cust.first_name === `Other ${run}`, `the other phone's first name stays (${JSON.stringify(cust)})`);
  h.expect(cust && cust.last_name === `Lee ${run}`, `another field is saved (${JSON.stringify(cust)})`);
  const [ann] = await admin(`contacts?id=eq.${X}&select=name`);
  h.expect(ann && ann.name === `Ann other ${run}`, `the other phone's person stays, mine is not written over it (${JSON.stringify(ann)})`);
  const [bo] = await waitRows(admin, `contacts?id=eq.${Y}&select=name`, (r) => r.length === 1 && r[0].name === `Bo ${run}`, "Bo renamed", 15000);
  h.expect(!!bo, "the people saved from the server's list");

  // #4601 «Сохранить мои»: the card says what the other phone changed, and the same edit goes again against what the server has
  // now — over the other phone's change, knowingly; the card goes. Fields first, then the people.
  await tid("rejected-theirs-q-795c").waitFor({ timeout: 30000 });
  const theirs = await tid("rejected-theirs-q-795c").innerText();
  h.expect(theirs.includes(`Other ${run}`), `the card names what the other phone wrote (${theirs})`);
  await h.shot("keep-mine");
  await tid("rejected-keep-mine-q-795c").click();
  await waitRows(admin, `customers?id=eq.${C}&select=first_name`, (r) => r.length === 1 && r[0].first_name === "Mine", "my first name saved over theirs", 30000);
  await p.getByTestId("rejected-q-795c").waitFor({ state: "detached", timeout: 15000 });
  // #5362: the sheet gets out of the way of the toast «Вернуть» — the line opens it again for the next card
  await openSync(h);
  await tid("rejected-keep-mine-q-795p").click();
  await waitRows(admin, `contacts?id=eq.${X}&select=name`, (r) => r.length === 1 && r[0].name === "Ann mine", "my person saved over theirs", 30000);
  await p.getByTestId("rejected-q-795p").waitFor({ state: "detached", timeout: 15000 });
  // nothing else refused on the way: no new card
  h.expect((await p.locator('[data-testid^="rejected-q-"]').count()) === 0, "no card left after «Сохранить мои»");
};
