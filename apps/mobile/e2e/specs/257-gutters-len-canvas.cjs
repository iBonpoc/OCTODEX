/**
 * e2e 257 — the canvas follows the company's length format (#1092 PR-2, founder 12.11). Every view.
 * «Настройки» → «Миллиметры»; a gutter drawn: the length window types in mm from the start and says what was drawn in mm;
 * after «Применить» the label on the canvas is in mm and the picked gutter's panel says its length in mm; there is no unit
 * choice per line any more.
 */
const { openSetPage, openProps, skipLength, enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const wide = h.layout.width > 390;
  const tid = (id) => p.getByTestId(id).locator("visible=true");

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction(() => /^Без срока/.test((document.querySelector('[data-testid="module-gutters-status"]')?.textContent ?? "").trim()), null, { timeout: 8000 });
  await openSetPage(h, "measure");
  await tid("gset-len-format").waitFor({ timeout: 8000 });
  await tid("gset-len-format-button").click();
  await tid("gset-len-format-mm").click();
  await p.waitForFunction((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.settings?.lenFormat === "mm", KEY, { timeout: 8000 });

  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.35;
  const a = [b.x + b.width * 0.2, y], c = [b.x + b.width * 0.6, y];
  await p.mouse.move(a[0], a[1]);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((c[0] - a[0]) * i) / 12, y);
  await p.mouse.up();

  // the length window: typed in mm from the start, the drawn length in mm
  await tid("quick-length-mm").waitFor({ timeout: 5000 });
  h.expect((await tid("quick-length-ft").count()) === 0, "mm typed from the start, no feet fields");
  const sheet = await tid("quick-length").innerText();
  // #4163 (#4213): the window no longer has the line «По рисунку <длина>» — the drawn length is the field's start (and the tape's big
  // value); the window speaks mm only (CHECKS §9 №164)
  h.expect(/мм/.test(sheet) && !/\d′/.test(sheet), "the window is in mm, no feet: " + sheet.replace(/\n/g, " | ").slice(0, 120));
  // #1181 review Б1: the field and the tape start from the drawn length in mm — not from the inches (60 in → «60», «60 mm»)
  const drawnMm = await tid("quick-length-mm").locator("input").inputValue();
  h.expect(/^\d+$/.test(drawnMm) && Number(drawnMm) > 0, `the field holds the drawn length in whole mm (${drawnMm})`);
  const tapeSays = await tid("quick-length-tape").getAttribute("data-value");
  h.expect(tapeSays.replace(/,/g, "").includes(drawnMm), `the tape's big value is the drawn length in mm (${tapeSays} vs ${drawnMm})`);
  await skipLength(p);

  // the label on the canvas
  // the label says the same mm the window started from: the drawn length in mm, never inches read as mm
  await p.waitForFunction((mm) => [...document.querySelectorAll('[data-testid="draw-svg"] text')].some((t) => { const m = /^№\s\d+ · ([\d,]+) mm$/.exec((t.textContent || "").trim()); return !!m && m[1].replace(/,/g, "") === mm; }), drawnMm, { timeout: 8000 })
    .catch(() => h.expect(false, `the canvas label is «№ 1 · ${drawnMm} mm» (one storey: the length alone, #1275)`));
  h.expect(!(await p.getByTestId("draw-svg").first().locator("text").evaluateAll((ts) => ts.some((t) => /\d′/.test(t.textContent || "")))), "no feet on the canvas");

  // the picked gutter's panel
  await p.mouse.click((a[0] + c[0]) / 2, y);
  if (!wide) await openProps(p);
  await tid("attr-panel").waitFor({ timeout: 5000 });
  h.expect(/\d+ mm/.test(await tid("attr-panel").innerText()), "the panel says the length in mm");
  h.expect((await tid("attr-unit").count()) === 0, "no unit choice per line");
  await h.shot("canvas-mm");
};
