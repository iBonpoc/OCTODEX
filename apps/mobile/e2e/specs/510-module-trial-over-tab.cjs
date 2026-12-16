/**
 * e2e 510 — the module's tab never goes silently (founder 18.11.2026: «Почему у нас исчез модуль… вместо Gutters появилась
 * вкладка „План“»; the 7-day trial ran out). Every view.
 * - a company whose Gutters trial ran out a week ago, never paid (the stored row as the founder's phone had it): the tab is
 *   there — on the phone in the place of «План», at 820/1280 in the side menu; «План» does not take its place;
 * - the tab opens the list with «Пробный период закончился» and why (drafts open, nothing is saved), the director's
 *   «Подключить» leads to «Компания → Модули»; «Модули» says «Пробный период закончился» as before (the trial and the price stay);
 *   a tech sees the same words, without the button;
 * - switched off → the tab goes, «План» is back, «Модули» says «Отключён» (the only way the tab leaves).
 * The stored state is changed on a page where the app does not run (h.seed); waits on what it checks, by testID.
 */
const { enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const wide = h.layout.width > 390;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const tabId = wide ? "side-module-gutters-list" : "tab-module-gutters-list";
  // how many of the testID are seen; the status chip's words
  const seen = (id, n) =>
    p.waitForFunction(([i, want]) => [...document.querySelectorAll(`[data-testid="${i}"]`)].filter((e) => e.getClientRects().length).length === want, [id, n], { timeout: 8000 });
  const status = (re) =>
    p.waitForFunction((src) => {
      // the chip; with the trial over — the banner's title (the card does not repeat it, DS Б9, #2166)
      const vis = (id) => [...document.querySelectorAll(`[data-testid="${id}"]`)].find((x) => x.getClientRects().length);
      const e = vis("module-gutters-status") || vis("module-gutters-banner");
      const banner = !!e && e.getAttribute("data-testid") === "module-gutters-banner";
      return !!e && new RegExp(banner ? src.replace(/^\^|\$$/g, "") : src).test((e.textContent || "").trim());
    }, re.source, { timeout: 8000 });
  const tabIds = () => tid("tab-bar").locator('[data-testid^="tab-"]').evaluateAll((xs) => xs.map((x) => x.getAttribute("data-testid")));

  // switched on once, then the stored row is made the founder's: the trial ran out a week ago, no payment
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await status(/^Без срока/);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.seed("e2e.510.left", 1); // off the app: it has written its own copy as it left
  const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const g = raw.db.company.modules.gutters;
  g.trialEndsAt = new Date(Date.now() - 7 * 86_400_000).toISOString();
  g.unlimited = false; // #2410: a row with a term, as the founder's cloud phone had it (the demo has none of its own)
  delete g.paidUntil;
  await h.seed(KEY, raw);
  await h.go("/today");
  await tid(wide ? "side-nav" : "tab-bar").waitFor({ timeout: 8000 });

  // the tab is there; «План» does not take its place
  await seen(tabId, 1).catch(() => h.expect(false, "the trial ran out a week ago: the module's tab is still there"));
  if (!wide) {
    const ids = await tabIds();
    h.expect(ids.includes("tab-module-gutters-list") && !ids.includes("tab-plan"), `the module's tab, not «Календарь» (${ids.join(", ")})`);
  }
  await h.shot("tab");

  // the tab opens the list that says why
  await tid(tabId).click();
  await p.waitForURL((u) => u.pathname.endsWith("/module/gutters/list"), { timeout: 8000 });
  await tid("measurements-expired").waitFor({ timeout: 5000 });
  const said = await tid("measurements-expired").innerText();
  h.expect(/Пробный период закончился/.test(said) && /сохранено/.test(said) && /Новое не сохранится/.test(said) && !/оплат/i.test(said), `the screen says the trial is over, the data is there, no payment (#2166) (${said})`);
  await h.shot("expired");

  // a tech: the same words, no button
  await h.seed("octo.role.v1", "tech");
  await h.go("/module/gutters/list");
  await tid("measurements-expired").waitFor({ timeout: 5000 });
  h.expect((await tid("measurements-expired").getByRole("button").count()) === 0, "a tech: the words, no button");
  h.expect(/обратитесь к руководителю/.test(await tid("measurements-expired").innerText()), "a tech: «обратитесь к руководителю» (#2166)");
  await h.seed("octo.role.v1", "director");

  // the director: «Написать нам» (#2166: no payment yet — not «Подключить» to a disabled button); the module's page as before
  await h.go("/module/gutters/list");
  await tid("measurements-expired").waitFor({ timeout: 5000 });
  // from 820 the action is a button; on the phone's compact line the banner itself is the button, its hint says the action
  const act = (await tid("measurements-expired-action").count())
    ? await tid("measurements-expired-action").innerText()
    : await tid("measurements-expired").getAttribute("aria-description").then((x) => x ?? "").catch(() => "");
  const hintSaid = act || (await tid("measurements-expired").innerText());
  h.expect(/Написать нам/.test(hintSaid) || (await tid("measurements-expired").getByRole("button").count()) > 0, `the director: «Написать нам» (${hintSaid})`);
  await h.go("/company/modules/gutters");
  await status(/^Пробный период закончился$/).catch(() => h.expect(false, "«Модули»: «Пробный период закончился», as before"));

  // switched off: the tab goes, «План» is back; «Модули» says «Отключён»
  await tid("module-gutters-disable").getByRole("button").click();
  await tid("module-gutters-disable-yes").click(); // DS Б3: asked in the middle (#3247)
  await status(/^Отключён$/).catch(() => h.expect(false, "switched off: «Отключён»"));
  await h.go("/today");
  await tid(wide ? "side-nav" : "tab-bar").waitFor({ timeout: 8000 });
  await seen(tabId, 0).catch(() => h.expect(false, "switched off: the module's tab goes"));
  if (!wide) {
    const ids = await tabIds();
    h.expect(ids.includes("tab-plan"), `switched off: «Календарь» is back (${ids.join(", ")})`);
  }
};
