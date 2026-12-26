/**
 * #5046 (rules 7, 34): «Язык документов» is one field in both forms of a new client and in «Контакты». Not picked — it says
 * whose language it is («English · как у компании») and nothing is written on the person, for the office and for the tech.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const pick = async (field, key) => {
    await p.getByTestId(`${field}-button`).locator("visible=true").first().click();
    await p.getByTestId(`${field}-${key}`).click();
    await p.getByRole("menu").waitFor({ state: "detached" });
  };
  const customer = (name) =>
    p.waitForFunction((n) => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.customers?.find((x) => x.name === n), name, { timeout: 8000 }).then((x) => x.jsonValue());

  // «Новая работа» → a new client, the second form
  const newJob = async (name, phone) => {
    await h.go("/job/new");
    await h.click("Новый клиент");
    await p.getByPlaceholder("Имя", { exact: true }).locator("visible=true").first().fill(name);
    await p.getByPlaceholder("(555) 555-0100").locator("visible=true").first().fill(phone);
    await p.getByPlaceholder("Улица, дом, офис").locator("visible=true").first().fill("5 Oak St");
    await p.getByTestId("job-new-title").locator("input").fill("Gutter cleaning");
  };
  await newJob("Rosa Diaz", "(818) 555-0146");
  h.expect((await tid("job-new-lang").innerText()).includes("English · как у компании"), "«Новая работа»: whose language it is");
  await pick("job-new-lang", "es");
  await h.shot("job-new");
  await h.click("Создать работу");
  const rosa = await customer("Rosa Diaz");
  h.expect(rosa.people?.[0]?.language === "es", `«Новая работа» writes the language: ${JSON.stringify(rosa.people)}`);
  h.expect(rosa.people[0].phones[0]?.number === "(818) 555-0146", "the phone stays");

  // not picked — no language on the person, in both forms
  // her own phone: the same one would ask «Похоже, клиент уже есть» (#5119)
  await newJob("Nina Park", "(818) 555-0149");
  await h.click("Создать работу");
  const nina = await customer("Nina Park");
  h.expect(!nina.people?.some((x) => x.language), `«Новая работа», not picked: ${JSON.stringify(nina.people)}`);

  await h.go("/client/edit");
  await tid("client-form").waitFor({ timeout: 8000 });
  h.expect((await tid("client-lang").innerText()).includes("English · как у компании"), "the new client's form: whose language it is");
  await p.getByPlaceholder("Имя", { exact: true }).last().fill("Omar");
  await p.getByPlaceholder("Фамилия", { exact: true }).last().fill("Haddad");
  await p.getByTestId("client-phones-row-0-value").locator("input").fill("(818) 555-0147");
  await p.getByTestId("client-block-address").locator("input").first().fill("7 Pine St");
  // chosen and taken back — nothing is written
  await pick("client-lang", "ru");
  await pick("client-lang", "auto");
  await tid("client-save").click();
  const omar = await customer("Omar Haddad");
  h.expect(!omar.people?.some((x) => x.language), `the client form, not picked: ${JSON.stringify(omar.people)}`);

  // the tech's form (add_customer, #5046 п.5): the same field, and not picked writes nothing either
  await h.go("/today");
  await h.seed("octo.role.v1", "tech");
  await h.go("/client/edit");
  await tid("client-form").waitFor({ timeout: 8000 });
  h.expect((await tid("client-lang").innerText()).includes("English · как у компании"), "tech: whose language it is");
  await p.getByPlaceholder("Имя", { exact: true }).last().fill("Vera");
  await p.getByPlaceholder("Фамилия", { exact: true }).last().fill("Stone");
  await tid("client-phone-one").locator("input").fill("(818) 555-0148");
  await p.getByPlaceholder("Улица, дом, офис").last().fill("9 Elm St");
  await p.getByRole("button", { name: /Источник.*Выберите/ }).last().click();
  await h.sheet().getByText("Google", { exact: true }).click();
  await tid("client-source").filter({ hasText: "Google" }).waitFor({ timeout: 4000 });
  await tid("client-save").click();
  const vera = await customer("Vera Stone");
  h.expect(!vera.people?.some((x) => x.language), `the tech's form, not picked: ${JSON.stringify(vera.people)}`);
  await h.go("/today");
  await h.seed("octo.role.v1", "director");

  // «Контакты»: the same field, the same name; another person goes by the client's language when the client has one
  const tom = (await h.db()).leads.find((x) => x.name === "Tom Becker");
  await h.go(`/lead/${tom.id}`);
  await require("../objectScreen.cjs").objOpenHead(p, "lead-header");
  await tid("lead-fold-phone-0").click();
  const main = h.sheet().getByTestId("people-0-lang");
  h.expect(/Язык документов[\s\S]*English · как у компании/.test(await main.innerText()), `«Контакты»: ${await main.innerText()}`);
  await pick("people-0-lang", "es");
  await h.shot("contacts");
  const other = h.sheet().getByTestId("people-1-lang");
  if (!(await other.count())) await h.sheet().getByTestId("people-add").click();
  h.expect((await other.innerText()).includes("Español · как у клиента"), `the second person: ${await other.innerText()}`);
  await pick("people-0-lang", "auto");
  h.expect((await other.innerText()).includes("English · как у компании"), "back to the company's");
};
