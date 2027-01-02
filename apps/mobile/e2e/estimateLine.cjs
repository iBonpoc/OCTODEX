/**
 * Adding a line to the estimate builder (РС-4b-1): the row opens in place (DS §8.3), no sheet. Every spec that builds an
 * estimate by hand goes through these two — they find by testID, not by words (rule 19).
 */
const vis = (h, sel) => h.page.locator(sel).locator("visible=true");

/**
 * The four ways to add (#5381): in the empty estimate and the template editor — its tiles; else every group ends with a quiet
 * «＋ Позиция · Каталог», the last one with three buttons, «Раздел» too (#5571; `est-add-new` / `-catalog` / `-section`), and «Шаблон» is in the bar's «＋»
 * (`est-add`) and its menu. `kind`: "new" | "catalog" | "section" | "template".
 */
/** the editor is there and can add: the empty estimate's tile, a group's pair or «＋ Добавить» (#5381) */
exports.ready = (h, timeout = 8000) => h.page.getByTestId("est-add-new").or(h.page.getByTestId("est-add")).locator("visible=true").first().waitFor({ timeout });
/** a saved estimate in its editor — the one place that knows its address (spec 93 §5 р.4: the address changes with the one screen). `query` — «&line=…», «&option=…» */
exports.open = (h, id, query = "") => h.go(`/estimate/new?id=${encodeURIComponent(id)}${query}`);
const UNDER = { new: "est-add-new", catalog: "est-add-catalog", section: "est-add-section", template: "est-from-template" };
exports.press = async (h, kind) => {
  const under = h.page.getByTestId(UNDER[kind]).locator("visible=true");
  const add = h.page.getByTestId("est-add").locator("visible=true");
  await under.or(add).first().waitFor({ timeout: 8000 });
  if (await under.count()) {
    const b = under.first();
    await exports.toMiddle(h, b);
    // the last thing of a long page on a wide screen: a toast («Вернуть») lies over it for its five seconds — then the bar's «＋», as a person would
    const free = await b.evaluate((el) => { const r = el.getBoundingClientRect(), at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!at && (el.contains(at) || at.contains(el)); });
    if (free || !(await add.count())) return b.click(); // a tile's box or the quiet button itself
  }
  await add.first().click();
  await h.page.getByTestId(`est-add-menu-${kind}`).locator("visible=true").first().click();
};

/** «Новая позиция»: a name and a price (the quantity stays 1), the row folded */
exports.addCustom = async (h, name, price, qty) => {
  await exports.press(h, "new");
  await vis(h, '[data-testid^="est-name-"]').first().locator("textarea").fill(name);
  if (qty !== undefined) await vis(h, '[data-testid^="est-qty-"]').first().locator("input").fill(String(qty));
  await vis(h, '[data-testid^="est-price-"]').first().locator("input").fill(String(price));
  await exports.fold(h);
};

/** «Из каталога»: search, pick the thing (one thing opens its row, the cursor in the quantity), the quantity, the row folded */
exports.addCatalog = async (h, search, item, qty) => {
  await exports.press(h, "catalog");
  await h.sheet().locator("input").first().fill(search);
  await h.sheet().getByText(item).first().click();
  if (qty !== undefined) {
    await vis(h, '[data-testid^="est-qty-"]').first().locator("input").fill(String(qty));
  }
};

/** #5571: a line of an item of the price list that HAS a price — at $0 its price is forgotten («Нет цены»); one typed by hand at $0 is as the
 *  person wants it. The name, the price and the cost are typed over (no cost given — none), the row folded. Returns the line's id */
exports.addFromList = async (h, name, price, cost = "", qty) => {
  await exports.addCatalog(h, "railing bracket", "Railing bracket", qty);
  const open = vis(h, '[data-testid^="est-collapse-"]').first();
  await open.waitFor({ timeout: 4000 });
  const id = (await open.getAttribute("data-testid")).replace("est-collapse-", "");
  await vis(h, `[data-testid="est-name-${id}"] textarea`).first().fill(name);
  await vis(h, `[data-testid="est-price-${id}"] input`).first().fill(String(price));
  await vis(h, `[data-testid="est-cost-${id}"] input`).first().fill(String(cost));
  await exports.fold(h);
  return id;
};

/** #4590: «Выбрать несколько» turns marking on (then a tap marks — `check`); «Добавить · N» in the footer adds the marked ones */
exports.pickMany = async (h) => {
  await h.page.getByTestId("est-catalog-picker-many").locator("visible=true").first().getByRole("button").click();
};
exports.pickApply = async (h) => {
  await h.page.getByTestId("est-catalog-picker-apply").locator("visible=true").first().click();
};

