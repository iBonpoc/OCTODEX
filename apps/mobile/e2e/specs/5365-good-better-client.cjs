/**
 * e2e 5365 — Good / Better on the client's page /p/ (#5146 Б1), every view, by testID. The owner builds two variants in the demo —
 * «Better» is a copy of «Good» with a line added, a line removed and a quantity changed, both with the add-on «Leaf guards» — and
 * sends the estimate; on /p/ (English):
 * - «Good» lists what it has; «Better» says «… more than Good» and Added / Not included / Changed;
 * - the add-on chosen in «Good» stays chosen after «Choose Better» and is in the total (the sums before and after are checked);
 * - the line by the signature names the variant, its total and the deposit — and says the same after signing;
 * - what is signed is «Better» with ITS add-on only.
 */
const GOOD = "$250.00";
const GOOD_ADDON = "$550.00";
const BETTER_ADDON = "$820.00";
const MORE = "$270.00";
const DEPOSIT = "$82.00";

exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const vis = (sel) => p.locator(sel).locator("visible=true");
  const text = async (id) => (await tid(id).innerText()).replace(/\s+/g, " ").trim();
  const says = (id, want) =>
    p
      .waitForFunction(([i, w]) => (document.querySelector(`[data-testid="${i}"]`)?.textContent || "").replace(/\s+/g, " ").includes(w), [id, want], { timeout: 4000 })
      .catch(async () => {
        throw new Error(`expect failed: ${id} says «${want}» (${await text(id).catch(() => "not there")})`);
      });
  /** the folded line of the editor by its name */
  const openLine = async (name) => {
    const title = vis('[data-testid^="est-title-"]').filter({ hasText: name }).first();
    const id = (await title.getAttribute("data-testid")).replace("est-title-", "");
    await title.click();
    await tid(`est-collapse-${id}`).waitFor({ timeout: 3000 });
    return id;
  };
  const addOn = async (name, price) => {
    await require("../estimateLine.cjs").press(h, "new");
    const id = (await vis('[data-testid^="est-collapse-"]').first().getAttribute("data-testid")).replace("est-collapse-", "");
    await tid(`est-name-${id}`).locator("textarea").fill(name);
    await tid(`est-price-${id}`).locator("input").fill(String(price));
    await tid(`est-optional-toggle-${id}`).getByRole("switch").click();
    await line.fold(h);
  };

  await h.go("/today");
  const before = ((await h.db())?.estimates ?? []).map((e) => e.id);

  // the owner: «Good»
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await require("../estimateLine.cjs").ready(h);
  await line.addCustom(h, "Gutter run", 20, 10);
  await line.addCustom(h, "Haul away", 50);
  await addOn("Leaf guards", 300);
  // «Better» — a copy: a line added, a line removed, a quantity changed
  await line.addOption(h);
  await tid("est-var-copy").waitFor({ timeout: 3000 });
  await p.waitForFunction(() => /Better/.test(document.querySelector('[data-testid="est-items-head"]')?.textContent || ""), null, { timeout: 3000 });
  await openLine("Gutter run");
  await vis('[data-testid^="est-qty-"]').first().locator("input").fill("20");
  await line.fold(h);
  const haul = await openLine("Haul away");
  await line.menu(h, haul);
  await tid(`est-act-delete-${haul}`).click();
  await p.waitForFunction((id) => !document.querySelector(`[data-testid="est-title-${id}"], [data-testid="est-collapse-${id}"]`), haul, { timeout: 4000 });
  await line.addCustom(h, "Downspout", 120);

  // saved and sent
  await line.save(h);
  await p.waitForURL((u) => /^\/estimate\/(?!new)/.test(u.pathname), { timeout: 8000 });
  const made = async () => ((await h.db())?.estimates ?? []).find((e) => !before.includes(e.id));
  await p.getByTestId(require("../estimateLine.cjs").SEND).locator("visible=true").first().click();
  await tid("send-copy").click();
  await p.waitForFunction((ids) => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.estimates ?? []).some((e) => !ids.includes(e.id) && e.status === "sent" && e.token), before, { timeout: 8000 });
  const est = await made();
  const [good, better] = est.doc.options;
  h.expect(est.doc.options.length === 2 && good.name === "Good" && better.name === "Better", "two variants");

  // the client
  await h.go(`/p/${est.token}`);
  const card = (o) => `est-client-option-${o.id}`;
  await tid(card(better)).waitFor({ timeout: 8000 });
  const total = () => text("est-client-total");

  const goodCard = await text(card(good));
  h.expect(/• Gutter run/.test(goodCard) && /• Haul away/.test(goodCard) && !/Leaf guards/.test(goodCard), `«Good» lists what it includes, the add-on is not in it (${goodCard})`);
  const betterCard = await text(card(better));
  h.expect(/more than Good/.test(betterCard) && !/Compared to/.test(betterCard), `«Better» says how much more (${betterCard})`);
  h.expect(/Added • Downspout/.test(betterCard), `Added (${betterCard})`);
  h.expect(/Only in Good • Haul away/.test(betterCard), `Only in Good (${betterCard})`);
  h.expect(/Changed • Gutter run: 20 instead of 10/.test(betterCard), `Changed (${betterCard})`);

  const sums = {};
  sums.good = await total();
  sums.better = await text(card(better));
  await h.shot("two");

  // the add-on is chosen in «Good» and counts
  const guards = (o) => o.lines.find((l) => l.name === "Leaf guards").id;
  const sw = (o) => tid(`est-client-line-${guards(o)}`).getByRole("switch");
  await sw(good).click();
  await p.waitForFunction((was) => (document.querySelector('[data-testid="est-client-total"]')?.textContent || "").trim() !== was, sums.good, { timeout: 4000 });
  sums.goodAddon = await total();
  await says("portal-chosen", `You're signing: Good`);
  await says("portal-chosen", sums.goodAddon);
  // the price of the card includes the add-on: the card names it, marked «optional»; off — the line and the price go together
  await says(card(good), "Optional, included• Leaf guards");
  await says(card(good), GOOD_ADDON);
  await sw(good).click();
  await says(card(good), GOOD);
  h.expect(!/Leaf guards/.test(await text(card(good))), "the add-on off — not in the card");
  await sw(good).click();
  await says(card(good), "Optional, included• Leaf guards");

  // «Choose Better»: the add-on stays chosen and is in the total
  await tid(`est-client-choose-${better.id}`).click();
  await tid(`est-client-line-${guards(better)}`).waitFor({ timeout: 4000 });
  h.expect(await sw(better).isChecked(), "the add-on stays chosen in «Better»");
  sums.betterAddon = await total();
  console.log(`  sums: Good ${sums.good} → with the add-on ${sums.goodAddon} → Better ${sums.betterAddon}`);
  h.expect(sums.good === GOOD && sums.goodAddon === GOOD_ADDON && sums.betterAddon === BETTER_ADDON, `the totals (${sums.good}, ${sums.goodAddon}, ${sums.betterAddon})`);
  await says(card(better), sums.betterAddon);
  // the chosen add-on stands under its own sub-title, never under «Changed»
  await says(card(better), "Optional, included• Leaf guards");
  h.expect(!/Changed[^]*Leaf guards[^]*Optional, included/.test(await text(card(better))), "not among the changed");
  await says(card(better), `${MORE} more than Good`);
  await says(`est-client-choose-${better.id}`, "Selected");
  await says("portal-chosen", "You're signing: Better");
  const chosen = await text("portal-chosen");
  h.expect(chosen === `You're signing: Better Total ${BETTER_ADDON} Deposit due ${DEPOSIT}`, `by the signature: the variant, its total and the deposit (${chosen})`);
  // the chosen card is framed all round — its top edge too, not the card's light line there
  const edges = await tid(card(better)).evaluate((el) => {
    const s = getComputedStyle(el.firstElementChild);
    return [s.borderTopColor, s.borderLeftColor, s.borderTopWidth, s.borderLeftWidth];
  });
  h.expect(edges[0] === edges[1] && edges[2] === edges[3], `the frame of the chosen variant is whole (${edges.join(" / ")})`);
  await h.shot("chosen");

  // there and back: the pick is still there
  await tid(`est-client-choose-${good.id}`).click();
  await says("portal-chosen", "You're signing: Good");
  await says("portal-chosen", GOOD_ADDON);
  await tid(`est-client-choose-${better.id}`).click();
  await p.waitForFunction((want) => (document.querySelector('[data-testid="portal-chosen"]')?.innerText || "").replace(/\s+/g, " ").trim() === want, chosen, { timeout: 4000 });

  // signed: the same words, «Better» with its own add-on
  await h.sign("Linda Alvarez");
  await tid("portal-chosen-signed").waitFor({ timeout: 8000 });
  h.expect((await text("portal-chosen-signed")) === chosen.replace("You're signing", "Signed"), `after signing the same rows (${await text("portal-chosen-signed")} / ${chosen})`);
  const signed = (await made()).approval;
  h.expect(signed.optionId === better.id && JSON.stringify(signed.addonIds) === JSON.stringify([guards(better)]), `signed: «Better» with its own add-on (${JSON.stringify(signed.addonIds)})`);
  await h.shot("signed");
};
