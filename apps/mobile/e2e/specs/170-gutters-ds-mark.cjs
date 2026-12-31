/**
 * e2e 170 — водосток на холсте и продолжение линии (просьба основателя 08.11; docs/specs/33-gutters-canvas.md П20.11).
 * Every view.
 * - a downspout put on a gutter: «D1 · 10′» beside its mark (#5521); picked — its fittings under it in words (#5149; a corrugated one by default 3 × A → «3 elbow A»; a plain one buys none: its bends as the estimate says them, «Гиб по месту × 3», #5521);
 * - elbows by style in the panel: B +1 → «3 elbow A · 1 elbow B», A −1 → «2 elbow A · 1 elbow B»; v43: «Колено A · 60° ⌄ · − n +» (the angle is written only when it is not 75°),
 *   «Смещение B» is its own row, the downspout's own storey («Этаж») and the height line under the row («Высота 10 ft» / «Высота 20 ft»);
 * - dragged by the finger, it slides along its run (the store's atIn changes, it stays on the run);
 * - «Желоб»: a plain drag from a free end → a new gutter from that end (a corner). A LONG press on an end takes it instead
 *   (docs/specs/33-gutters-canvas-ideas.md П35, founder 12.11: replaces «a long press on an end = a new line» of 08.11; e2e 292, 295).
 * Finds things by id / testID; waits on what it checks.
 */
