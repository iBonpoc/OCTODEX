/**
 * #4473 (#4461, founder 16.12 «после замера непонятно, как сделать смету»; DS §12.2а п.1): once the lead has its estimate, «Сейчас» says
 * the next step — «Отправить смету» (`lead-next-send`), not a second «Составить смету». A press opens that draft with its send sheet
 * (`/estimate/<id>?send=1`), as the client's card does. Both sides: the lead's step before and after, the estimate it opens.
 * #4493: the reason under the step names the draft's sum (whole dollars).
 * (The module's step «Сделать / Обновить смету» — `leadStepOf` unit tests; Gutters gives it in #4472.)
 */
const { objSection } = require("../objectScreen.cjs");

exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  // «＋ Позиция» settles in the builder's first frames (#4455, CHECKS §9 №11): press it once it stood still for 10 frames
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
  const lead = db0.leads.find((l) => l.status === "booked" && !db0.estimates.some((e) => e.leadId === l.id));
  h.expect(!!lead, "a booked lead without an estimate in the demo");

  // before: no estimate — «Составить смету»
  await h.go(`/lead/${lead.id}`);
  await tid("lead-next-estimate").waitFor({ timeout: 8000 });

  // a draft from the lead («Готово», not sent)
  await objSection(p, "lead-screen", "estimates");
  await tid("lead-new-estimate").click();
  await p.waitForURL(/\/estimate\/new/, { timeout: 8000 });
  await addStands();
  await line.addCustom(h, "Outlet repair", "180");
  await line.save(h);
  await p.waitForFunction((id) => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.estimates.some((e) => e.leadId === id && e.status === "draft"), lead.id, { timeout: 8000 });
  const est = (await h.db()).estimates.find((e) => e.leadId === lead.id && e.status === "draft");

  // after: the step is «Отправить», the old «Составить смету» is gone
  await h.go(`/lead/${lead.id}`);
  await tid("lead-next-send").waitFor({ timeout: 8000 });
  h.expect(/^Отправить/.test((await tid("lead-next-send").innerText()).trim()), "the step is «Отправить» — the template's word (card.main.send), its draft in the hint");
  h.expect((await p.getByTestId("lead-next-estimate").locator("visible=true").count()) === 0, "no second «Составить смету» over the draft");
  h.expect(/черновик/.test(await p.locator('[data-testid="lead-now"], [data-testid="lead-bar-hint"]').locator("visible=true").first().innerText()), `the reason says it is a draft: ${await p.locator('[data-testid="lead-now"], [data-testid="lead-bar-hint"]').locator("visible=true").first().innerText()}`);
  // #4493: the reason names the draft's sum in whole dollars (rule 31: an overview's step, not the document)
  const whole = `$${Math.floor((est.totalCents + 50) / 100).toLocaleString("en-US")}`;
  h.expect((await p.locator('[data-testid="lead-now"], [data-testid="lead-bar-hint"]').locator("visible=true").first().innerText()).includes(whole), `the reason says the draft's sum ${whole}: ${await p.locator('[data-testid="lead-now"], [data-testid="lead-bar-hint"]').locator("visible=true").first().innerText()}`);
  await h.shot("lead-step-send");

  // the press opens that draft with its send sheet
  await tid("lead-next-send").click();
  await p.waitForURL(new RegExp(`/estimate/${est.id}\\?send=1`), { timeout: 8000 });
  await tid("send-copy").waitFor({ timeout: 8000 });
};
