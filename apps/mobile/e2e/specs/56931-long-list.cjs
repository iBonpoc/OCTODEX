/**
 * #5693 ч.2: a long list is drawn in portions on the web — 300 leads were 9300 nodes and a second of a dead phone on every step.
 * - 180 open leads: at first only the first portion is drawn; the group says the whole number;
 * - scrolled to the end, again and again: the last lead is there — nothing is lost;
 * - a search under the list finds a lead that was not drawn yet.
 */
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  await h.go("/today");
  const state = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  const base = state.db.leads.find((l) => l.status === "new");
  const N = 180;
  // received an hour apart, «Portion 001» the newest: the list's order is their number's
  state.db.leads = Array.from({ length: N }, (_, i) => ({ ...base, id: `portion-${i}`, number: `LEA-${5000 + i}`, name: `Portion ${String(i + 1).padStart(3, "0")}`, receivedAt: new Date(Date.now() - (i + 1) * 36e5).toISOString() }));
  state.db.leads[N - 11].name = "Zebra Quill";
  await h.seed(DB_KEY, state);
  await h.go("/leads");
  const drawn = () => p.evaluate(() => new Set([...document.querySelectorAll("div, span")].filter((e) => e.children.length === 0 && /^Portion \d{3}$/.test(e.textContent)).map((e) => e.textContent)).size);
  const name = (t) => p.getByText(t, { exact: true }).locator("visible=true").first();
  await name("Portion 001").waitFor({ timeout: 8000 });
  const first = await drawn();
  h.expect(first > 10 && first <= 60, `only the first portion is drawn: ${first} of ${N}`);
  for (let i = 0; i < 12 && (await drawn()) < N - 1; i++) {
    const before = await drawn();
    await p.getByText(/^Portion \d{3}$/).locator("visible=true").last().scrollIntoViewIfNeeded();
    await p.mouse.move(200, 500);
    await p.mouse.wheel(0, 20000);
    await p.waitForFunction((n) => new Set([...document.querySelectorAll("div, span")].filter((e) => e.children.length === 0 && /^Portion \d{3}$/.test(e.textContent)).map((e) => e.textContent)).size > n, before, { timeout: 5000 });
  }
  h.expect((await drawn()) === N - 1, `scrolled to the end, all ${N} are drawn (one has its own name): ${await drawn()}`);
  await name(`Portion ${N}`).scrollIntoViewIfNeeded();
  await h.go("/leads");
  await name("Portion 001").waitFor({ timeout: 8000 });
  await require("../listSearch.cjs").listSearch(p, "Zebra Quill");
  await name("Zebra Quill").waitFor({ timeout: 8000 });

  // the place far down a list is come back to (#5172): the rows up to it are drawn again
  const wide = h.layout.width >= 820;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  const inv = state.db.invoices.find((i) => i.status !== "void" && i.paidCents < i.totalCents);
  state.db.invoices = Array.from({ length: N }, (_, i) => ({ ...inv, id: `portion-inv-${i}`, number: `INV-${5000 + i}`, dueDate: new Date(Date.now() + 864e5 * 30).toISOString() }));
  await h.seed(DB_KEY, state);
  await h.go("/clients");
  await vis(wide ? "side-invoices" : "tab-finance").click();
  await p.waitForURL((u) => u.pathname === "/invoice", { timeout: 5000 });
  const scroller = `[...document.querySelectorAll("div")].filter((e) => e.getClientRects().length && e.scrollHeight > e.clientHeight + 500 && /(auto|scroll)/.test(getComputedStyle(e).overflowY))`;
  const top = () => p.evaluate((q) => Math.round(Math.max(0, ...eval(q).map((e) => e.scrollTop))), scroller);
  const rows = () => p.getByTestId(/^invoice-row-portion-inv-\d+$/).count();
  await p.getByTestId("invoice-row-portion-inv-0").locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await rows()) <= 60, `the invoices too are drawn in portions: ${await rows()}`);
  for (let i = 0; i < 6 && (await rows()) < 150; i++) {
    const before = await rows();
    await p.evaluate((q) => eval(q).forEach((e) => (e.scrollTop = e.scrollHeight)), scroller);
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid^="invoice-row-portion-inv-"]').length > n, before, { timeout: 5000 });
  }
  await p.evaluate((q) => eval(q).forEach((e) => (e.scrollTop = 9000)), scroller);
  await p.waitForFunction((q) => eval(q).some((e) => e.scrollTop > 8000), scroller, { timeout: 5000 });
  const place = await top();
  h.expect(place > 6000, `the list is scrolled past the first portion (${place})`);
  await vis(wide ? "side-clients" : "tab-clients").click();
  await p.waitForURL((u) => u.pathname === "/clients", { timeout: 5000 });
  await vis(wide ? "side-invoices" : "tab-finance").click();
  await p.waitForURL((u) => u.pathname === "/invoice", { timeout: 5000 });
  let at = await top();
  await p.waitForFunction(([q, y]) => eval(q).some((e) => Math.abs(e.scrollTop - y) <= 40), [scroller, place], { timeout: 6000 }).catch(() => {});
  at = await top();
  h.expect(Math.abs(at - place) <= 40, `the place is kept past the first portion (${place} → ${at})`);

  // 1280: the record open beside the list is drawn and marked, however far down it is
  if (h.layout.width >= 1280) {
    await h.go("/leads?open=portion-150");
    await p.getByTestId("lead-row-portion-150").first().waitFor({ timeout: 8000 });
  }
};
