/**
 * e2e 5559 — the canvas toolbar folds out (#5559, the founder 30.12: «мне не нравится… увеличивается размер этой панели», «как мне зайти в настройки»). Every view:
 * - a press on the tool in use puts its kinds in the row in place of the neighbours; the plate, its place and the sums' plate over it keep their size to the pixel;
 * - a kind chosen — the next gutter is of it, with the size and the hanger the window would give; the drawn one is not changed; «Размер, цвет» stands under the same finger:
 *   two quick taps open the window «Для новых …»;
 * - «Эт» folds the four storeys out: the picked gutter goes to the chosen one, «Вернуть» and one «Назад» bring it back; ✕ and Esc change nothing;
 * - a touch past the row only puts it away: nothing is drawn or picked, also when it goes on as a stroke;
 * - the same at the left edge (a column), at the top and on a phone on its side; every word stands whole; the grip folds the row and carries the toolbar.
 * Finds things by testID; waits on what it checks.
 */
const { settle } = require("../settle.cjs");
const { enableGutters, pickTool, pickStory, pressUndo, pastDoubleTap, skipLength, winClose, winSave, unpick } = require("../gutters.cjs");
const { sheetGone, escOnPage } = require("../sheet.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const els = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt), KEY);
  const runs = async () => (await els()).filter((e) => e.kind === "run");
  const waitRuns = (n) => p.waitForFunction(([k, want]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind === "run").length === want, [KEY, n], { timeout: 8000 });
  const storyIs = (id, n) => p.waitForFunction(([k, i, want]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => e.id === i && !e.deletedAt && Number(e.attrs?.story ?? 1) === want), [KEY, id, n], { timeout: 6000 });
  const box = async (id) => { const r = await tid(id).first().boundingBox(); return r && [r.x, r.y, r.width, r.height].map((x) => Math.round(x * 10) / 10).join(","); };
  const mid = async (id) => { const b = await tid(id).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const folded = () => p.getByTestId("toolbar-fold").waitFor({ state: "detached", timeout: 4000 });
  const open = async (id) => { await pastDoubleTap(p); await p.mouse.click(...(await mid(id))); await tid("fold-head").waitFor({ timeout: 4000 }); };
  const stroke = async (fy, x0 = 0.15, x1 = 0.55) => {
    const b = await p.getByTestId("draw-surface").boundingBox(), y = b.y + b.height * fy;
    await p.mouse.move(b.x + b.width * x0, y); await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (x0 + ((x1 - x0) * i) / 12), y);
    await p.mouse.up();
  };
  /** every word of the row whole inside its own place, the places one after another, none under the grip, 44 to the finger */
  const words = async (where) => {
    const bad = await p.evaluate(() => {
      const f = [...document.querySelectorAll('[data-testid="toolbar-fold"]')].find((e) => e.getClientRects().length), bar = f.closest('[role="toolbar"]').getBoundingClientRect(), grip = document.querySelector('[data-testid="draw-grip"]').getBoundingClientRect(), out = [];
      const col = bar.height > bar.width;
      const frame = f.querySelector('[data-testid="fold-frame"]')?.getBoundingClientRect();
      if (frame && (frame.left < bar.left || frame.right > bar.right || frame.top < bar.top || frame.bottom > bar.bottom || frame.height < 55 || frame.width < 55)) out.push(`the frame ${JSON.stringify(frame)} is not in the plate`);
      const lens = cells0(f).map((r) => (col ? r.height : r.width));
      if (Math.max(...lens) - Math.min(...lens) > 1) out.push(`the places are not equal: ${lens.map(Math.round)}`);
      function cells0(x) { return [...x.querySelectorAll('[role="radio"], [data-testid="fold-head"]')].map((e) => e.getBoundingClientRect()); }
      const cells = [...f.querySelectorAll('[role="radio"], [data-testid="fold-head"]')].map((e) => ({ id: e.dataset.testid, r: e.getBoundingClientRect(), texts: [...e.querySelectorAll("*")].filter((x) => !x.childElementCount && x.textContent) }));
      if (cells.length !== 5) out.push(`${cells.length} places`);
      for (const [i, c] of cells.entries()) {
        if ((col ? c.r.height : c.r.width) < 43.5) out.push(`${c.id} ${Math.round(c.r.width)}×${Math.round(c.r.height)}`);
        const next = cells[i + 1]?.r ?? grip;
        if (col ? c.r.bottom > next.top + 1 : c.r.right > next.left + 1) out.push(`${c.id} runs over the next`);
        for (const x of c.texts) {
          const g = document.createRange(); g.selectNodeContents(x);
          const r = g.getBoundingClientRect(), a = col ? bar : c.r;
          if (r.left < a.left - 0.5 || r.right > a.right + 0.5 || r.top < Math.max(bar.top, c.r.top) - 0.5 || r.bottom > Math.min(bar.bottom, c.r.bottom) + 0.5 || x.scrollWidth > x.clientWidth + 1) out.push(`«${x.textContent}» cut`);
        }
      }
      return out;
    });
    h.expect(!bad.length, `${where}: every word whole, each place 44 (${bad.join("; ")})`);
  };
  const placeTo = async (k) => {
    const g = await mid("draw-grip"), vp = p.viewportSize();
    const to = { left: [6, vp.height / 2], right: [vp.width - 6, vp.height / 2], bottom: [vp.width / 2, vp.height - 6], top: [vp.width / 2, 6] }[k];
    await p.mouse.move(...g); await p.mouse.down();
    for (let i = 1; i <= 15; i++) await p.mouse.move(g[0] + ((to[0] - g[0]) * i) / 15, g[1] + ((to[1] - g[1]) * i) / 15);
    await p.getByTestId(`draw-drop-${k}`).waitFor({ state: "visible", timeout: 5000 });
    h.expect((await p.getByTestId("toolbar-fold").count()) === 0, `carried to the ${k}: folded`);
    await p.mouse.up();
    await p.getByTestId("draw-grip-hint").waitFor({ state: "detached", timeout: 4000 });
    await settle(p);
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await stroke(0.25);
  await skipLength(p);
  await waitRuns(1);
  const first = (await runs())[0];
  await unpick(p);
  await tid("draw-summary-box").waitFor({ timeout: 5000 });
  await settle(p);
  const bar = await box("draw-toolbar"), sums = await box("draw-summary-box"), grip = await box("draw-grip");
  const still = async (what) => { h.expect((await box("draw-toolbar")) === bar && (await box("draw-grip")) === grip, `${what}: the toolbar is as it was (${bar} → ${await box("draw-toolbar")})`); h.expect((await box("draw-summary-box")) === sums, `${what}: the sums' plate too (${sums} → ${await box("draw-summary-box")})`); };
  h.expect((await tid("draw-tool-line").getByTestId("tool-opens").count()) === 1 && (await tid("draw-story").getByTestId("tool-opens").count()) === 1 && (await tid("draw-tool-ds").getByTestId("tool-opens").count()) === 0, "the corner — on the tool in use and on the storey only");
  await h.shot("folded");

  // the kinds
  await open("draw-tool-line");
  await still("the gutter's kinds");
  h.expect((await tid("plate-say").innerText()).trim() === "Новые gutter: K-Style", `the plate says what is chosen (${await tid("plate-say").innerText()})`);
  h.expect((await p.getByTestId("fold-euro").count()) === 0, "«Euro» is not offered");
  h.expect((await p.getByTestId("fold-k").getAttribute("aria-checked")) === "true" && (await p.getByTestId("fold-fascia").getAttribute("aria-checked")) === "false", "K-Style is the chosen one");
  await words("gutter");
  await h.shot("gutter");
  // a touch past it: put away, nothing else — also when the finger goes on
  await stroke(0.5);
  await folded();
  await still("put away");
  await settle(p);
  h.expect((await runs()).length === 1 && (await tid("draw-selected").count()) === 0 && !(await tid("quick-length").count()), "a stroke past the row draws nothing");
  await open("draw-tool-line");
  { const b = await p.locator(`[id="run-${first.id}"]`).first().boundingBox(); await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); }
  await folded();
  await settle(p);
  h.expect((await tid("draw-selected").count()) === 0, "a tap past the row on a gutter picks nothing");
  // Esc
  await open("draw-tool-line");
  await escOnPage(p);
  await folded();
  h.expect((await tid("draw-surface").count()) === 1, "Esc puts the row away and stays on the drawing");
  // a kind
  await open("draw-tool-line");
  await pastDoubleTap(p);
  await tid("fold-half_round").click();
  await folded();
  h.expect((await tid("plate-say").innerText()).trim() === "Новые gutter: Half Round", "the plate says the kind just chosen");
  await still("a kind chosen");
  // while it says words the plate is not pressed (the figures under them open the review)
  { const url = p.url(); await p.mouse.click(...(await mid("draw-summary-box"))); await settle(p); h.expect(p.url() === url && (await tid("draw-surface").count()) === 1 && (await runs()).length === 1, "the plate's words are not a button"); }
  await tid("plate-say").waitFor({ state: "detached", timeout: 5000 });
  await stroke(0.42);
  await skipLength(p);
  await waitRuns(2);
  const second = (await runs()).find((r) => r.id !== first.id);
  h.expect(second.attrs.profile === "half_round" && second.attrs.hanger !== first.attrs.hanger, `the next gutter is Half Round with its own hanger (${second.attrs.profile}, ${second.attrs.hanger})`);
  h.expect((await runs()).find((r) => r.id === first.id).attrs.profile === "k", "the drawn one is as it was");

  // the kind already chosen: put away, nothing is written — not a word, nothing in the queue
  {
    const db = () => p.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); return JSON.stringify([s.db.moduleData, s.outbox ?? null]); }, KEY);
    await settle(p);
    const was = await db();
    await open("draw-tool-line");
    await pastDoubleTap(p);
    await tid("fold-half_round").click();
    await folded();
    await settle(p);
    h.expect((await db()) === was && (await p.getByTestId("plate-say").count()) === 0, "the chosen kind pressed again writes nothing");
  }
  // the kinds are the new ones': a gutter picked on the drawing is let go, the row stands
  { const b = await p.locator(`[id="run-${first.id}"]`).first().boundingBox(); await pastDoubleTap(p); await p.mouse.click(b.x + b.width * 0.4, b.y + b.height / 2); }
  await tid("draw-selected").first().waitFor({ timeout: 4000 });
  await open("draw-tool-line");
  await p.getByTestId("draw-selected").first().waitFor({ state: "detached", timeout: 4000 });
  h.expect((await tid("fold-head").count()) === 1, "the pick is let go, the row stands");
  // the keyboard: Tab goes round the row, never under the screen
  { const seen = []; for (let i = 0; i < 6; i++) { seen.push(await p.evaluate(() => document.activeElement?.closest("[data-testid]")?.dataset.testid)); await p.keyboard.press("Tab"); } h.expect(new Set(seen.slice(0, 5)).size === 5 && seen.every((x) => /^fold-/.test(x || "")) && seen[5] === seen[0], `Tab goes round the row (${seen.join(", ")})`); }
  await escOnPage(p);
  await folded();

  // two quick taps on the same place — the window; «Закрыть» — back
  await pastDoubleTap(p);
  { const at = await mid("draw-tool-line"); await p.mouse.dblclick(...at); }
  await tid("draw-new-defaults").first().waitFor({ timeout: 5000 });
  h.expect((await p.getByTestId("toolbar-fold").count()) === 0, "the row is put away under the window");
  h.expect((await tid("attr-profile-half_round").first().locator("xpath=descendant-or-self::*[@aria-checked or @aria-pressed or @aria-selected]").evaluateAll((e) => e.some((x) => ["aria-checked", "aria-pressed", "aria-selected"].some((k) => x.getAttribute(k) === "true")))), "the window has the kind chosen in the row");
  await h.shot("window");
  if (h.layout.width > 390) {
    // the column stays beside the canvas: a kind of the row goes into its draft, its own edit is kept, nothing is the drawing's until «Сохранить»
    const kind = (k) => tid(`attr-profile-${k}`).first().locator("xpath=descendant-or-self::*[@aria-checked]").first().getAttribute("aria-checked");
    await tid("attr-profile-box").first().click();
    await open("draw-tool-line");
    h.expect((await p.getByTestId("fold-box").getAttribute("aria-checked")) === "true", "the row shows the draft's kind");
    await pastDoubleTap(p);
    await tid("fold-fascia").click();
    await folded();
    h.expect((await kind("fascia")) === "true", "the open column shows the kind chosen in the row");
    h.expect(!(await tid("draw-tool-line").innerHTML()).includes("NaN") && (await tid("attr-win-save").count()) === 1, "«Сохранить» is still to be pressed");
    { const at = await mid("draw-tool-line"); await pastDoubleTap(p); await p.mouse.dblclick(...at); }
    await folded();
    h.expect((await kind("fascia")) === "true", "«Размер, цвет» over the open column keeps its draft");
    await winSave(p);
    await p.getByTestId("draw-new-defaults").first().waitFor({ state: "detached", timeout: 5000 });
    await open("draw-tool-line");
    h.expect((await p.getByTestId("fold-fascia").getAttribute("aria-checked")) === "true", "saved: Fascia is the drawing's");
    await pastDoubleTap(p);
    await tid("fold-half_round").click();
    await folded();
  } else await winClose(p);
  await sheetGone(p);

  // the downspout: another tool is only put on; then its kinds
  await pastDoubleTap(p);
  await p.mouse.click(...(await mid("draw-tool-ds")));
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="draw-tool-ds"] [aria-pressed="true"]')].length > 0, null, { timeout: 3000 });
  h.expect((await p.getByTestId("toolbar-fold").count()) === 0, "a tool not in use is only put on");
  await open("draw-tool-ds");
  await words("downspout");
  // (a narrow plate takes the short words a frame after it is measured: wait for them)
  await p.waitForFunction(() => { const e = [...document.querySelectorAll('[data-testid="plate-say"]')].find((x) => x.getClientRects().length); return !!e && [...e.querySelectorAll("*")].every((x) => x.scrollHeight <= x.clientHeight + 1 && x.scrollWidth <= x.clientWidth + 1); }, null, { timeout: 3000 }).catch(() => h.expect(false, "the plate's words are whole"));
  await h.shot("downspout");
  await pastDoubleTap(p);
  await tid("fold-roundRibbed").click();
  await folded();
  h.expect((await tid("plate-say").innerText()).replace(/\s+/g, " ").trim().endsWith("Corrugated Round"), "the plate says the downspout's kind");

  // the storey of the picked gutter
  await pastDoubleTap(p);
  await pickTool(p, "line");
  await pastDoubleTap(p);
  { const b = await p.locator(`[id="run-${first.id}"]`).first().boundingBox(); await p.mouse.click(b.x + b.width * 0.4, b.y + b.height / 2); }
  await tid("draw-selected").first().waitFor({ timeout: 4000 });
  await open("draw-story");
  h.expect(/^Этаж( выбранного gutter:)? 1$/.test((await tid("plate-say").innerText()).trim()), `the plate says whose storey it is (${await tid("plate-say").innerText()})`);
  await words("storey");
  await h.shot("storey");
  await pastDoubleTap(p);
  await tid("fold-head").click(); // ✕
  await folded();
  await storyIs(first.id, 1);
  await pickStory(p, 3);
  await storyIs(first.id, 3);
  await pressUndo(p, "Этаж 3");
  await storyIs(first.id, 1);
  await pickStory(p, 4);
  await storyIs(first.id, 4);
  await tid("draw-undo").getByRole("button").click();
  await storyIs(first.id, 1);

  // at the other edges, and a phone on its side: the same
  for (const k of ["left", "top", "right"]) {
    await placeTo(k);
    const was = await box("draw-toolbar");
    for (const c of ["draw-tool-line", "draw-story"]) {
      if (c === "draw-tool-line") await pickTool(p, "line");
      await open(c);
      h.expect((await box("draw-toolbar")) === was, `${k}, ${c}: the same size (${was} → ${await box("draw-toolbar")})`);
      await words(`${k}, ${c}`);
      await h.shot(`${k}-${c.replace("draw-", "")}`);
      const s = await p.getByTestId("draw-surface").boundingBox();
      await p.mouse.click(s.x + s.width / 2, s.y + s.height * 0.6);
      await folded();
    }
  }
  h.expect((await runs()).length === 2, "nothing was drawn by all that");
  // the grip takes an open row along folded
  await open("draw-story");
  await placeTo("bottom");
  h.expect((await box("draw-toolbar")) === bar, `back at the bottom as it was (${bar} → ${await box("draw-toolbar")})`);
  if (h.layout.width === 390) {
    for (const [w, ht] of [[375, 667], [430, 932], [844, 390]]) {
      await p.setViewportSize({ width: w, height: ht });
      await settle(p);
      await pickTool(p, "ds");
      const was = await box("draw-toolbar");
      await open("draw-tool-ds");
      h.expect((await box("draw-toolbar")) === was, `${w}: the same size (${was} → ${await box("draw-toolbar")})`);
      await words(`${w} downspout`);
      await h.shot(`w${w}`);
      await escOnPage(p);
      await folded();
    }
  }
};
