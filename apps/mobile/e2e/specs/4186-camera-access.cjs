/**
 * e2e 4186 — no access to the camera (DS А12 «Разрешения», З26): one sheet «Нужен доступ к камере» — one sentence,
 * «Открыть настройки» and «Выбрать из галереи»; never the library silently. Every view.
 * The phone's refusal itself is native (a refused permission is not made in the browser — the route is `photoPickRoute`, unit
 * test `photoPickRoute.test.ts`); here the sheet as the phone shows it, from the showcase («Окна»):
 * - the title and the sentence; both buttons, each in its place;
 * - «Выбрать из галереи» closes the sheet (the library opens after it on the phone).
 * Finds things by testID; waits on what it checks.
 */
const { sheetGone } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/settings/design-system/windows");
  await tid("showcase-camera-access").waitFor({ timeout: 8000 });
  await tid("showcase-camera-access").getByRole("button").click();
  await tid("camera-access").waitFor({ timeout: 5000 });
  h.expect((await h.sheet().innerText()).includes("Нужен доступ к камере"), "the sheet's title says what is missing");
  h.expect(/настройках телефона/.test(await tid("camera-access").innerText()), "one sentence: where to allow it");
  h.expect((await p.getByTestId("camera-access-settings").locator("visible=true").count()) === 1, "«Открыть настройки»");
  h.expect((await p.getByTestId("camera-access-library").locator("visible=true").count()) === 1, "«Выбрать из галереи»");
  await h.shot("sheet");
  await tid("camera-access-library").getByRole("button").click();
  await sheetGone(p);
  h.expect((await p.getByTestId("camera-access").locator("visible=true").count()) === 0, "«Выбрать из галереи» closes the sheet");
};
