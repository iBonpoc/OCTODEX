/**
 * e2e 3985-tab-reselect — DS §7.3 (З35): the lit bottom tab pressed again. Every view; the bar is the phone's only (820/1280 have
 * the side menu — nothing to press there).
 * 1. «Клиенты» scrolled down → the tab «Клиенты» again → the page is at its top.
 * 2. A client opened from «Клиенты» → the tab «Клиенты» → back on the list (the root), not a scroll of the card.
 */
exports.run = async (h) => {
  const p = h.page;
  if (h.layout.width >= 820) return;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  // the screen's scroll container (RN-web ScrollView) or the window — the biggest offset
  const scrollTop = () =>
    p.evaluate(() => {
      const els = [...document.querySelectorAll("div")].filter((e) => e.getClientRects().length && e.scrollHeight > e.clientHeight + 2 && /(auto|scroll)/.test(getComputedStyle(e).overflowY));
      return Math.round(Math.max(window.scrollY, ...els.map((e) => e.scrollTop)));
    });

  // 1. on the root: to the top — the demo's list is about one screen: 30 more clients make it long
  await h.go("/clients");
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  for (let i = 0; i < 30; i++) raw.db.customers.push({ id: `c-e2e-z35-${i}`, number: `CLT-Z35-${i}`, name: `Reselect Client ${i}`, sourceId: "src-yelp", balanceCents: 0 });
  await h.seed("octo.db.v5", raw);
  await h.go("/clients");
  await vis("tab-clients").waitFor({ timeout: 8000 });
  await p.evaluate(() => {
    for (const e of document.querySelectorAll("div")) {
      if (e.getClientRects().length && e.scrollHeight > e.clientHeight + 200 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)) e.scrollTop = 400;
    }
  });
  await p.waitForFunction(() => [...document.querySelectorAll("div")].some((e) => e.scrollTop > 100), null, { timeout: 3000 });
  const down = await scrollTop();
  h.expect(down > 100, `1 the list is scrolled down (${down})`);
  await vis("tab-clients").click();
  await p.waitForFunction(() => ![...document.querySelectorAll("div")].some((e) => e.getClientRects().length && e.scrollTop > 1) && window.scrollY <= 1, null, { timeout: 3000 });
  const up = await scrollTop();
  h.expect(up <= 1, `1 the lit tab again — the page is at its top (${down} → ${up})`);
  h.expect(new URL(p.url()).pathname === "/clients", `1 still on «Клиенты» (${p.url()})`);

  // 2. from a card: back to the root
  await h.go("/clients");
  await vis("client-row-c1").click();
  await p.waitForURL(/\/client\/c1/, { timeout: 5000 });
  // #4692: the client's card has its own bottom bar and no tab bar — the way back to the list is the card's «←»
  h.expect((await vis("tab-clients").count()) === 0, "2 the client's card has no tab bar");
  await vis("hdr-back").click();
  await vis("client-row-c1").waitFor({ timeout: 5000 });
  h.expect(new URL(p.url()).pathname === "/clients", `2 from a client «←» goes back to the list (${p.url()})`);
};
