/**
 * e2e 5515 — the keyboard of a phone's Safari (#5484), every view; by testID. Chromium has no keyboard, so `visualViewport` is replaced:
 * `__vv({ kb, top, scale })` shrinks it by the keys and pans it as Safari does when it brings the field in sight (`offsetTop`).
 * - a phone (390), the estimate editor: keys up — no pinned bar, panned or not; keys gone — it is back; a pinch zoom and the address
 *   bar folding are not a keyboard;
 * - a phone, a tab screen: the same for the tab bar;
 * - from 820: no pinned bar and no tab bar at all, the step stays in the column with the keys up.
 */
const BAR = '[data-testid="est-bar-add-bar"], [data-testid="ue-save-bar"]';

const viewport = () => {
  let s = { kb: 0, top: 0, scale: 1 };
  const vv = new EventTarget();
  Object.defineProperties(vv, {
    height: { get: () => window.innerHeight - s.kb },
    width: { get: () => window.innerWidth },
    offsetTop: { get: () => s.top },
    offsetLeft: { get: () => 0 },
    pageTop: { get: () => s.top },
    scale: { get: () => s.scale },
  });
  Object.defineProperty(window, "visualViewport", { configurable: true, get: () => vv });
  window.__vv = (next) => {
    s = { kb: 0, top: 0, scale: 1, ...next };
    vv.dispatchEvent(new Event("resize"));
  };
};

exports.run = async (h) => {
  const p = h.page;
  const phone = h.layout.width < 820;
  await p.addInitScript(viewport);
  const count = (sel) => p.locator(sel).locator("visible=true").count();
  const waitCount = async (sel, n, what) => {
    const one = p.locator(sel).locator("visible=true");
    await (n ? one.first().waitFor({ timeout: 4000 }) : one.first().waitFor({ state: "detached", timeout: 4000 })).catch(() => {});
    h.expect((await count(sel)) === n, what);
  };
  // the screen has drawn the change before an «it stays» check
  const frames = () => p.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n > 12 ? r() : requestAnimationFrame(f)); f(); }));
  const keys = async (s) => {
    await p.evaluate((x) => window.__vv(x), s);
    await frames();
  };
  const UP = { kb: 336 };
  const PANNED = { kb: 336, top: 336 };

  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await require("../estimateLine.cjs").ready(h);
  if (!phone) {
    await keys(PANNED);
    await waitCount('[data-testid="est-bar-add"]', 1, "from 820 the step stays in the column with the keys up");
    h.expect((await count(BAR)) <= 1, "one place of the step");
    await keys({});
    await h.go("/clients");
    h.expect((await count('[data-testid="tab-bar"]')) === 0, "from 820 there is no tab bar");
    return;
  }
  const gone = async (sel, what) => {
    await waitCount(sel, 1, `${what}: stands without a keyboard`);
    await keys(PANNED);
    await waitCount(sel, 0, `${what}: gone with the keys up and the page panned to the field`);
    await h.shot(`${what.replace(/ /g, "-")}-keys`);
    await keys(UP);
    await waitCount(sel, 0, `${what}: gone with the keys up, not panned`);
    await keys({});
    await waitCount(sel, 1, `${what}: back once the keys are gone`);
    await keys({ kb: 80 });
    h.expect((await count(sel)) === 1, `${what}: the address bar folding is not a keyboard`);
    await keys({ kb: 422, top: 100, scale: 2 });
    h.expect((await count(sel)) === 1, `${what}: a pinch zoom is not a keyboard`);
    await keys({});
  };
  await gone(BAR, "the pinned bar");
  await h.go("/clients");
  await gone('[data-testid="tab-bar"]', "the tab bar");
};
