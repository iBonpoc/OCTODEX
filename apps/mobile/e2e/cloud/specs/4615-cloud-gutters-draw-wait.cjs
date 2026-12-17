/**
 * e2e 4615 — a measurement opened straight by its address on a phone that has not read the company yet (#4615, from #811 / PR #4614;
 * rule 6), against a real Supabase. The company's read is held (page.route) the way a slow network holds it:
 * - while the measurement is not read, the canvas says so («Загружаем замер…», DS §13.2) — not the false «Модуль не подключён ·
 *   Подключить» it showed before (#4615); a stroke draws nothing (the canvas has no view before the read, #4614);
 * - the read comes: the measurement's own drawing is on the canvas, whole, and the server's measurement is untouched.
 */
const { signIn, waitRows } = require("../signIn.cjs");
const { enableGutters, skipLength } = require("../../gutters.cjs");

exports.run = async (h, { seed, admin }) => {
  const p = h.page;
  const a1 = seed.users.a1;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const svg = () => p.getByTestId("draw-svg").first();
  const runs = () => svg().locator("line:not([id^=halo])").count();
  const { waited } = require("../../sheet.cjs");
  const { settle } = require("../../settle.cjs");
  /** waits on the page itself (no fixed sleeps, test/e2eWaitGuard): `fn` runs in the browser */
  const until = async (fn, arg, what, timeout = 10_000) => h.expect(await waited(p.waitForFunction(fn, arg, { timeout })), what);
  /** the drawn gutters on the canvas (its svg lines, not their halos), in the browser */
  const runsIs = (n) => (k) => {
    const svg = [...document.querySelectorAll('[data-testid="draw-svg"]')].find((e) => e.getClientRects().length > 0);
    return (svg ? svg.querySelectorAll("line:not([id^=halo])").length : 0) === k;
  };
  const shown = (id) => (x) => [...document.querySelectorAll(`[data-testid="${x}"]`)].some((e) => e.getClientRects().length > 0);
  const stroke = async (at) => {
    const b = await p.getByTestId("draw-surface").first().boundingBox();
    const y = b.y + b.height * at, a = [b.x + b.width * 0.25, y], z = [b.x + b.width * 0.7, y];
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((z[0] - a[0]) * i) / 12, y);
    await p.mouse.up();
  };
  const idInUrl = () => new URL(p.url()).searchParams.get("m");

  await signIn(h, a1);
  // the trial on — the server has it
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitRows(admin, `company_modules?select=module_key,enabled&company_id=eq.${a1.companyId}&module_key=eq.gutters`, (r) => r.length === 1 && r[0].enabled, "the Gutters trial");

  // one measurement with one gutter, on the server
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 10_000 });
  // a new drawing asks first which gutter (#4153; the cloud company has the setting on): a size, then «Начать»
  await tid("draw-ask").waitFor({ timeout: 10_000 });
  await tid("draw-ask-size-pick-button").click();
  const size5 = p.locator('[data-testid="draw-ask-size-pick-5"], [data-testid="draw-ask-size-pick-picker-5"]').locator("visible=true").first();
  await size5.waitFor({ timeout: 5_000 });
  await size5.click();
  await tid("draw-ask-start").getByRole("button").click();
  await until((x) => ![...document.querySelectorAll(`[data-testid="${x}"]`)].some((e) => e.getClientRects().length > 0), "draw-ask", "the question of a new drawing is answered");
  await stroke(0.42);
  await skipLength(p);
  await until(runsIs(), 1, "one gutter drawn");
  await until(() => new URL(location.href).searchParams.has("m"), null, "the address names the measurement");
  const m1 = idInUrl();
  // the gutter and the downspout the company puts by itself (#1246): however many, the server has them
  const q = `gutter_measurement_elements?select=id&measurement_id=eq.${m1}&deleted_at=is.null`;
  await waitRows(admin, q, (r) => r.length >= 1, "the measurement's gutter");
  // the queue has sent every write (the phone's outbox is empty), then the server's count is the measurement's
  await until(() => Object.keys(localStorage).filter((k) => k.startsWith("octo.outbox")).every((k) => JSON.parse(localStorage.getItem(k) || "[]").length === 0), null, "every write sent", 20_000);
  const els = (await admin(q)).length;

  // a phone that has not read the company: its copy gone (written from a page where the app does not run — signIn.cjs seedOutbox)
  await p.goto(new URL("/favicon.ico", p.url()).href);
  await p.evaluate(([k]) => localStorage.removeItem(k), [`octo.cloud.v1.${a1.companyId}.${a1.userId}`]);
  // the company's read is held until the test lets it go
  let release = () => {};
  const gate = new Promise((r) => (release = r));
  // only the company's own read (its tables by company_id): the sign-in and the person's memberships pass, the app starts
  const hold = async (route) => {
    const r = route.request();
    if (r.method() !== "GET" || !/[?&]company_id=eq\./.test(r.url())) return route.continue().catch(() => {});
    await gate;
    return route.continue().catch(() => {});
  };
  await p.route("**/rest/v1/**", hold);
  await h.go(`/module/gutters/draw?m=${m1}`);

  // not read yet: a stroke on the canvas draws nothing (it would be gone at the read), and the canvas says it waits
  await until(shown(), "draw-surface", "the canvas is shown");
  const waiting = tid("draw-loading");
  // the card comes after `spinnerDelayMs` (DS Б12): by then the canvas is laid out, as a person would start
  await until(shown(), "draw-loading", "«Загружаем замер…» while the company is on its way");
  await stroke(0.6).catch(() => {});
  await settle(p);
  h.expect((await runs().catch(() => 0)) === 0, "nothing can be drawn before the measurement is read (it would be lost at the read)");
  h.expect(/Загружаем замер/.test(await waiting.first().innerText()), "the waiting words");
  h.expect((await p.getByTestId("draw-toolbar").locator("visible=true").first().getAttribute("aria-disabled")) === "true", "the toolbar is off while waiting (design-review)");
  h.expect((await tid("draw-not-saved").count()) === 0, "not the false «Модуль не подключён» while the company is on its way");
  await h.shot("waiting");

  // the read comes: the measurement's own drawing, whole
  release();
  await until((x) => ![...document.querySelectorAll(`[data-testid="${x}"]`)].some((e) => e.getClientRects().length > 0), "draw-loading", "the waiting state goes once the measurement is read");
  await until(runsIs(), 1, "the measurement's gutter is on the canvas");
  h.expect((await p.getByTestId("draw-toolbar").locator("visible=true").first().getAttribute("aria-disabled")) !== "true", "the toolbar works once read");
  await p.unroute("**/rest/v1/**", hold);
  const rows = await admin(q);
  h.expect(rows.length >= els && els >= 1, `the server's measurement is untouched: ${els}+ elements (${JSON.stringify(rows)})`);
  await h.shot("read");
};
