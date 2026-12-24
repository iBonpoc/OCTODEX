/**
 * e2e 4639 — debts of statuses and the header (#4639), by testID.
 * С1 «Счета»: the overdue row carries ONE red mark — «⊗ Просрочен N дн» in line 3, no icon by the sum (was red twice).
 * С2 (DS §4.3) system text 1.35: the client's name in the contact row of the visit is whole (was «Lin…» beside three circles).
 * С3 (390) the estimate editor in the demo: the state line is inside the «Демо» button — its name (VoiceOver) says the state too.
 * С4 the client's «Выезды»: a scheduled visit is «Запланирован» with the `info` clock, not the grey «отменён» circle — checked by
 *    the unit test (visitMissed.test.ts); here the plain list «Выезды» still draws no pill for it.
 */
const { useFontScale } = require("../fontScale.cjs");

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();

  await h.go("/invoice?f=owed");
  const row = p.getByTestId("invoice-list-group-overdue").locator("visible=true").first().locator('[data-testid^="invoice-row-"]').first();
  await row.waitFor({ timeout: 5000 });
  h.expect(/Просрочен \d+ дн/.test(await row.innerText()), "the overdue row says it in words");
  h.expect((await row.locator('[data-testid="row-status-icon"]').count()) === 0, "no second mark by the sum");
  h.expect((await row.locator('[data-testid="row-extra-status"]').count()) === 1, "one mark, in line 3");
  await h.shot("invoices");

  // a name longer than the room beside three circles at big text
  const NAME = "Maria Del Carmen";
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const linda3 = raw.db.customers.find((c) => c.id === "c3");
  linda3.name = NAME;
  if (linda3.people?.length) linda3.people[0].name = NAME;
  await h.seed("octo.db.v5", raw);
  await useFontScale(p, 1.35);
  await h.go("/today");
  const db = await h.db();
  const linda = (j) => db.properties.find((x) => x.id === j?.propertyId)?.customerId === "c3";
  const visit = db.visits.find((v) => linda(db.jobs.find((j) => j.id === v.jobId)));
  h.expect(!!visit, "Linda has a visit in the demo");
  // #5105: on a phone the visit's person is in the lines under the name, on a wide screen — the contact row
  await h.go(`/visit/${visit.id}`);
  const phone = h.layout.width === 390;
  const contact = p.locator(`[data-testid="${phone ? "visit-screen-subtitle-text" : "visit-contact"}"]`).locator("visible=true").first();
  await contact.waitFor({ timeout: 5000 });
  const cut = await contact.getByText(NAME, { exact: !phone }).evaluate((e) => ({ cut: e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight + 1, w: e.clientWidth }));
  h.expect(!cut.cut, `the client's name is whole at big text (${JSON.stringify(cut)})`);
  await h.shot("contact-big-text");

  // the editor's one-row header with its state line is the phone's (from 820 — the path row)
  if (h.layout.width !== 390) return;
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  const badge = vis("demo-badge");
  await badge.waitFor({ timeout: 8000 });
  const said = await badge.getAttribute("aria-label");
  h.expect(/Черновик/.test(said) && /Демо · данные только на этом устройстве/.test(said), `VoiceOver hears the state line and what «Демо» is: ${said}`);
};
