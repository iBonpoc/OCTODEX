/**
 * #1112 (В2-6б, П-22): an estimate from a lead without a client. Opening the builder makes nothing — opened and left, the
 * lead still has no client; «Готово» makes the prospect client + property (S3) with the estimate; one «Вернуть» on the
 * toast takes both back. Both sides of the handoff (the lead's card, the saved data) are checked.
 */
const { objSection } = require("../objectScreen.cjs");
const { sheetGone } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  // #4455 (CHECKS §9 №11): «＋ Позиция» stands 22 px lower in the builder's first frames (and once «Начать заново» took the draft's
  // line away); a press on a button that moves under the pointer is cancelled by RN — no row opened, `fill` waited 30 s. Press it
  // once it has stood in one place for 10 frames.
  const addStands = () => p.waitForFunction(() => new Promise((r) => {
    let prev = null;
    let still = 0;
    const f = () => {
      const b = [...document.querySelectorAll('[data-testid="est-add-new"]')].map((e) => e.getBoundingClientRect()).find((x) => x.height > 0);
      const k = b ? `${b.x},${b.y},${b.width},${b.height}` : null;
      still = k && k === prev ? still + 1 : 0;
      prev = k;
      still >= 10 ? r(true) : requestAnimationFrame(f);
    };
    f();
  }), null, { timeout: 8000 });
  await h.go("/today");
  const db0 = await h.db();
  const lead = db0.leads.find((l) => !l.customerId && !["won", "lost"].includes(l.status));
  h.expect(!!lead, "a lead without a client in the demo");
  const n = { customers: db0.customers.length, properties: db0.properties.length, estimates: db0.estimates.length };
  const state = async () => {
    const d = await h.db();
    return { customers: d.customers.length, properties: d.properties.length, estimates: d.estimates.length, client: d.leads.find((l) => l.id === lead.id)?.customerId };
  };

  // opened and left without a line: nothing made
  await h.go(`/lead/${lead.id}`);
  await objSection(p, "lead-screen", "estimates");
  await p.getByTestId("lead-new-estimate").locator("visible=true").first().click();
  await p.waitForURL(/\/estimate\/new/, { timeout: 8000 });
  await p.getByTestId("est-add-new").locator("visible=true").first().waitFor({ timeout: 8000 });
  await h.expectText(new RegExp(lead.name), "the builder shows the lead's name as the client");
  let s = await state();
  h.expect(!s.client && s.customers === n.customers && s.properties === n.properties, `opening the builder made no client (${JSON.stringify(s)})`);
  await h.go(`/lead/${lead.id}`);
  s = await state();
  h.expect(!s.client && s.customers === n.customers, "left: still no client");

  // a draft (a line, left): still no client; back — it goes on with the lead's client; «Начать заново» keeps that client
  await objSection(p, "lead-screen", "estimates");
  await p.getByTestId("lead-new-estimate").locator("visible=true").first().click();
  await p.waitForURL(/\/estimate\/new/, { timeout: 8000 });
  await addStands();
  await line.addCustom(h, "Gutter cleaning", "250");
  await h.go(`/lead/${lead.id}`);
  s = await state();
  h.expect(!s.client && s.customers === n.customers, "a draft left: still no client");
  await objSection(p, "lead-screen", "estimates");
  await p.getByTestId("lead-new-estimate").locator("visible=true").first().click();
  await p.waitForURL(/\/estimate\/new/, { timeout: 8000 });
  await p.getByTestId("est-draft-restart").locator("visible=true").first().getByRole("button").click();
  await p.getByTestId("est-draft-ask").waitFor({ timeout: 5000 });
  await p.getByTestId("est-draft-delete").getByRole("button").click();
  await p.waitForFunction(() => !document.querySelector('[data-testid="est-draft-restart"]'), null, { timeout: 5000 });
  await h.expectText(new RegExp(lead.name), "«Начать заново»: the lead's client stays in the builder");
  h.expect((await p.getByText("Выберите клиента", { exact: true }).locator("visible=true").count()) === 0, "«Начать заново»: no «Выберите клиента»");

  // «Готово»: the client and the estimate together
  // (the «Удалить черновик?» sheet is gone and the builder has stood after the draft's line went)
  await sheetGone(p);
  await addStands();
  await line.addCustom(h, "Gutter cleaning", "250");
  await p.getByTestId("ue-save").locator("visible=true").first().click();
  await p.waitForFunction((lid) => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.estimates.some((e) => e.leadId === lid && e.doc), lead.id, { timeout: 8000 });
  s = await state();
  h.expect(!!s.client && s.customers === n.customers + 1 && s.properties === n.properties + 1 && s.estimates === n.estimates + 1, `saved: one client, one property, one estimate (${JSON.stringify(s)})`);
  const d1 = await h.db();
  const est = d1.estimates.find((e) => e.leadId === lead.id && e.doc);
  h.expect(est.customerId === s.client, "the estimate is the new client's");
  h.expect(d1.customers.find((c) => c.id === s.client)?.name === lead.name, "the client has the lead's name");

  // one «Вернуть»: both back
  h.expect(await line.undo(h), "the toast's «Вернуть»");
  await p.waitForFunction((lid) => !JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.estimates.some((e) => e.leadId === lid), lead.id, { timeout: 8000 });
  s = await state();
  h.expect(!s.client && s.customers === n.customers && s.properties === n.properties && s.estimates === n.estimates, `«Вернуть» took the estimate and the client (${JSON.stringify(s)})`);
  await h.shot("lead-estimate-undone");
};
