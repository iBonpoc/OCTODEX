/**
 * e2e 3928 — #3928 (09.12.2026): on the site, with the animations on, the length window opened with the focus on the backdrop
 * («Закрыть»), not in the feet: the window fades in, the field was hidden at its autoFocus. Spec 72 С6: the focus in the feet, its
 * number selected (a digit typed replaces it). Runs with the animations ON (the page asks for no reduced motion — the one spec that does,
 * test/e2eMotion.test.ts knows it by name); every view (820/1280 — the sheet).
 */
const { enableGutters } = require("../gutters.cjs");
const { settle } = require("../settle.cjs");
const KEY = "octo.db.v5";
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  // the animations on, as on the site and the phone (every other spec runs with reduced motion); before the first load
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.42;
  await p.mouse.move(b.x + b.width * 0.08, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.08 + (0.32 * i) / 12), y);
  await p.mouse.up();
  await tid("quick-length").waitFor({ timeout: 5000 });
  // С6: the feet have the focus once the window is up (the backdrop never keeps it)
  const inFeet = () => document.activeElement?.tagName === "INPUT" && !!document.activeElement.closest('[data-testid="quick-length-ft"]');
  await p.waitForFunction(inFeet, null, { timeout: 5000 }).catch(async () => {
    throw new Error("С6: the feet field has no focus: " + (await p.evaluate(() => document.activeElement?.outerHTML?.slice(0, 160))));
  });
  // …and keeps it (the Modal's focus trap comes late — it must not take it back)
  await settle(p); // the window has faded in and stands still: the focus trap has had its turn
  h.expect(await p.evaluate(inFeet), "С6: the feet field still has the focus after the window is up");
  // the number selected: a digit typed replaces it
  await p.keyboard.type("27");
  const v = await tid("quick-length-ft").locator("input").inputValue();
  h.expect(v === "27", `С6: the number was selected — typing «27» gives «27» (got «${v}»)`);
  await h.shot("focus");
};
