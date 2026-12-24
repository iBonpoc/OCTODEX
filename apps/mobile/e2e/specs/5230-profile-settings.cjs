/**
 * #5230 PR 3 (docs/specs/87-more-menu.md §3, §5 п.3; С6 for this screen): «Профиль и настройки» is one screen.
 * - «Ещё» has no «Настройки приложения» row; the profile card opens the screen, «‹ Ещё» and «?» are there;
 * - account, signature (a row), role, look and language, about (the version once, no documents and help), delete — the last;
 * - «назад» from my signature and from deleting the account returns to it; the old address /settings still opens it.
 */
exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.locator(`[data-testid="${id}"]:visible`).last();
  const count = (id) => p.locator(`[data-testid="${id}"]:visible`).count();
  const path = () => new URL(p.url()).pathname;
  const at = async (where, what) => {
    await p.waitForURL((u) => u.pathname === where, { timeout: 8000 });
    h.expect(path() === where, `${what} (${path()})`);
  };

  await h.go("/more");
  await vis("more-screen").waitFor({ timeout: 8000 });
  h.expect((await count("more-settings")) === 0, "no «Настройки приложения» row in «Ещё»"); // i18n-old: ok — the removed row
  await vis("more-profile").click();
  await at("/settings/profile", "the profile card opens the screen");
  await vis("about-brand").waitFor({ timeout: 8000 });
  await h.expectText(/Профиль и настройки[\s\S]*Имя[\s\S]*Аккаунт[\s\S]*Моя подпись для договоров[\s\S]*Роль[\s\S]*Вид и язык[\s\S]*О приложении[\s\S]*Для проверки[\s\S]*Удалить учётную запись/, "one screen, in order");
  if (h.layout.width < 820) h.expect((await vis("hdr-parent").innerText()).includes("Ещё"), "«‹ Ещё» in the header");
  h.expect((await p.getByRole("button", { name: "Справка: Профиль и настройки", exact: true }).locator("visible=true").count()) === 1, "«?» at the title");

  // the version once, the documents and help are in «Помощь и поддержка»
  const text = await h.text();
  h.expect((text.match(/Версия \d+\.\d+\.\d+ · сборка/g) || []).length === 1, "the version once");
  h.expect((await count("about-version")) === 0, "no second version line");
  const about = await vis("settings-about").innerText();
  for (const s of ["Условия использования", "Политика конфиденциальности", "Помощь и поддержка"]) h.expect(!about.includes(s), `about: no «${s}»`);
  await h.shot("screen");

  // signature → back
  await vis("profile-signature").getByRole("button").click();
  await at("/estimate/signature", "the signature row opens my signature");
  // a phone: «‹ Родитель» or the arrow of a form; from 820 also the trail
  const back = () => p.locator('[data-testid="hdr-parent"]:visible, [data-testid="hdr-back"]:visible, [data-testid="crumb-/settings/profile"]:visible').last();
  await back().click();
  await at("/settings/profile", "back from the signature");

  // delete account → back
  await vis("settings-delete-account").getByRole("button").click();
  await at("/settings/delete-account", "the last row opens deleting the account");
  await back().click();
  await at("/settings/profile", "back from deleting the account");

  // direct addresses
  await h.go("/estimate/signature");
  await back().click();
  await at("/settings/profile", "a typed signature address: back to the screen");
  await h.go("/settings");
  await at("/settings/profile", "the old address opens the screen");
  await vis("about-brand").waitFor({ timeout: 8000 });
};
