/**
 * #5693: a screen under the open one is not drawn again at every write — with 300 leads it froze the phone for 1,5 s while
 * typing in an estimate. It is drawn with what is current the moment one comes back to it.
 * - the leads list → a lead; the lead's name changes (written by another window, as any write does);
 * - the lead in front shows the new name at once; the list under it still holds the old one;
 * - «назад»: the list shows the new name.
 * On 1280 the lead is a panel inside the list's own screen — nothing is behind, not this spec's case.
 * Finds things by testID and the names themselves; waits on what it checks.
 */
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  // how many elements of the page hold the text, the hidden screens' too
  const held = (name) => p.evaluate((n) => [...document.querySelectorAll("div, span")].filter((e) => e.children.length === 0 && e.textContent === n).length, name);
  if (h.layout.width >= 1280) return;
  await h.go("/leads");
  const state = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  const lead = state.db.leads.find((l) => l.status === "new");
  const was = lead.name, now = "Renamed Behind";
  await p.getByText(was, { exact: true }).locator("visible=true").first().click();
  await tid("lead-screen-sections-estimates").waitFor({ timeout: 8000 });
  h.expect((await held(was)) > 0, "the list and the lead show the name");
  lead.name = now;
  await h.seedFromOtherWindow(DB_KEY, state);
  await p.getByText(now, { exact: true }).locator("visible=true").first().waitFor({ timeout: 8000 });
  h.expect((await held(was)) > 0, "the list under the lead is not drawn again: it still holds the old name");
  await p.goBack();
  await p.getByText(now, { exact: true }).locator("visible=true").first().waitFor({ timeout: 8000 });
  await p.waitForFunction((n) => ![...document.querySelectorAll("div, span")].some((e) => e.children.length === 0 && e.textContent === n && e.getClientRects().length), was, { timeout: 5000 });
};
