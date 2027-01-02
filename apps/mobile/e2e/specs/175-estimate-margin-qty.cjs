/**
 * e2e 175 — debts 1 and 5 of «Сметы» №1. Every view.
 * - debt 5: the server has no margin after a tech's change (spec 19 §9.1). The office sees the profit counted from its
 *   own document when every line has a cost, and «Себестоимость не вписана: N ›» when some have none —
 *   never an empty place. A tech, and sales without view_costs, see neither.
 *   #5571: a draft is its editor — there the count stands under the totals («Только для вас», `est-own-missing`) and the profit has
 *   no percent; the `est-margin-missing` row is checked on a sent estimate with the same lines (its view).
 * - debt 1: a quantity typed as 1.23455 is shown as 1.2346 — the number the sum counts — on the client page /p/.
 * Seeded estimates, no module. By testID; waits on what it checks.
 */
const { waited } = require("../sheet.cjs");
const DB_KEY = "octo.db.v5";
const FULL = "e-e2e-175a";
const PART = "e-e2e-175b";
const SENT = "e-e2e-175c";
const TOKEN = "tok_e2e_175_0123456789abcdef";
const setRole = (h, r) => h.page.evaluate((x) => localStorage.setItem("octo.role.v1", JSON.stringify(x)), r);

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const facts = async () => ((await p.getByTestId("estimate-screen-subtitle").locator("visible=true").count()) ? await p.getByTestId("estimate-screen-subtitle").locator("visible=true").first().innerText() : "");
  const seen = async (id, what) => {
    h.expect(await waited(tid(id).first().waitFor({ timeout: 8000 })), what);
  };

  await h.go("/today");
  await p.evaluate(({ k, full, part, sent, token }) => {
    const s = JSON.parse(localStorage.getItem(k));
    const base = s.db.estimates.find((e) => e.doc && e.customerId);
    const line = (id, x) => ({ id, group: "labor", name: id, quantity: "1", unit: "ea", unitPriceCents: 10000, ...x });
    const docOf = (lines) => { const d = JSON.parse(JSON.stringify(base.doc)); d.options = [{ ...d.options[0], lines }]; d.settings = { ...d.settings, discount: null }; return d; };
    const clean = { token: undefined, sentAt: undefined, viewedAt: undefined, approval: undefined, countersign: undefined, linkRevokedAt: undefined, depositPaidAt: undefined, marginPct: null }; // i18n-old: ok — a testID or a note, not the label
    s.db.estimates.push(
      // every line has a cost: 1.23455 → 1.2346 × $100.00 = $123.46, cost $61.73 → profit $61.73, 50%
      { ...base, ...clean, id: full, number: "EST-0175A", status: "sent", token, sentAt: new Date().toISOString(), totalCents: 12346,
        doc: docOf([line("Install", { quantity: "1.23455", unitCostCents: 5000 })]) },
      // a tech added two lines: they have no cost
      { ...base, ...clean, id: part, number: "EST-0175B", status: "draft", totalCents: 30000,
        doc: docOf([line("Install", { unitCostCents: 5000 }), line("Extra A"), line("Extra B")]) },
      // the same lines, already with the client: read, not edited
      { ...base, ...clean, id: sent, number: "EST-0175C", status: "sent", token: "tok_e2e_175c_0123456789abcdef", sentAt: new Date().toISOString(), totalCents: 30000,
        doc: docOf([line("Install", { unitCostCents: 5000 }), line("Extra A"), line("Extra B")]) },
    );
    localStorage.setItem(k, JSON.stringify(s));
  }, { k: DB_KEY, full: FULL, part: PART, sent: SENT, token: TOKEN });

  // the office: the profit from the document
  await h.go(`/estimate/${FULL}`);
  // #5105: the profit is a line under the name, under the address («Прибыль $62 (50%)», #5516)
  await seen("estimate-screen-subtitle", "the facts line under the name");
  h.expect(/Прибыль \$62 \(50%\)/.test(await facts()), `the profit is shown although the server has none, counted from the costs: 50% (${await facts()})`);
  h.expect((await tid("est-margin-missing").count()) === 0, "no «not counted» when every line has a cost"); // i18n-old: ok — a testID or a note, not the label
  await h.shot("margin"); // i18n-old: ok — a testID or a note, not the label

  // the office: why it is not counted — the draft's editor
  await h.go(`/estimate/${PART}`);
  await seen("est-own-missing", "the draft says «Себестоимость не вписана» under its totals"); // i18n-old: ok — a testID or a note, not the label
  h.expect(/:\s*2\b/.test(await tid("est-own-missing").first().innerText()), "the draft: 2 lines have no cost"); // i18n-old: ok — a testID or a note, not the label
  h.expect(!/%/.test(await tid("est-tot-profit").first().innerText()), "the draft: no profit percent when a line has no cost");
  // what the client has — its view
  await h.go(`/estimate/${SENT}`);
  await seen("est-margin-missing", "«Себестоимость не вписана» instead of an empty place"); // i18n-old: ok — a testID or a note, not the label
  h.expect(/:\s*2\b/.test(await tid("est-margin-missing").first().innerText()), "how many lines have no cost: 2"); // i18n-old: ok — a testID or a note, not the label
  h.expect(!/прибыль|маржа/i.test(await facts()), "no profit figure when a line has no cost"); // i18n-old: ok — these words must be gone
  await h.shot("missing");

  // a tech: neither
  const none = async () => (await tid("est-margin-missing").count()) === 0 && (await tid("est-own-missing").count()) === 0 && (await tid("est-tot-own").count()) === 0 && !/прибыль|маржа/i.test(await facts()); // i18n-old: ok — these words must be gone
  await setRole(h, "tech");
  for (const [id, number] of [[PART, /EST-0175B/], [SENT, /EST-0175C/]]) {
    await h.go(`/estimate/${id}`);
    await h.expectText(number, "the tech opens the estimate");
    h.expect(await none(), `a tech sees no profit at all (${id})`);
  }
  await setRole(h, "director");

  // who may not see costs (sales without view_costs: db.costsVisible false) — no margin, no «not counted» (review PR-A №1)
  await setRole(h, "sales");
  await p.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); s.db.costsVisible = false; localStorage.setItem(k, JSON.stringify(s)); }, DB_KEY);
  for (const [id, number] of [[PART, /EST-0175B/], [SENT, /EST-0175C/]]) {
    await h.go(`/estimate/${id}`);
    await h.expectText(number, "sales opens the estimate");
    h.expect(await none(), `no profit without the right to see costs (${id})`);
  }
  await p.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); delete s.db.costsVisible; localStorage.setItem(k, JSON.stringify(s)); }, DB_KEY);
  await setRole(h, "director");

  // the client page: the quantity the sum counts
  await h.go(`/p/${TOKEN}`);
  await h.expectText(/1\.2346/, "the client page shows 1.2346");
  const body = await h.text();
  h.expect(!/1\.23455/.test(body), "never the raw 1.23455");
  h.expect(/\$123\.46/.test(body), "the sum of 1.2346 × $100.00");
  await h.shot("client-qty");
};
