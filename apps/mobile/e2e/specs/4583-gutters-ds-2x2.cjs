/**
 * e2e 4583 — #495 а (founder 09.11; 17.12 #4583 «А»): a 2×2 downspout. Every view.
 * С1 (spec 33 П49):
 * - a downspout put on a gutter is 2×3 by default (2×2 came first in the list — never the default by that);
 * - its size field offers 2×2; picked and kept — the store has 2×2.
 * Finds things by testID and the stored drawing; waits on what it checks.
 */
const { skipLength, pickAttr, winSave, enableGutters, dsMore, kindFor } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const ds = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).find((e) => !e.deletedAt && e.kind === "downspout") || null, KEY);
  const dsSize = (size) => p.waitForFunction(([k, s]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => !e.deletedAt && e.kind === "downspout" && e.attrs && e.attrs.size === s), [KEY, size], { timeout: 8000 });

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.42;
  const a = [b.x + b.width * 0.15, y], z = [b.x + b.width * 0.6, y];
  await p.mouse.move(a[0], a[1]);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((z[0] - a[0]) * i) / 12, y);
  await p.mouse.up();
  await skipLength(p);
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => !e.deletedAt && e.kind === "run"), KEY, { timeout: 8000 });

  // a downspout on the gutter: 2×3 by default
  await tid("draw-tool-ds").getByRole("button").click();
  await p.mouse.click(a[0] + (z[0] - a[0]) * 0.5, y);
  await tid("attr-panel").first().waitFor({ timeout: 5000 });
  await dsSize("2x3");
  h.expect((await ds()).attrs.size === "2x3", "С1: a new downspout is 2×3, not the first in the list");

  // its size: 2×2 offered, picked, kept
  await dsMore(p);
  await kindFor(p, "attr-ds-size");
  await tid("attr-ds-size").first().waitFor({ timeout: 3000 });
  const name = await pickAttr(p, "attr-ds-size", "2x2");
  h.expect(/2×2/.test(name), `С1: the size field offers 2×2 (${name})`);
  await kindFor(p, "attr-bottom");
  await winSave(p);
  await dsSize("2x2");
  h.expect((await ds()).attrs.size === "2x2", "С1: the downspout is 2×2 in the store");
  await h.shot("ds-2x2");
};
