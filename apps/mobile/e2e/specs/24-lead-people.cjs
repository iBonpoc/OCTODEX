const { listSearch, listSearchClear } = require("../listSearch.cjs");
const { objSection } = require("../objectScreen.cjs");
/**
 * People of a lead (wave L2 part 2, docs/14-leads-spec.md §2, Р12): a second phone for the lead itself and a spouse with
 * their own phone, saved in one sheet; then the estimate makes the client (S3) and the people are the client's.
 * #5105: the lead's people are in «⌄» (`lead-fold-people`: `lead-fold-phone-<i>`, `lead-fold-person-<id>`, «＋ Добавить» `lead-fold-add`);
 * a phone's row opens the people's sheet. The list's panel at 1280 is not this screen.
 */
exports.run = async (h) => {
  const p = h.page;
  const lead = async (name) => (await h.db()).leads.find((x) => x.name === name);

  await h.go("/inbox?tab=leads");
  let tom = await lead("Tom Becker");
  await h.go(`/lead/${tom.id}`);
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const openFold = () => require("../objectScreen.cjs").objOpenHead(p, "lead-header");
  const contact = () => tid("lead-fold-people").innerText();
  await openFold();
  h.expect(/\(626\) 555-0108/.test(await tid("lead-fold-phone-0").innerText()), "main phone on the card");
  h.expect((await p.locator('[data-testid^="lead-fold-person-"]').locator("visible=true").count()) === 0, "no other people yet");

  // one sheet: + phone for Tom, + spouse Ann with her phone
  await tid("lead-fold-phone-0").click();
  await h.sheet().getByTestId("people-0-phones-add").click();
  await h.sheet().getByPlaceholder("Телефон", { exact: true }).nth(1).pressSequentially("6265550199");
  await h.sheet().getByRole("button", { name: /Добавить контакт/ }).click();
  await h.sheet().getByPlaceholder("Имя", { exact: true }).last().fill("Ann Becker");
  await h.sheet().getByPlaceholder("Телефон", { exact: true }).nth(2).pressSequentially("6265550177");
  await h.sheet().getByRole("button", { name: "Сохранить", exact: true }).click();
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.leads.find((x) => x.name === "Tom Becker")?.people?.length === 2, null, { timeout: 5000 });
  tom = await lead("Tom Becker");
  h.expect(tom.people && tom.people.length === 2, `two people: ${JSON.stringify(tom.people)}`);
  h.expect(tom.people[0].name === "Tom Becker" && tom.people[0].phones.map((x) => x.number).join() === "(626) 555-0108,(626) 555-0199", "Tom has two phones");
  h.expect(tom.phone === "(626) 555-0108", "the lead keeps the main phone for search");
  h.expect(tom.people[1].name === "Ann Becker" && tom.people[1].role === "spouse" && tom.people[1].phones[0].number === "(626) 555-0177", "spouse with her phone");
  await openFold();
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="lead-fold-people"]')].some((e) => /Ann Becker/.test(e.innerText)), null, { timeout: 5000 });
  h.expect(/\(626\) 555-0199/.test(await contact()), "second phone on the card");
  h.expect(/Ann Becker/.test(await contact()), "spouse on the card");

  // «＋ Добавить» closes «⌄» for the form and gives the panel back after it
  await require("../sheet.cjs").pressEscUntilClosed(p, tid("lead-fold-people"));
  await openFold();
  await tid("lead-fold-add").click();
  await tid("menu-items").getByText("Контактное лицо").click();
  await h.sheet().getByTestId("people-save").waitFor({ timeout: 4000 });
  await h.sheet().getByRole("button", { name: "Закрыть" }).last().click();
  await tid("lead-fold-people").waitFor({ timeout: 8000 });
  await require("../sheet.cjs").pressEscUntilClosed(p, tid("lead-fold-people"));

  // the spouse's phone finds this lead from the inbox search
  await h.go("/inbox?tab=leads");
  await listSearch(p, "5550177");
  await tid(`lead-row-${tom.id}`).waitFor({ timeout: 5000 });
  h.expect((await p.locator('[data-testid^="lead-row-l"]:not([data-testid*="-tel-"]):not([data-testid*="-sms-"])').locator("visible=true").count()) === 1, "search by the spouse's phone: only Tom");
  await listSearchClear(p);

  // estimate → prospect client: the people go with the lead (S3)
  await h.go(`/lead/${tom.id}`);
  await objSection(p, "lead-screen", "estimates");
  await tid("lead-new-estimate").click();
  await p.waitForURL(/\/estimate\/new/, { timeout: 8000 });
  // #1112: the client comes with the saved estimate, not with the open builder
  await require("../estimateLine.cjs").addCustom(h, "Gutter cleaning", "250");
  await p.getByTestId("ue-save").locator("visible=true").first().click();
  await p.waitForFunction((id) => !!JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db.leads.find((x) => x.id === id)?.customerId, tom.id, { timeout: 5000 });
  const db = await h.db();
  tom = db.leads.find((x) => x.id === tom.id);
  const client = db.customers.find((c) => c.id === tom.customerId);
  h.expect(!!client && client.people && client.people.map((x) => x.name).join() === "Tom Becker,Ann Becker", "client has the lead's people");
  h.expect(client.people[0].phones.length === 2, "and both of Tom's phones");
  // #4935 (hidden prospect): the client does not show until the estimate is signed — /client/<prospect> leads to the lead, whose card shows the
  // same people (the client's people are checked in the db above). The spec used to wait for the client's «Контакты» panel here.
  await h.go(`/client/${client.id}`);
  await p.waitForURL(new RegExp(`/lead/${tom.id}`), { timeout: 8000 });
  await openFold();
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="lead-fold-people"]')].some((e) => /Ann Becker/.test(e.innerText)), null, { timeout: 8000 });
  h.expect(/\(626\) 555-0108/.test(await contact()) && /\(626\) 555-0199/.test(await contact()), "the lead card shows Tom's two phones");
  h.expect(/Ann Becker/.test(await contact()), "and Ann");
  h.expect(/Контакты клиента/.test(await tid("lead-prefers-row").innerText()), "the lead card shows the client's people");
  await h.shot("lead-people");
};
