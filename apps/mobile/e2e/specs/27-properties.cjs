const { objCreate, objMore, objSection } = require("../objectScreen.cjs");
/**
 * Properties inside a client (wave C2, docs/specs/04 §7.3): DS (#2350) «＋ → Объект» of the client, its section «Объекты», the property card
 * (address, now at the property, access notes + gate code, people of the property), and "‹ Client" above it.
 */
exports.run = async (h) => {
  const p = h.page;
  await h.go("/client/c1");
  // DS: the client's properties are the section «Объекты» of the strip; «＋» of the header makes one (#2350)
  await p.getByTestId("client-screen-sections-places").locator("visible=true").first().waitFor({ timeout: 8000 });

  // + property
  await objCreate(p, "client-screen", "client-create-property");
  await h.sheet().getByPlaceholder("Улица и дом", { exact: true }).fill("77 Maple Dr");
  await h.sheet().getByPlaceholder("Квартира / офис", { exact: true }).fill("3");
  await h.sheet().getByPlaceholder("Город", { exact: true }).fill("Pasadena");
  await h.sheet().getByPlaceholder("91103", { exact: true }).fill("91105");
  await h.sheet().getByPlaceholder("Дом, Сдаётся, Офис…", { exact: true }).fill("Сдаётся");
  // «Тип · Любой ⌄» — a row with a menu (DS §9 А2)
  await h.sheet().getByTestId("prop-kind-button").click();
  await p.getByTestId("prop-kind-multi_family").click();
  await p.getByRole("menu").waitFor({ state: "detached" });
  await h.sheet().getByRole("button", { name: "Сохранить", exact: true }).click();
  await p.waitForTimeout(400);
  let db = await h.db();
  let pr = db.properties.find((x) => x.address === "77 Maple Dr");
  h.expect(pr && pr.customerId === "c1" && pr.unit === "3" && pr.kind === "multi_family" && pr.label === "Сдаётся", `property saved: ${JSON.stringify(pr)}`);
  h.expect(pr.city === "Pasadena, CA 91105", `city line: ${pr.city}`);
  await h.go("/client/c1");
  // «Объекты» lists the client's three properties, the new one with its unit
  await objSection(p, "client-screen", "places");
  const row = p.getByTestId(`client-property-${pr.id}`).locator("visible=true").first();
  await row.waitFor({ timeout: 5000 });
  h.expect(/77 Maple Dr, #3/.test(await row.innerText()), "the new property in the client's «Объекты»");
  h.expect(/Объекты[\s\S]*3/.test(await p.getByTestId("client-screen-sections-places").locator("visible=true").first().innerText()), "«Объекты 3» on the strip");

  // the property card
  await row.getByRole("button").first().click();
  await p.waitForTimeout(400);
  h.expect(p.url().includes(`/property/${pr.id}`), "card opens the property");
  await h.expectText(/Сейчас на объекте/, "now at the property");
  await h.expectText(/Открытых смет и работ нет/, "nothing open yet");
  await h.expectText(/Многоквартирный/, "kind on the card");

  // access: notes + gate code
  await objMore(p, "property-screen", "prop-act-access");   // rare — in «⋯» (rule 34, #4733 Г11)
  await p.waitForTimeout(300);
  await h.sheet().getByPlaceholder("Собака, калитка, парковка", { exact: true }).fill("Dog in the yard");
  await h.sheet().getByPlaceholder("#1234", { exact: true }).fill("#4242");
  await h.sheet().getByRole("button", { name: "Сохранить", exact: true }).click();
  await p.waitForTimeout(400);
  db = await h.db();
  pr = db.properties.find((x) => x.id === pr.id);
  h.expect(pr.accessNotes === "Dog in the yard" && pr.gateCode === "#4242", "access saved");
  await h.expectText(/Код ворот: #4242/, "office sees the gate code");

  // rows of the property (4a-2, 13 §3.3): each opens its list at /property/<id>?s=<row>
  const prow = async (name) => { await p.getByTestId("property-rows").getByRole("button", { name, exact: true }).click(); await p.waitForTimeout(500); };
  const card = `/property/${pr.id}`;

  // people of the property: the client's spouse
  await prow("Люди объекта");
  h.expect(p.url().includes(`${card}?s=people`), `people row opens its list (${p.url()})`);
  await p.getByRole("button", { name: "Люди объекта", exact: true }).last().click();
  await p.waitForTimeout(300);
  await h.sheet().getByTestId("prop-people-rows-pp-c1-2").click();
  await h.sheet().getByRole("button", { name: "Сохранить", exact: true }).click();
  await p.waitForTimeout(400);
  db = await h.db();
  h.expect(db.properties.find((x) => x.id === pr.id).contactIds.includes("pp-c1-2"), "Tom is a person of this property");
  await h.expectText(/Tom Mitchell/, "person in the list");
  // a person of the property is a card with its own call and SMS buttons (06 «Серия B», B2)
  const tom = p.getByTestId("property-person-pp-c1-2").locator("visible=true");
  await tom.waitFor({ timeout: 5000 });
  h.expect((await tom.getByRole("button", { name: /^Позвонить: / }).count()) === 1, "Tom's card: call button");
  h.expect((await tom.getByRole("button", { name: /^SMS: / }).count()) === 1, "Tom's card: SMS button");
  await h.shot("property-card");

  // a task and a note of the property; empty documents and files say so
  await h.go(card);
  await prow("Задачи");
  await h.click("Новая задача");
  await h.sheet().getByPlaceholder(/перезвонить/).fill("Fix the side gate latch");
  await h.sheet().getByRole("button", { name: "Сохранить", exact: true }).click();
  await p.waitForTimeout(400);
  db = await h.db();
  h.expect(db.tasks.some((x) => x.subjectType === "property" && x.subjectId === pr.id && x.title === "Fix the side gate latch"), "task of the property saved");
  await h.expectText(/Fix the side gate latch/, "task in the list");
  await h.go(card);
  h.expect(/\b1$/.test((await p.getByTestId("property-rows").getByRole("button", { name: "Задачи", exact: true }).innerText()).trim()), "row «Задачи» counts the open task");
  // notes of a property: codes go to "Access" (shown to the tech only on the day of the visit), not to notes
  await prow("Заметки");
  await h.expectText(/Код ворот и пароли пишите в поле «Доступ»/, "notes: access hint on a property");
  await h.go(card);
  await prow("Сметы");
  await h.expectText(/Смет нет/, "no estimates yet");
  await h.go(card);
  await prow("Файлы");
  await h.expectText(/Фото с визитов появятся здесь/, "no photos yet");
  await h.go(card);
  await prow("История");
  // #4503: a new address's history starts with «Адрес добавлен · кто»
  await h.expectText(/Здесь пока ничего не было|Заметка|Адрес добавлен/, "history opens");
  await p.getByRole("button", { name: /^Назад/ }).last().click();
  await p.waitForTimeout(600);
  h.expect(p.url().endsWith(card), `back from a row's list → the property (${p.url()})`);

  // a tech with no visit here today or tomorrow does not see the code, but sees the notes
  await p.evaluate(() => localStorage.setItem("octo.role.v1", JSON.stringify("tech")));
  await h.go(`/property/${pr.id}`);
  await h.expectText(/Dog in the yard/, "tech sees access notes");
  await h.expectText(/Код покажется в день визита и накануне/, "tech: code hidden without a visit");
  h.expect((await p.getByText(/#4242/).count()) === 0, "tech: no code on the screen");
};
