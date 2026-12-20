/**
 * The estimate list's drag with the mouse (DS §14.6), shared by e2e 304 and 167: `drag(key, target, { release, bar })` takes the row `key` («l:<id>»)
 * by its handle and moves it to `target` — a number (y), or a function that reads the place on the screen AFTER the row is taken.
 */
exports.makeDrag = (h, line) => {
  const p = h.page;
  // `bar: false` — let go where it was taken: the bar shows only once the place differs (DS §14.6)
  const drag = async (key, target, { release = true, bar = true } = {}) => {
    // #4455/#4453 (CHECKS §9 №11): the row is taken once the last drop has landed (its flash is over, the landing's scroll done)
    // and the row stands still for 10 frames — a box read while the page still moved put the press beside the row: no drag began
    await p.waitForFunction(() => document.querySelectorAll('[data-testid^="sort-flash-"]').length === 0, null, { timeout: 5000 });
    const hd = await line.grip(h, key);
    await line.toMiddle(h, hd);
    await p.waitForFunction((el) => new Promise((r) => {
      let prev = null;
      let still = 0;
      const f = () => {
        const b = el.getBoundingClientRect();
        const k = `${b.x},${b.y},${b.width},${b.height}`;
        still = k === prev ? still + 1 : 0;
        prev = k;
        still >= 10 ? r(true) : requestAnimationFrame(f);
      };
      f();
    }), await hd.elementHandle(), { timeout: 5000 });
    const b = await hd.boundingBox();
    const x = b.x + b.width / 2;
    await p.mouse.move(x, b.y + b.height / 2);
    await p.mouse.down();
    const first = typeof target === "function" ? b.y - 30 : target;
    await p.mouse.move(x, b.y + b.height / 2 + (first > b.y ? 12 : -12), { steps: 4 });
    // the list folds when a row is lifted (DS §14.6): the places are read once it has folded and settled
    await p.getByTestId("sort-folded").first().waitFor({ state: "attached", timeout: 3000 });
    const toY = typeof target === "function" ? await target() : target;
    await p.mouse.move(x, toY, { steps: 12 });
    if (release) {
      if (bar) await p.getByTestId("sort-bar").first().waitFor({ timeout: 3000 });
      await p.mouse.up();
    }
  };
  return drag;
};
