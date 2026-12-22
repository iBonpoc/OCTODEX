/**
 * e2e 3583 — #3583 п.1 (audit #3565; the leader's choice Б): with the Gutters module off, the canvas and a measurement's review say so with
 * the shared Banner (DS Б9) and the way to «Подключить». Every view.
 * - the canvas: the Banner «Модуль не подключён · Подключите модуль, чтобы сохранять замеры · Подключить» (not a box of its own); «Подключить» opens the modules;
 * - a measurement's review with the module off: the Banner alone — no «not found · maybe deleted» under it (design-review #3633: a second,
 *   wrong reason);
 * - not the director (a tech): the same Banner without «Подключить» (only the director can switch a module on); its hint says who does
 *   it — «Модуль подключает владелец или администратор», not «Подключите модуль…» (#3808).
 * Finds things by testID; waits on what it checks.
 */
// the module off: since #3615 the demo opens with Gutters on; this spec checks the state before «Подключить»
exports.moduleDemo = "off";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");

  await h.seed("octo.role.v1", "director");
  await h.go("/module/gutters/draw");
  const banner = tid("draw-not-saved-banner").first();
  await banner.waitFor({ timeout: 8000 });
  h.expect(/Модуль не подключён/.test(await banner.innerText()) && /Подключите модуль, чтобы сохранять замеры/.test(await banner.innerText()), "the canvas: «Модуль не подключён · Подключите модуль, чтобы сохранять замеры»");
  h.expect((await tid("draw-not-saved-banner-icon").count()) === 1, "the shared Banner (its status icon), not a box of its own");
  await h.shot("draw");
  await tid("draw-not-saved-banner-action").getByRole("button").click();
  await p.waitForURL(/\/company\/modules/, { timeout: 8000 });

  await h.go("/module/gutters/view?m=e2e3583-none");
  await tid("view-locked").waitFor({ timeout: 8000 });
  h.expect(/Модуль не подключён/.test(await tid("view-locked").innerText()), "the review: «Модуль не подключён»");
  h.expect(!/удалили/.test(await tid("view-not-found").innerText()), "no «maybe deleted» under the banner — one reason");
  await h.shot("view");
  await tid("view-locked-action").getByRole("button").click();
  await p.waitForURL(/\/company\/modules/, { timeout: 8000 });

  // a tech: the same state, no «Подключить» (only the director switches a module on)
  await h.seed("octo.role.v1", "tech");
  await h.go("/module/gutters/draw");
  await tid("draw-not-saved-banner").first().waitFor({ timeout: 8000 });
  h.expect((await tid("draw-not-saved-banner-action").count()) === 0, "a tech: no «Подключить» on the canvas");
  const said = await tid("draw-not-saved-banner").first().innerText();
  h.expect(/Модуль подключает владелец или администратор/.test(said) && !/Подключите модуль/.test(said), `#3808: a tech is told who turns it on (${said.replace(/\s+/g, " ")})`);
  await h.shot("tech");
  await h.go("/module/gutters/view?m=e2e3583-none");
  await tid("view-locked").waitFor({ timeout: 8000 });
  h.expect((await tid("view-locked-action").count()) === 0, "a tech: no «Подключить» on the review");
  const saidView = await tid("view-locked").innerText();
  h.expect(/Модуль подключает владелец или администратор/.test(saidView) && !/Подключите модуль/.test(saidView), `#3808: the review says the same (${saidView.replace(/\s+/g, " ")})`);
};
