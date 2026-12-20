/**
 * #4530 (crm review #4498): the client called and nobody took it — «⋯ → Клиент звонил — не взяли» on the lead (the phone's own
 * call log is out of reach; the company's own number is after launch, #4552). Both sides: the mark — one incoming call event in
 * the lead's data and the queue's shape; the lead after it — «Ответить» first again, its reason says how many calls were missed,
 * the history line and the «Звонки» row say «Клиент звонил — не взяли». The server moves last_inbound_at (db T740–T748).
 */
const { objSection } = require("../objectScreen.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();

  await h.go("/today");
  const db0 = await h.db();
  // a lead we already talked to (not «new»), open, not snoozed: «Ответить» is not its step before the mark
  const lead = db0.leads.find((l) => l.status === "replied" && !l.snoozedUntil);
  h.expect(!!lead, "a «replied» lead in the demo");

  await h.go(`/lead/${lead.id}`);
  await tid("lead-screen").waitFor({ timeout: 8000 });
  h.expect((await p.getByTestId("lead-next-reply").locator("visible=true").count()) === 0, "before: «Ответить» is not the step");

  // the mark: «⋯ → Клиент звонил — не взяли»
  await tid("lead-screen-more").getByRole("button").first().click();
  await tid("lead-act-missed-call").click();
  await p.waitForFunction((id) => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.activities.some((a) => a.subjectId === id && a.kind === "call" && a.direction === "in"), lead.id, { timeout: 8000 });

  const db1 = await h.db();
  const l1 = db1.leads.find((l) => l.id === lead.id);
  const ins = db1.activities.filter((a) => a.subjectId === lead.id && a.kind === "call" && a.direction === "in");
  h.expect(ins.length === 1 && ins[0].meta?.outcome === "no_answer" && ins[0].actorId === db1.me, `one incoming missed call by me: ${JSON.stringify(ins)}`);
  h.expect(!!l1.lastInboundAt && l1.status === "replied" && (l1.callAttempts ?? 0) === (lead.callAttempts ?? 0), "lastInboundAt moved; status and our attempts stay");

  // after: «Перезвонить» first (crm review #4851), the reason says one missed call
  await h.go(`/lead/${lead.id}`);
  await tid("lead-next-callback").waitFor({ timeout: 8000 });
  const now = await p.locator('[data-testid="lead-now"], [data-testid="lead-bar-hint"]').locator("visible=true").first().innerText();
  h.expect(/Пропущенный звонок\s*[—·]\s*перезвоните/.test(now), `the reason says the client called once: ${now}`);
  await h.shot("lead-missed-call");

  // the lead's history: the line says so
  await objSection(p, "lead-screen", "history");
  await h.expectText(/Клиент звонил — не взяли/, "the history line «Клиент звонил — не взяли»");

  // «Звонки»: the row says «Клиент звонил — не взяли»
  await h.go("/calls");
  const row = tid(`comms-${ins[0].id}`);
  await row.waitFor({ timeout: 8000 });
  const text = (await row.innerText()) + " " + ((await row.getAttribute("aria-label")) ?? "");
  h.expect(/Клиент звонил/.test(text) || (await row.locator('[aria-label*="Клиент звонил"]').count()) > 0, `the calls row says «Клиент звонил — не взяли»: ${text}`);
};
