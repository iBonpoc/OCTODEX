/**
 * e2e 2009 (cloud) — a technician corrects his expense against a real Supabase (#2009; docs/03-prd/10-expenses-job-costing.md §16).
 * 1. On the screen: the sum corrected → the server has it, with who did it; the journal has «was → now»; the screen says who corrected it.
 * 2. From the queue (made without the network): another phone changed the same field first — its sum stays; an expense the office
 *    deleted — his no more; onto a job that is not his — the guard. Three cards, each with its own reason and everything he changed.
 * The data is this run's own (rule 19): a technician, a client, two jobs (his visit on one) and four expenses, through psql (DB_URL, as 206).
 */
const { execFileSync } = require("node:child_process");
const { signIn, seedOutbox, waitRows } = require("../signIn.cjs");
const openSync = require("../openSync.cjs");

const uuid = () => "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

// the refused edits are 4xx in the browser's console: here they are the test's own
exports.allowConsole = [/status of 40\d/, /Failed to load resource/];

exports.run = async (h, { seed, admin }) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  const a1 = seed.users.a1;
  const A = a1.companyId;
  const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SERVICE_ROLE_KEY;
  if (!process.env.DB_URL) throw new Error("2009: set DB_URL (supabase status -o env)");
  const psql = (sql) => execFileSync("psql", [process.env.DB_URL, "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { stdio: ["ignore", "pipe", "inherit"] }).toString().trim();
  const run = Date.now().toString(36);
  const email = `tech2009-${run}@example.test`;
  const made = await fetch(`${seed.url}/auth/v1/admin/users`, {
    method: "POST", headers: { apikey: KEY, authorization: `Bearer ${KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ email, password: a1.password, email_confirm: true, user_metadata: { full_name: "Nightly Tech 2009" } }),
  });
  if (!made.ok) throw new Error(`the technician: ${made.status} ${await made.text()}`);
  const T = (await made.json()).id;
  const C = uuid(); const P = uuid(); const MINE = uuid(); const OTHER = uuid(); const V = uuid();
  const [EDIT, RACE, GONE, MOVE] = [uuid(), uuid(), uuid(), uuid()];
  psql(`
    insert into public.memberships (company_id, user_id, role, status) values ('${A}', '${T}', 'tech', 'active');
    insert into public.customers (id, company_id, display_name) values ('${C}', '${A}', 'Nightly 2009 ${run}');
    insert into public.properties (id, company_id, customer_id, address_line1, address_city) values ('${P}', '${A}', '${C}', '2009 Cloud St', 'Pasadena');
    insert into public.jobs (id, company_id, title, customer_id, property_id) values
      ('${MINE}', '${A}', 'Nightly 2009 his', '${C}', '${P}'), ('${OTHER}', '${A}', 'Nightly 2009 not his', '${C}', '${P}');
    insert into public.visits (id, company_id, job_id, starts_at) values ('${V}', '${A}', '${MINE}', now() + interval '2 days');
    insert into public.visit_assignees (company_id, visit_id, user_id) values ('${A}', '${V}', '${T}');
    insert into public.expenses (id, company_id, job_id, vendor, amount_cents, category, created_by) values
      ('${EDIT}', '${A}', '${MINE}', 'Depot ${run}', 12000, 'materials', '${T}'), ('${RACE}', '${A}', '${MINE}', 'Race ${run}', 5000, 'materials', '${T}'),
      ('${GONE}', '${A}', '${MINE}', 'Gone ${run}', 6000, 'materials', '${T}'), ('${MOVE}', '${A}', '${MINE}', 'Move ${run}', 7000, 'materials', '${T}');`);

  await signIn(h, { ...a1, email, userId: T });
  // 1. on the screen
  await h.go(`/expense/${EDIT}`);
  await vis("expense-screen").waitFor({ timeout: 20000 });
  h.expect((await p.getByTestId("expense-changed-by").count()) === 0, "nobody corrected it yet");
  await vis("field-amount").locator("input").first().fill("12.00");
  await vis("expense-save").click();
  const [x] = await waitRows(admin, `expenses?id=eq.${EDIT}&select=amount_cents,vendor,updated_by`, (r) => r[0]?.amount_cents === 1200, "the corrected sum");
  h.expect(x.updated_by === T && x.vendor === `Depot ${run}`, `who corrected it, the rest as it was (${JSON.stringify(x)})`);
  h.expect(psql(`select count(*) from public.audit_log where entity_type = 'expenses' and entity_id = '${EDIT}' and actor_id = '${T}' and before ->> 'amount_cents' = '12000' and after ->> 'amount_cents' = '1200'`) === "1", "the journal: was → now, who");
  await h.go(`/expense/${EDIT}`);
  await vis("expense-changed-by").waitFor({ timeout: 20000 });
  h.expect(/Кто исправил: Nightly Tech 2009/.test(await vis("expense-changed-by").innerText()), "the screen says who corrected it");
  await h.shot("corrected");

  // 2. the office meanwhile: another sum, a deletion
  psql(`update public.expenses set amount_cents = 5500 where id = '${RACE}'; update public.expenses set deleted_at = now() where id = '${GONE}';`);
  const owner = { userId: T, companyId: A };
  const at = new Date(Date.now() - 60_000).toISOString();
  const upd = (id, k, tries, set, was) => ({ id: k, owner, at, tries, op: { k: "expense.update", id, set, was } });
  await seedOutbox(h, [
    upd(RACE, "q-race", 0, { amountCents: 500, vendor: "Lowe's" }, { amountCents: 5000, vendor: `Race ${run}` }),
    // tries 4: the last «no» is the next one (the membership is read again first, #1633 A2)
    upd(GONE, "q-gone", 4, { amountCents: 600 }, { amountCents: 6000 }),
    upd(MOVE, "q-move", 4, { jobId: OTHER, category: "fuel" }, { jobId: MINE, category: "materials" }),
  ]);
  await h.go("/settings/profile");
  await openSync(h);
  await p.evaluate(() => window.dispatchEvent(new Event("online")));
  const card = async (id) => {
    await vis(`rejected-exp-${T}-${id}`).waitFor({ timeout: 60000 });
    return vis(`rejected-exp-${T}-${id}`).innerText();
  };
  const race = await card(RACE);
  h.expect(/исправили или удалили на другом телефоне/.test(race) && /Сумма: \$5\.00/.test(race) && /Где купили: Lowe's/.test(race), `changed first: the reason and everything he changed (${race})`);
  const gone = await card(GONE);
  h.expect(/Сервер не разрешил эту правку/.test(gone) && !/на другом телефоне/.test(gone) && /Сумма: \$6\.00/.test(gone), `deleted by the office: no false reason (${gone})`);
  const move = await card(MOVE);
  h.expect(/Сервер не разрешил эту правку/.test(move) && /Категория: Бензин/.test(move) && /Работа: /.test(move), `not his job: the reason and what he changed (${move})`);
  await vis(`rejected-exp-${T}-${RACE}`).scrollIntoViewIfNeeded();
  await h.shot("cards");
  const rows = await admin(`expenses?id=in.(${RACE},${GONE},${MOVE})&select=id,amount_cents,vendor,category,job_id`);
  const of = (id) => rows.find((r) => r.id === id);
  h.expect(of(RACE).amount_cents === 5500 && of(RACE).vendor === `Race ${run}` && of(GONE).amount_cents === 6000 && of(MOVE).job_id === MINE && of(MOVE).category === "materials", `nothing of the refused edits is written (${JSON.stringify(rows)})`);
  // the deleted one opens nothing: the way out is his, not «Расходы»
  await h.go(`/expense/${GONE}`);
  await vis("expense-not-found-back").getByText("На главную", { exact: true }).waitFor({ timeout: 20000 });
};
