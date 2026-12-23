/**
 * e2e 391 — #4156 (founder 10.12: «если я нажал на гаттерс и я нажимаю кнопку этажности, то он должен меняться»; it replaces #1608),
 * before it #1569 (founder 14.11: «переключал этажи 1 → 4 → 1 — высветило „водостоков стало пять“, не понял почему»). A corner of two
 * short gutters has one automatic downspout; a gutter is pressed, and the story button goes 1 → 2 → 3 → 4 → 1: both
 * gutters of the corner go together, no downspout comes or goes, one toast «Этаж N · gutter: 2» that grows (no «Downspout стало»);
 * the series is one «Назад»; «Вернуть» takes a press back. Nothing picked — «Эт» is the storey of the next lines (a toast says so):
 * a gutter drawn with the button on 2 is on story 2.
 * Every view. Finds things by testID / stored elements; waits on what it checks (no pauses).
 */
const { skipLength, enableGutters, pressUndo } = require("../gutters.cjs");
const xsStory1 = (xs) => xs.length === 2 && xs.every((e) => Number(e.attrs?.story ?? 1) === 1);
const KEY = "octo.db.v5";

exports.autoDs = true; // about the automatic downspouts (the runner switches them off for the others)

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const svg = () => p.getByTestId("draw-svg").first();
  const els = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt), KEY);
  const waitStored = (fn, arg, what) => p.waitForFunction(fn, arg, { timeout: 8000 }).catch(async () => h.expect(false, `${what}: ${JSON.stringify((await els()).map((e) => ({ kind: e.kind, story: e.attrs?.story, geom: e.geom })))}`));
  const dsCount = (n, what) => waitStored(([k, want]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind === "downspout").length === want, [KEY, n], what);
  const stroke = async (a, b) => {
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12);
    await p.mouse.up();
    await skipLength(p);
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();

  // a corner of two short gutters (well under 40 ft together): one chain, one automatic downspout
  const y = b.y + b.height * 0.3;
  await stroke([b.x + b.width * 0.15, y], [b.x + b.width * 0.45, y]);
  await dsCount(1, "a new gutter has its downspout");
  const caps = await svg().locator('[id^="cap:"]').evaluateAll((gs) => gs.map((g) => { const r = g.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
  const right = caps.sort((u, v) => v[0] - u[0])[0];
  await stroke(right, [right[0], right[1] + 100]);
  await waitStored((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind === "run").length === 2, KEY, "two gutters");
  await dsCount(1, "a corner of two gutters has ONE downspout");

  // #4156 (founder 10.12; it replaces #1608): the story button four times with a gutter pressed — it and the gutter joined to it
  // by the corner go 2 → 3 → 4 → 1 together, the button says the picked one's storey, the one downspout stays; one toast that grows
  h.expect((await tid("draw-selected").count()) === 1, "the gutter just drawn is picked");
  // #5149: drawn, not pressed — «Эт» would be the storey of the next lines (e2e 5149-gutters-draw-bugs С2); the founder's «если я нажал на
  // гаттерс» is a press: the first gutter is tapped
  const first = await svg().locator('[id^="face-"]').first().boundingBox();
  await p.mouse.click(first.x + first.width * 0.4, first.y + first.height / 2);
  const story = tid("draw-story").getByRole("button");
  const runs = () => els().then((xs) => xs.filter((e) => e.kind === "run"));
  const runsOn = (n, what) => waitStored(([k, want]) => { const r = ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind === "run"); return r.length >= 2 && r.slice(0, 2).every((e) => Number(e.attrs?.story ?? 1) === want); }, [KEY, n], what);
  for (const want of [2, 3, 4, 1]) {
    await story.click();
    await p.waitForFunction((n) => [...document.querySelectorAll('[data-testid="draw-story"]')].some((e) => e.offsetParent && (e.textContent || "").includes(String(n))), want, { timeout: 5000 });
    await runsOn(want, `«Эт» → ${want}: both gutters of the corner on story ${want}`);
    h.expect((await els()).filter((e) => e.kind === "downspout").length === 1, `«Эт» → ${want}: still one downspout`);
    const ts = await p.getByTestId("toast-text").locator("visible=true").allInnerTexts();
    h.expect(ts.filter((x) => /Этаж/.test(x)).length === 1 && ts.some((x) => x.includes(`Этаж ${want} · gutter: 2`)), `«Эт» → ${want}: one toast «Этаж ${want} · gutter: 2» (${JSON.stringify(ts)})`);
    h.expect(!ts.some((x) => /Downspout стало|downspouts/i.test(x)), `no toast «Downspout стало N» after the story button (${JSON.stringify(ts)})`);
    // the full circle came back to story 1 (#4175 code-review №3): nothing changed — no «Вернуть» and no step in «Назад»
    if (want === 1) h.expect((await p.getByTestId("toast").locator("visible=true").filter({ hasText: "Этаж 1" }).getByTestId("toast-undo").count()) === 0, "the full circle: the toast «Этаж 1» has no «Вернуть»");
  }
  await h.shot("story-series");
  // the series is ONE step of «Назад»: 2 → 3 → 4 → 1 ended on 1 — go to 3 and back with one «Назад»
  await story.click();
  await story.click();
  await runsOn(3, "«Эт» ×2 → story 3");
  await tid("draw-undo").getByRole("button").click();
  await runsOn(1, "one «Назад» takes the whole series back: story 1");
  // «Вернуть» on the toast takes the press back («Назад» unpicked: the first gutter picked again by a tap on its middle)
  const mid = await svg().locator("line:not([id^=halo]):not([id^=grid])").first().evaluate((l) => { const r = l.getBoundingClientRect(); return [r.x + r.width * 0.4, r.y + r.height / 2]; });
  await p.mouse.click(mid[0], mid[1]);
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="draw-selected"]')].some((e) => e.offsetParent && /Gutter/.test(e.textContent || "")), null, { timeout: 5000 });
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="draw-story"]')].some((e) => e.offsetParent && (e.textContent || "").includes("1")), null, { timeout: 5000 });
  await story.click();
  await runsOn(2, "«Эт» → 2");
  await pressUndo(p, "Этаж 2");
  await runsOn(1, "«Вернуть» puts them back on story 1");
  await dsCount(1, "back on one story: one downspout");

  // nothing picked: «Эт» is the storey of the next lines — a toast says so (no «Вернуть»: the drawing is the same); the gutters stay
  await p.mouse.click(b.x + b.width * 0.85, b.y + b.height * 0.55);
  await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="draw-selected"]')].some((e) => e.offsetParent && /Gutter/.test(e.textContent || "")), null, { timeout: 5000 });
  const n0 = Number(/(\d)/.exec(await tid("draw-story").innerText())[1]);
  const n1 = (n0 % 4) + 1;
  await story.click();
  await p.getByTestId("toast-text").locator("visible=true").filter({ hasText: `Новые линии — этаж ${n1}` }).first().waitFor({ timeout: 5000 });
  h.expect(xsStory1(await runs()), "nothing picked: the gutters stay on story 1");
  if (n1 !== 2) {
    for (let k = n1; k !== 2; k = (k % 4) + 1) await story.click();
  }
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="draw-story"]')].some((e) => e.offsetParent && (e.textContent || "").includes("2")), null, { timeout: 5000 });

  // the button on 2 is for what comes next: a new gutter well apart is on story 2, the two first ones stay on 1
  // above the toast and the summary (they lie over the lower third)
  const y2 = b.y + b.height * 0.6;
  await stroke([b.x + b.width * 0.55, y2], [b.x + b.width * 0.85, y2]);
  await waitStored((k) => { const r = ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind === "run"); return r.length === 3 && r.filter((e) => Number(e.attrs?.story ?? 1) === 2).length === 1; }, KEY, "the new gutter is on story 2");
  await h.shot("new-on-2");
};
