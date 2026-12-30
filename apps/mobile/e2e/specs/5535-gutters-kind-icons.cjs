/**
 * e2e 5535 — the gutter and downspout kinds (#5538, founder 30.12: «Straight face K style Half round Traditional box», «Значки вариант А»).
 * Every view.
 * - С1: «Новый чертёж» offers four gutter kinds (no Euro), «Box» is «Traditional Box»; four downspout kinds, each with its own drawing;
 * - С2: a gutter drawn as Euro before opens, its window is titled «Euro» and offers it as the chosen one, next to the four;
 * - С3: «Настройки Gutters → Gutter»: Euro is not among the forms.
 * Finds things by testID / stored elements; waits on what it checks.
 */
const { skipLength, enableGutters, pickAttr, openProps, attrKeys, attrShown } = require("../gutters.cjs");
const setRole = (h, r) => h.page.evaluate((x) => localStorage.setItem("octo.role.v1", JSON.stringify(x)), r);
const KEY = "octo.db.v5";

exports.askNew = true;

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const drawings = (id) => p.getByTestId(id).locator("visible=true").first().locator("svg").evaluateAll((all) => all.map((s) => [...s.querySelectorAll("path")].map((x) => x.getAttribute("d")).join()));
  const runs = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind === "run"), KEY);

  await h.go("/today");
  await setRole(h, "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });

  // С1
  await h.go("/module/gutters/draw");
  await tid("draw-ask").waitFor({ timeout: 8000 });
  const gutters = (await attrKeys(p, "open-profile")).filter((k) => k !== "@later");
  h.expect(gutters.join() === "k,half_round,fascia,box", `С1: four gutter kinds, no Euro: ${gutters.join()}`);
  h.expect(/Traditional Box/.test(await tid("open-profile-box").innerText()), "С1: the box gutter is «Traditional Box»");
  for (const [field, n] of [["open-profile", 4], ["open-ds-kind", 4]]) {
    const d = await drawings(field);
    h.expect(d.length >= n && new Set(d).size >= n, `С1: ${field} — each kind has its own drawing (${d.length})`);
  }
  await pickAttr(p, "open-profile", "box");
  await h.shot("ask-gutter");
  await tid("open-ds-color").scrollIntoViewIfNeeded();
  await h.shot("ask-downspout");
  await pickAttr(p, "open-size", "6");
  await pickAttr(p, "open-color", "white");
  await pickAttr(p, "open-ds-kind", "roundRibbed"); // i18n-old: ok
  await pickAttr(p, "open-ds-size", "3");
  await pickAttr(p, "open-ds-color", "@run");
  await tid("draw-ask-start").getByRole("button").click();
  await p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="draw-ask"]')].some((e) => e.getClientRects().length > 0), null, { timeout: 5000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.35, x0 = b.x + b.width * 0.15, x1 = b.x + b.width * 0.6;
  await p.mouse.move(x0, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(x0 + ((x1 - x0) * i) / 12, y);
  await p.mouse.up();
  await skipLength(p);
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => e.kind === "run" && e.attrs.profile === "box"), KEY, { timeout: 8000 });
  const url = new URL(p.url());
  h.expect(!!url.searchParams.get("m"), `the address names the measurement (${p.url()})`);

  // С2: a drawing of before with a Euro gutter
  await h.go("/today");
  await p.evaluate((k) => {
    const raw = JSON.parse(localStorage.getItem(k));
    for (const e of raw.db.moduleData.gutters.elements) if (e.kind === "run") e.attrs.profile = "euro";
    localStorage.setItem(k, JSON.stringify(raw));
  }, KEY);
  await h.go(`${url.pathname}${url.search}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="draw-svg"] line:not([id^=halo])').length > 0, null, { timeout: 8000 });
  await openProps(p, { force: true });
  await tid("attr-panel").first().waitFor({ timeout: 5000 });
  await tid("attr-kind-open").first().waitFor({ timeout: 8000 }); // the window of the picked gutter (beside the canvas at 820 / 1280)
  await tid("attr-kind-open").first().getByRole("button").click();
  await tid("attr-kind-page").first().waitFor({ timeout: 5000 });
  await tid("attr-profile").first().waitFor({ timeout: 5000 });
  const offered = await attrKeys(p, "attr-profile");
  h.expect(offered.join() === "k,half_round,fascia,box,euro", `С2: its own Euro is offered next to the four: ${offered.join()}`);
  h.expect(/Euro/.test(await attrShown(p, "attr-profile")), "С2: Euro is the chosen one");
  h.expect((await runs()).every((r) => r.attrs.profile === "euro"), "С2: opening it changes nothing");
  await require("../settle.cjs").settle(p, { quietMs: 400 });
  await h.shot("euro");

  // С3
  await h.go("/module/gutters/settings-gutter");
  await tid("gset-page-gutter").waitFor({ timeout: 8000 });
  await h.shot("settings");
  await tid("gset-offer-shapes").click();
  await tid("gset-shapes-sheet").waitFor({ timeout: 5000 });
  h.expect((await tid("gset-profiles-euro").count()) === 0, "С3: Euro is not among the forms");
  h.expect(/Traditional Box/.test(await tid("gset-profiles-box").innerText()), "С3: «Traditional Box»");
  await require("../settle.cjs").settle(p, { quietMs: 400 });
  await h.shot("settings-forms");
};