const { pickDsKind, pickAttr, skipLength, canvasAt, winSave, enableGutters, DS_MARK, pickTool } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const wide = h.layout.width > 390;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const svg = () => p.getByTestId("draw-svg").first();
  const waitFor = async (ok, what, tries = 40) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await p.waitForTimeout(150); v = await ok(); }
    h.expect(!!v, what);
  };
  const drag = async (a, b, holdMs = 0) => {
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    if (holdMs) await p.waitForTimeout(holdMs);
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12);
    await p.mouse.up();
    await skipLength(p);
    await p.waitForTimeout(200);
  };
  // the words over the downspouts, a word's rows joined (#5149)
  // (#5546: its name stays where it stood, its feet and fittings — about it or by the mark)
  const dsRows = () => svg().locator('[id^="lbl-ds:"] text, [id^="lbl-fit:"] text').evaluateAll((ts) => ts.map((x) => (x.textContent || "").replace(/\u00a0/g, " ").trim()));
  const dsWords = async () => [(await dsRows()).filter((x) => !/^(D1|10′|D1 · 10′)$/.test(x)).join(" · ")].filter(Boolean);
  const texts = () => svg().locator("text").evaluateAll((ts) => ts.map((t) => (t.textContent || "").trim()));
  const g = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || [], KEY);
  const live = async (kind) => (await g()).filter((e) => e.kind === kind && !e.deletedAt);
  const step = async (style, sign) => {
    await tid(`attr-elbow-${style}`).getByRole("button", { name: new RegExp(`${sign === 1 ? "\\+" : "−"}1$`) }).click();
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitFor(async () => /^Без срока/.test((await tid("module-gutters-status").innerText()).trim()), "trial on");
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.35;
  const x0 = b.x + b.width * 0.12, x1 = b.x + b.width * 0.5;
  await drag([x0, y], [x1, y]);
  await waitFor(async () => (await live("run")).length === 1, "one gutter");

  // a downspout: «D1 · 10′» beside it; a plain one is bent on site by default — its 3 bends beside it in the words of the estimate («Расход v2» §2.1 п.6; #5521 review: it said
  // «3 elbow A» while its window said Elbow A 0)
  await pickTool(p, "ds");
  await p.mouse.click(x0 + (x1 - x0) * 0.3, y + 2);
  await waitFor(async () => (await svg().locator(DS_MARK).count()) === 1, "a downspout mark");
  await waitFor(async () => /^(D1 · 10′|D1.* 10′.*|10′.*D1)$/.test((await dsRows()).join(" ")), "«D1 · 10′» beside the mark: its number and its length");
  await waitFor(async () => (await dsWords()).some((w) => w === "Гиб по месту × 3"), `a plain one: its bends beside it, «Гиб по месту × 3» (${(await texts()).join(" ")})`);

  // elbows by style
  // the menu opened by itself when it was put (founder 09.11)
  if (!wide) await tid("attr-panel").waitFor({ timeout: 5000 });
  await pickDsKind(p, "rectRibbed");
  await waitFor(async () => (await live("downspout"))[0]?.attrs?.dsStyle === "corrugated", "the store: corrugated");
  await waitFor(async () => (await dsWords()).some((w) => w === "3 elbow A"), "a corrugated one: its default fittings beside it, «3 elbow A»");
  await tid("attr-elbow-qty").waitFor({ timeout: 5000 });
  await step("B", 1);
  await waitFor(async () => (await dsWords()).some((w) => w === "3 elbow A · 1 elbow B"), "B +1 → «1 elbow B»");
  await step("A", -1);
  await waitFor(async () => (await dsWords()).some((w) => w === "2 elbow A · 1 elbow B"), "A −1 → «2 elbow A»");
  await waitFor(async () => {
    const ds = (await live("downspout"))[0];
    return JSON.stringify(ds?.attrs?.elbows) === JSON.stringify([{ style: "A", qty: 2 }, { style: "B", qty: 1 }]);
  }, "the store: A 2, B 1");
  // v43 PR C: «Elbow A · 75° ⌄ · − n +» — the angle of a style, written only when it is not 75°; «Offset B» is its own row
  await pickAttr(p, "attr-elbow-A-angle", "60");
  await waitFor(async () => JSON.stringify((await live("downspout"))[0]?.attrs?.elbows) === JSON.stringify([{ style: "A", qty: 2, angle: 60 }, { style: "B", qty: 1 }]), "the store: A 2 at 60°, B 1 at 75° (no angle written)");
  await tid("attr-offset-B-qty").getByRole("button", { name: /\+1$/ }).click();
  // the values of the count rows are read whole on every width (K2 #2662: «Свой» was cut to «С…» in the 360 column)
  const cuts = await p.evaluate(() => [...document.querySelectorAll('[data-testid="attr-elbow-A-angle-button"], [data-testid="attr-offset-B-len-button"]')].filter((b) => b.getBoundingClientRect().width > 0).map((b) => [b, ...b.querySelectorAll("*")].some((n) => n.scrollWidth > n.clientWidth + 1)));
  h.expect(cuts.length >= 2 && !cuts.some(Boolean), "a count row's value is not cut («75°», «2″» whole)");
  await waitFor(async () => JSON.stringify((await live("downspout"))[0]?.attrs?.offsets) === JSON.stringify([{ lengthIn: 2, qty: 1, style: "B" }]), "the store: one 2″ offset of style B");
  // v43 PR D: the downspout's own storey — the pipe's length follows it; written only when it differs from the gutter's
  // the height by the storey is said in the empty «Своя высота» field (#3090: no line of its own under it)
  const auto = () => tid("attr-ds-length").innerText(); // the storey's height is said under the empty field (#5481)
  await waitFor(async () => /\b10$/.test((await auto()) || ""), "the empty own height: 10 by the gutter's storey");
  await pickAttr(p, "attr-ds-story", "2");
  await waitFor(async () => (await live("downspout"))[0]?.attrs?.story === 2, "the store: the downspout's own storey 2");
  await waitFor(async () => /\b20$/.test((await auto()) || ""), "the empty own height: 20 (by the storeys, no sticks)");
  await pickAttr(p, "attr-ds-story", "1");
  await waitFor(async () => (await live("downspout"))[0]?.attrs?.story === undefined, "the store: back to the gutter's storey — no key written");
  await h.shot("ds");
  await winSave(p); // the window's own «Сохранить» (DS §7.3, #2412 PR3): its edits kept

  // drag the downspout along its run
  await waitFor(async () => (await tid("attr-panel").count()) === 0, "the downspout's menu is closed");
  const at0 = (await live("downspout"))[0].geom.atIn;
  const mark = await svg().locator(DS_MARK).first().boundingBox();
  const c = [mark.x + mark.width / 2, mark.y + mark.height / 2];
  await canvasAt(p, c[0], c[1]); // nothing of the closed menu over the mark any more
  await drag(c, [x0 + (x1 - x0) * 0.8, y + 20], 650); // held first: on 1280 the saved window lets go of it (#5521)
  await waitFor(async () => (await live("downspout"))[0].geom.atIn > at0 + 12, "dragged: further along the run");
  h.expect((await live("run")).length === 1, "dragging a downspout draws no line");
  h.expect((await live("downspout")).length === 1, "dragging a downspout puts no second one");
  const mark2 = await svg().locator(DS_MARK).first().boundingBox();
  h.expect(Math.abs(mark2.y + mark2.height / 2 - y) < 6, "it stays on the run (not where the finger went)");

  // a plain drag from the free right end → a new gutter from it (with «Желоб»; «Выбрать» is gone, #687). Not a long press: that takes the end (П35)
  await pickTool(p, "line");
  await drag([x1, y], [x1, y + b.height * 0.25]);
  await waitFor(async () => (await live("run")).length === 2, "a drag from an end: a new gutter from it");
  await waitFor(async () => (await svg().locator('[id^="c:"]').count()) === 1, "a corner where it starts");
};
