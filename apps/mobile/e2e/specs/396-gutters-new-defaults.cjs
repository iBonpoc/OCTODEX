/**
 * e2e 396 — #1563 PR B (founder 14.11: «на таб-баре, когда нажимаю два раза на этот [желоб] или на даунспот — свойства»; spec
 * 33-gutters-canvas-ui «Двойное нажатие на инструмент»). Two taps on «Желоб» in the toolbar open «Для новых желобов»; a colour picked there is the
 * colour of every NEW gutter of this drawing, the gutter drawn before keeps its own; after a reload it is still there (#4996: kept with the
 * measurement — the phone's old key wiped, it stays);
 * «Как в настройках компании» gives the company's back. The same for «Водосток» (a size). Every view. Finds things by testID; waits on what it checks.
 * #2987 (founder 27.11, one window): «Новые …» is the same window as one gutter's — its title on top, no ✕, «Закрыть / Сохранить» at the bottom;
 * a change is kept only by «Сохранить» («Закрыть» with a change asks, «Не сохранять» drops it); a press on the chosen tool opens it (#4793: no row in «⋯»);
 * «Новые — так же» in a gutter's own window: saved with it on, the next gutter is drawn like it.
 * #4793 (founder 20.12): «Для новых …» says «Настройка всего чертежа»; one gutter's window says «Только этот gutter»; one gutter changed
 * alone stays changed, the next new ones follow the drawing's setting; both kept after the drawing is opened again.
 */
