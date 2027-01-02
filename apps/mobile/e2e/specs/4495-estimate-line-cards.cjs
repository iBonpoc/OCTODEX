/**
 * e2e 4495 — the estimate's lines as cards that open (#4495, founder 16.12: «каша, не читается… каждая позиция — отдельная карточка…
 * понятно, что на них можно нажимать и они раскрываются»; #4496 «А»: one list, no «Materials» in the estimate). Every view; by testID.
 * - the estimate screen, the client's consent ticked (#5381): each line stands alone at the block's edge, a hairline between (#5105; cards of their own — on `/p/`, 5357); shut — the title and «кол-во × цена», no details; a tap opens it
 *   in place (`aria-expanded`), the details in full; a second tap on another closes the first (one open);
 * - one section: its subtotal is not said (the total is), no «Сумма» without a discount or tax;
 * - «Подпись на месте»: the same cards in the CLIENT's language (es: «Detalles»);
 * - #5571: a draft is its editor — the screen with the document is looked at on a SENT estimate; a draft with the same lines shows
 *   the same cards in «⋯ → Подписать сейчас»;
 * - Gutters: a drawn run → the estimate made by itself: no «Materials» page, the end cap's line says «1 left + 1 right», the title is not
 *   its lines' names.
 */
const { autoEstimateOf, skipLength, openView, enableGutters, freeLead } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const EID = "e2e-4495-est";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const frame = () => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
  const waitFor = async (ok, what) => {
    let v = await ok();
    for (let i = 0; i < 300 && !v; i++) { await frame(); v = await ok(); }
    h.expect(!!v, what);
  };
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db || {}, KEY);
  const flat = (s) => s.replace(/\s+/g, " ").trim();
  const expanded = async (id) => (await tid(`est-client-line-${id}`).getByRole("button").first().getAttribute("aria-expanded")) === "true";

  // an estimate of one section: a module-like line «title · properties» with a description, and a line typed by hand
  await h.go("/today");
  const s = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  {
    const base = s.db.estimates.find((e) => e.doc && e.customerId);
    const doc = JSON.parse(JSON.stringify(base.doc));
    doc.settings = { ...doc.settings, discount: null, tax: { ...doc.settings.tax, rateBps: 0, ratePpm: 0 } };
    doc.options = [{ ...doc.options[0], sections: [{ id: "S", title: "Gutters · 12/16/2026" }], lines: [
      { id: "cap", group: "material", name: "5″ K-Style End Cap · Aluminum · 0.027″ · White", description: "1 left + 1 right", quantity: "2", unit: "ea", unitPriceCents: 900, sectionId: "S" },
      { id: "haul", group: "service", name: "Haul away", quantity: "1", unit: "ea", unitPriceCents: 5000, sectionId: "S" },
    ] }];
    delete doc.pages;
    const c = s.db.customers.find((x) => x.id === base.customerId);
    c.people = [{ id: `${c.id}-main`, name: c.name, role: "main", phones: [], emails: [], language: "es" }];
    s.db.estimates.push({ ...base, id: EID, title: "Gutters — 4495", totalCents: 6800, number: "EST-4495", status: "sent", token: undefined, sentAt: new Date().toISOString(), viewedAt: undefined, approval: undefined, countersign: undefined, linkRevokedAt: undefined, depositPaidAt: undefined, doc });
  }
  s.db.estimates.push({ ...s.db.estimates.find((e) => e.id === EID), id: `${EID}-draft`, number: "EST-4496", status: "draft", sentAt: undefined });
  await h.seed(KEY, s);
  await h.go(`/estimate/${EID}`);
  await tid("est-client-line-cap").waitFor({ timeout: 8000 });
  // #5381: the office's press on a line of an unsigned estimate opens the editor (e2e 5460); a line opens in place while the
  // client holds the phone — the consent ticked
  await p.getByRole("switch", { name: /E-SIGN/ }).last().click();

  // #5105 (est1): inside the block «Документ клиенту» the lines are not cards of their own — only the hairline between them
  // both boxes in one frame, the page still: the consent block above had just folded and moved the lines between two reads (−74 on 26.12)
  const [a, b] = await (await p.waitForFunction(() => {
    const of = (id) => [...document.querySelectorAll(`[data-testid="${id}"]`)].find((e) => e.offsetParent)?.getBoundingClientRect();
    const x = of("est-client-line-cap"), y = of("est-client-line-haul");
    if (!x || !y) return false;
    const now = `${x.y}|${x.height}|${y.y}`, was = window.__e4495;
    window.__e4495 = now;
    return now === was && [x, y].map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height }));
  }, null, { polling: 150, timeout: 8000 })).jsonValue();
  h.expect(b.y >= a.y + a.height && b.y - (a.y + a.height) <= 2, `two lines, a hairline between them (${Math.round(b.y - (a.y + a.height))})`);

  // shut: the title and «кол-во × цена», the sum; no details
  const shut = flat(await tid("est-client-line-cap").innerText());
  h.expect(/5″ K-Style End Cap/.test(shut) && /2 ea × \$9\.00/.test(shut) && /\$18\.00/.test(shut), `the shut card: title, quantity × price, sum (${shut})`);
  // a phone: the properties wait under «⌄»; from 820 they stand under the name in one line (DS §8.3а)
  const wide = h.layout.width >= 820;
  h.expect(wide ? /Aluminum · 0\.027″ · White/.test(shut) : !/Aluminum/.test(shut), `shut: the properties ${wide ? "under the name (820+)" : "wait under «⌄» (390)"}`);
  h.expect((await tid("est-client-line-cap-open").count()) === 0, "shut: nothing open");
  h.expect(!(await expanded("cap")), "shut: aria-expanded false");
  await h.shot("cards-shut");

  // a tap opens it in place: the details in full
  await tid("est-client-line-cap").getByRole("button").first().click();
  await tid("est-client-line-cap-open").waitFor({ timeout: 3000 });
  const det = flat(await tid("est-client-line-cap-details").innerText());
  h.expect(/Aluminum · 0\.027″ · White · 1 left \+ 1 right/.test(det), `open: the properties and the description (${det})`);
  h.expect(await expanded("cap"), "open: aria-expanded true");
  await h.shot("cards-open");

  // one open at a time
  await tid("est-client-line-haul").getByRole("button").first().click();
  await tid("est-client-line-haul-open").waitFor({ timeout: 3000 });
  await waitFor(async () => (await tid("est-client-line-cap-open").count()) === 0, "the first closes when the second opens");

  // the totals said once: one section — no subtotal; no discount or tax — no «Сумма» line, the total
  h.expect((await tid("est-client-subtotal-S").count()) === 0, "one section: its subtotal is the total — not said");
  h.expect(/\$68\.00/.test(flat(await tid("est-client-total").innerText())), "the total");

  // «Подпись на месте»: the same cards in the client's language (es)
  await tid("sign-client-doc").waitFor({ timeout: 8000 });
  const signCap = p.getByTestId("sign-client-doc").locator("visible=true").getByTestId("est-client-line-cap");
  await signCap.getByRole("button").first().click();
  await p.getByTestId("sign-client-doc").locator("visible=true").getByTestId("est-client-line-cap-open").waitFor({ timeout: 3000 });
  h.expect(/Detalles/.test(await p.getByTestId("sign-client-doc").locator("visible=true").getByTestId("est-client-line-cap-open").innerText()), "on site: in the client's language");
  await h.shot("cards-sign");

  // the draft: the client's document of «⋯ → Подписать сейчас» has the same cards
  const line5571 = require("../estimateLine.cjs");
  await h.go(`/estimate/${EID}-draft`);
  await line5571.ready(h);
  await line5571.signNow(h);
  const inWindow = p.getByTestId("est-sign-now").locator("visible=true");
  await inWindow.getByTestId("est-client-line-cap").getByRole("button").first().click();
  await inWindow.getByTestId("est-client-line-cap-open").waitFor({ timeout: 3000 });
  h.expect(/Detalles/.test(await inWindow.getByTestId("est-client-line-cap-open").innerText()), "the draft, on site: in the client's language");

  // Gutters: the estimate made by itself — no «Materials» page; the end cap says its sides; the title is not the lines' names
  await h.go("/today");
  const lead = freeLead(await db());
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitFor(async () => !!(await db())?.company?.modules?.gutters?.enabled, "the trial is on");
  await h.go(`/lead/${lead.id}`);
  await tid("module-gutters-measure").getByRole("button").click();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const box = await p.getByTestId("draw-surface").boundingBox();
  const y = box.y + box.height * 0.4;
  await p.mouse.move(box.x + box.width * 0.25, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(box.x + box.width * (0.25 + (0.45 * i) / 12), y);
  await p.mouse.up();
  await skipLength(p);
  await waitFor(() => !!new URL(p.url()).searchParams.get("m"), "saved: the address names the measurement");
  const mid = new URL(p.url()).searchParams.get("m");
  await openView(p);
  const eid = await autoEstimateOf(p, mid, false);
  const est = async () => ((await db()).estimates ?? []).find((e) => e.id === eid);
  await waitFor(async () => !!(await est())?.doc?.options?.[0]?.lines?.length, "the estimate has its lines");
  const e = await est();
  h.expect(!(e.doc.pages ?? []).some((pg) => String(pg.id).startsWith("gutters:materials:")), "no «Materials» page in the estimate by default (#4496)");
  const cap = e.doc.options[0].lines.find((l) => /End Cap/.test(l.name));
  h.expect(!!cap && cap.description === "1 left + 1 right", `the end cap's line says its sides (${cap && cap.description})`);
  h.expect(!/End Cap|K-Style Gutter ·/.test(e.title ?? ""), `the title is not its lines' names (${e.title})`);
};
