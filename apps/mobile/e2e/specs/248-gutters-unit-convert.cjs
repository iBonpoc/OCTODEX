/**
 * e2e 248 — #922: a unit picked in «Длина желоба» shows the SAME length (it was reset to the drawn one). Every view.
 * - 41′ 1″ typed → «м» → 12.522 → «фут + дюйм» → 41′ 1″ again (no loss);
 * - → «мм» → 12522 → «дюймы» → 493;
 * - «Применить» after the round trip, edited nowhere → the gutter is 493″ in the store.
 * Finds things by testID; waits on what it checks.
 */
const { enableGutters, pickTool } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const waitFor = async (ok, what, tries = 40) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await p.waitForTimeout(150); v = await ok(); }
    h.expect(!!v, what);
  };
  const stroke = async (a, b) => {
    await pickTool(p, "line");
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12);
    await p.mouse.up();
  };
  const field = (id) => tid(id).locator("input");
  const pickUnit = async (name) => {
    await tid("quick-length-unit").click();
    const item = p.getByRole("menuitem", { name, exact: true });
    await item.waitFor({ timeout: 3000 });
    await item.click();
    await item.waitFor({ state: "hidden", timeout: 3000 });
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitFor(async () => /^Без срока/.test((await tid("module-gutters-status").innerText()).trim()), "trial on");
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.42;
  await stroke([b.x + b.width * 0.08, y], [b.x + b.width * 0.4, y]);
  await tid("quick-length").waitFor({ timeout: 5000 });

  // #4163: the fields hold the line's own length — the line under them says it
  h.expect(/^Длина с чертежа/.test((await tid("quick-length-note").innerText()).trim()), "#4163: «Длина с чертежа» under the fields");
  await field("quick-length-ft").fill("41");
  await field("quick-length-in").fill("1");
  // #3319 (#3883): metric has fields too — m · cm · mm, cm · mm, one mm field; inches — inches · fraction
  const vals = async (ids) => (await Promise.all(ids.map((i) => field(`quick-length-${i}`).inputValue()))).join("|");
  await pickUnit("м");
  await waitFor(async () => (await vals(["m", "cm", "mm"])) === "12|52|2", "41′ 1″ in metres: 12 m 52 cm 2 mm");
  h.expect(/12 м 52 см 2 мм/.test(await tid("quick-length-tape").getAttribute("data-value")), "the tape says it in metres, not in feet");
  await pickUnit("фут + дюйм");
  await waitFor(async () => (await field("quick-length-ft").inputValue()) === "41" && (await field("quick-length-in").inputValue()) === "1", "…and back: 41′ 1″");
  await pickUnit("см");
  await waitFor(async () => (await vals(["cm", "mm"])) === "1252|2", "in centimetres: 1252 cm 2 mm");
  await pickUnit("мм");
  await waitFor(async () => (await vals(["mm"])) === "12522", "in millimetres: one field, 12522");
  // #4163: typed — no «Длина с чертежа» in any unit (the row «drawn: 12 522 мм» repeating the fields is gone)
  h.expect((await tid("quick-length-note").count()) === 0 && (await tid("quick-length-drawn").count()) === 0, "#4163: typed — no note, no drawn row");
  await pickUnit("дюймы");
  await waitFor(async () => (await vals(["in", "frac"])) === "493|", "in inches: 493");
  await waitFor(async () => /= 41′ 1″/.test(await tid("quick-length-in-eq").innerText()), "under the inches: = 41′ 1″");

  // a wrong part (cm 100 in metres): named at once, «Применить» waits; another unit gives the length in hand back
  await pickUnit("м");
  await field("quick-length-cm").fill("150");
  await tid("quick-length-bad").waitFor({ timeout: 3000 });
  h.expect(await tid("quick-length-apply").getByRole("button").isDisabled(), "«Применить» is dimmed while cm is 150");
  await pickUnit("дюймы");
  await waitFor(async () => (await tid("quick-length-bad").count()) === 0 && (await vals(["in", "frac"])) === "493|", "a unit switch: the length in hand, no warning");

  await tid("quick-length-apply").getByRole("button").click();
  await tid("quick-length").waitFor({ state: "detached", timeout: 5000 });
  await waitFor(async () => (await p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === "run" && !e.deletedAt).map((e) => e.geom.lengthIn), KEY)).includes(493), "the gutter is 493″ in the store");
};
