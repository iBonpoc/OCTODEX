/**
 * e2e 4841 (founder 23.12), the second half of specs/4841-lead-client-question.cjs — «this client may already exist»: a client's card in the question opens the client, «Назад» brings back the same
 * question and the action begun; closed — the same block stands first on the lead's «Обзор»; «do not service» and «archived» are seen
 * whole, with the reason, in both places. Every view, by testID.
 */
const { sheetGone } = require("./sheet.cjs");

exports.returnToQuestion = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const n10 = (x) => String(x ?? "").replace(/\D/g, "").slice(-10);
  await h.go("/today");
  const db0 = await h.db();
  const used = new Set(db0.leads.map((l) => n10(l.phone)));
  const client = db0.customers.find((c) => c.phone && !c.mergedIntoId && (c.status ?? "active") === "active" && !used.has(n10(c.phone)));
  const lead = db0.leads.find((l) => !l.customerId && ["new", "replied"].includes(l.status));
  h.expect(!!client && !!lead, "the demo has a client no lead calls from, and a lead without a client");
  const reason = "Two invoices unpaid since spring, the crew was threatened on the last visit";
  const seed = async (status) => {
    await p.evaluate(() => localStorage.removeItem("octo.db.v5"));
    await h.go("/today");
    const box = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
    box.db.leads = box.db.leads.map((l) => (l.id === lead.id ? { ...l, name: "Zed Unrelated", phone: client.phone, email: undefined, address: "77 Nowhere Rd", city: "Reno", state: "NV", zip: "89501", people: undefined, contacts: undefined, phone2: undefined } : l));
    if (status) box.db.customers = box.db.customers.map((x) => (x.id === client.id ? { ...x, status, statusReason: status === "do_not_service" ? reason : undefined } : x));
    await h.seed("octo.db.v5", box);
    await h.go(`/lead/${lead.id}`);
  };
  const state = async () => {
    const d = await h.db();
    return { client: d.leads.find((l) => l.id === lead.id).customerId, customers: d.customers.length, estimates: d.estimates.length };
  };
  const openEstimate = async () => {
    await tid("lead-screen-more").getByRole("button").first().click();
    await tid("lead-act-client").click();
    await tid("lead-match").waitFor({ timeout: 8000 });
  };
  /** the card in the question → the client → «Назад»: the same question */
  const peekAndBack = async () => {
    await tid(`lead-match-${client.id}`).click();
    await p.waitForURL(new RegExp(`/client/${client.id}`), { timeout: 8000 });
    await sheetGone(p);
    await p.goBack();
    await tid("lead-match").waitFor({ timeout: 8000 });
  };
  const untouched = async (what) => {
    const s = await state();
    h.expect(!s.client && s.customers === db0.customers.length && s.estimates === db0.estimates.length, `${what}: nothing written (${JSON.stringify(s)})`);
  };

  // closed: the block is first on «Обзор», above the tasks, with the reason and the answer; it links
  await seed();
  await tid("lead-dups").waitFor({ timeout: 8000 });
  await h.expectText(/Похоже, клиент уже есть/, "the title");
  await h.expectText(/У лида Zed Unrelated тот же телефон, что у клиента ниже/, "the reason");
  const block = await tid("lead-dups").boundingBox();
  const tasks = await tid("lead-tasks").boundingBox();
  h.expect(block.y + block.height <= tasks.y, `the block stands above the tasks (${block.y} + ${block.height} / ${tasks.y})`);
  h.expect((await p.getByTestId("lead-dups").count()) === 1, "one block, not two");
  await h.shot("card");

  // «Сделать клиентом» → look at the client → back → «Тот же клиент» finishes what was begun
  await openEstimate();
  await peekAndBack();
  await untouched("looked at the client");
  await h.shot("back");
  await tid(`lead-match-${client.id}-pick`).click();
  await tid("lead-make-client").click();
  await p.waitForFunction(([lid, cid]) => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.leads.find((x) => x.id === lid)?.customerId === cid, [lead.id, client.id], { timeout: 8000 });
  h.expect((await state()).customers === db0.customers.length, "no second client");

  // the same with «Новый клиент»
  await seed();
  await openEstimate();
  await peekAndBack();
  await tid("lead-match-new").click();
  await tid("lead-make-client").click();
  await p.waitForFunction((lid) => !!JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.leads.find((x) => x.id === lid)?.customerId, lead.id, { timeout: 8000 });
  let s = await state();
  h.expect(s.client !== client.id && s.customers === db0.customers.length + 1, `a new client (${JSON.stringify(s)})`);

  // the estimate builder asked: the client and back — the builder goes on
  await seed();
  await h.go(`/estimate/new?leadId=${lead.id}`);
  await tid("lead-match").waitFor({ timeout: 8000 });
  await peekAndBack();
  await untouched("the builder, looked at the client");
  await tid(`lead-match-${client.id}-pick`).click();
  await sheetGone(p);
  await h.expectText(new RegExp(client.name), "the estimate is his");

  // closed, then linked from the block
  await seed();
  await openEstimate();
  await tid("sheet-close").click();
  await sheetGone(p);
  await untouched("closed");
  await tid(`lead-link-${client.id}`).click();
  await p.waitForFunction(([lid, cid]) => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.leads.find((x) => x.id === lid)?.customerId === cid, [lead.id, client.id], { timeout: 8000 });

  // «do not service» and «archived»: the badge and the reason (or what becomes active) whole, the client opens from both places
  for (const [status, badge, words] of [["do_not_service", "Не обслуживаем", reason], ["archived", "Неактивный", "«Тот же клиент» вернёт в активные"]]) {
    await seed(status);
    const rows = await tid("lead-dups").innerText();
    h.expect(rows.includes(badge) && rows.includes(words), `${status}: the block says it (${rows})`);
    const cut = await tid("lead-dups").evaluate((root) => [...root.querySelectorAll("*")].filter((e) => !e.children.length && e.textContent.trim() && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)).map((e) => e.textContent));
    h.expect(!cut.length, `${status}: nothing cut on the card (${cut})`);
    await h.shot(`${status}-card`);
    await openEstimate();
    const q = await tid("lead-match").innerText();
    h.expect(q.includes(badge) && q.includes(words), `${status}: the question says it (${q})`);
    await h.shot(`${status}-question`);
    await peekAndBack();
    await tid("sheet-close").click();
    await sheetGone(p);
    await untouched(status);
  }
};
