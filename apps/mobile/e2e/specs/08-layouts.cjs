/** Every screen (all routes in src/app) at 390 / 820 / 1280 in dark and light: nothing wider than the screen; screenshots in e2e/out. */
const SCREENS = [
  "/today", "/figures/leads?period=month", "/triage", "/leads", "/visits", "/plan", "/messages", "/messages/c-c1", "/calls", "/tasks", "/clients", "/more", "/notifications", "/search?q=mitchell",
  "/lead/l1", "/lead/new", "/client/c1", "/client/files/c1", "/property/p1", "/client/edit?id=c1", "/client/edit", "/client/import", "/client/imports",
  "/module/gutters/draw", "/module/gutters/list", "/module/gutters/start?customer=c1", "/module/gutters/new", "/module/gutters/view", "/module/gutters/settings", "/module/gutters/prices", "/estimate/new?id=e6", "/estimate/e5", "/estimate/signature", "/estimates", "/p/demo0handyman0estimate0000000001", "/f/f00000000000000000000000000000000",
  "/jobs", "/job/j1", "/job/new", "/job/schedule?jobId=j1", "/job/plan?jobId=j2", "/visit/v1",
  "/money", "/finance", "/invoice", "/invoice?f=paid", "/payments", "/reports", "/reports/owed", "/reports/collected?p=all", "/reports/sales", "/reports/sources?p=all", "/reports/categories?p=all", "/invoice/i5", "/receipt/pay5", "/change-order/co-demo-1", "/credit-note/cn-demo-1", "/expense/new", "/expense/x2",
  "/catalog", "/catalog/cat-haul", "/suppliers", "/suppliers/sup-hd", "/purchase-orders", "/purchase-order/po-demo-1", "/company", "/settings/design-system", "/settings/design-system/base", "/settings/design-system/buttons", "/settings/design-system/selectors", "/settings/design-system/windows", "/settings/design-system/notices", "/settings/design-system/motion", "/settings/design-system/haptics", "/settings/design-system/rows", "/settings/design-system/fields", "/settings/design-system/choice", "/settings/design-system/spacing", "/company/profile", "/company/schedule", "/company/leads", "/company/intake", "/company/intake/thumbtack", "/company/payments", "/company/modules", "/company/checklists", "/company/checklist/tpl-job", "/estimate/templates", "/company/licenses", "/company/trades", "/team", "/settings", "/settings/profile", "/settings/trash", "/settings/delete-account", "/auth/trade", "/auth/terms", "/auth/callback", "/legal/terms", "/legal/privacy", "/help", "/auth/invite?token=a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1", "/company/modules/gutters",
];
/** screens that redirect by design: screen → the path it ends on (empty: nothing yet — filled from the first run, #800) */
const REDIRECTS = { "/finance": true, "/settings": true, "/calls": true, "/suppliers": true }; // #3025: /finance → /invoice (one «Деньги»); #5230: /settings → /settings/profile, /calls → /messages?view=calls, /suppliers → /purchase-orders?view=suppliers
/** a screen's words for a record or page that is missing (the app shows them instead of a crash) */
const NOT_THERE = /не найден[аоы]?|не существует|Такого документа нет|not found|doesn't exist|404/i;
/** screens where such words are by design (an empty search, an empty list) */
const NOT_THERE_OK = [
  "/module/gutters/view", // no measurement id: this IS the «не найден» state of the review, and its layout is what is checked
];
/** screens without the app header (public pages) */
const NO_HEADER = [
  "/module/gutters/draw", // the drawing canvas fills the whole screen
  "/p/demo0handyman0estimate0000000001", // public client pages have their own page, not the app's header
  "/f/f00000000000000000000000000000000",
];
/**
 * Screens already on the new list cards (step 10а, docs/specs/06-list-cards.md): also checked for straight edges and equal
 * rows (e2e/cardsAlignment.cjs). Every PR that moves a list to ListCard adds its screen here.
 */
