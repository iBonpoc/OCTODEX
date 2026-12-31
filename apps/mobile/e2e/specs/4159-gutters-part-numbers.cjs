/**
 * e2e 4159 — the numbers of the parts (#4159, founder 10.12: «сверху должно быть написано даунспот номер 3… Не просто цифра 3, а номер.
 * И… должно быть понятно, к какому гаттерсу этот даунспот относится»; spec 72 «Номера деталей» С1–С3). Every view.
 * - С1: every gutter on the canvas says, nearer (#5521), its number with its length («№ 1 · …», «№ 2 · …»);
 * - С2: a gutter's window: under its title the line «Gutter № 1 · <length>»;
 * - С3: the window of the downspout on gutter № 2 is titled «Downspout D2», under it «Gutter № 2 · K-Style 5″ · <length>».
 * Finds things by testID; waits on what it checks.
 */
const { skipLength, enableGutters, doubleTapUntil, pastDoubleTap, dsMore, openProps, winClose } = require("../gutters.cjs");
const { settle } = require("../settle.cjs");
const KEY = "octo.db.v5";
exports.autoDs = true; // every gutter gets its downspout by itself

exports.run = async (h) => {
  const p = h.page;
  const wide = h.layout.width > 390;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const stroke = async (a, b) => { await p.mouse.move(a[0], a[1]); await p.mouse.down(); for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12); await p.mouse.up(); await skipLength(p); };
  const nDs = (n) => p.waitForFunction(([k, n]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind === "downspout").length >= n, [KEY, n], { timeout: 8000 });
  const textIs = (id, src, what) => p.waitForFunction(([id, src]) => [...document.querySelectorAll(`[data-testid="${id}"]`)].some((e) => e.getClientRects().length > 0 && new RegExp(src).test((e.textContent || "").trim())), [id, src], { timeout: 5000 })
    .catch(async () => h.expect(false, `${what} («${await tid(id).first().innerText().catch(() => "?")}»)`));

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();

  // gutter № 1 and its window (С2)
  await stroke([b.x + b.width * 0.12, b.y + b.height * 0.2], [b.x + b.width * 0.85, b.y + b.height * 0.2]);
  await nDs(1);
  if (!wide) await openProps(p);
  await textIs("attr-line-len", "^Gutter №\\s1 · \\S", "С2: the gutter's window says «Gutter № 1 · <length>» under its title");
  await h.shot("run-window");
  if (!wide) await winClose(p);

  // gutter № 2 (С1)
  const y2 = b.y + b.height * 0.45;
  await stroke([b.x + b.width * 0.2, y2], [b.x + b.width * 0.7, y2]);
  await nDs(2);
  // (#5521: far out a gutter says its length alone, its number — nearer: a small house is not a heap of figures)
  await p.mouse.move(b.x + b.width * 0.45, b.y + b.height * 0.2);
  const zoomed = () => p.evaluate(() => [...document.querySelectorAll('[data-testid="draw-svg"] [id^="lbl-len:"]')].filter((t) => /^№/.test(t.textContent || "")).length);
  for (let i = 0; i < 12 && (await zoomed()) < 2; i++) { await p.keyboard.down("Control"); await p.mouse.wheel(0, -60); await p.keyboard.up("Control"); await settle(p); }
  await p.waitForFunction(() => {
    const ts = [...document.querySelectorAll('[data-testid="draw-svg"] text')].map((t) => (t.textContent || "").trim());
    return ts.some((s) => /^№\s1 · \d/.test(s)) && ts.some((s) => /^№\s2 · \d/.test(s));
  }, null, { timeout: 5000 }).catch(() => h.expect(false, "С1: both gutters say their number on the canvas («№ 1 · …», «№ 2 · …»)"));
  await h.shot("canvas");

  // the downspout on gutter № 2 (С3)
  await settle(p);
  const marks = await p.getByTestId("draw-svg").first().locator('[id^="mark-"]').evaluateAll((cs) => cs.map((c) => { const r = c.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
  const near = marks.sort((u, v) => v[1] - u[1])[0]; // the lower gutter's
  await pastDoubleTap(p);
  // (820 / 1280: the panel of gutter № 2 is open beside the canvas already — so wait for the DOWNSPOUT's title, not for any panel)
  await doubleTapUntil(p, near[0], near[1], { fn: (id) => [...document.querySelectorAll(`[data-testid="${id}"]`)].some((e) => e.getClientRects().length > 0 && /^Downspout/.test((e.textContent || "").trim())), arg: wide ? "attr-title" : "sheet-title" }, "the downspout's window opens on two taps");
  if (await tid("attr-ds-more").count()) await dsMore(p);
  await textIs(wide ? "attr-title" : "sheet-title", "^Downspout D2$", "С3: the window is titled «Downspout D2»");
  await textIs("attr-ds-on", "^Gutter №\\s2 · K-Style 5″ · \\d", "С3: under the title — «Gutter № 2 · K-Style 5″ · <length>»");
  await h.shot("ds-window");
};
