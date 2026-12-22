/**
 * Number fields in e2e (#5065): typed key by key as a person does, and pressed with a real mouse — the press itself takes the focus out
 * of the field, so a fill() + click() misses what the person meets. `numberFields(h)` → { tid, field, typeOver, press, twice, both, focusIn, dbHas }.
 */
const DB = "octo.db.v5";
/** the pauses of a double press (ms): the button is met before the cursor stands in the field, while it does, and after */
const PAUSES = [120, 300, 500];

module.exports.PAUSES = PAUSES;
module.exports.numberFields = (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const field = (id) => (typeof id === "string" ? p.locator(`input[data-testid="${id}"], [data-testid="${id}"] input`).locator("visible=true").first() : id);
  const typeOver = async (id, text) => {
    await field(id).click();
    await field(id).press("ControlOrMeta+a");
    if (text === "") return field(id).press("Backspace");
    await field(id).pressSequentially(text, { delay: 30 });
  };
  const at = async (id) => {
    await tid(id).scrollIntoViewIfNeeded();
    // the words under a field come and go as it is typed in, and the page follows a moment later (seen: 26 px, 140 ms after): the mouse
    // goes to the button once it has stood for a quarter of a second, and it must be the button that is under it
    await tid(id).evaluate((n) => new Promise((ok) => {
      let y = NaN, since = 0;
      const look = () => {
        const now = performance.now();
        const top = n.getBoundingClientRect().top;
        if (top !== y) since = now;
        y = top;
        if (now - since >= 250) ok();
        else requestAnimationFrame(look);
      };
      look();
    }));
    const b = await tid(id).boundingBox();
    const to = [b.x + b.width / 2, b.y + b.height / 2];
    await p.mouse.move(...to);
    if (!(await tid(id).evaluate((n, [x, y]) => n.contains(document.elementFromPoint(x, y)), to))) throw new Error(`the mouse is not over ${id}`);
  };
  const press = async (id) => {
    await at(id);
    await p.mouse.down();
    await p.mouse.up();
  };
  /** two presses on the same place, `pause` ms between them on the page's own clock */
  const twice = async (id, pause) => {
    await at(id);
    await p.mouse.down();
    await p.mouse.up();
    await after(pause);
    await p.mouse.down();
    await p.mouse.up();
  };
  /** two presses before the page draws again (a phone's quick second tap): both meet the button as it was at the first */
  const both = async (id) =>
    tid(id).evaluate((n) => {
      const b = n.matches('button, [role="button"]') ? n : n.querySelector('button, [role="button"]');
      b.click();
      b.click();
    });
  const after = async (ms) => {
    const t0 = await p.evaluate(() => performance.now());
    await p.waitForFunction(([t, d]) => performance.now() - t >= d, [t0, ms], { timeout: ms + 3000, polling: 20 });
  };
  /** the cursor is in this field */
  const focusIn = async (id, what = "") => {
    const el = await field(id).elementHandle();
    await p.waitForFunction((n) => document.activeElement === n, el, { timeout: 4000 }).catch(() => {
      throw new Error(`the press did not put the cursor in the field ${typeof id === "string" ? id : ""} ${what}`);
    });
  };
  const db = async () => (await h.db()) ?? {};
  /** the stored database answers `find(db, arg)` (a self-contained function) */
  const dbHas = (find, arg) => p.waitForFunction(([k, src, a]) => new Function("db", "a", `return (${src})(db, a)`)((JSON.parse(localStorage.getItem(k) || "null") || {}).db || {}, a), [DB, find.toString(), arg], { timeout: 6000 });
  const seedDb = async (change) => {
    const raw = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB);
    change(raw.db);
    await h.seed(DB, raw);
  };
  return { tid, field, typeOver, press, twice, both, after, focusIn, db, dbHas, seedDb };
};