/** the open row folds (what is typed stays) */
exports.fold = async (h) => {
  await vis(h, '[data-testid^="est-collapse-"]').first().getByRole("button").click();
  await h.page.waitForFunction(() => document.querySelectorAll('[data-testid^="est-collapse-"]').length === 0, null, { timeout: 3000 });
};

/**
 * «Отменить» of the NEWEST toast (by testID): v2 keeps a stack of toasts, the newest on top (first in the page, `toastStack.ts`) —
 * an older toast's «Отменить» would take back an older action. It works a moment after the toast shows (a double tap is not an
 * undo), so press until that toast is gone, then answer whether it went — no fixed pause, it waits for what it checks.
 */
exports.undo = async (h) => {
  const btn = h.page.getByTestId("toast-undo").locator("visible=true");
  if ((await btn.count()) === 0) return false;
  // #4453: THAT toast is pinned — counting toasts lied when an older one ran out while a press came before the newest was armed
  const el = await btn.first().elementHandle();
  const gone = () => el.evaluate((e) => !e.isConnected || e.getBoundingClientRect().height === 0);
  for (let i = 0; i < 10 && !(await gone()); i++) {
    await el.click().then(() => true, () => false);
    if (await h.page.waitForFunction((e) => !e.isConnected || e.getBoundingClientRect().height === 0, el, { timeout: 400 }).then(() => true, () => false)) return true;
  }
  return gone();
};

/**
 * A held row is carried by where IT is, not by where the pointer is (DS §14.6): when the list folds and the page cannot scroll,
 * the row stands on its own place in the list and the pointer is off it by the rest. `carry` moves the pointer so the held row's
 * middle comes to `y` (window coordinates); `pointerY` — where the pointer is now. Returns the pointer's new y.
 */
exports.carry = async (h, key, x, pointerY, y) => {
  const id = key.replace(/^l:/, "");
  const mid = () => h.page.evaluate((k) => {
    // (a row that is going away may still be in the page for a moment, with no size: the one that is seen)
    const b = [...document.querySelectorAll(`[data-testid="sort-row-l:${k}"]`)].map((e) => e.getBoundingClientRect()).find((x) => x.height > 0);
    return b ? b.top + b.height / 2 : null;
  }, id);
  let at = pointerY;
  // the row follows the pointer a frame later and may stand off it by what the page could not scroll: read where the row came
  // to and correct (up to three times) until its middle is at `y`
  for (let i = 0; i < 3; i++) {
    const r = await mid();
    if (r === null) {
      if (i === 0) {
        await h.page.mouse.move(x, y, { steps: 12 });
        return y;
      }
      break;
    }
    if (i > 0 && Math.abs(r - y) < 4) break;
    at += y - r;
    await h.page.mouse.move(x, at, { steps: i === 0 ? 12 : 4 });
    // two frames: the row is drawn where the pointer took it
    await h.page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))));
  }
  return at;
};

/**
 * A handle is taken where a person takes it — in the middle of the screen, not at its bottom edge: a pointer that starts in the
 * edge zone scrolls the page while it moves away (DS §14.6), and the row would not land where the spec aims. A longer editor
 * (the options card, #1307 «г») put the last rows at the edge at 390.
 */
exports.toMiddle = async (h, loc) => {
  await loc.evaluate((el) => el.scrollIntoView({ block: "center" }));
  // the scroll event reaches the screen a frame later: wait two frames so the page stands
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
};

/**
 * DS §12.12 №5 (#2344): a folded line has no «≡» and no «⋯». `grip` — what a line is taken by: its «≡» when it has one (a section,
 * the open line), else its body (a mouse drags it after a move of `gesture.dragStart`). `menu` — the line's actions: a long press of the line's
 * face — the open line's head or the folded row (a mouse; a finger's hold is the drag — e2e cannot show that, rule 27).
 */
