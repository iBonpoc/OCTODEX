/**
 * e2e 5510 — #5461 (founder 26.12: «чтобы все поменялось на всех… чтоб я ничего не переделывал»): a draft counted by an older parts rule is counted
 * again by itself when the app is opened — no button. Every view, by testID:
 * - «Сегодня»: a toast with the sums, no «Вернуть»; what was typed by hand stays; the list, the card and the store say one sum;
 * - opened again: nothing is written, nothing is said; a changed hanger's step in the settings — counted again;
 * - opened to be sent (`?send=1`) or a line of it open — not under the person's hands: after he left; a price list changed on another phone while the editor
 *   is open gives no «Кто-то изменил…» at «Готово», the cost typed there stays, the other lines take the new prices (#5571: a draft's screen
 *   is its editor — «Готово» is leaving it);
 * - the old gutter off, by the foot and with a price: not replaced by the one service while that has none; priced — one line of it;
 * - with edits of the estimate waiting on this phone, for a technician and when it was sent — nothing changes.
 */
const line = require("../estimateLine.cjs");
const KEY = "octo.db.v5", DRAFTS = "octo.drafts.v1.demo";
exports.moduleDemo = "on"; // the demo's measurement and its price list: the draft has a sum

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const state = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const est = async (id) => (await state()).db.estimates.find((e) => e.id === id);
  const whole = (cents) => `$${Math.round(cents / 100).toLocaleString("en-US")}`;
  const ours = (e) => e.doc.options.flatMap((o) => o.lines).filter((l) => l.source && l.source.module === "gutters");

  await h.go("/today");
  await p.waitForFunction((k) => (JSON.parse(localStorage.getItem(k) || "null")?.db?.moduleData?.gutters?.measurements || []).length > 0, KEY, { timeout: 8000 });
  const mid = (await state()).db.moduleData.gutters.measurements[0].id;
  await h.go(`/module/gutters/view?m=${encodeURIComponent(mid)}`);
  await tid("view-action-make").click();
  await p.waitForURL(/\/estimate\/(new\?id=|(?!new)[^/?]+)/, { timeout: 8000 });
  const at = new URL(p.url());
  const eid = at.searchParams.get("id") ?? at.pathname.split("/").pop();
  await p.waitForFunction(([k, i]) => JSON.parse(localStorage.getItem(k)).db.estimates.some((e) => e.id === i), [KEY, eid], { timeout: 8000 });
  const made = await est(eid);
  h.expect(made.totalCents > 0 && ours(made).length > 3, `the demo's draft has a sum (${made.totalCents})`);

  /** the draft as version 16 of the rule wrote it: ten less of its dearest line; `f` — what else is there */
  const age = async (f) => {
    const st = await state();
    const e = st.db.estimates.find((x) => x.id === eid);
    const big = ours(e).filter((l) => Number(l.source.qty) > 10).sort((a, b) => b.unitPriceCents * b.quantity - a.unitPriceCents * a.quantity)[0];
    const less = String(Number(big.source.qty) - 10);
    e.totalCents -= big.unitPriceCents * 10;
    big.quantity = less;
    big.source.qty = less;
    for (const l of ours(e)) l.source.engineVersion = "16";
    for (const o of e.doc.options) o.sections = (o.sections || []).map((s) => ({ ...s, rules: undefined }));
    if (f) f(e);
    await h.seed(KEY, st);
    return e.totalCents;
  };
  /** the screen is up and what it writes is written: the document is the same, nothing is said */
  const still = async (what, ref, at = "/today") => {
    await h.go(at);
    await p.waitForFunction((k) => {
      const w = window, s = localStorage.getItem(k);
      if (w.__s5510 !== s) { w.__s5510 = s; w.__n5510 = 0; }
      w.__n5510 += 1;
      return w.__n5510 > 8;
    }, KEY, { timeout: 8000, polling: 100 });
    h.expect(JSON.stringify((await est(eid)).doc) === ref, `${what}: the document is as it was`);
    // another toast may be up (the technician's «Нет доступа к этому экрану») — not this one
    h.expect(!(await p.getByTestId("toast-text").allInnerTexts()).some((x) => /ересчитан/.test(x)), `${what}: nothing is said`);
  };

  // opened: counted again by itself, said once with the sums, no «Вернуть»; a hand price stays
  let hand;
  const was = await age((e) => {
    const l = ours(e).filter((x) => x.unitPriceCents > 0).sort((a, b) => a.unitPriceCents * a.quantity - b.unitPriceCents * b.quantity)[0];
    hand = l.id;
    e.totalCents += Math.round(200 * Number(l.quantity));
    l.unitPriceCents += 200;
  });
  await h.go("/today");
  await tid("toast-text").waitFor({ timeout: 8000 });
  const said = await tid("toast-text").innerText();
  await h.shot("toast");
  h.expect((await p.getByTestId("toast-undo").count()) === 0, "no «Вернуть»");
  await p.waitForFunction(([k, i]) => JSON.parse(localStorage.getItem(k)).db.estimates.find((e) => e.id === i).doc.options[0].lines.every((l) => !l.source || l.source.engineVersion !== "16"), [KEY, eid], { timeout: 8000 });
  const now = await est(eid);
  h.expect(now.totalCents > was, `the total grew (${was} → ${now.totalCents})`);
  h.expect(said.includes("Смета пересчитана") && said.includes(whole(was)) && said.includes(whole(now.totalCents)), `the toast says both sums: «${said}» (${was} → ${now.totalCents})`);
  h.expect(ours(now).find((l) => l.id === hand).unitPriceCents === ours(made).find((l) => l.id === hand).unitPriceCents + 200, "the hand price stays");

  // one sum everywhere, no «Расчёт изменился» on the card
  await h.go("/estimates");
  await tid(`est-row-${eid}`).waitFor({ timeout: 8000 });
  h.expect((await tid(`est-row-${eid}`).innerText()).includes(whole(now.totalCents)), "the list says the new sum");
  await h.go(`/estimate/${eid}`);
  await line.ready(h);
  h.expect((await p.getByTestId("module-gutters-engine").count()) === 0, "no «Расчёт изменился»");
  await line.signNow(h); // the client's document of the draft
  await tid("sign-client-doc").waitFor({ timeout: 8000 });
  h.expect((await tid("sign-client-doc").innerText()).includes((now.totalCents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })), "the document says the new sum");

  // opened again: nothing is written
  await still("opened again", JSON.stringify(now.doc));

  // opened to be sent: the sum stays as it was seen; left — counted again
  let old;
  await age((e) => (old = JSON.stringify(e.doc)));
  await still("opened to be sent", old, `/estimate/${eid}?send=1`);
  await still("a line of it is open", old, `/estimate/${eid}?line=${encodeURIComponent(hand)}`);
  // its own screen with nothing typed and no line open reads as the card did (#5571): counted, and the screen shows the sum of now
  await h.go(`/estimate/${eid}`);
  await p.waitForFunction(([k, i, c]) => JSON.parse(localStorage.getItem(k)).db.estimates.find((e) => e.id === i).totalCents === c, [KEY, eid, now.totalCents], { timeout: 8000 });

  // the editor is open, the price list changes on another phone: nothing under his hands, «Готово» meets no other version
  const priced = ours(await est(eid)).filter((l) => l.group === "material" && l.catalogItemId && l.id !== hand && l.unitCostCents);
  const [mine, other] = priced;
  await line.open(h, eid);
  await tid(`est-line-${mine.id}`).waitFor({ timeout: 8000 });
  const far = await state();
  for (const it of far.db.catalog) if (priced.some((l) => l.catalogItemId === it.id)) { it.costCents = (it.costCents || 0) + 500; it.priceCents = (it.priceCents || 0) + 500; }
  await h.seedFromOtherWindow(KEY, far);
  await tid(`est-line-${mine.id}`).click();
  const cost = p.locator(`[data-testid="est-cost-${mine.id}"] input`).locator("visible=true").first();
  await cost.waitFor({ timeout: 5000 });
  h.expect(ours(await est(eid)).find((l) => l.id === other.id).unitPriceCents === other.unitPriceCents, "the editor is open: the saved estimate is as it was");
  await cost.fill("0.05");
  await line.leave(h); // (a draft has no «Готово»: it is saved on the way out, and counted once its editor is gone)
  h.expect((await p.locator('[aria-modal="true"]').locator("visible=true").count()) === 0, "leaving: no question about another version");
  await p.waitForFunction(([k, i, l, c]) => JSON.parse(localStorage.getItem(k)).db.estimates.find((e) => e.id === i).doc.options[0].lines.find((x) => x.id === l).unitPriceCents > c, [KEY, eid, other.id, other.unitPriceCents], { timeout: 8000 });
  const typed = ours(await est(eid)).find((l) => l.id === mine.id);
  h.expect(typed.unitCostCents === 5 && typed.unitPriceCents > mine.unitPriceCents, `the cost typed by hand stays, the price is the list's (${typed.unitCostCents}, ${mine.unitPriceCents} → ${typed.unitPriceCents})`);
  const kept = await est(eid);
  await h.go(`/estimate/${eid}`);
  await line.ready(h);
  h.expect((await p.locator('[aria-modal="true"]').locator("visible=true").count()) === 0, "opened again: no question about another version");

  // the owner changes the hangers' step: counted again
  const st = await state();
  const set = st.db.company.modules.gutters.settings || {};
  st.db.company.modules.gutters.settings = { ...set, rules: { ...(set.rules || {}), hangerSpacingIn: 12, hangerStepIn: {} } };
  await h.seed(KEY, st);
  await h.go("/today");
  await p.waitForFunction(([k, i, c]) => JSON.parse(localStorage.getItem(k)).db.estimates.find((e) => e.id === i).totalCents > c, [KEY, eid, kept.totalCents], { timeout: 8000 });
  const stepped = (await est(eid)).doc;
  h.expect(stepped.options[0].lines.find((l) => l.id === mine.id).unitCostCents === 5, "and the typed cost stays then too");

  // edits of it wait on this phone: not under the person's hands
  let ref;
  await h.seed(DRAFTS, [{ ctx: `edit|${eid}`, at: new Date().toISOString(), estimateId: eid, title: "Edited", doc: stepped, checkPrice: [] }]);
  await age((e) => (ref = JSON.stringify(e.doc)));
  await still("edits wait on this phone", ref);
  await h.seed(DRAFTS, []);

  // a technician: nothing by itself
  await h.seed("octo.role.v1", "tech");
  await still("a technician", ref);
  await h.seed("octo.role.v1", "director");

  // sent: what the client holds in his hands never changes
  const s2 = await state();
  s2.db.estimates.find((e) => e.id === eid).status = "sent";
  await h.seed(KEY, s2);
  await still("sent", ref);

  // the old gutter off by the foot, with a price; the one service that came instead of it has none yet: the line stays, its sum too; priced — one service
  const work = (l, w) => new RegExp(`work=${w}(\\||$)`).test(l.source.key);
  await age((e) => {
    e.status = "draft";
    const o = e.doc.options.find((x) => x.lines.some((l) => l.source && l.source.measurementId === mid)), like = o.lines.find((l) => l.source && l.source.measurementId === mid);
    o.lines.push({ id: "e2e-tear", name: "Old gutter off", group: "labor", quantity: "40", unit: "ft", unitPriceCents: 200, ...(like.sectionId ? { sectionId: like.sectionId } : {}), source: { module: "gutters", key: "ft|story=1|work=tearoff", section: "labor", qty: "40", priceCents: 200, name: "Old gutter off", engineVersion: "17", measurementId: mid } });
    e.totalCents += 8000;
  });
  const s3 = await state();
  for (const x of s3.db.moduleData.gutters.elements) if (x.measurementId === mid && x.kind === "run") x.attrs = { ...x.attrs, tearOff: true };
  const less = ours(s3.db.estimates.find((e) => e.id === eid)).filter((l) => l.source.engineVersion === "16").length;
  await h.seed(KEY, s3);
  h.expect(less > 0, "the draft is of an older version");
  await h.go("/today");
  await p.waitForFunction(([k, i]) => !JSON.parse(localStorage.getItem(k)).db.estimates.find((e) => e.id === i).doc.options[0].lines.some((l) => l.source && l.source.engineVersion === "16"), [KEY, eid], { timeout: 8000 });
  const waits = ours(await est(eid));
  h.expect(waits.filter((l) => work(l, "tearoff")).map((l) => `${l.id} ${l.quantity} ${l.unitPriceCents}`).join() === "e2e-tear 40 200", "the priced line by the foot stays as it was");
  h.expect(!waits.some((l) => work(l, "system_removal")), "no service without a price instead of it");
  await still("the service has no price", JSON.stringify((await est(eid)).doc));
  const s4 = await state();
  for (const it of s4.db.catalog) if (it.attributes && it.attributes.work === "system_removal") Object.assign(it, { priceCents: 45000, placeholder: false });
  await h.seed(KEY, s4);
  await h.go("/today");
  await p.waitForFunction(([k, i]) => !JSON.parse(localStorage.getItem(k)).db.estimates.find((e) => e.id === i).doc.options[0].lines.some((l) => l.id === "e2e-tear"), [KEY, eid], { timeout: 8000 });
  h.expect(ours(await est(eid)).filter((l) => work(l, "system_removal")).map((l) => `${l.quantity} ${l.unitPriceCents}`).join() === "1 45000", "priced: one line of the service");
};
