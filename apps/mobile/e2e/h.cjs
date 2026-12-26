/**
 * The spec helper `h` (go, text, expect, expectText, click, sheet, shot, db, sign) — for e2e/run.cjs and
 * e2e/cloud/cloud.cjs (docs/specs/21). helpers(page, BASE, OUT, name): screenshots go to OUT/<name>-<n>.png.
 */
const path = require("node:path");
const { shotFileName } = require("./shotName.cjs");
const { settle, appReady } = require("./settle.cjs");
const layoutGuard = require("./layoutGuard.cjs");

function helpers(page, BASE, OUT, name, opts = {}) {
  // cloud specs (e2e/cloud, a real server that keeps the page busy) keep the fixed waits until they are moved too
  const legacy = !!opts.legacyWaits;
  const h = {
    page,
    go: async (p) => { await page.goto(BASE + p); if (legacy) return page.waitForTimeout(1000); await appReady(page); await settle(page); await layoutGuard.after(page, name); },
    text: async () => (await page.locator("body").innerText()).split("\n").join(" | "),
    expect: (cond, msg) => { if (!cond) throw new Error(`expect failed: ${msg}`); },
    // Polls up to 3 s: a sheet or toast may still be opening after a fixed wait (02 failed once at 1280 dark on CI, 05.11).
    expectText: async (re, msg) => {
      let t = await h.text();
      for (let i = 0; i < 15 && !re.test(t); i++) { await page.waitForTimeout(200); t = await h.text(); }
      if (!re.test(t)) throw new Error(`expected ${re} (${msg || ""})\n${t.slice(0, 400)}`);
      return t.match(re);
    },
    click: async (name, opts = {}) => { await page.getByRole("button", { name, exact: true, ...opts }).last().click(); await (legacy ? page.waitForTimeout(350) : settle(page, { quietMs: 120, maxMs: 2000 })); },
    clickText: async (txt) => { await page.getByText(txt, { exact: true }).last().click(); await (legacy ? page.waitForTimeout(350) : settle(page, { quietMs: 120, maxMs: 2000 })); },
    // Put a value into localStorage from a same-origin page where the app does NOT run (the favicon), for the NEXT page load. The
    // running app writes its own state when it is left (pagehide) and can overwrite what a spec put there with
    // `p.evaluate(() => localStorage.setItem(…))` (CHECKS §9 №10/№12, #1021). The value is JSON-encoded: h.seed("octo.role.v1", "tech").
    // The page is left on the favicon — the next h.go loads the app with the value.
    seed: async (key, value) => {
      await page.goto(BASE + "/favicon.ico");
      await page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [key, value]);
    },
    // another window of the site changes the record while the app stays open here (a real «storage» event); that window is on
    // the favicon too — no app in it to overwrite the value
    seedFromOtherWindow: async (key, value) => {
      const other = await page.context().newPage();
      await other.goto(BASE + "/favicon.ico");
      await other.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [key, value]);
      await other.close();
      await page.bringToFront();
    },
    sheet: () => page.locator('[aria-modal="true"]').last(),
    shot: (n) => page.screenshot({ path: path.join(OUT, shotFileName(name, n)) }),
    db: () => page.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db),
    sign: async (signer) => {
      await page.getByRole("switch", { name: /E-SIGN/ }).last().click();
      await page.getByPlaceholder(/Ваше имя|Your name/).last().fill(signer);
      const pad = page.getByLabel(/расписывается|signs here|подпись за компанию|signature for the company/i).last();
      await pad.scrollIntoViewIfNeeded(); await page.waitForTimeout(250);
      const bb = await pad.boundingBox();
      await page.mouse.move(bb.x + 30, bb.y + 90); await page.mouse.down();
      for (let i = 0; i < 20; i++) await page.mouse.move(bb.x + 30 + i * 12, bb.y + 90 - Math.sin(i / 2) * 40);
      await page.mouse.up();
      await page.getByRole("button", { name: /Одобрить и подписать|Approve and sign/ }).last().click();
      await page.waitForTimeout(800);
    },
  };
  return h;
}

module.exports = { helpers };
