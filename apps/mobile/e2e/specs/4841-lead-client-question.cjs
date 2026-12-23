/**
 * e2e 4841 — «Тот же клиент / Новый клиент» (spec 04 S3): a lead with an existing client's phone under ANOTHER name is never linked by itself and
 * never makes a second client in silence — the question comes before the estimate, the visit and «Сделать клиентом». Closed — nothing is
 * written; «Тот же клиент» — his; «Новый клиент» — a new one, not asked again; «не обслуживаем» — linked, and the action stops. Every view, by testID.
 */
const { objSection, objCreate } = require("../objectScreen.cjs");
const { sheetGone } = require("../sheet.cjs");
const { pressUndo } = require("../gutters.cjs");
const { returnToQuestion } = require("../leadQuestionReturn.cjs");

exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const n10 = (x) => String(x ?? "").replace(/\D/g, "").slice(-10);
  await h.go("/today");
  const db0 = await h.db();
  const used = new Set(db0.leads.map((l) => n10(l.phone)));
  const plain = db0.customers.filter((c) => c.phone && !c.mergedIntoId && (c.status ?? "active") === "active" && !used.has(n10(c.phone)));
  const client = plain[0];
  const refused = plain.find((c) => n10(c.phone) !== n10(client.phone));
  const lead = db0.leads.find((l) => !l.customerId && ["new", "replied"].includes(l.status));
  h.expect(!!client && !!refused && !!lead, "the demo has two clients no lead calls from, and a lead without a client");
  /** the lead as it was, now calling from this client's phone under his own name */
  const seed = async (c, status) => {
    const box = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
    box.db.leads = box.db.leads.map((l) => (l.id === lead.id ? { ...l, name: "Zed Unrelated", phone: c.phone, email: undefined, address: "77 Nowhere Rd", city: "Reno", state: "NV", zip: "89501", people: undefined, contacts: undefined, phone2: undefined } : l));
    if (status) box.db.customers = box.db.customers.map((x) => (x.id === c.id ? { ...x, status } : x));
    await h.seed("octo.db.v5", box);
    await h.go(`/lead/${lead.id}`);
  };
  const state = async () => {
    const d = await h.db();
    return { client: d.leads.find((l) => l.id === lead.id).customerId, customers: d.customers.length, properties: d.properties.length, estimates: d.estimates.length, status: d.leads.find((l) => l.id === lead.id).status };
  };
  const leadIs = (want) => p.waitForFunction(([lid, w]) => {
    const c = JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.leads?.find((x) => x.id === lid)?.customerId;
    return w === null ? !c : w === "any" ? !!c : c === w;
  }, [lead.id, want], { timeout: 6000 });
  const openEstimate = async () => {
    await objSection(p, "lead-screen", "estimates");
    await tid("lead-new-estimate").click();
    await p.waitForURL(/\/estimate\/new/, { timeout: 8000 });
  };
  const n = { customers: db0.customers.length, properties: db0.properties.length, estimates: db0.estimates.length };

  // the card says why; nothing is linked by itself
  await seed(client);
  await tid(`lead-dup-client-${client.id}`).waitFor({ timeout: 8000 });
  await h.expectText(/тот же телефон, что у клиента ниже/, "the card says the sign");
  await h.expectText(/Другое имя/, "and what the sentence did not say");
  await h.shot("card");

  // С1. the estimate: asked first; closed — back on the lead, nothing written
  await openEstimate();
  await tid("lead-match").waitFor({ timeout: 8000 });
  await tid(`lead-match-${client.id}`).waitFor({ timeout: 3000 });
  await h.shot("question");
  await h.expectText(/У лида Zed Unrelated тот же телефон, что у клиента ниже/, "the reason is said first");
  // one client: the two answers are one pair under his card — on a phone in one row, «Новый клиент» on the left
  h.expect((await p.getByTestId(`lead-match-${client.id}`).getByRole("button").count()) === 0, "one client: no button inside his card");
  await tid("lead-match-answers").waitFor({ timeout: 3000 });
  const nb = await tid("lead-match-new").boundingBox();
  const sb = await tid(`lead-match-${client.id}-pick`).boundingBox();
  const card = await tid(`lead-match-${client.id}`).boundingBox();
  h.expect(Math.abs(nb.y - sb.y) < 1 && nb.x + nb.width <= sb.x && nb.y >= card.y + card.height, `the pair in one row under the card (${JSON.stringify({ nb, sb, card })})`);
  await tid("sheet-close").click();
  await p.waitForURL(new RegExp(`/lead/${lead.id}`), { timeout: 8000 });
  let s = await state();
  h.expect(!s.client && s.customers === n.customers && s.estimates === n.estimates, `С1. closed: nothing written (${JSON.stringify(s)})`);

  // the browser's «Назад» with the question open: one screen back, the lead — not two
  await openEstimate();
  await tid("lead-match").waitFor({ timeout: 8000 });
  await p.goBack();
  await tid("lead-new-estimate").waitFor({ timeout: 8000 });
  h.expect(new URL(p.url()).pathname === `/lead/${lead.id}`, `«Назад»: still on the lead (${p.url()})`);

  // С3. «Новый клиент»: the builder goes on; the draft keeps the answer — not asked again
  await openEstimate();
  await tid("lead-match-new").click();
  await sheetGone(p);
  await h.expectText(/Zed Unrelated/, "«Новый клиент»: the builder is for the lead's own name");
  await line.addCustom(h, "Gutter cleaning", "250");
  await h.go(`/lead/${lead.id}`);
  s = await state();
  h.expect(!s.client && s.customers === n.customers, "a draft left: no client yet");
  await openEstimate();
  await tid("est-draft-restart").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("lead-match").count()) === 0, "the draft: «Новый клиент» is not asked again");

  // the lead gets its client meanwhile («Тот же клиент» on the card): the draft is found, and the estimate is that client's
  await h.go(`/lead/${lead.id}`);
  await tid(`lead-dup-client-${client.id}`).waitFor({ timeout: 8000 });
  await tid(`lead-link-${client.id}`).click();
  await leadIs(client.id);
  await openEstimate();
  await tid("est-draft-restart").waitFor({ timeout: 8000 });
  await h.expectText(new RegExp(client.name), "the draft is still here, for the lead's client now");
  await tid("ue-save").click();
  await p.waitForFunction((lid) => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.estimates.some((e) => e.leadId === lid && e.doc), lead.id, { timeout: 8000 });
  let d = await h.db();
  h.expect(d.estimates.find((e) => e.leadId === lead.id && e.doc).customerId === client.id && d.customers.length === n.customers, "С3. saved for the existing client, no second one");

  // С2. «Тот же клиент» asked by the builder, then «Готово»: one «Вернуть» takes the estimate and the link back
  await p.evaluate(() => { localStorage.removeItem("octo.db.v5"); });
  await h.go("/today");
  await seed(client);
  await openEstimate();
  await tid(`lead-match-${client.id}-pick`).click();
  await sheetGone(p);
  await h.expectText(new RegExp(client.name), "«Тот же клиент»: the estimate is his");
  s = await state();
  h.expect(!s.client, "nothing is written before «Готово»");
  await line.addCustom(h, "Gutter cleaning", "250");
  // the draft opened again and «Начать заново»: the client the person chose stays, and is not asked about again
  await h.go(`/lead/${lead.id}`);
  await openEstimate();
  await tid("est-draft-restart").getByRole("button").click();
  await tid("est-draft-delete").getByRole("button").click();
  await tid("est-draft-restart").waitFor({ state: "hidden", timeout: 5000 });
  await sheetGone(p);
  await h.expectText(new RegExp(client.name), "«Начать заново»: still his");
  await line.addCustom(h, "Gutter cleaning", "250");
  await tid("ue-save").click();
  await leadIs(client.id);
  s = await state();
  h.expect(s.customers === n.customers && s.estimates === n.estimates + 1, `С2. one estimate, no second client (${JSON.stringify(s)})`);
  h.expect(await line.undo(h), "the toast's «Вернуть»");
  await leadIs(null);
  s = await state();
  h.expect(s.customers === n.customers && s.properties === n.properties && s.estimates === n.estimates, `«Вернуть» took all back (${JSON.stringify(s)})`);

  // «Сделать клиентом»: asked before the form; the win is his
  await h.go(`/lead/${lead.id}`);
  await tid("lead-screen-more").getByRole("button").first().click();
  await tid("lead-act-client").click();
  await tid(`lead-match-${client.id}-pick`).click();
  await tid("lead-make-client").click();
  await leadIs(client.id);
  s = await state();
  h.expect(s.status === "won" && s.customers === n.customers, `won at the existing client (${JSON.stringify(s)})`);
  await pressUndo(p);
  await leadIs(null);

  // С4. the visit: a «do not service» client — linked, said, and no form; «Вернуть» takes the link back
  await seed(refused, "do_not_service");
  await objCreate(p, "lead-screen", "lead-create-book");
  // «не обслуживаем» is not the main answer and asks first; «Назад» writes nothing
  await tid(`lead-match-${refused.id}-pick`).click();
  await tid("lead-refused-ask").waitFor({ timeout: 5000 });
  await tid("lead-refused-back").click();
  await tid("lead-refused-ask").waitFor({ state: "hidden", timeout: 5000 });
  h.expect(!(await state()).client, "С4. «Назад»: nothing is linked");
  await tid(`lead-match-${refused.id}-pick`).click();
  await tid("lead-refused-yes").click();
  await leadIs(refused.id);
  await h.expectText(/не обслуживаем/, "the reason is said");
  d = await h.db();
  h.expect(d.visits.length === db0.visits.length && d.customers.length === n.customers, "С4. no visit and no second client");
  await h.shot("stopped");
  await pressUndo(p);
  await leadIs(null);

  // two clients answer the lead's phone: «Тот же клиент» at each, «Новый клиент» under the list
  await p.evaluate(() => { localStorage.removeItem("octo.db.v5"); });
  await h.go("/today");
  const two = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  two.db.customers = two.db.customers.map((x) => (x.id === refused.id ? { ...x, phone: client.phone } : x));
  await h.seed("octo.db.v5", two);
  await seed(client);
  await openEstimate();
  await tid("lead-match").waitFor({ timeout: 8000 });
  for (const c of [client, refused]) await tid(`lead-match-${c.id}`).waitFor({ timeout: 3000 });
  const picks = [await tid(`lead-match-${client.id}-pick`).boundingBox(), await tid(`lead-match-${refused.id}-pick`).boundingBox()];
  const under = await tid("lead-match-new").boundingBox();
  h.expect((await p.getByTestId("lead-match-answers").count()) === 0 && picks.every((b) => b.y + b.height <= under.y), "two clients: a button at each, «Новый клиент» below");
  await h.shot("two");
  await tid("sheet-close").click();
  await sheetGone(p);

  // looking at the client and coming back; the block on the lead; «do not service» and «archived»
  await returnToQuestion(h);
};
