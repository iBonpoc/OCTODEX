/**
 * e2e 537 — #2406 (+#2383): the client of an estimate is changed only in a draft («Если не черновик — так не должно работать»);
 * #4499 (founder 16.12, #4414 «А»): the client row opens the client's card; «Сменить клиента» — «⋯» of a draft.
 * С1 ДАНО черновик с клиентом; КОГДА нажать строку клиента; ТОГДА открывается карточка этого клиента, выбора нет.
 * С1а ДАНО тот же черновик; КОГДА «⋯ → Сменить клиента»; ТОГДА открывается выбор клиента.
 * С2 ДАНО отправленная смета (e6); КОГДА нажать строку клиента; ТОГДА открывается карточка клиента; в «⋯» нет «Сменить клиента»,
 *    выбор не открывается, клиент прежний.
 * Every view; found by testID (rule 19); seeded from a page without the app (h.seed).
 */
const { settle } = require("../settle.cjs");
const KEY = "octo.db.v5";
exports.run = async (h) => {
  const p = h.page;
  await h.go("/today");
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.estimates?.length, KEY, { timeout: 8000 });
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const sent = raw.db.estimates.find((e) => e.id === "e6");
  raw.db.estimates = [...raw.db.estimates.filter((e) => e.id !== "e537"), { ...sent, id: "e537", number: "EST-0537", status: "draft", sentAt: undefined, leadId: undefined, title: "Draft 537" }];
  await h.seed(KEY, raw);
  const card = () => p.getByTestId("est-client-card").locator("visible=true").first();
  const picks = () => p.locator('[data-testid^="est-client-pick-"]').locator("visible=true").count();
  const waitFor = async (ok, what, tries = 40) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await settle(p, { quietMs: 100, maxMs: 1000 }); v = await ok(); }
    h.expect(!!v, what);
  };

  const line = require("../estimateLine.cjs");
  const onCard = async (cid, what) => {
    await p.waitForURL((u) => u.pathname === `/client/${cid}`, { timeout: 8000 });
    await p.getByTestId("client-screen").locator("visible=true").first().waitFor({ timeout: 8000 });
    h.expect((await picks()) === 0, `${what}: the client's card, no picker`);
  };

  // С1: a draft — the client row opens the client's card
  await h.go("/estimate/new?id=e537");
  await card().waitFor({ timeout: 8000 });
  await card().click();
  await onCard(sent.customerId, "С1 a draft");
  await h.shot("draft-card");

  // С1а: «⋯ → Сменить клиента» — the picker
  await h.go("/estimate/new?id=e537");
  await card().waitFor({ timeout: 8000 });
  await line.editorMenu(h, "est-change-client");
  await waitFor(async () => (await picks()) > 0, "С1а: «Сменить клиента» opens the client picker");
  await h.shot("draft-picker");

  // С2: a sent estimate — the card opens too; no «Сменить клиента», no picker
  await h.go("/estimate/new?id=e6");
  await card().waitFor({ timeout: 8000 });
  const name = await card().innerText();
  h.expect(!(await line.editorMenuHas(h, "est-change-client")), "С2: a sent estimate has no «Сменить клиента»");
  h.expect((await card().innerText()) === name, "С2: a sent estimate: the client is the same");
  await card().click();
  await onCard(sent.customerId, "С2 a sent estimate");
  await h.shot("sent-card");
};
