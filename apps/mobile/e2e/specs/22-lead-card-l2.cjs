/**
 * Lead card, wave L2 (docs/14-leads-spec.md §7.2–7.3): what is missing, interest, "what next?" → book an estimate visit with
 * date / time / tech (S4: no second client when the lead already has one), status sheet → snooze, "lost or wait?", tabs.
 * DS (#2350, the Object template): the booking is «＋ → Записать на оценку» (`lead-create-book`), the status — the header's
 * `lead-header-status`, the one main step of «Сейчас» `lead-next-<step>`, the sections `lead-screen-sections-<key>`; by testID.
 */
// a working day (П4a: by default Mon–Sat, Sunday off = no slots); the form counts days on the company's calendar (П4b)
const { pressEscUntilClosed, waited } = require("../sheet.cjs");
const { minuteOf, workdayOffset } = require("../companyTime.cjs");

const { pickVisitDay, pickVisitStart } = require("../visitForm.cjs");
const { objSection, objCreate } = require("../objectScreen.cjs");
exports.run = async (h) => {
  const p = h.page;
  const lead = async (name) => (await h.db()).leads.find((x) => x.name === name);
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const openStatus = async () => { await tid("lead-header-status").click(); await h.sheet().getByRole("button").first().waitFor(); };

  // Tom Becker: in touch, no step yet
  await h.go("/inbox?tab=leads");
  let tom = await lead("Tom Becker");
  await h.go(`/lead/${tom.id}`);
  h.expect(/^LEA-\d{4}$/.test(tom.number ?? ""), `the lead has its number (${tom.number})`);
  await h.expectText(/Чего не хватает для сметы/, "what is missing");

  // interest (#3576): the menu at the field — no chips; «Не задан» until chosen
  h.expect((await p.getByRole("radio", { name: "Горячий" }).count()) === 0, "interest: no chips");
  // #5105: the interest is in «Сведения» of «⌄»
  await require("../objectScreen.cjs").objOpenHead(p, "lead-header");
  await tid("lead-interest-button").click();
  await tid("lead-interest-hot").click();
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.leads.find((x) => x.name === "Tom Becker")?.interest === "hot", null, { timeout: 5000 });
  await require("../sheet.cjs").pressEscUntilClosed(p, p.getByTestId("lead-fold").locator("visible=true").first());

  // the estimate first: its save makes the prospect client + property (S3); opening the builder makes nothing (#1112)
  await objSection(p, "lead-screen", "estimates");
  await tid("lead-new-estimate").click();
  await p.waitForURL(/\/estimate\/new/, { timeout: 8000 });
  await p.getByTestId("est-add-new").locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect(!(await lead("Tom Becker")).customerId, "#1112: opening the builder made no client");
  await require("../estimateLine.cjs").addCustom(h, "Gutter cleaning", "250");
  await p.getByTestId("ue-save").locator("visible=true").first().click();
  await p.waitForFunction(() => { const l = JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.leads.find((x) => x.name === "Tom Becker"); return !!l?.customerId && !!l?.propertyId; }, null, { timeout: 5000 });
  tom = await lead("Tom Becker");
  const clients0 = (await h.db()).customers.length;
  h.expect(!!tom.customerId && !!tom.propertyId, "estimate gave the lead a client and property");

  // "what next?" → book the estimate visit: in 2 days, 10:30, Ivan, 90 min
  await h.go(`/lead/${tom.id}`);
  await objCreate(p, "lead-screen", "lead-create-book");
  // the visit form (docs/specs/03 §7.1): day → person (with the day's load) → a free slot → note
  await pickVisitDay(h.page, workdayOffset(2), h.sheet()); // the day — DateField (spec 56 wave 5б)
  await h.sheet().getByRole("option", { name: "Ivan Sokolov" }).click();
  await pickVisitStart(h.page, 10 * 60 + 30, h.sheet()); // «Начало ⌄» — 10:30 AM
  await h.sheet().getByPlaceholder(/Собака во дворе, где парковаться/).fill("Dog in the yard");
  await h.sheet().getByRole("button", { name: "Записать на оценку" }).last().click(); await p.waitForTimeout(500);
  await h.sheet().getByRole("button", { name: "Не сейчас" }).click(); await p.waitForTimeout(300);
  let db = await h.db();
  tom = db.leads.find((x) => x.id === tom.id);
  // S4: an inspection is a visit of the lead at its property, without a job (docs/specs/03 §1)
  const visit = db.visits.find((v) => v.leadId === tom.id && !v.jobId && v.propertyId === tom.propertyId);
  h.expect(tom.status === "booked", "lead → estimate visit booked (S4)");
  h.expect(visit && visit.techId === "m-ivan" && minuteOf(visit.start) === 10 * 60 + 30, `visit with the picked tech and time: ${visit && visit.start}`);
  h.expect(visit.note === "Dog in the yard", "note for the tech (its own field, wave П3b)");
  h.expect(db.customers.length === clients0, "no second client for the same lead");

  // status sheet → snooze 3 months → leaves "open", shows under "snoozed", keeps its stage
  await openStatus();
  await h.sheet().getByRole("button", { name: "Отложить" }).click();
  await h.sheet().getByPlaceholder("Позвонить весной").waitFor();
  await h.sheet().getByPlaceholder("Позвонить весной").fill("spring");
  await h.sheet().getByRole("button", { name: "Отложить" }).last().click(); await p.waitForTimeout(400);
  tom = await lead("Tom Becker");
  h.expect(!!tom.snoozedUntil && tom.status === "booked" && tom.snoozeReason === "spring", "snoozed, stage kept");
  h.expect(/Отложен до/.test(await p.locator('[data-testid="lead-now"], [data-testid="lead-bar-hint"]').locator("visible=true").first().innerText()), "snoozed on the card");
  await tid("lead-next-unsnooze").click();
  await p.waitForFunction(() => !JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.leads.find((x) => x.name === "Tom Becker")?.snoozedUntil, null, { timeout: 5000 });

  // "lost or wait?" after the reminder went unanswered 15 days
  const nina = await lead("Nina Patel");
  await h.go("/today");
  await p.evaluate((nid) => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    const n = raw.db.leads.find((x) => x.id === nid);
    n.status = "estimate_sent";
    n.lastOutboundAt = new Date(Date.now() - 20 * 86400000).toISOString();
    n.remindedAt = new Date(Date.now() - 15 * 86400000).toISOString();
    raw.db.tasks = raw.db.tasks.filter((t) => t.subjectId !== nid);
    raw.db.visits = raw.db.visits.filter((v) => v.leadId !== n.id && v.propertyId !== n.propertyId && !raw.db.jobs.some((j) => j.id === v.jobId && j.propertyId === n.propertyId));
    localStorage.setItem("octo.db.v5", JSON.stringify(raw));
  }, nina.id);
  await h.go(`/lead/${nina.id}`);
  await tid("lead-next-lowOrWait").click();
  await h.sheet().getByRole("button", { name: /Подождать 7/ }).click(); await p.waitForTimeout(400);
  h.expect(!!(await lead("Nina Patel")).askAgainAt && (await lead("Nina Patel")).status === "estimate_sent", "wait 7 more days, still open");

  // a new lead with no client: booking makes ONE prospect client + property, a second booking does nothing (one planned visit)
  let angela = await lead("Angela Rossi");
  const c0 = (await h.db()).customers.length;
  await h.go(`/lead/${angela.id}`);
  // closing "did you get through?" without an answer still counts the call as an attempt
  await tid("lead-call").click();
  await h.sheet().getByRole("button", { name: "Не ответил" }).waitFor();
  await pressEscUntilClosed(p);
  // the store saves a moment later: wait for the attempt itself (before: a fixed 500 ms, and «Не ответил» pressed when
  // the Esc was lost — that hid whether Esc counts)
  const counted = await waited(p.waitForFunction((id) => (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.leads ?? []).some((x) => x.id === id && (x.callAttempts ?? 0) >= 1), angela.id, { timeout: 4000 }));
  angela = await lead("Angela Rossi");
  h.expect(counted && angela.status === "new", "a dismissed call is an attempt, not lost");
  const bookAngela = async () => {
    await objCreate(p, "lead-screen", "lead-create-book");
    await h.sheet().getByRole("button", { name: "Записать на оценку" }).last().click(); await p.waitForTimeout(500);
    if (await h.sheet().getByRole("button", { name: "Не сейчас" }).count()) { await h.sheet().getByRole("button", { name: "Не сейчас" }).click(); await p.waitForTimeout(300); }
  };
  await bookAngela();
  db = await h.db();
  angela = db.leads.find((x) => x.name === "Angela Rossi");
  const prospect = db.customers.find((c) => c.id === angela.customerId);
  h.expect(angela.status === "booked" && prospect && prospect.status === "prospect" && db.customers.length === c0 + 1, "booking a lead without a client makes one prospect");
  const visitsOf = (d) => d.visits.filter((v) => v.leadId === angela.id).length;
  h.expect(visitsOf(db) === 1, "one visit");
  await bookAngela();
  db = await h.db();
  h.expect(visitsOf(db) === 1 && db.customers.length === c0 + 1, "second booking does nothing while a visit is planned");

  // a tech: no "make client", no booking or estimate from "what next?"
  await h.go("/today");
  await p.evaluate(() => localStorage.setItem("octo.role.v1", JSON.stringify("tech")));
  const kevin = await lead("Kevin Brooks");
  await h.go(`/lead/${kevin.id}`);
  await openStatus();
  h.expect((await h.sheet().getByRole("button", { name: "Сделать клиентом" }).count()) === 0, "tech: no make-client");
  await pressEscUntilClosed(p);
  // «＋» of a tech: no booking (the server would refuse it), and «⋯» has no «Сделать клиентом»
  await tid("lead-screen-create").getByRole("button").first().click();
  await tid("menu-items").waitFor({ timeout: 3000 });
  h.expect((await p.getByTestId("lead-create-book").locator("visible=true").count()) === 0, "tech: no booking (the server would refuse it)");
  await pressEscUntilClosed(p, p.getByTestId("menu-items").locator("visible=true").first());
  await p.evaluate(() => localStorage.setItem("octo.role.v1", JSON.stringify("director")));

  // sections: files has a real empty state
  await objSection(p, "lead-screen", "files");
  await tid("lead-files").waitFor();
  await h.expectText(/Фото|Файлов нет|Нет фото/, "files tab");
};
