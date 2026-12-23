/**
 * Wave 6-2 (docs/specs/20 §5, §8): «Позвонить» on a client asks «Чем кончился?» and writes the call on the client with
 * its person; it shows in «Звонки». The technician cannot write on a client (RLS): his «Записать звонок» offers only
 * his jobs and leads.
 * #4259: the client's contact row ☎ · SMS · маршрут (it was the quick actions «Позвонить · SMS · Маршрут · Почта») — «SMS» goes
 * straight to the message; the mail is a row of the «⌄» panel — there for a client with an email, none for one without.
 */
const { openClientInfo, closeClientInfo } = require("../objectScreen.cjs");
exports.run = async (h) => {
  const p = h.page;
  await h.go("/client/c1");
  await p.getByTestId("client-contact-call").locator("visible=true").first().click(); await p.waitForTimeout(500);
  const sheet = h.sheet();
  await h.expectText(/Записать звонок/, "after «Позвонить» — the call sheet");
  await h.expectText(/Кому.*Sarah Mitchell/, "the call goes to the client");
  h.expect(await sheet.getByRole("button", { name: "Сохранить звонок" }).isDisabled(), "no save without an outcome");
  await sheet.getByText("Поговорили", { exact: true }).last().click();
  await sheet.getByPlaceholder("О чём договорились (необязательно)").fill("Booked for Monday");
  await h.shot("sheet");
  await sheet.getByRole("button", { name: "Сохранить звонок" }).click(); await p.waitForTimeout(600);
  const db = await h.db();
  const a = db.activities.find((x) => x.kind === "call" && x.subjectType === "customer" && x.subjectId === "c1");
  h.expect(a && a.meta.outcome === "answered" && a.body === "Booked for Monday" && !!a.contactId, "the call is on the client, with the person and the note");
  await h.go("/calls");
  // #3033: the outcome is the row's icon, its word is the icon's label
  const callRow = p.locator('[data-testid^="comms-"]').locator("visible=true").filter({ hasText: "Sarah Mitchell" }).filter({ has: p.locator('[data-testid="row-status-icon"][aria-label="Поговорили"]') }).first();
  await callRow.waitFor({ timeout: 8000 });
  h.expect((await callRow.count()) === 1, "it is in «Звонки», «Поговорили»");
  await h.expectText(/Booked for Monday/, "with its note");

  // a client without people (an old one): the app makes up a «main» person — it is never sent as the call's person;
  // and without an email (#3230: the demo's David has one now — the spec takes it away for «Почта» dimmed below)
  await p.evaluate(() => {
    const k = "octo.db.v5";
    const s = JSON.parse(localStorage.getItem(k));
    s.db.customers = s.db.customers.map((c) => (c.id === "c2" ? { ...c, people: undefined, email: undefined } : c));
    localStorage.setItem(k, JSON.stringify(s));
  });
  await h.go("/client/c2");
  await p.getByTestId("client-contact-call").locator("visible=true").first().click(); await p.waitForTimeout(500);
  await h.sheet().getByText("Не ответил", { exact: true }).last().click();
  await h.sheet().getByRole("button", { name: "Сохранить звонок" }).click(); await p.waitForTimeout(600);
  const db2 = await h.db();
  const a2 = db2.activities.find((x) => x.kind === "call" && x.subjectId === "c2");
  h.expect(a2 && !a2.contactId, `the made-up person is not the call's person (${a2 && a2.contactId})`);

  // the technician: his jobs and leads only, never a client
  await p.evaluate(() => localStorage.setItem("octo.role.v1", JSON.stringify("tech")));
  await h.go("/calls");
  // «Звонки» is a list: its «＋ Звонок» is in the header on every width (#1395)
  await p.locator('[data-testid="fab-header"]:visible').click(); await p.waitForTimeout(400);
  await h.sheet().getByText("Записать звонок", { exact: true }).last().click(); await p.waitForTimeout(500);
  const places = p.getByTestId("call-places").locator("visible=true");
  h.expect((await p.getByPlaceholder("Работа или лид").locator("visible=true").count()) === 1, "the tech searches a job or a lead");
  h.expect((await places.getByText("Клиент", { exact: true }).count()) === 0, "no client among the tech's places");
  h.expect((await places.getByText("Работа", { exact: true }).count()) > 0, "his jobs are there");
  await h.shot("tech");
  await p.evaluate(() => localStorage.setItem("octo.role.v1", JSON.stringify("director")));

  // «SMS»: Linda (c3) has a phone and an email — straight to the message, «Почта» is there; David (c2) has a phone only — «Почта» dimmed
  await h.seed("octo.role.v1", "director"); // from a page without the app (CHECKS §9 №12)
  await h.go("/client/c3");
  await p.getByTestId("client-contact-sms").locator("visible=true").first().click();
  await p.getByTestId("msg-sheet").locator("visible=true").first().waitFor({ timeout: 4000 });
  await h.shot("write");
  await require("../sheet.cjs").pressEscUntilClosed(p);
  const mailRows = () => p.evaluate(() => document.querySelectorAll('[data-testid^="client-mail-"]').length);
  await openClientInfo(p);
  h.expect((await mailRows()) > 0, "Linda: her mail is a row of «⌄»");
  await h.go("/client/c2");
  // 390: the card's bottom bar (#4692) holds the circles; 820/1280: the client's row
  await p.locator('[data-testid="client-contact"], [data-testid="client-bar"]').locator("visible=true").first().waitFor({ timeout: 8000 });
  await openClientInfo(p);
  h.expect((await mailRows()) === 0, "David, no email: no mail row");
  await closeClientInfo(p);
  await p.getByTestId("client-contact-sms").locator("visible=true").first().click();
  await p.getByTestId("msg-sheet").locator("visible=true").first().waitFor({ timeout: 4000 });
};
