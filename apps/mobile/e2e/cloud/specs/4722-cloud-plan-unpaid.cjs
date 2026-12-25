/**
 * e2e 4722 (cloud, #4722 — #3371 PR-D2; spec 44 §7.0 п.5, #4675) — against a real Supabase: a client's change made without
 * the network goes when the company plan is not paid — the server refuses it (app.tg_tariff_guard: PT402, hint «tariff»),
 * the change is NOT erased: it waits on the phone, one card says the plan is not paid; the plan is paid, the app reads
 * again — the change goes and the server has it. Before #4722 the phone kept retrying it as «server unavailable».
 * The data is this run's own (rule 19): company A's plan row and a client of its own are set through psql (DB_URL, as 808)
 * and put back as they were at the end.
 */
const { execFileSync } = require("node:child_process");
const { signIn, seedOutbox, waitRows } = require("../signIn.cjs");
const openSync = require("../openSync.cjs");

const uuid = () => "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

// the refused writes are 4xx in the browser's console: here they are the test's own
exports.allowConsole = [/status of 40\d/, /Failed to load resource/];

exports.run = async (h, { seed, admin }) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const a1 = seed.users.a1;
  const A = a1.companyId;
  const run = Date.now().toString(36);
  if (!process.env.DB_URL) throw new Error("4722: set DB_URL (supabase status -o env)");
  const psql = (sql) => execFileSync("psql", [process.env.DB_URL, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-c", sql], { stdio: ["ignore", "ignore", "inherit"] });
  // this run's own client (the seed has none in company A): made through psql before the plan stops, removed at the end
  const client = { id: uuid(), display_name: `4722 client ${run}` };
  psql(`insert into public.customers (id, company_id, display_name) values ('${client.id}', '${A}', '${client.display_name}');`);
  const [was] = await admin(`company_plans?company_id=eq.${A}&select=status,trial_ends_at,paid_until,grace_until,read_only_since,source`);
  const lit = (v) => (v == null ? "null" : `'${v}'`);
  // the company stopped writing an hour ago
  psql(`
    insert into public.company_plans (company_id, status, read_only_since, source)
    values ('${A}', 'read_only', now() - interval '1 hour', 'manual')
    on conflict (company_id) do update set status = 'read_only', read_only_since = now() - interval '1 hour', trial_ends_at = null,
      paid_until = null, grace_until = null, source = 'manual', row_version = public.company_plans.row_version + 1;`);
  try {
    await signIn(h, a1);
    const owner = { userId: a1.userId, companyId: A };
    const at = new Date(Date.now() - 2 * 3600_000).toISOString();
    const name = `4722 unpaid ${run}`;
    // tries 0: the card comes at once
    await seedOutbox(h, [{ id: "q-4722", owner, at, tries: 0, op: { k: "customer.update", id: client.id, name } }]);
    await h.go("/settings/profile");
    await openSync(h);
    await p.evaluate(() => window.dispatchEvent(new Event("online")));

    // the card by its testID (CHECKS §9 №3): our words — not on the server yet, the plan is not paid
    const cardId = `rejected-tariff.${a1.userId}.${A}`;
    await tid(cardId).waitFor({ timeout: 30000 });
    const card = await tid(cardId).innerText();
    h.expect(/тариф не оплачен/i.test(card) && /пока не на сервере/.test(card), `the card says the plan is not paid (${card})`);
    h.expect(!/PT402|not paid|tariff/.test(card), `our own words, not the server's (${card})`);
    await h.shot("profile");
    // the change is still on the phone, waiting — never erased
    await p.waitForFunction(() => JSON.parse(localStorage.getItem("octo.outbox.v1") || "[]").some((x) => x.id === "q-4722" && x.parked), null, { timeout: 10000 });
    const [still] = await admin(`customers?id=eq.${client.id}&select=display_name`);
    h.expect(still.display_name === client.display_name, `nothing on the server while the plan is not paid (${still.display_name})`);

    // #5362: «Понятно» takes the card away, the change stays — and «Профиль» still opens it, apart: «Уйдёт после оплаты»
    await tid(cardId).getByText("Понятно", { exact: true }).click();
    await tid("profile-waiting").getByRole("button").click();
    await p.getByTestId("sync-after-pay").getByTestId("queue-item-q-4722").first().waitFor({ timeout: 10000 });

    // paid: the next read lets it go
    psql(`update public.company_plans set status = 'active', read_only_since = null, paid_until = now() + interval '30 days', row_version = row_version + 1 where company_id = '${A}';`);
    // the card was dismissed and the read may let the change go at once: there may be no line
    await h.go("/settings/profile");
    await openSync(h, { maybe: true });
    await p.evaluate(() => window.dispatchEvent(new Event("online")));
    await waitRows(admin, `customers?id=eq.${client.id}&select=display_name`, (r) => r[0]?.display_name === name, "the client's change saved after the payment", 30000);
    await p.waitForFunction(() => !JSON.parse(localStorage.getItem("octo.outbox.v1") || "[]").some((x) => x.id === "q-4722"), null, { timeout: 15000 });
    h.expect((await p.getByTestId(cardId).count()) === 0, "the card is gone once it is saved");
  } finally {
    // company A's plan as it was, this run's client gone (the other specs see the seed's state)
    if (was) psql(`update public.company_plans set status = '${was.status}', trial_ends_at = ${lit(was.trial_ends_at)}, paid_until = ${lit(was.paid_until)}, grace_until = ${lit(was.grace_until)}, read_only_since = ${lit(was.read_only_since)}, source = ${lit(was.source)} where company_id = '${A}';`);
    else psql(`delete from public.company_plans where company_id = '${A}';`);
    psql(`delete from public.customers where id = '${client.id}';`);
  }
};
