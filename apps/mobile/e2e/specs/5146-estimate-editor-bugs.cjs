/**
 * e2e 5146 — bugs of the estimate editor (founder 23.12), every view, by testID:
 * - п.1: a finger's hold on a line opens its menu ONCE — folding the section and opening it again opens nothing;
 * - п.9: the banner's jump to a line glides (under reduced motion — at once), the cursor in the field, and the page stays at the
 *   line when the cursor leaves it — the price banner and the cost banner.
 * The swipe of п.2 is a phone's (unit: test/estimateSwipeRow.test.ts).
 */
const { pressEscUntilClosed } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const vis = (sel) => p.locator(sel).locator("visible=true");
  const openId = async () => (await vis('[data-testid^="est-collapse-"]').first().getAttribute("data-testid")).replace("est-collapse-", "");
  const noOpen = () => p.waitForFunction(() => document.querySelectorAll('[data-testid^="est-collapse-"]').length === 0, null, { timeout: 3000 });
  const fold = async () => {
    await vis('[data-testid^="est-collapse-"]').first().getByRole("button").click();
    await noOpen();
  };
  const add = async (name, price, cost) => {
    await tid("est-add-new").getByRole("button").click();
    const id = await openId();
    await vis(`[data-testid="est-name-${id}"] input`).first().fill(name);
    await vis(`[data-testid="est-price-${id}"] input`).first().fill(String(price));
    if (cost !== undefined) await vis(`[data-testid="est-cost-${id}"] input`).first().fill(String(cost));
    await p.keyboard.press("Tab");
    await fold();
    return id;
  };
  // a finger, not a mouse: the hold on a line is then the drag's, and let go in place — the menu (rowGesture holdStill)
  await p.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q) => (q === "(hover: hover) and (pointer: fine)" ? { ...real(q), matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : real(q));
  });
  const start = async () => {
    // the new estimate is kept as a draft on the device: each part starts from an empty one
    if (p.url().startsWith("http")) await p.evaluate(() => localStorage.clear());
    await h.go("/estimate/new?customerId=c2&propertyId=p2");
    await tid("est-add-new").waitFor({ timeout: 8000 });
  };

  /* п.1 — the menu of a hold, once */
  await start();
  await add("Loose", 10, 4);
  await tid("est-add-section").getByRole("button").click();
  const nameField = vis('[data-testid^="est-sec-name-"] input').first();
  await nameField.waitFor({ timeout: 3000 });
  await nameField.fill("Front");
  await p.keyboard.press("Enter");
  const secHead = vis('[data-testid^="est-sec-toggle-"]').first();
  await secHead.waitFor({ timeout: 3000 });
  await vis('[data-testid^="est-add-here-"]').first().getByRole("button").click();
  const inSec = await openId();
  await vis(`[data-testid="est-name-${inSec}"] input`).first().fill("Hanger");
  await fold();
  const line = tid(`est-line-${inSec}`);
  await line.scrollIntoViewIfNeeded();
  const b = await line.boundingBox();
  const menu = vis('[data-testid="menu-items"]');
  await p.mouse.move(b.x + b.width / 3, b.y + b.height / 2);
  await p.mouse.down();
  await p.getByTestId("sort-folded").first().waitFor({ state: "attached", timeout: 3000 });
  await p.mouse.up();
  await menu.first().waitFor({ timeout: 3000 });
  await pressEscUntilClosed(p, menu.first());
  await secHead.click();
  await line.waitFor({ state: "detached", timeout: 3000 });
  await secHead.click();
  await tid(`est-line-${inSec}`).waitFor({ timeout: 3000 });
  const again = await menu.first().waitFor({ timeout: 1500 }).then(() => true, () => false);
  h.expect(!again, "п.1: the section opened again — no line menu by itself");

  /* п.9 — the banner's jump */
  const scrollTop = () =>
    p.evaluate(() => {
      let e = [...document.querySelectorAll('[data-testid="est-totals"]')].find((x) => x.offsetParent);
      while (e && !(e.scrollHeight > e.clientHeight + 50 && /(auto|scroll)/.test(getComputedStyle(e).overflowY))) e = e.parentElement;
      return e ? Math.round(e.scrollTop) : -1;
    });
  const still = () =>
    p.waitForFunction(() => new Promise((r) => {
      let prev = "";
      let n = 0;
      const tick = () => {
        const k = [...document.querySelectorAll('[data-testid^="est-line-"], [data-testid="est-totals"]')].map((e) => e.getBoundingClientRect().y).join();
        n = k === prev ? n + 1 : 0;
        prev = k;
        n >= 15 ? r(true) : requestAnimationFrame(tick);
      };
      tick();
    }), null, { timeout: 6000 });
  const jump = async (kind, id, field, reduce) => {
    await tid("est-problems").scrollIntoViewIfNeeded();
    // from the end of the page: the line to go to is far
    await p.evaluate(() => {
      let e = [...document.querySelectorAll('[data-testid="est-totals"]')].find((x) => x.offsetParent);
      while (e && !(e.scrollHeight > e.clientHeight + 50 && /(auto|scroll)/.test(getComputedStyle(e).overflowY))) e = e.parentElement;
      if (e) e.scrollTop = e.scrollHeight;
    });
    await still();
    const from = await scrollTop();
    await p.evaluate(() => {
      window.__ys = [];
      window.__on = (e) => window.__ys.push(Math.round(e.target.scrollTop));
      document.addEventListener("scroll", window.__on, true);
    });
    await tid("est-problems").click({ position: { x: 60, y: 22 } });
    await p.waitForFunction((x) => !!document.activeElement?.closest(`[data-testid="${x}"]`), `est-${field}-${id}`, { timeout: 4000 });
    await still();
    const to = await scrollTop();
    const ys = await p.evaluate(() => {
      document.removeEventListener("scroll", window.__on, true);
      return window.__ys;
    });
    h.expect(Math.abs(to - from) > 100, `п.9: ${kind} — the page went to the line (${from} → ${to})`);
    const between = new Set(ys.filter((y) => Math.abs(y - from) > 4 && Math.abs(y - to) > 4)).size;
    if (reduce) h.expect(between <= 1, `п.9: ${kind}, reduced motion — at once (${between} places on the way)`);
    else h.expect(between >= 4, `п.9: ${kind} — a glide, not a jump (${between} places on the way)`);
    await p.evaluate(() => document.activeElement?.blur());
    await still();
    const after = await scrollTop();
    h.expect(Math.abs(after - to) <= 2, `п.9: ${kind} — the cursor gone, the page stays at the line (${to} → ${after})`);
    await fold();
  };
  for (const reduce of [false, true]) {
    await p.emulateMedia({ reducedMotion: reduce ? "reduce" : "no-preference" });
    await start();
    const noPrice = await add("No price", 0, 5);
    const noCost = await add("No cost", 25);
    for (let i = 0; i < 7; i++) await add(`Line ${i}`, 10, 4);
    await jump("noPrice", noPrice, "price", reduce);
    // the next press goes on to the line without a cost — the same glide
    await jump("noCost", noCost, "cost", reduce);
  }
};