exports.grip = async (h, key) => {
  const hd = vis(h, `[data-testid="sort-handle-${key}"]`).first();
  if (await hd.count()) return hd;
  return vis(h, `[data-testid="sort-row-${key}"]`).first();
};
exports.menu = async (h, id) => {
  {
    // a long press (a mouse): the row must stand still under the pointer (a row that moves while held cancels the press), the
    // mouse stays down until the row's own menu shows (the hold time is the app's, `motion.longPressMs`, not a number here),
    // then lets go (no retry: a hold that does not open the menu is a failure)
    // an open line (#2421) is held by its head — its folded face, `est-collapse-<id>`; a folded line by its row
    const head = vis(h, `[data-testid="est-collapse-${id}"]`).first();
    const row = (await head.count()) ? head : vis(h, `[data-testid="est-line-${id}"]`).first();
    const mine = vis(h, `[data-testid^="est-act-"][data-testid$="-${id}"]`).first();
    {
      // in the middle: at the page's bottom a row lies under the pinned bar, and the press would meet the bar
      await exports.toMiddle(h, row);
      await row.evaluate(
        (el) =>
          new Promise((done) => {
            let last = "";
            let same = 0;
            const tick = () => {
              const r = el.getBoundingClientRect();
              const now = [r.x, r.y, r.width, r.height].join();
              same = now === last ? same + 1 : 0;
              last = now;
              same >= 3 ? done(null) : requestAnimationFrame(tick);
            };
            tick();
          }),
      );
      const b = await row.boundingBox();
      await h.page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await h.page.mouse.down();
      await mine.waitFor({ timeout: 3000 }).finally(() => h.page.mouse.up());
    }
  }
  await vis(h, '[data-testid="menu-items"]').first().waitFor({ timeout: 3000 });
};
/**
 * «Название» of an estimate (#5571): the row `ue-title` of «Документ клиента»; a press opens its sheet (`ue-title-field`), «Сохранить»
 * keeps it. The template editor keeps its field in the page (`ue-title`).
 */
exports.setTitle = async (h, text) => {
  await vis(h, '[data-testid="ue-title"]').first().click();
  const field = vis(h, '[data-testid="ue-title-field"]').first();
  await field.locator("input, textarea").first().fill(text);
  await vis(h, '[data-testid="est-nt-done"]').first().getByRole("button").click();
  await field.waitFor({ state: "hidden", timeout: 4000 });
  await exports.titleIs(h, text.trim());
};
/** the title as its row shows it ("" — «Не заполнено») */
exports.titleValue = async (h) => {
  const row = vis(h, '[data-testid="ue-title"]').first();
  await row.waitFor({ timeout: 8000 });
  const said = (await row.innerText()).split("\n").map((x) => x.trim()).filter(Boolean);
  const value = said.slice(said.indexOf("Название") + 1).join(" ");
  return value === "Не заполнено" ? "" : value;
};
/** wait until the title's row reads `text` */
exports.titleIs = (h, text, timeout = 4000) =>
  h.page.waitForFunction((t) => [...document.querySelectorAll('[data-testid="ue-title"]')].some((e) => e.getClientRects().length && e.innerText.includes(t)), text, { timeout });

/** «＋ Раздел» — one of the four add buttons over the lines (2×2, wave 1 п.6) */
exports.addSection = async (h) => {
  await exports.press(h, "section");
};
/** «Добавить вариант» is in the editor's «⋯» (a rare way to add; v2: one option shows no options card — the card comes with the second) */
exports.addOption = async (h) => exports.editorMenu(h, "est-add-option");

/**
 * «Отправить» of the builder (#2935, «как у Джобер»): the main one of the bottom bar (`est-bar-send`, once the estimate has a line;
 * «Готово» is the second beside it; the header and «⋯» hold no send), by testID (rule 19). The bar whole first (the total not folded).
 */
exports.saveSend = async (h) => {
  await exports.wholeBar(h);
  await vis(h, '[data-testid="est-bar-send"]').first().click();
};

/**
 * An item of the builder header's «⋯» (`est-menu`, DS #2350) by its testID: «Разложить по типам»
 * (`est-group-by-kind`), «Позиции подробно» (`est-row-view`, a check item: a press flips «Кратко ↔ Подробно»), «Как увидит клиент»
 * (`est-menu-client`). Waits for the menu to be gone (the item runs after it, menuPick).
 */
exports.editorMenu = async (h, item) => {
  const p = h.page;
  await p.getByTestId("est-menu").locator("visible=true").first().getByRole("button").first().click();
  await p.getByTestId(item).locator("visible=true").first().click();
  await p.getByTestId("menu-items").locator("visible=true").first().waitFor({ state: "hidden", timeout: 3000 });
};
/** whether the header's «⋯» has the item (opens the menu, looks, closes it — pressEscUntilClosed) */
exports.editorMenuHas = async (h, item) => {
  const p = h.page;
  await p.getByTestId("est-menu").locator("visible=true").first().getByRole("button").first().click();
  await p.getByTestId("menu-items").locator("visible=true").first().waitFor({ timeout: 3000 });
  const has = (await p.getByTestId(item).locator("visible=true").count()) > 0;
  await require("./sheet.cjs").pressEscUntilClosed(p, p.getByTestId("menu-items").locator("visible=true").first());
  return has;
};

