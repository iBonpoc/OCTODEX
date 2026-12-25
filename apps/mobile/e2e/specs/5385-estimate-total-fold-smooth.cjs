/**
 * e2e 5385 — #5146 п.А3 (founder 23.12: «сворачивается очень резко… чтобы оно было плавно»): scrolled down, the estimate's bottom
 * card stays with its buttons where they stood; only the total shrinks into one line, step by step, not in one jump. A one-row bar
 * (the draft: the total beside «Готово · Отправить») — the caption fades and the sum comes to the middle; a two-line bar (the sent
 * estimate with edits: «Отправить изменения») — the card's top also comes down. A press on the total opens it. From 820 there is no pinned bar. The runner asks for reduced motion
 * (e2e/run.cjs): movement is turned on before the load, and the last pass checks that with reduced motion the fold is a cut.
 */
exports.run = async (h) => {
  const p = h.page;
  const line = require("../estimateLine.cjs");
  const shown = (id) => p.getByTestId(id).locator("visible=true");
  const scrollTo = (share) =>
    p.evaluate((share) => {
      const all = [...document.querySelectorAll("*")].filter((e) => e.scrollHeight > e.clientHeight + 100 && /auto|scroll/.test(getComputedStyle(e).overflowY));
      const sc = all.sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
      sc.scrollTop = Math.round((sc.scrollHeight - sc.clientHeight) * share);
    }, share);
  // the page stands: a new line's own scroll into view (it may run late) is over — else it folds the bar under the test
  const still = async () => {
    await p.evaluate(() => (window.__s5385 = { y: "", since: 0 }));
    await p.waitForFunction(() => {
      const y = [...document.querySelectorAll("*")].filter((e) => e.scrollTop > 0).map((e) => e.scrollTop).join();
      const s = window.__s5385;
      if (y !== s.y) Object.assign(s, { y, since: performance.now() });
      return performance.now() - s.since > 800;
    }, null, { timeout: 6000 });
  };
  const box = async (id) => shown(id).first().boundingBox();
  // where `what` of the bar's total stands, frame by frame, while it folds or opens
  const watch = (what) =>
    p.evaluate((what) => {
      window.__f5385 = [];
      const till = performance.now() + 1500;
      const step = () => {
        const e = what === "plate" ? [...document.querySelectorAll('[data-testid="ue-save-plate"]')].find((x) => x.offsetParent) : [...document.querySelectorAll('[data-testid="est-bar-total-sum"]')].find((x) => x.offsetParent);
        if (e) window.__f5385.push(Math.round(e.getBoundingClientRect().top * 10) / 10);
        if (performance.now() < till) requestAnimationFrame(step);
      };
      step(); // the first place at once: with reduced motion the change may be drawn before the next frame
    }, what);
  // still for longer than `durBase`; `moved` — and not where the watch began
  const settled = (moved = true) =>
    p.waitForFunction((moved) => {
      const t = window.__f5385;
      return t.length > 20 && (!moved || t[t.length - 1] !== t[0]) && t.slice(-20).every((y) => y === t[t.length - 1]);
    }, moved, { timeout: 3000 });
  const steps = () =>
    p.evaluate(() => {
      const t = window.__f5385;
      const [lo, hi] = [Math.min(t[0], t[t.length - 1]), Math.max(t[0], t[t.length - 1])];
      return { by: t[t.length - 1] - t[0], between: new Set(t.filter((y) => y > lo + 0.5 && y < hi - 0.5)).size };
    });

  const fold = async (name, what, smooth = true) => {
    await still();
    await scrollTo(0);
    await p.getByTestId("ue-save-total-folded").waitFor({ state: "detached", timeout: 3000 });
    await watch(what);
    await settled(false);
    const open = { done: await box("ue-save"), send: await box("est-bar-send") };
    await h.shot(`${name}-open`);
    await watch(what);
    await scrollTo(0.6);
    await shown("ue-save-total-folded").first().waitFor({ timeout: 3000 });
    await settled();
    const m = await steps();
    for (const [k, id] of [["done", "ue-save"], ["send", "est-bar-send"]]) {
      const now = await box(id);
      h.expect(!!now && Math.abs(now.y - open[k].y) < 1 && Math.abs(now.x - open[k].x) < 1, `${name}: «${k}» stays where it stood`);
    }
    h.expect(smooth ? m.between >= 2 : m.between === 0, `${name}: ${what} ${smooth ? "moves step by step" : "changes at once"} (${m.between} places in between)`);
    await h.shot(`${name}-folded`);
    await watch(what);
    await shown("ue-save-total-folded").first().click();
    await p.getByTestId("ue-save-total-folded").waitFor({ state: "detached", timeout: 3000 });
    await settled();
    const back = await steps();
    h.expect(Math.abs(back.by + m.by) < 1, `${name}: a press on the total opens it again (${back.by} back after ${m.by})`);
    return m;
  };

  // #5146 А3: «＋» (#2363) stands over the end of the list — the page keeps room for it: at the furthest place where the bar is
  // still folded, the last thing on the page (with its sum) is out from under «＋» and the card
  const clears = async (name) => {
    await still();
    await scrollTo(0);
    await p.getByTestId("ue-save-total-folded").waitFor({ state: "detached", timeout: 3000 });
    await still(); // the top is a scroll of its own, not one event with the next
    // down in two moves, as a finger does: `totalFold.up` 8 from the end the bar opens whole, one point short of that it is folded
    const down = (short) =>
      p.evaluate((short) => {
        const all = [...document.querySelectorAll("*")].filter((e) => e.scrollHeight > e.clientHeight + 100 && /auto|scroll/.test(getComputedStyle(e).overflowY));
        const sc = all.sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
        window.__sc5385 = sc;
        sc.scrollTop = sc.scrollHeight - sc.clientHeight - short;
      }, short);
    await down(200);
    await still();
    await down(9);
    await shown("est-fold-add").first().waitFor({ timeout: 3000 });
    // the fold and the «＋» are in place: it stands still (a two-line bar brings it down with the card)
    await p.evaluate(() => (window.__p5385 = { y: -1, since: 0 }));
    await p.waitForFunction(() => {
      const e = [...document.querySelectorAll('[data-testid="est-fold-add"]')].find((x) => x.offsetParent);
      const y = e ? Math.round(e.getBoundingClientRect().top * 10) : -1;
      const s = window.__p5385;
      if (y !== s.y) Object.assign(s, { y, since: performance.now() });
      return y >= 0 && performance.now() - s.since > 500;
    }, null, { timeout: 4000 });
    const end = await p.evaluate(() => {
      const content = window.__sc5385.firstElementChild;
      return content.getBoundingClientRect().bottom - parseFloat(getComputedStyle(content).paddingBottom);
    });
    const plus = await box("est-fold-add");
    await h.shot(`${name}-end`);
    h.expect(end <= plus.y + 0.5, `${name}: the end of the list is out from under «＋» (ends at ${Math.round(end)}, «＋» from ${Math.round(plus.y)})`);
  };

  // one row, folded: the faded «Итого» is not read out by the screen reader (the press over it says the word and the sum)
  const captionRead = () => p.evaluate(() => [...document.querySelectorAll('[data-testid="est-bar-total-caption"]')].filter((e) => e.offsetParent).some((e) => !e.closest('[aria-hidden="true"]')));
  // two lines, folded: the zone of the one line, point by point as a finger finds it — 44 (rule 3)
  const zone = () =>
    p.evaluate(() => {
      const e = [...document.querySelectorAll('[data-testid="ue-save-total-folded"]')].find((x) => x.offsetParent);
      const r = e.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const mine = (y) => e.contains(document.elementFromPoint(x, y));
      const mid = r.top + r.height / 2;
      let up = 0, down = 0;
      while (up < 60 && mine(mid - up - 1)) up++;
      while (down < 60 && mine(mid + down + 1)) down++;
      return up + down + 1;
    });
  // the card's shadow comes down with its top: none of it falls below the card's bottom
  const shadows = () =>
    p.evaluate(() => {
      const bar = [...document.querySelectorAll('[data-testid="ue-save-bar"]')].find((x) => x.offsetParent);
      const bottom = bar.getBoundingClientRect().bottom;
      return [bar, ...bar.querySelectorAll("*")].filter((e) => getComputedStyle(e).boxShadow !== "none").map((e) => Math.round((e.getBoundingClientRect().bottom - bottom) * 10) / 10);
    });
  // «Вернуть» of a deleted line stands over «＋», not on it — else a press on «＋» takes the deletion back
  const toastClear = async () => {
    await scrollTo(0);
    await p.getByTestId("ue-save-total-folded").waitFor({ state: "detached", timeout: 3000 });
    const id = (await p.locator('[data-testid^="est-line-"]').locator("visible=true").first().getAttribute("data-testid")).replace("est-line-", "");
    await line.menu(h, id);
    await p.getByTestId(`est-act-delete-${id}`).locator("visible=true").click();
    await shown("toast").first().waitFor({ timeout: 3000 });
    await scrollTo(0.6);
    await shown("est-fold-add").first().waitFor({ timeout: 3000 });
    await p.waitForFunction(() => {
      const a = [...document.querySelectorAll('[data-testid="est-fold-add"]')].find((x) => x.offsetParent);
      const t = [...document.querySelectorAll('[data-testid="toast"]')].find((x) => x.offsetParent);
      if (!a || !t) return false;
      const now = `${Math.round(a.getBoundingClientRect().top)},${Math.round(t.getBoundingClientRect().top)}`;
      const s = window.__t5385 ?? (window.__t5385 = { v: "", since: 0 });
      if (now !== s.v) Object.assign(s, { v: now, since: performance.now() });
      return performance.now() - s.since > 500;
    }, null, { timeout: 4000 });
    const [t, a] = [await box("toast"), await box("est-fold-add")];
    await h.shot("toast-over-plus");
    const apart = t.y + t.height <= a.y + 0.5 || t.y >= a.y + a.height || t.x + t.width <= a.x || t.x >= a.x + a.width;
    h.expect(apart, `the toast does not lie on «＋» (toast ${Math.round(t.y)}–${Math.round(t.y + t.height)}, «＋» from ${Math.round(a.y)})`);
  };

  await p.emulateMedia({ reducedMotion: "no-preference" });
  await h.go("/estimate/new?customerId=c2&propertyId=p2");
  await shown("est-add-new").first().waitFor({ timeout: 8000 });
  for (let i = 0; i < 8; i++) await line.addCustom(h, `Line ${i}`, 100);
  if (h.layout.width !== 390) {
    await scrollTo(0.6);
    h.expect((await shown("ue-save-total-folded").count()) === 0, "from 820 there is no pinned bar to fold");
    return;
  }
  const one = await fold("one-row", "sum");
  h.expect(one.by < -4, `one row: the sum came up to the middle (by ${one.by})`);
  await clears("one-row");
  h.expect(!(await captionRead()), "one row, folded: the hidden «Итого» is not read out");
  await toastClear();

  await h.go("/estimate/new?id=e6");
  await shown("est-add-new").first().waitFor({ timeout: 8000 });
  for (let i = 0; i < 4; i++) await line.addCustom(h, `More ${i}`, 100);
  const two = await fold("two-lines", "plate");
  h.expect(two.by >= 8, `two lines: the card got lower (its top came down by ${two.by})`);
  await clears("two-lines");
  const z = await zone();
  h.expect(z >= 44, `two lines, folded: the zone of the total's line is 44 (${z})`);
  const sh = await shadows();
  h.expect(sh.length > 0 && sh.every((d) => d <= 0.5), `two lines, folded: no shadow below the card (${sh.join(", ")})`);

  await p.emulateMedia({ reducedMotion: "reduce" });
  await h.go("/estimate/new?id=e6");
  await shown("est-add-new").first().waitFor({ timeout: 8000 });
  for (let i = 0; i < 4; i++) await line.addCustom(h, `Less ${i}`, 100);
  await fold("reduced", "plate", false);
};
