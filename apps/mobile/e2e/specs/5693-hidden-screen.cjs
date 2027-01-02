/**
 * #5693: a screen under the open one is not drawn again at every write — with 300 leads it froze the phone for 1,5 s while
 * typing in an estimate. «Under» means really not seen; a write is another window's here, as any write reaches the screens.
 * С1 (390/820) the leads list → a lead: the lead in front shows the new name at once, the list under it still holds the old one;
 *    «назад»: the list shows the new name, and no frame on the way shows the old one.
 * С2 (every view) a sheet over the list: the list is still the screen in front — it is drawn with the new name at once.
 * С3 (1280) the lead beside the list: both are on screen, both are current.
 * Finds things by testID and the names themselves; waits on what it checks.
 */
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  // how many elements hold the text: all of them (a hidden screen's too), or only the ones seen
  const count = (name, seen) => p.evaluate(([n, s]) => [...document.querySelectorAll("div, span")].filter((e) => e.children.length === 0 && e.textContent === n && (!s || e.checkVisibility({ visibilityProperty: true }))).length, [name, seen]);
  const row = (name) => p.getByText(name, { exact: true }).locator("visible=true").first();
  await h.go("/leads");
  const state = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  const lead = state.db.leads.find((l) => l.status === "new");
  let was = lead.name;
  const rename = async (to) => {
    was = lead.name;
    lead.name = to;
    await h.seedFromOtherWindow(DB_KEY, state);
  };
  await row(was).waitFor({ timeout: 8000 });

  // С2: a sheet over the list
  await p.getByRole("button", { name: /^[^:]+: (Лиды|Leads)$/ }).locator("visible=true").first().click();
  await p.locator('[aria-modal="true"]').last().waitFor({ timeout: 8000 });
  await rename("Renamed Under Sheet");
  await p.waitForFunction((n) => [...document.querySelectorAll("div, span")].some((e) => e.children.length === 0 && e.textContent === n), lead.name, { timeout: 8000 });
  h.expect((await count(was, false)) === 0, "С2: the list under a sheet is drawn with the new name at once");
  await require("../sheet.cjs").pressEscUntilClosed(p);

  await row(lead.name).click();
  await tid("lead-screen-sections-estimates").waitFor({ timeout: 8000 });
  await rename("Renamed Behind");
  await row(lead.name).waitFor({ timeout: 8000 });
  if (h.layout.width >= 1280) {
    // С3: the panel beside the list is one screen — nothing is behind
    await p.waitForFunction((n) => ![...document.querySelectorAll("div, span")].some((e) => e.children.length === 0 && e.textContent === n), was, { timeout: 8000 });
    h.expect((await count(lead.name, true)) >= 2, "С3: the list row and the panel both show the new name");
    return;
  }
  h.expect((await count(was, false)) > 0, "С1: the list under the lead is not drawn again: it still holds the old name");
  // С1: every frame of the way back — the old name is never on screen
  await p.evaluate((n) => {
    window.__stale = 0;
    window.__frames = 0;
    const look = () => {
      window.__frames += 1;
      if ([...document.querySelectorAll("div, span")].some((e) => e.children.length === 0 && e.textContent === n && e.checkVisibility({ visibilityProperty: true }))) window.__stale += 1;
      if (window.__frames < 120) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, was);
  await p.goBack();
  await row(lead.name).waitFor({ timeout: 8000 });
  await p.waitForFunction(() => window.__frames >= 120, null, { timeout: 20000 });
  h.expect((await p.evaluate(() => window.__stale)) === 0, "С1: no frame shows the old name on the way back");
};