/**
 * The bar «Итого · Готово» whole, the total not folded (#2363 q72, #5146 А3 fold it on a scroll down): the page to its top — at the top the bar is
 * always whole (`foldStep`: y ≤ 0) — and «Готово» on the screen. Not a click on the folded total: it is animated (it comes in, it
 * goes out with the scroll) and a click waits for it to stand still — CI 24.11 (main 0b60f0a, 01 @390 light) waited 30 s.
 */
exports.wholeBar = async (h) => {
  await h.page.evaluate(() => {
    // the page's scroller: the first parent that scrolls (the bar is fixed — start from the list)
    let e = document.querySelector('[data-testid^="est-line-"]') ?? document.body;
    while (e && !(e.scrollHeight > e.clientHeight + 50)) e = e.parentElement;
    if (e) e.scrollTop = 0;
  });
  await vis(h, '[data-testid="ue-save"]').or(vis(h, '[data-testid="ue-save-bar"]')).first().waitFor({ timeout: 5000 });
};

/** «Отправить» of an estimate: the view's main step, or the one of a draft's own screen (#5571) — for `getByTestId` */
exports.SEND = /^est-(bar-)?send$/;
/** «⋯ → Подписать сейчас» of a draft (#5571): the client's document and the signature, full screen */
exports.signNow = async (h) => {
  await exports.editorMenu(h, "est-act-sign");
  await vis(h, '[data-testid="est-sign-now"]').first().waitFor({ timeout: 8000 });
};
/** out of a draft's screen (#5571): «‹» of the phone; from 820 — Esc, the same way up (a toast on the screen takes the first Esc, #5478) */
exports.leave = async (h) => {
  const from = new URL(h.page.url()).pathname;
  const back = vis(h, '[data-testid="hdr-back"]');
  if (await back.count()) await back.first().click();
  else {
    await h.page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));
    const toast = h.page.getByTestId("toast").locator("visible=true");
    for (let i = 0; i < 3 && (await toast.count()); i++) {
      const el = await toast.first().elementHandle();
      await require("./sheet.cjs").escOnPage(h.page);
      await h.page.waitForFunction((e) => !e.isConnected || e.getBoundingClientRect().height === 0, el, { timeout: 5000 });
    }
    await require("./sheet.cjs").escOnPage(h.page);
  }
  await h.page.waitForFunction((p) => location.pathname !== p, from, { timeout: 8000 });
};

/**
 * «Готово» of the bar, whole (#4403): the page to its top, then the press — again if a late scroll (a drop's settling, a row that
 * opened) folded «Итого» right then (the same tries as 345, #2387). Throws after the last try.
 */
exports.save = async (h) => {
  // #5571: a draft on its own screen has no «Готово» — it saves itself on the way out («‹»); then the same estimate again, as it is saved
  const own = await h.page.evaluate(() => location.pathname.match(/^\/estimate\/(?!new$)[^/]+$/)?.[0] ?? "");
  if (own && (await vis(h, '[data-testid="estimate-editor"]').count()) && !(await vis(h, '[data-testid="ue-save"]').count())) {
    await exports.leave(h);
    return h.go(own);
  }
  for (let i = 0; ; i++) {
    try {
      await exports.wholeBar(h);
      await vis(h, '[data-testid="ue-save"]').first().click({ timeout: 2000 });
      return;
    } catch (e) {
      if (i >= 3) throw e;
    }
  }
};

/** #5571: a new estimate with a client, an address and a line saves itself — its own address from then on, once it is on the disk */
exports.made = async (h) => {
  await h.page.waitForFunction(() => {
    const id = new URLSearchParams(location.search).get("id");
    return !!id && (JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.estimates ?? []).some((e) => e.id === id);
  }, null, { timeout: 8000 });
  return `/estimate/new?id=${new URL(h.page.url()).searchParams.get("id")}`;
};

/** the line is hidden from the client (or, `away` false, seen): folded — the dashes around it; open (#5571: the yellow frame, no dashes) — its eye says «Видно клиенту» */
exports.hidden = (h, id, away = true, timeout = 4000) =>
  h.page.waitForFunction(([x, want]) => {
    const on = (sel) => [...document.querySelectorAll(sel)].find((e) => e.getClientRects().length);
    if (!on(`[data-testid="est-line-${x}"]`)) return false;
    const eye = on(`[data-testid="est-eye-${x}"] [role="button"], [data-testid="est-eye-${x}"] button`);
    return (!!on(`[data-testid="sort-frame-l:${x}"]`) || eye?.getAttribute("aria-label") === "Видно клиенту") === want;
  }, [id, away], { timeout });
