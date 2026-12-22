/**
 * #5068: «Команда» is as strict as the server. An admin sees no «Отключить» on another admin, no «Включить снова» on a
 * switched-off admin or owner and no fields on the owner's card — a line says who may; a tech he switches off and back on.
 * The owner does all of it. Every view.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const director = { kind: "employee", roles: ["director", "dispatcher", "tech"] };
  const off = { disabled: true, pending: true };
  await h.go("/team");
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  raw.db.members.push(
    { ...director, id: "m-own", name: "Olga Owner", initials: "OO", isOwner: true, title: "Founder" },
    { ...director, id: "m-adm", name: "Adam Admin", initials: "AA", isOwner: false },
    { ...director, id: "m-adm-off", name: "Vera Away", initials: "VA", isOwner: false, ...off },
    { ...director, id: "m-own-off", name: "Oscar Away", initials: "OA", isOwner: true, ...off },
    { id: "m-tech-off", name: "Tom Away", initials: "TA", kind: "employee", roles: ["tech"], isOwner: false, ...off },
  );
  const as = async (isOwner) => {
    await h.seed("octo.db.v5", { ...raw, db: { ...raw.db, members: raw.db.members.map((m) => (m.id === raw.db.me ? { ...m, isOwner } : m)) } });
    await h.go("/team");
  };
  const sheet = p.getByTestId("member-sheet").locator("visible=true");
  const open = async (name) => {
    await p.locator('[data-testid="list-card"]:visible').filter({ hasText: name }).first().click();
    await sheet.waitFor({ timeout: 5000 });
  };
  const button = (name) => sheet.getByRole("button", { name, exact: true });
  const title = sheet.getByPlaceholder("Должность (под подписью)");
  const says = (text) => sheet.getByText(text, { exact: true }).waitFor({ timeout: 3000 });
  const none = async (loc, what) => h.expect((await loc.count()) === 0, what);

  // I am an admin
  await as(false);
  await open("Adam Admin");
  await says("Отключить администратора может только владелец. Попросите его.");
  await none(button("Отключить"), "admin → admin: no «Отключить»");
  h.expect((await title.count()) === 1, "admin → admin: the title is his to edit");
  await h.shot("admin-to-admin");
  await pressEscUntilClosed(p);
  await open("Olga Owner");
  await says("Данные и доступ владельца меняет только владелец.");
  await says("Должность (под подписью): Founder");
  await none(title, "admin → owner: no fields");
  await none(button("Сохранить"), "admin → owner: no «Сохранить»");
  await none(button("Отключить"), "admin → owner: no «Отключить»");
  await h.shot("admin-to-owner");
  await pressEscUntilClosed(p);
  for (const name of ["Vera Away", "Oscar Away"]) {
    await open(name);
    await says("Включить снова может только владелец. Попросите его.");
    await none(button("Включить снова"), `admin → ${name}: no «Включить снова»`);
    if (name === "Vera Away") await h.shot("admin-to-admin-off");
    await pressEscUntilClosed(p);
  }
  await open("Ivan Sokolov");
  await button("Отключить").waitFor({ timeout: 3000 });
  await pressEscUntilClosed(p);
  await open("Tom Away");
  await button("Включить снова").waitFor({ timeout: 3000 });
  await pressEscUntilClosed(p);
  // my own card: nothing to explain, I edit my title
  await open("Alex Petrov");
  h.expect((await title.count()) === 1, "my own title");
  await none(sheet.getByText(/Отключить/), "nothing about switching myself off");
  await pressEscUntilClosed(p);

  // I am the owner: everything is there
  await as(true);
  for (const name of ["Adam Admin", "Olga Owner"]) {
    await open(name);
    await button("Отключить").waitFor({ timeout: 3000 });
    h.expect((await title.count()) === 1, `owner → ${name}: the fields`);
    await none(sheet.getByText(/только владелец/), `owner → ${name}: no «только владелец»`);
    await pressEscUntilClosed(p);
  }
  for (const name of ["Vera Away", "Oscar Away"]) {
    await open(name);
    await button("Включить снова").waitFor({ timeout: 3000 });
    await pressEscUntilClosed(p);
  }

  // the sheet is open, and in another window I hand the company over to Adam: the fields go at once
  await open("Adam Admin");
  await button("Отключить").waitFor({ timeout: 3000 });
  const other = await p.context().newPage();
  await other.goto(new URL("/favicon.ico", p.url()).href);
  await other.evaluate(() => {
    const now = JSON.parse(localStorage.getItem("octo.db.v5"));
    now.db.members = now.db.members.map((m) => (m.id === now.db.me ? { ...m, isOwner: false } : m.id === "m-adm" ? { ...m, isOwner: true } : m));
    localStorage.setItem("octo.db.v5", JSON.stringify(now));
  });
  await other.close();
  await p.bringToFront();
  await says("Данные и доступ владельца меняет только владелец.");
  await none(title, "the role changed under the open sheet: no fields");
  await none(button("Сохранить"), "the role changed under the open sheet: no «Сохранить»");
  await none(button("Отключить"), "the role changed under the open sheet: no «Отключить»");
};
