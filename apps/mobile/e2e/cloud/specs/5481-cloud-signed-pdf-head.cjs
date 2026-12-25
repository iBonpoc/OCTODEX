/**
 * e2e 5481 (cloud) — the PDF of what the client signed prints the head of that day (#5384), against a real Supabase: the load asks
 * PostgREST for `estimate_approvals.signed_copy` and for the parts of a change order's (`company:signed_copy->company`, …) — a wrong
 * column or path is a 400 or today's cards, and nothing in the demo shows it. No answer 400 is allowed here.
 * The client signs the estimate by the link and a change order at the job; then the address and the client's name change on the server; the
 * office's PDF of both has the old ones, the client's page — today's, its PDF — the old ones. The data is this run's own.
 */
const { execFileSync } = require("node:child_process");
const { signIn, waitRows } = require("../signIn.cjs");
const { watchPrint, openedDoc, closeDoc } = require("../../docView.cjs");

const uuid = () => "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

exports.run = async (h, { seed, admin }) => {
  const p = h.page;
  const a1 = seed.users.a1;
  const A = a1.companyId;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  if (!process.env.DB_URL) throw new Error("5481: set DB_URL (supabase status -o env)");
  const psql = (sql) => execFileSync("psql", [process.env.DB_URL, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-c", sql], { stdio: ["ignore", "ignore", "inherit"] });
  const rpc = async (fn, body, token) => {
    const r = await fetch(`${seed.url}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { apikey: seed.anonKey, authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const text = await r.text();
    if (!r.ok) throw new Error(`${fn}: ${r.status} ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
  };
  const run = Date.now().toString(36);
  const OLD = [`5481 Kept St ${run}`, `Ann Kept ${run}`];
  const NEW = [`5481 Today St ${run}`, `Bob Today ${run}`];

  // an estimate with the document the app reads
  const E = uuid(); const V = uuid(); const O = uuid(); const L = uuid(); const C = uuid(); const P = uuid();
  const doc = JSON.stringify({
    options: [{ id: O, name: "Only", recommended: true, lines: [{ id: L, group: "labor", name: "Nightly 5481 line", quantity: "1", unit: "ea", unitPriceCents: 20000 }] }],
    settings: { discount: null, tax: { enabled: false, rateBps: 0, groups: { service: true, labor: true, material: true } }, deposit: { kind: "none" }, caHic: true },
  });
  psql(`
    insert into public.customers (id, company_id, display_name) values ('${C}', '${A}', '${OLD[1]}');
    insert into public.properties (id, company_id, customer_id, address_line1, address_city) values ('${P}', '${A}', '${C}', '${OLD[0]}', 'Pasadena');
    insert into public.estimates (id, company_id, customer_id, property_id, title) values ('${E}', '${A}', '${C}', '${P}', 'Nightly 5481 ${run}');
    insert into public.estimate_versions (id, company_id, estimate_id, version_no, deposit_rule, calc_inputs) values ('${V}', '${A}', '${E}', 1, '{"kind":"none"}', '${doc}');
    update public.estimates set current_version_id = '${V}' where id = '${E}';
    insert into public.estimate_options (id, company_id, version_id, name) values ('${O}', '${A}', '${V}', 'Only');
    insert into public.estimate_line_items (id, company_id, option_id, line_group, name, quantity, unit_price_cents, taxable) values ('${L}', '${A}', '${O}', 'labor', 'Nightly 5481 line', 1, 20000, false);`);
  const auth = await fetch(`${seed.url}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: { apikey: seed.anonKey, "content-type": "application/json" }, body: JSON.stringify({ email: a1.email, password: a1.password }),
  }).then((r) => r.json());
  const owner = auth.access_token;
  const token = await rpc("send_estimate", { p_estimate_id: E, p_token: null }, owner);
  await rpc("portal_accept", { p_token: token, p_option_id: O, p_addon_ids: [], p_signer: OLD[1], p_svg: "M0 0 L10 10", p_consent: true, p_channel: "portal" }, seed.anonKey);
  await rpc("countersign_estimate", { p_estimate_id: E, p_svg: "M0 0 L9 9", p_member_signature_id: null, p_job_id: null, p_invoice_id: null }, owner);
  const [job] = await waitRows(admin, `jobs?estimate_id=eq.${E}&select=id`, (r) => r.length === 1, "the job of the signed estimate");
  const CO = uuid();
  await rpc("change_order_save", { p_id: CO, p_job_id: job.id, p_doc: { lines: [{ id: uuid(), name: "Nightly 5481 extra", quantity: "1", unitPriceCents: 5000 }] }, p_reason: null, p_expected_cents: 5000 }, owner);
  await rpc("change_order_approve", { p_id: CO, p_method: "on_site", p_signature_svg: "M0 0 L10 10", p_consent: true, p_expected_cents: 5000 }, owner);
  // the cards change after both signatures
  psql(`update public.customers set display_name = '${NEW[1]}' where id = '${C}'; update public.properties set address_line1 = '${NEW[0]}' where id = '${P}';`);

  const prints = async (press, what) => {
    await watchPrint(p);
    await press();
    const html = await openedDoc(p);
    await closeDoc(p);
    h.expect(OLD.every((x) => html.includes(x)) && !NEW.some((x) => html.includes(x)), `${what}: the address and the name of the day it was signed`);
  };
  await signIn(h, a1);
  await h.go(`/estimate/${E}`);
  await tid("est-act-pdf").waitFor({ timeout: 30000 });
  await prints(() => tid("est-act-pdf").click(), "С1 the office, the estimate");
  await h.go(`/change-order/${CO}`);
  await tid("co-main").waitFor({ timeout: 30000 });
  h.expect(/PDF/.test(await tid("co-main").innerText()), "the signed change order: its main step is the PDF");
  await prints(() => tid("co-main").click(), "С2 the office, the change order");
  await h.go(`/p/${token}`);
  await tid("portal-pdf").waitFor({ timeout: 30000 });
  h.expect((await h.text()).includes(NEW[1]), "the client's page itself: today's name");
  await prints(() => tid("portal-pdf").getByRole("button").click(), "С1 the client's page");
  await h.shot("page");
};
