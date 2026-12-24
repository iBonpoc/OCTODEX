/**
 * e2e 4841, the answers (design + CRM review): «do not service» is never the main answer and asks first with the reason — in the question
 * and on the lead's card; «do not service» and «archived» keep the address and the last job; linked meanwhile is said; a question that
 * comes over the filled visit form, closed, gives the form back with its date and tech; the chosen client is named in the visit form and
 * in «Сделать клиентом». Every view, by testID.
 */
const { objCreate } = require("../objectScreen.cjs");
const { sheetGone } = require("../sheet.cjs");
const { pickVisitDay } = require("../visitForm.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const n10 = (x) => String(x ?? "").replace(/\D/g, "").slice(-10);
  const KEY = "octo.db.v5";
  await h.go("/today");
  const db0 = await h.db();
  const used = new Set(db0.leads.map((l) => n10(l.phone)));
  const withBoth = (c) => db0.properties.some((x) => x.customerId === c.id) && db0.jobs.some((j) => j.customerId === c.id);
  const client = db0.customers.find((c) => c.phone && !c.mergedIntoId && (c.status ?? "active") === "active" && !used.has(n10(c.phone)) && withBoth(c));
  const lead = db0.leads.find((l) => !l.customerId && ["new", "replied"].includes(l.status));
  h.expect(!!client && !!lead, "the demo has a client with an address and a job no lead calls from, and a lead without a client");
  const street = db0.properties.find((x) => x.customerId === client.id).address;
  const job = db0.jobs.filter((j) => j.customerId === client.id).at(-1).title;
  const reason = "Two invoices unpaid since spring.";
  const ZED = { name: "Zed Unrelated", email: undefined, address: "77 Nowhere Rd", city: "Reno", state: "NV", zip: "89501", people: undefined, contacts: undefined, phone2: undefined };
  const box = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  /** the lead as `Zed`, calling from the client's phone (`match`) or from nobody's */
  const change = (b, { match, status, linked }) => {
    b.db.leads = b.db.leads.map((l) => (l.id === lead.id ? { ...l, ...ZED, phone: match ? client.phone : "(775) 000-1111", ...(linked ? { customerId: client.id } : {}) } : l));
    if (status) b.db.customers = b.db.customers.map((x) => (x.id === client.id ? { ...x, status, statusReason: status === "do_not_service" ? reason : undefined } : x));
    return b;
  };
  const seed = async (o) => {
    await p.evaluate((k) => localStorage.removeItem(k), KEY);
    await h.go("/today");
    await h.seed(KEY, change(await box(), o));
    await h.go(`/lead/${lead.id}`);
  };
  const leadNow = async () => (await h.db()).leads.find((l) => l.id === lead.id);
  const linkedTo = (id) => p.waitForFunction(([k, lid, cid]) => JSON.parse(localStorage.getItem(k) || "null")?.db.leads.find((x) => x.id === lid)?.customerId === cid, [KEY, lead.id, id], { timeout: 8000 });
  const makeClient = async () => {
    await tid("lead-screen-more").getByRole("button").first().click();
    await tid("lead-act-client").click();
    await tid("lead-match").waitFor({ timeout: 8000 });
  };
  /** a client's card reads: the name, the status, the reason or explanation, what matched, the address, the last job */
  const inOrder = async (id, want, where) => {
    const text = await tid(id).innerText();
    const at = want.map((w) => text.indexOf(w));
    h.expect(at.every((x, i) => x >= 0 && (!i || x > at[i - 1])), `${where}: lines in order ${JSON.stringify(want)} (${text.replace(/\n/g, " | ")})`);
  };
  const bg = (id) => tid(id).evaluate((e) => getComputedStyle(e.querySelector("button, [role=button]") ?? e).backgroundColor);

  // «do not service»: address, last job, reason and what stops — on the card and in the question; not the main answer; asks first
  await seed({ match: true, status: "do_not_service" });
  for (const [where, box2] of [["card", "lead-dups"], ["question", "lead-match"]]) {
    if (where === "question") await makeClient();
    const text = await tid(box2).innerText();
    for (const want of [street, job, reason, "Новые выезды, работы и сметы ему не назначаются"]) h.expect(text.includes(want), `«не обслуживаем» ${where}: «${want}» (${text})`);
    await inOrder(where === "card" ? `lead-noservice-${client.id}` : `lead-match-${client.id}`, [client.name, "Не обслуживаем", reason, "Новые выезды", "Другое имя", street, job], `«не обслуживаем» ${where}`);
  }
  h.expect((await bg(`lead-match-${client.id}-pick`)) === (await bg("lead-match-new")), "«Тот же клиент» is not the main button");
  await h.shot("refused");
  await tid(`lead-match-${client.id}-pick`).click();
  const ask = await tid("lead-refused-ask").innerText();
  h.expect(ask.includes("Вы отметили его „Не обслуживаем“: Two invoices unpaid since spring. Всё равно привязать лид?"), `the question first, with the reason (${ask})`);
  await h.shot("confirm");
  await tid("lead-refused-back").click();
  await tid("lead-refused-ask").waitFor({ state: "hidden", timeout: 5000 });
  await tid("lead-match").waitFor({ timeout: 3000 });
  h.expect(!(await leadNow()).customerId, "«Назад»: nothing written");
  await tid("sheet-close").click();
  await sheetGone(p);
  // the card's button asks the same way
  await tid(`lead-link-${client.id}`).click();
  await tid("lead-refused-ask").waitFor({ timeout: 5000 });
  h.expect(!(await leadNow()).customerId, "the card: nothing before the answer");
  await tid("lead-refused-yes").click();
  await linkedTo(client.id);

  // «archived»: address and last job stay beside what will change
  await seed({ match: true, status: "archived" });
  const arch = await tid("lead-dups").innerText();
  for (const want of [street, job, "вернёт в активные"]) h.expect(arch.includes(want), `archived: «${want}» (${arch})`);
  await inOrder(`lead-dup-client-${client.id}`, [client.name, "Неактивный", "вернёт в активные", "Другое имя", street, job], "archived card");
  await h.shot("archived");

  // linked while the client was looked at: said
  await seed({ match: true });
  await makeClient();
  await tid(`lead-match-${client.id}`).click();
  await p.waitForURL(new RegExp(`/client/${client.id}`), { timeout: 8000 });
  await sheetGone(p);
  await h.seedFromOtherWindow(KEY, change(await box(), { match: true, linked: true }));
  await p.goBack();
  await h.expectText(new RegExp(`Лид уже привязан к клиенту ${client.name}`), "linked meanwhile is said");

  // the visit form is filled in, then the phone turns out to be a client's: the question; «✕» gives the form back as it was
  await seed({ match: false });
  await objCreate(p, "lead-screen", "lead-create-book");
  await tid("vf-date-row-button").waitFor({ timeout: 8000 });
  await pickVisitDay(p, 3);
  const tech = tid(`vf-tech-${db0.members.filter((m) => m.roles.includes("tech") && !m.pending).at(-1).id}`);
  await tech.click();
  const filled = async () => [await tid("vf-date-row-button").innerText(), await tech.getAttribute("aria-selected")];
  const before = await filled();
  await h.seedFromOtherWindow(KEY, change(await box(), { match: true }));
  await tid("lead-dups").waitFor({ timeout: 8000 });
  const save = () => p.getByRole("button", { name: "Записать на оценку", exact: true }).locator("visible=true").last().click();
  await save();
  await tid("lead-match").waitFor({ timeout: 8000 });
  await tid("sheet-close").click();
  await tid("vf-date-row-button").waitFor({ timeout: 8000 });
  await tid("lead-match").waitFor({ state: "hidden", timeout: 5000 });
  const after = await filled();
  h.expect(JSON.stringify(after) === JSON.stringify(before), `date and tech are kept (${JSON.stringify({ before, after })})`);
  const visits = (await h.db()).visits.length;
  h.expect(visits === db0.visits.length, "nothing booked");
  // answered — booked with what was filled in
  await save();
  await tid(`lead-match-${client.id}-pick`).click();
  await linkedTo(client.id);
  await p.waitForFunction(([k, n]) => JSON.parse(localStorage.getItem(k) || "null")?.db.visits.length === n, [KEY, db0.visits.length + 1], { timeout: 8000 });

  // the chosen client by name: the visit form and «Сделать клиентом»
  await seed({ match: true });
  await objCreate(p, "lead-screen", "lead-create-book");
  await tid(`lead-match-${client.id}-pick`).click();
  await tid("lead-chosen-client").waitFor({ timeout: 8000 });
  h.expect((await tid("lead-chosen-client").innerText()) === `Клиент: ${client.name}`, "the visit form names him");
  await h.shot("chosen-visit");
  await seed({ match: true });
  await makeClient();
  await tid(`lead-match-${client.id}-pick`).click();
  await tid("lead-chosen-client").waitFor({ timeout: 8000 });
  h.expect((await tid("lead-chosen-client").innerText()) === `Клиент: ${client.name}`, "«Сделать клиентом» names him");
};
