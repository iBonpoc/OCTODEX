/**
 * #2876: the app role «director» is the owner and the admin alike — the word is of the real role. An invited admin reads
 * «Администратор» in the profile and on «Команда» (his card and the invited admin's); «Владелец» is the owner's card only.
 * «Пригласить» offers «Администратор» (an invitation never makes an owner). Every view.
 */
exports.run = async (h) => {
  const p = h.page;
  await h.go("/team");
  // test data: I am an admin, the company's owner is another person, and one more admin is invited
  await p.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    raw.db.members = raw.db.members.map((m) => (m.id === raw.db.me ? { ...m, isOwner: false } : m));
    raw.db.members.push({ id: "m-own-e2e", name: "Olga Owner", initials: "OO", kind: "employee", roles: ["director", "dispatcher", "tech"], isOwner: true });
    raw.db.members.push({ id: "m-adm-e2e", name: "Ada Invited", initials: "AI", kind: "employee", roles: ["director", "dispatcher", "tech"], email: "ada@example.com", pending: true });
    localStorage.setItem("octo.db.v5", JSON.stringify(raw));
    localStorage.setItem("octo.role.v1", JSON.stringify("director"));
  });
  await h.go("/team");
  const db = await h.db();
  const cards = p.locator('[data-testid="list-card"]');
  const textOf = (name) => cards.filter({ hasText: name }).first().innerText();
  const me = db.members.find((m) => m.id === db.me);
  const mine = await textOf(me.name);
  h.expect(mine.includes("Администратор") && !mine.includes("Владелец"), `my card says «Администратор»: ${mine.slice(0, 200)}`);
  const invited = await textOf("Ada Invited");
  h.expect(invited.includes("Администратор") && !invited.includes("Владелец"), `the invited admin's card: ${invited.slice(0, 200)}`);
  const owner = await textOf("Olga Owner");
  h.expect(owner.includes("Владелец") && !owner.includes("Администратор"), `the owner's card says «Владелец»: ${owner.slice(0, 200)}`);
  await h.shot("team");
  await p.getByRole("button", { name: "Пригласить" }).first().click();
  await p.getByText("Администратор", { exact: true }).locator("visible=true").last().waitFor({ timeout: 5000 });
  await h.go("/settings/profile");
  const field = p.getByTestId("profile-role-button").locator("visible=true").first();
  await field.waitFor({ timeout: 5000 });
  await field.getByText("Администратор", { exact: true }).waitFor({ timeout: 3000 });
  await h.shot("profile");
};
