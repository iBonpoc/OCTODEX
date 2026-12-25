/**
 * e2e 808 (cloud, #808, #4298, spec 85) — against a real Supabase: a measurement drawn without the network before the module's
 * trial ended goes after it — the server refuses (app.module_active), the changes are NOT erased: they wait on the phone, a
 * card says they are not on the server yet; the module is paid, the app reads again — they go in their order and the server
 * has them. Before #808 the phone dropped them and nothing ever reached the server.
 * The data is this run's own (rule 19): ids of this run; company A's Gutters row is set through psql (DB_URL, as 489) and put
 * back as it was at the end.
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
  if (!process.env.DB_URL) throw new Error("808: set DB_URL (supabase status -o env)");
  const psql = (sql) => execFileSync("psql", [process.env.DB_URL, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-c", sql], { stdio: ["ignore", "ignore", "inherit"] });
  const [was] = await admin(`company_modules?company_id=eq.${A}&module_key=eq.gutters&select=enabled,trial_ends_at,paid_until`);
  // the trial ended an hour ago, not paid
  psql(`
    insert into public.company_modules (company_id, module_key, enabled, trial_ends_at, paid_until)
    values ('${A}', 'gutters', true, now() - interval '1 hour', null)
    on conflict (company_id, module_key) do update set enabled = true, trial_ends_at = now() - interval '1 hour', paid_until = null;`);
  try {
    await signIn(h, a1);
    const owner = { userId: a1.userId, companyId: A };
    const at = new Date(Date.now() - 2 * 3600_000).toISOString();
    const M1 = uuid();
    const M2 = uuid();
    const m = (id, label) => ({ k: "module.op", module: "gutters", kind: "measurement.save", payload: { m: { id, label, status: "draft", propertyId: null, leadId: null, accuracy: "rough" } }, coalesceKey: id, made: [id] });
    // tries 0: the card comes at once, not after five tries
    await seedOutbox(h, [
      { id: "q-808a", owner, at, tries: 0, op: m(M1, `808 first ${run}`) },
      { id: "q-808b", owner, at, tries: 0, op: m(M2, `808 second ${run}`) },
    ]);
    await h.go("/settings/profile");
    await openSync(h);
    await p.evaluate(() => window.dispatchEvent(new Event("online")));

    // the card by its testID (CHECKS §9 №3): our words — not on the server yet, waits on the phone
    const cardId = `rejected-module.gutters.${a1.userId}.${A}`;
    await tid(cardId).waitFor({ timeout: 30000 });
    const card = await tid(cardId).innerText();
    h.expect(/пока не на сервере/.test(card) && /ждут на этом устройстве/.test(card), `the card says the changes wait on the phone (${card})`);
    await h.shot("profile");
    // the changes are still on the phone, marked as waiting — never erased (before #808 the outbox was emptied)
    const queued = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.outbox.v1") || "[]").map((x) => ({ id: x.id, parked: !!x.parked })));
    h.expect(JSON.stringify(queued) === JSON.stringify([{ id: "q-808a", parked: true }, { id: "q-808b", parked: true }]), `both changes wait on the phone (${JSON.stringify(queued)})`);
    const none = await admin(`gutter_measurements?id=in.(${M1},${M2})&select=id`);
    h.expect(none.length === 0, `nothing on the server while the module is off (${JSON.stringify(none)})`);

    // paid: the next read lets them go
    psql(`update public.company_modules set paid_until = now() + interval '30 days' where company_id = '${A}' and module_key = 'gutters';`);
    // paid: the read may let them go at once, and a sending just started is silent — there may be no line
    await h.go("/settings/profile");
    await openSync(h, { maybe: true });
    await p.evaluate(() => window.dispatchEvent(new Event("online")));
    const rows = await waitRows(admin, `gutter_measurements?id=in.(${M1},${M2})&select=id,label,created_at&order=created_at.asc`, (r) => r.length === 2, "both measurements saved after the payment", 30000);
    h.expect(rows.some((r) => r.label === `808 first ${run}`) && rows.some((r) => r.label === `808 second ${run}`), `the server has what was drawn (${JSON.stringify(rows)})`);
    // in their order: the first change reached the server first (each insert is its own request, its own now())
    h.expect(rows[0].id === M1 && rows[0].created_at < rows[1].created_at, `in the order they were made (${JSON.stringify(rows)})`);
    await p.waitForFunction(() => JSON.parse(localStorage.getItem("octo.outbox.v1") || "[]").length === 0, null, { timeout: 15000 });
    h.expect((await p.getByTestId(cardId).count()) === 0, "the card is gone once they are saved");
  } finally {
    // company A's Gutters row as it was (the other specs see the seed's state)
    if (was) psql(`update public.company_modules set enabled = ${was.enabled}, trial_ends_at = ${was.trial_ends_at ? `'${was.trial_ends_at}'` : "null"}, paid_until = ${was.paid_until ? `'${was.paid_until}'` : "null"} where company_id = '${A}' and module_key = 'gutters';`);
    else psql(`delete from public.company_modules where company_id = '${A}' and module_key = 'gutters';`);
  }
};
