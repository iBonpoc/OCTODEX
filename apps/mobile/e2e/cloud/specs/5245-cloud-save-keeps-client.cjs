/**
 * e2e 5245 (cloud) — an estimate edited without the network never gives it back to the first client (#5245, docs/specs/49 §14), against a real
 * Supabase. The queue of a phone that was offline is put on the device as the store writes it; the server's client was changed meanwhile:
 * - С1: the person did not touch the client — both edits are saved, the client and the address stay the new ones, no card;
 * - С4: the client chosen here (nobody changed him there) and his lines — saved together;
 * - С2: another client chosen here and one there — the server keeps its own, the lines of the chosen one are not there, ONE card with the last edit;
 *   the estimate's screen opens from it.
 * - С6: an open editor nobody edited in — the client changed there: the new one on the screen, said once, no edit made of it.
 * The data is this run's own (rule 19, CHECKS §9 п.6), made through psql (DB_URL, as 2657).
 */
const { execFileSync } = require("node:child_process");
const { signIn, waitRows } = require("../signIn.cjs");

const uuid = () => "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
const OUTBOX_KEY = "octo.outbox.v1";
// the refused save is a 4xx in the browser's console: here it is the test's own
exports.allowConsole = [/status of 40\d/, /Failed to load resource/];

exports.run = async (h, { seed, admin }) => {
  const p = h.page;
  const a1 = seed.users.a1;
  const A = a1.companyId;
  const run = Date.now().toString(36);
  if (!process.env.DB_URL) throw new Error("5245: set DB_URL (supabase status -o env)");
  const psql = (sql) => execFileSync("psql", [process.env.DB_URL, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-c", sql], { stdio: ["ignore", "ignore", "inherit"] });
  const who = Object.fromEntries(["first", "theirs", "mine"].map((k) => [k, { customerId: uuid(), propertyId: uuid() }]));
  const est = Object.fromEntries(["kept", "both", "chosen"].map((k) => [k, { id: uuid(), v: uuid() }]));
  psql(Object.entries(who).map(([k, x]) => `
    insert into public.customers (id, company_id, display_name) values ('${x.customerId}', '${A}', 'Nightly 5245 ${k} ${run}');
    insert into public.properties (id, company_id, customer_id, address_line1, address_city) values ('${x.propertyId}', '${A}', '${x.customerId}', '5245 ${k} St', 'Pasadena');`).join("")
    + Object.entries(est).map(([k, e]) => `
    insert into public.estimates (id, company_id, customer_id, property_id, title) values ('${e.id}', '${A}', '${who.first.customerId}', '${who.first.propertyId}', '5245 ${k} ${run}');
    insert into public.estimate_versions (id, company_id, estimate_id, version_no) values ('${e.v}', '${A}', '${e.id}', 1);
    update public.estimates set current_version_id = '${e.v}' where id = '${e.id}';`).join("")
    // on another phone: the client of two of them is another one now; the version is the same (as after a move of the lead)
    + `update public.estimates set customer_id = '${who.theirs.customerId}', property_id = '${who.theirs.propertyId}' where id in ('${est.kept.id}', '${est.both.id}');`);
  const base = {};
  for (const [k, e] of Object.entries(est)) base[k] = { versionId: e.v, rowVersion: (await admin(`estimate_versions?id=eq.${e.v}&select=row_version`))[0].row_version };

  await signIn(h, a1);
  const owner = { userId: a1.userId, companyId: A };
  const save = (k, name, from, to) => ({
    id: uuid(), at: new Date(Date.now() - 60_000).toISOString(), tries: 0, owner,
    op: {
      k: "estimate.save", id: est[k].id, versionId: uuid(), base: base[k], ...who[to], clientFrom: who[from], title: `5245 ${name} ${run}`, costs: {}, totalCents: 9900, depositCents: 0, marginPct: null, // i18n-old: ok — a column, not the label
      doc: {
        savedAt: new Date().toISOString(),
        options: [{ id: uuid(), name: "Good", lines: [{ id: uuid(), name, group: "labor", quantity: "1", unit: "hr", unitPriceCents: 9900 }] }],
        settings: { discount: null, tax: { enabled: false, rateBps: 0, groups: { service: true, labor: true, material: true } }, deposit: { kind: "none" }, caHic: false },
      },
    },
  });
  const queue = [
    save("kept", "kept one", "first", "first"), save("kept", "kept two", "first", "first"),
    save("chosen", "chosen one", "first", "mine"),
    save("both", "both one", "first", "mine"), save("both", "both two", "mine", "mine"),
  ];
  // written from a same-origin page where the app does not run (the favicon) — the running app would overwrite it (CHECKS §9 п.3)
  await p.goto(new URL("/favicon.ico", p.url()).href);
  await p.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [OUTBOX_KEY, queue]);
  await h.go("/settings/profile");
  const row = (k, ok, what) => waitRows(admin, `estimates?id=eq.${est[k].id}&select=title,customer_id,property_id,current_version_id`, (r) => r.length === 1 && ok(r[0]), what, 40000);
  const lines = async (v) => (await admin(`estimate_line_items?select=name,estimate_options!inner(version_id)&estimate_options.version_id=eq.${v}`)).map((l) => l.name).join(",");
  const at = (r, k) => r.customer_id === who[k].customerId && r.property_id === who[k].propertyId;

  const [kept] = await row("kept", (r) => r.title.startsWith("5245 kept two"), "С1: both edits are saved");
  h.expect(at(kept, "theirs") && (await lines(kept.current_version_id)) === "kept two", `С1: the client of the other phone stays, the last edit is there (${JSON.stringify(kept)})`);
  const [chosen] = await row("chosen", (r) => r.title.startsWith("5245 chosen one"), "С4: the chosen client is saved");
  h.expect(at(chosen, "mine") && (await lines(chosen.current_version_id)) === "chosen one", `С4: the chosen client with his lines (${JSON.stringify(chosen)})`);

  // the refused one: one card, by its estimate
  // (#5618: after the estimate's id — the save's own: a card for each refused save)
  const card = p.locator(`[data-testid^="rejected-est-${a1.userId}-${est.both.id}~"]`).locator("visible=true");
  await card.first().waitFor({ timeout: 30000 });
  h.expect((await p.locator('[data-testid^="rejected-est-"]').locator("visible=true").count()) === 1, "С2: one card, none for the others");
  const [both] = await admin(`estimates?id=eq.${est.both.id}&select=title,customer_id,property_id,current_version_id`);
  h.expect(at(both, "theirs") && both.title === `5245 both ${run}` && (await lines(both.current_version_id)) === "", `С2: nothing of the chosen client is written (${JSON.stringify(both)})`);
  const left = await p.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "[]").length, OUTBOX_KEY);
  h.expect(left === 0, `the queue is empty (${left})`);
  await h.shot("card");

  // С6: the editor is open with nothing edited, another phone gives the estimate to another client
  await require("../../estimateLine.cjs").open(h, est.chosen.id);
  const client = p.getByTestId("est-client-card").locator("visible=true").first();
  await client.filter({ hasText: `Nightly 5245 mine ${run}` }).waitFor({ timeout: 20000 });
  psql(`update public.estimates set customer_id = '${who.theirs.customerId}', property_id = '${who.theirs.propertyId}' where id = '${est.chosen.id}';`);
  await p.evaluate(() => window.dispatchEvent(new Event("online")));
  await client.filter({ hasText: `Nightly 5245 theirs ${run}` }).waitFor({ timeout: 30000 });
  await p.getByTestId("toast-text").filter({ hasText: "У сметы сменили клиента" }).locator("visible=true").first().waitFor({ timeout: 5000 });
  const edits = await p.evaluate((id) => Object.keys(localStorage).filter((k) => k.startsWith("octo.drafts.") && (localStorage.getItem(k) ?? "").includes(`edit|${id}`)), est.chosen.id);
  h.expect(edits.length === 0, `С6: no edit is made of it (${edits.join(",")})`);
  await h.shot("client-changed");
};