const { skipLength, pastDoubleTap, doubleTapUntil, pickAttr, attrShown, winSave, winClose, pairFits, tilesEven, enableGutters, pickTool } = require("../gutters.cjs");
const { sheetGone, pressEscUntilClosed } = require("../sheet.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const wide = h.layout.width > 390;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const els = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt), KEY);
  const runs = async () => (await els()).filter((e) => e.kind === "run");
  // the fields (#2412 G1): what one shows; a stored key picked in its menu or list
  const chosen = (field) => attrShown(p, field);
  const choose = (field, key) => pickAttr(p, field, key);
  const shown = () => p.evaluate(() => [...document.querySelectorAll('[data-testid="draw-new-defaults"]')].some((e) => e.getClientRects().length > 0));
  /** two taps on a tool cell: «Новые …» open */
  const openNew = async (tool) => {
    await pastDoubleTap(p);
    const b = await tid(`draw-tool-${tool}`).boundingBox();
    // the toolbar does not move when a tool is picked (the first of the two taps): the second lands on the same cell
    const cell = tid(`draw-tool-${tool}`).getByRole("button");
    if ((await cell.getAttribute("aria-pressed")) !== "true") await cell.click(); // #4793: a press on the CHOSEN tool opens its window — only an unchosen one needs the pick first
    const b1 = await tid(`draw-tool-${tool}`).boundingBox(); // inside the window of a second tap: where the second tap goes
    h.expect(Math.abs(b1.y - b.y) < 1 && Math.abs(b1.x - b.x) < 1, `picking «${tool}» does not move the toolbar (${Math.round(b.y)} → ${Math.round(b1.y)})`);
    // #4793 (founder 19.12): the tool is chosen now — ONE more press on it opens its new ones' properties (no double tap; a second press would land in the sheet)
    await pastDoubleTap(p);
    await tid(`draw-tool-${tool}`).getByRole("button").click();
    await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="draw-new-defaults"]')].some((e) => e.getClientRects().length > 0), null, { timeout: 5000 });
  };
  const gone = () => p.waitForFunction(() => ![...document.querySelectorAll('[data-testid="draw-new-defaults"]')].some((e) => e.getClientRects().length > 0), null, { timeout: 5000 });
  /** «Сохранить» of the window «Новые …» (#2987: the only way its change is kept) */
  const closeNew = async () => {
    await winSave(p); // no edit: «Сохранить» is dimmed and the helper closes by «Закрыть» (#3830 п.2)
    await gone();
    await sheetGone(p);
  };
  /** #4793 (director 20.12, review п.(а)): on the phone the plate of the picked one is a button that opens ITS window — the way a screen reader
   *  reaches it («Свойства» left «⋯»): the window names the same part («Gutter № N» / «Downspout D2») as the plate. On 820/1280 the column
   *  beside the canvas is that window: the plate is no button there (design-review: «Gutter № 1 ›» never leads to the review) */
  const plateOpens = async (part) => {
    if (wide) {
      // the column's «Сохранить» may leave nothing picked on 820/1280: only a plate that names a part is checked
      if (!(await tid("draw-selected").count())) return;
      return h.expect((await tid("draw-summary").first().getAttribute("role")) !== "button", `820/1280: the picked ${part}'s plate is not a button (its column is open)`);
    }
    await tid("draw-selected").waitFor({ timeout: 5000 });
    const said = (await tid("draw-selected").first().innerText()).replace(/\s+/g, " ").trim();
    const no = (said.match(part === "Downspout" ? /D\d+/ : new RegExp(`${part} № ?\\d+`)) || [])[0]; // one word everywhere: «D2» (#5234)
    h.expect(!!no, `the plate names the picked ${part} (${said})`);
    const plate = tid("draw-summary").first();
    await sheetGone(p);
    await pastDoubleTap(p);
    h.expect((await plate.getAttribute("role")) === "button", `the picked ${part}'s plate is a button`);
    await plate.click();
    await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="attr-panel"]')].some((e) => e.getBoundingClientRect().height > 0), null, { timeout: 5000 });
    const win = (await p.evaluate(() => [...document.querySelectorAll('[aria-modal="true"]')].filter((e) => e.getBoundingClientRect().height > 0).map((e) => e.innerText).join(" | "))).replace(/\s+/g, " ");
    h.expect(win.includes(no), `a press on the plate: the window of ${no} (${win.slice(0, 80)})`);
    await winSave(p); // no edit: closes
    await sheetGone(p);
  };
  const asked = async () => (wide ? (await tid("attr-win-ask").count()) > 0 : (await p.getByText("Сохранить изменения?").locator("visible=true").count()) > 0);
  const dsOf = async () => (await els()).filter((e) => e.kind === "downspout");
  const waitDs = (n) => p.waitForFunction(([k, want]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind === "downspout").length === want, [KEY, n], { timeout: 8000 });
  /** a downspout's menu (it opens by itself when one is put) closed */
  const closeAttrs = async () => {
    await tid("attr-panel").waitFor({ timeout: 5000 });
    await winSave(p); // the window's own «Сохранить» (DS §7.3, #2412 PR3): its edits kept
  };
  /** «Водосток» picked, a tap on the gutter drawn at `y` (a share of the surface) */
  const putDs = async (y, n) => {
    await pastDoubleTap(p);
    if ((await tid("draw-tool-ds").getByRole("button").getAttribute("aria-pressed")) !== "true") await tid("draw-tool-ds").getByRole("button").click(); // #4793: a press on the CHOSEN tool opens its window
    await pastDoubleTap(p);
    const b = await p.getByTestId("draw-surface").boundingBox();
    await p.mouse.click(b.x + b.width * 0.35, b.y + b.height * y);
    await waitDs(n);
    await closeAttrs();
  };
  const stroke = async (y) => {
    const b = await p.getByTestId("draw-surface").boundingBox();
    const a = [b.x + b.width * 0.15, b.y + b.height * y], z = [b.x + b.width * 0.55, b.y + b.height * y];
    await pickTool(p, "line");
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((z[0] - a[0]) * i) / 12, a[1]);
    await p.mouse.up();
    await skipLength(p);
  };
  const waitRuns = (n) => p.waitForFunction(([k, want]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind === "run").length === want, [KEY, n], { timeout: 8000 });

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });

  // a gutter with the company's defaults (white)
  await stroke(0.25);
  await waitRuns(1);
  const first = (await runs())[0];
  h.expect(first.attrs.color === "white", `the first gutter: the company's colour (${first.attrs.color})`);

  // two taps on «Желоб»: «Для новых желобов»; brown there
  await openNew("line");
  h.expect((await tid("attr-length").count()) === 0 && (await tid("attr-story").count()) === 0, "no length and no story among the new gutters' rows");
  await choose("attr-color", "brown");
  await p.waitForFunction(() => /Brown/.test(document.querySelector('[data-testid="draw-new-defaults"]')?.textContent || ""), null, { timeout: 5000 });
  // #3015 / #3051: «Для новых» — Размер · Цвет in one line, nothing cut; the profile tiles even
  { const bad = await pairFits(p, "attr-size", "attr-color"); h.expect(bad === "", `size · colour in one line (${bad || "ok"})`); }
  { const bad = await tilesEven(p, "attr-profile"); h.expect(bad === "", `the profile tiles are even (${bad})`); }
  await h.shot("new-runs");
  // #3090 п.3 (rule 2, one accent): while the window is open its «Сохранить» is the accent, «Готово» in the header is not; closed — it is again
  // the button's fill: the first layer under the testID that has one (the pressable itself is clear)
  const bg = (id) => p.evaluate((i) => { const r = [...document.querySelectorAll(`[data-testid="${i}"]`)].find((e) => e.getClientRects().length > 0); const c = r ? [r, ...r.querySelectorAll("*")].map((e) => getComputedStyle(e).backgroundColor).find((x) => x && x !== "rgba(0, 0, 0, 0)" && x !== "transparent") : ""; return c || ""; }, id);
  const accent = await bg("attr-win-save");
  h.expect(accent !== "" && (await bg("draw-done")) !== accent, `a window open: «Готово» is not the accent (${await bg("draw-done")} vs ${accent})`);
  await closeNew();
  await p.waitForFunction((a) => { const r = [...document.querySelectorAll('[data-testid="draw-done"]')].find((e) => e.getClientRects().length > 0); return !!r && [r, ...r.querySelectorAll("*")].map((e) => getComputedStyle(e).backgroundColor).find((x) => x && x !== "rgba(0, 0, 0, 0)" && x !== "transparent") === a; }, accent, { timeout: 5000 });
  h.expect(true, "the window closed: «Готово» is the accent again");

  // #2987: a change in «Новые …» without «Сохранить» is not kept — «Закрыть» asks, «Не сохранять» drops it
  await openNew("line");
  await choose("attr-color", "white");
  await winClose(p);
  for (let i = 0; i < 300 && !(await asked()); i++) await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
  h.expect(await asked(), "«Закрыть» with a change asks «Сохранить изменения?»");
  if (wide) await tid("attr-win-ask-discard").getByRole("button").click();
  else await p.getByRole("button", { name: "Не сохранять" }).locator("visible=true").click();
  await gone();
  await sheetGone(p);

  // a new gutter is brown; the first one keeps white
  await stroke(0.6);
  await waitRuns(2);
  const two = await runs();
  const second = two.find((r) => r.id !== first.id);
  h.expect(second.attrs.color === "brown", `the new gutter: brown (${second.attrs.color})`);
  h.expect(two.find((r) => r.id === first.id).attrs.color === "white", "the gutter drawn before: still white");

  // «Водосток» (before the reload: the reload fits the drawing to the screen and a gutter may lie under the toolbar — #1630)
  // a downspout put before: the company's size
  await putDs(0.25, 1);
  const dsBefore = (await dsOf())[0];
  // two taps — «Для новых водостоков», its own rows; 3×4 there
  await openNew("ds");
  await tid("attr-ds-size").waitFor({ timeout: 5000 });
  await choose("attr-ds-size", "3x4");
  await p.waitForFunction(() => /3×4/.test(document.querySelector('[data-testid="draw-new-defaults"]')?.textContent || ""), null, { timeout: 5000 });
  // spec 72 С2 (#3300): the same window as a downspout's own, titled «Для новых downspout» — in the sheet's head with ✕ on the phone,
  // on top of the side column wider; «Закрыть / Сохранить» at the bottom (DS §7.3)
  const title = await tid(wide ? "draw-new-title" : "sheet-title").innerText();
  h.expect(/^Для новых downspout$/.test(title.trim()), `«Для новых downspout» is the title (${JSON.stringify(title.slice(0, 60))})`);
  if (!wide) h.expect((await tid("sheet-close").count()) === 1, "the sheet's ✕ in its head");
  h.expect((await tid("attr-win-close").count()) === 1 && (await tid("attr-win-save").count()) === 1, "«Закрыть» and «Сохранить» at the bottom");
  await closeNew();
  // a new downspout is 3×4; the one put before keeps the company's size
  await putDs(0.6, 2);
  const dsNew = (await dsOf()).find((x) => x.id !== dsBefore.id);
  h.expect(dsNew.attrs.size === "3x4", `the new downspout: 3×4 (${dsNew.attrs.size})`);
  h.expect((await dsOf()).find((x) => x.id === dsBefore.id).attrs.size === dsBefore.attrs.size && dsBefore.attrs.size !== "3x4", `the downspout put before: still ${dsBefore.attrs.size}`);
  await plateOpens("Downspout"); // the downspout just put is the picked one
  // #4996: kept WITH THE MEASUREMENT (every phone, tablet, the office) — the measurement's row has it
  await p.waitForFunction((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.measurements || []).some((m) => m.newDefaults?.run?.color === "brown" && m.newDefaults?.ds?.size === "3x4"), KEY, { timeout: 8000 });
  h.expect(true, "#4996: the measurement keeps «Для новых» (brown gutters, 3×4 downspouts)");
  // a phone of an older build kept it in its own key: the measurement without it, the key with it — opened, it is moved into the
  // measurement once and the key's entry goes (code review №4: the move itself checked)
  const OLD = "octo.mod.gutters.newDefaults.v1";
  // written from a page without the app (h.seed, CHECKS §9 №12): the running app would write its own state over it when left
  const here = new URL(p.url());
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const ms = st.db.moduleData.gutters.measurements;
  const m0 = ms.find((x) => x.newDefaults);
  const mid = m0.id;
  const oldEntry = { [mid]: m0.newDefaults };
  delete m0.newDefaults;
  await h.seed(KEY, st);
  await h.seed(OLD, oldEntry);
  await h.go(here.pathname + here.search);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await p.waitForFunction(([k, id]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.measurements || []).find((m) => m.id === id)?.newDefaults?.run?.color === "brown", [KEY, mid], { timeout: 8000 });
  await p.waitForFunction(([old, id]) => !(JSON.parse(localStorage.getItem(old) || "{}") || {})[id], [OLD, mid], { timeout: 8000 });
  h.expect(true, "#4996: the older phone's entry is moved into the measurement and removed from the phone");
  // after a reload (the same measurement): still brown for new ones (kept with the measurement)
  await p.reload();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await openNew("line");
  h.expect((await chosen("attr-color")) === "Brown", `after a reload: «Для новых gutter» still brown (${await chosen("attr-color")})`);
  // #4793 (founder 20.12): «Для новых …» says it is the setting of the whole drawing
  h.expect(/всего чертежа/.test(await tid("draw-new-defaults").first().innerText()), "«Для новых gutter»: «Настройка всего чертежа»");
  await h.shot("whole-drawing");
  // «Как в настройках компании»: white again (as in the company's settings), kept by «Сохранить»
  await tid("draw-new-defaults-reset").getByRole("button").click();
  await p.waitForFunction(() => !document.querySelector('[data-testid="draw-new-defaults-reset"]'), null, { timeout: 5000 });
  h.expect((await chosen("attr-color")) === "White", `«Сбросить»: the company's colour again (${await chosen("attr-color")})`);
  await closeNew();
  // a gutter drawn now is white again (between the two that are there after the reload fitted them to the screen)
  const before = (await runs()).length;
  await stroke(0.45);
  await waitRuns(before + 1);
  const newest = (await runs()).find((r) => r.id !== first.id && r.id !== second.id);
  h.expect(newest.attrs.color === "white", `after «Сбросить»: a new gutter is white again (${newest.attrs.color})`);
  // «Для новых водостоков» after the reload: still 3×4; «Сбросить» — the company's size
  await openNew("ds");
  h.expect(/3×4/.test(await chosen("attr-ds-size")), `after a reload: «Для новых downspout» still 3×4 (${await chosen("attr-ds-size")})`);
  await tid("draw-new-defaults-reset").getByRole("button").click();
  await p.waitForFunction(() => !document.querySelector('[data-testid="draw-new-defaults-reset"]'), null, { timeout: 5000 });
  h.expect(!/3×4/.test(await chosen("attr-ds-size")), "«Сбросить»: the company's size again");
  await closeNew();

  // #4793 (founder 19.12): no «Свойства» row in «⋯» — a press on the tool that is ALREADY chosen opens the same window (a screen reader has no double tap)
  await pastDoubleTap(p);
  await tid("draw-who").getByRole("button").click();
  await tid("menu-items").waitFor({ timeout: 3000 });
  h.expect(!/Свойства|Как рисовать новые/.test(await tid("menu-items").innerText()), "#4793: «⋯» has no «Свойства» / «Как рисовать новые» row");
  await pressEscUntilClosed(p, tid("menu-items"));
  await pastDoubleTap(p);
  const lineBtn = tid("draw-tool-line").getByRole("button");
  if ((await lineBtn.getAttribute("aria-pressed")) !== "true") { await lineBtn.click(); await pastDoubleTap(p); } // not chosen yet: the first press picks it
  await lineBtn.click(); // the chosen tool pressed once more
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="draw-new-defaults"]')].some((e) => e.getClientRects().length > 0), null, { timeout: 5000 });
  await closeNew();

  // «Новые — так же» (#2987): a gutter made brown in its own window with the switch on — the next gutter is brown too
  // the gutter drawn last (y 0.45) has no downspout on it: two taps on its middle open its own window
  await pastDoubleTap(p);
  if ((await tid("draw-tool-line").getByRole("button").getAttribute("aria-pressed")) !== "true") await tid("draw-tool-line").getByRole("button").click(); // pick it (#4793: a press on the CHOSEN one opens its window)
  await pastDoubleTap(p);
  {
    const sb = await p.getByTestId("draw-surface").boundingBox();
    const at = await p.evaluate((id) => { const r = document.querySelector(`[id="run-${id}"]`)?.getBoundingClientRect(); return r ? [r.x + r.width * 0.6, r.y + r.height / 2] : null; }, newest.id);
    const [x, yy] = at ?? [sb.x + sb.width * 0.45, sb.y + sb.height * 0.45];
    await doubleTapUntil(p, x, yy, { fn: () => [...document.querySelectorAll('[data-testid="attr-panel"]')].some((e) => e.getBoundingClientRect().height > 0), arg: null }, "the gutter's own window");
  }
  h.expect(/^(K-Style|Half Round|Fascia|Box|Euro) \S+″$/.test((await tid(wide ? "attr-title" : "sheet-title").first().innerText()).trim()), "a gutter's window, titled by its kind (#4155; not a downspout's)");
  await choose("attr-color", "brown");
  await tid("attr-also-new").click();
  await winSave(p);
  // #4793 (director 20.12, review п.(а)): the picked gutter's window opens by a press on its plate — the way a screen reader reaches it
  // («Свойства» left «⋯»); on 820/1280 the column is the window (the plate keeps «Просмотр», not checked here)
  await plateOpens("Gutter");
  const had = (await runs()).length;
  // a free height (#4248: the reload fits the drawing with room for its labels — a gutter may lie at 0.7; a stroke started on a line moves it)
  const freeY = await p.evaluate((ys) => {
    const b = [...document.querySelectorAll('[data-testid="draw-surface"]')].find((e) => e.getClientRects().length > 0).getBoundingClientRect();
    const lines = [...document.querySelectorAll('[data-testid="draw-svg"] [id^="run-"]')].map((e) => { const r = e.getBoundingClientRect(); return (r.top + r.bottom) / 2; });
    return ys.find((y) => lines.every((ly) => Math.abs(b.top + b.height * y - ly) > 48)) ?? ys[0];
  }, [0.7, 0.62, 0.78, 0.3, 0.55]);
  await stroke(freeY);
  await waitRuns(had + 1);
  const ids = new Set([first.id, second.id, newest.id]);
  const likeIt = (await runs()).filter((r) => !ids.has(r.id)).pop();
  h.expect(likeIt && likeIt.attrs.color === "brown", `«Новые — так же»: the next gutter takes the colour (${likeIt && likeIt.attrs.color})`);

  // #4793 (founder 20.12): one gutter changed in ITS window (no «Новые — так же») stays changed; the next new ones are drawn by the
  // drawing's setting (brown, from «Новые — так же» above); both kept after the drawing is left and opened again (a reload)
  await pastDoubleTap(p);
  {
    const at = await p.evaluate((id) => { const r = document.querySelector(`[id="run-${id}"]`)?.getBoundingClientRect(); return r ? [r.x + r.width * 0.6, r.y + r.height / 2] : null; }, likeIt.id);
    await doubleTapUntil(p, at[0], at[1], { fn: () => [...document.querySelectorAll('[data-testid="attr-panel"]')].some((e) => e.getBoundingClientRect().height > 0), arg: null }, "the last gutter's own window");
  }
  h.expect(/^Только этот gutter, не весь чертёж/.test((await tid("attr-only-this").first().innerText()).trim()), "one gutter's window: «Только этот gutter, не весь чертёж»");
  await h.shot("only-this");
  await choose("attr-color", "white");
  await winSave(p);
  await sheetGone(p);
  await p.waitForFunction(([k, id]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).find((e) => e.id === id)?.attrs?.color === "white", [KEY, likeIt.id], { timeout: 8000 });
  const had2 = (await runs()).length;
  const freeY2 = await p.evaluate((ys) => {
    const b = [...document.querySelectorAll('[data-testid="draw-surface"]')].find((e) => e.getClientRects().length > 0).getBoundingClientRect();
    const lines = [...document.querySelectorAll('[data-testid="draw-svg"] [id^="run-"]')].map((e) => { const r = e.getBoundingClientRect(); return (r.top + r.bottom) / 2; });
    return ys.find((y) => lines.every((ly) => Math.abs(b.top + b.height * y - ly) > 48)) ?? ys[0];
  }, [0.85, 0.15, 0.38, 0.52, 0.66]);
  await stroke(freeY2);
  await waitRuns(had2 + 1);
  const known = new Set([...ids, likeIt.id]);
  const after1 = (await runs()).filter((r) => !known.has(r.id)).pop();
  h.expect(after1 && after1.attrs.color === "brown", `one gutter changed alone: the next new one is by the drawing's setting (${after1 && after1.attrs.color})`);
  await p.reload();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const back = await runs();
  h.expect(back.find((r) => r.id === likeIt.id)?.attrs.color === "white" && back.find((r) => r.id === after1.id)?.attrs.color === "brown", "after leaving and opening again: the changed one white, the new one brown");
  await openNew("line");
  h.expect((await chosen("attr-color")) === "Brown", `after leaving and opening again: «Для новых gutter» still brown (${await chosen("attr-color")})`);
  await closeNew();

  // one tap on a tool that is NOT chosen just picks it (no properties; #4793: on the chosen one — it opens them)
  await pastDoubleTap(p);
  await tid("draw-tool-ds").getByRole("button").click();
  await pastDoubleTap(p);
  h.expect(!(await shown()), "one tap on a tool that is not chosen: it is picked, nothing opens");
};
