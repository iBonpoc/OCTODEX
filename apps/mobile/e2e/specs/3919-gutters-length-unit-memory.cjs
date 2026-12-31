/**
 * e2e 3919 — #3919 (crm-review #3915 №5; «Одна ДС» №7, 09.12.2026): the unit picked in the length window is remembered until the
 * canvas is left — the next gutter's window opens in it (no 2 taps per gutter); a canvas opened again starts in the company's format.
 * Spec 72 §4.3 С7в. Every view. Finds things by testID; waits on what it checks.
 */
const { enableGutters, pickTool } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const draw = async (yAt) => {
    const b = await p.getByTestId("draw-surface").boundingBox();
    const y = b.y + b.height * yAt;
    await pickTool(p, "line");
    await p.mouse.move(b.x + b.width * 0.1, y);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.1 + (0.3 * i) / 12), y);
    await p.mouse.up();
    await tid("quick-length").waitFor({ timeout: 5000 });
  };
  const runs = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).length, KEY);
  const apply = async (n) => {
    await tid("quick-length-apply").getByRole("button").click();
    await tid("quick-length").waitFor({ state: "detached", timeout: 5000 });
    await p.waitForFunction(([k, want]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).length === want, [KEY, n], { timeout: 5000 });
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });

  // the first gutter: the company's format (ft + in); «дюймы» picked
  await draw(0.24);
  await tid("quick-length-ft").waitFor({ timeout: 3000 });
  await tid("quick-length-unit").click();
  const inches = p.getByRole("menuitem", { name: "дюймы", exact: true });
  await inches.waitFor({ timeout: 3000 });
  await inches.click();
  await inches.waitFor({ state: "hidden", timeout: 3000 });
  await tid("quick-length-in").waitFor({ timeout: 3000 });
  await apply(1);

  // С7в: the next gutter opens in inches — no feet field, the focus in the inches
  await draw(0.55);
  await tid("quick-length-in").waitFor({ timeout: 3000 });
  h.expect((await tid("quick-length-ft").count()) === 0, "С7в: the second gutter's window opens in inches (no feet field)");
  await p.waitForFunction(() => document.activeElement?.tagName === "INPUT" && !!document.activeElement.closest('[data-testid="quick-length-in"]'), null, { timeout: 5000 });
  await h.shot("second-in-inches");
  await apply(2);
  h.expect((await runs()) === 2, "two gutters drawn");

  // С7в: the canvas opened again — the company's format (ft + in), the unit was never stored
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await draw(0.75);
  await tid("quick-length-ft").waitFor({ timeout: 3000 });
  h.expect((await tid("quick-length-ft").count()) === 1, "С7в: a canvas opened again starts in the company's format (ft + in)");
};