// v2 (rule 12): /clients, /leads, /estimates, /invoice are grouped rows (ListGroup / GroupRow) now — no list cards to align
// lists B (#2992): /money (expenses), /catalog, /jobs are grouped rows now too
const CARD_SCREENS = [{ path: "/figures/leads?period=month", reference: (p) => p.locator('[data-testid="list-card"]').first(), min: 1 }];
const { checkCardAlignment } = require("../cardsAlignment.cjs");
const layoutGuard = require("../layoutGuard.cjs");
/** loops over all requested layouts itself (one browser context per layout) */
exports.ownLayouts = true;
exports.run = async (h, { browser, BASE, layouts, installClock }) => {
  for (const { theme, width } of layouts) {
    {
      const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: "reduce" });
      await installClock(ctx);
      await ctx.addInitScript((th) => {
        localStorage.setItem("octo.lang.v1", JSON.stringify("ru")); localStorage.setItem("octo.role.v1", JSON.stringify("director"));
        localStorage.setItem("octo.theme.v1", JSON.stringify(th)); localStorage.setItem("octo.hints.v1", JSON.stringify(["today", "company", "clients", "estimate-builder", "inbox", "money", "jobs", "team", "catalog", "plan"]));
        localStorage.setItem("octo.devMode.v1", "true"); // the showcase is in SCREENS: developer mode on, as in run.cjs (#3379)
      }, theme);
      const p = await ctx.newPage();
      const errs = [];
      p.on("pageerror", (e) => errs.push(e.message));
      let cur = "";
      // the public intake page /f/ asks the hosted server for its form (a real network call; from 127.0.0.1 the browser blocks
      // the answer by CORS, and the message arrives after the page is left): those errors are the test environment's, not
      // the page's — an error about any other address counts
      p.on("console", (m) => {
        if (m.type() !== "error") return;
        if (/supabase\.co/.test(m.text() + (m.location().url || ""))) return;
        errs.push(`console error on ${cur}: ${m.text().slice(0, 200)}`);
      });
      for (const s of SCREENS) {
        cur = s;
        await p.goto(BASE + s); await p.waitForTimeout(700);
        // #800 (D-03): a screen that is not there must not pass for "no overflow" — a wrong route redirects to the role's home,
        // a missing record says so in words, and every app screen has the header with the version label
        const here = new URL(p.url());
        const want = s.split("?")[0];
        if (here.pathname !== want && !REDIRECTS[s]) errs.push(`${s} ${width} ${theme}: opened ${here.pathname}${here.search} instead (a wrong route? add it to REDIRECTS only if the redirect is by design)`);
        const body = await p.locator("body").innerText();
        // the «not found» screen is found by its testID (DS §13, NotFound: «lead-not-found», «not-found»…), not by its words; the
        // showcase's samples of it («showcase-states») are not a screen that is missing and are left out of the word check
        const notFound = await p.locator('[data-testid$="-not-found"], [data-testid="not-found"], [data-testid="page-not-found"]').count();
        if (notFound && !NOT_THERE_OK.includes(s)) errs.push(`${s} ${width} ${theme}: the screen is a «not found» screen`);
        const shown = await p.evaluate(() => {
          const sample = document.querySelector('[data-testid="showcase-states"]');
          return sample ? document.body.innerText.replace(sample.innerText, "") : document.body.innerText;
        });
        const missing = shown.match(NOT_THERE);
        if (missing && !NOT_THERE_OK.includes(s)) errs.push(`${s} ${width} ${theme}: the screen says «${missing[0]}»`);
        // the one header (design/gorix-ds/GORIX-DS.md §12.12 «Единая шапка»): the row of every screen; the version line is no longer over it
        // waited for, not counted once after the fixed 700 ms: under load a screen draws its head later (#3781, CHECKS §9 №129)
        const head = NO_HEADER.includes(s) || (await p.locator('[data-testid="screen-head"]').first().waitFor({ state: "attached", timeout: 4000 }).then(() => true, () => false));
        if (!head) errs.push(`${s} ${width} ${theme}: no header (screen-head)`);
        // #5087: the guard's own measure — the page's scrollWidth alone does not see a block the screen's scroller cuts off
        const over = layoutGuard.verdict(await p.evaluate(layoutGuard.collect, { only: "wide" }), layoutGuard.loadWhitelist());
        if (over.length) errs.push(`horizontal overflow ${s} ${width} ${theme}: ${over.map((f) => `${f.testId || f.text} (${f.detail})`).join("; ")}`);
        const cards = CARD_SCREENS.find((x) => x.path === s);
        if (cards) {
          const fake = { page: p, layout: { width }, expect: (ok, msg) => { if (!ok) errs.push(`alignment ${s} ${width} ${theme}: ${msg}`); } };
          await checkCardAlignment(fake, { searchPlaceholder: cards.search, reference: cards.reference, min: cards.min });
        }
        if (width === 390 || s === "/today") await p.screenshot({ path: require("node:path").join(__dirname, "..", "out", `layout-${theme}-${width}${s.replace(/[/?=&]/g, "_")}.png`) });
      }
      await ctx.close();
      if (errs.length) throw new Error(errs.join("\n"));
    }
  }
};
