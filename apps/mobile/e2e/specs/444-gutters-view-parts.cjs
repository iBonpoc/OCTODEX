/**
 * e2e 444 — «Просмотр замера»: what is on the house as a person reads it (#1766, DS 1.16.0 §8.14; #4331, founder 13.12: «Подробно — не
 * понимаю», the full list of materials belongs to the estimate and the order). Every view.
 * - «Детали», «Gutters», «Углы», «Водостоки» and «Подробно» are gone from the overview; «Что на доме» stands: the gutters by kind
 *   («2 участка» #4800, one length), the three equal downspouts as one row «3 шт» with their length, the corners «1 шт» (#4500);
 * - each row's value is one line, as tall as its title's line; no code (no «.027», «hidden», «plain», «2x3», «2"»), the size reads «2×3»
 *   (#1916); one storey — no «эт N»; founder 16.11: «труба» is never said — only «водосток»;
 * - the parts stay the crew's: their PDF lists them with the supplier's names (#1800): «End Cap – Left / Right», the coil;
 * - on 820 and 1280 «Что на доме» is no wider than layout.formMax (560).
 * Finds things by testID; waits on what it checks.
 */
const { skipLength, closeDsMenu, openView, canvasAt, pastDoubleTap, enableGutters, crewPdf, pickTool } = require("../gutters.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const line = async (xa, ya, xb, yb) => {
    await canvasAt(p, xa, ya);
    await pickTool(p, "line");
    await p.mouse.move(xa, ya);
    await p.mouse.down();
    for (let i = 1; i <= 10; i++) await p.mouse.move(xa + ((xb - xa) * i) / 10, ya + ((yb - ya) * i) / 10);
    await p.mouse.up();
    await skipLength(p);
  };
  const y = b.y + b.height * 0.35, x0 = b.x + b.width * 0.15, x1 = b.x + b.width * 0.75, y1 = b.y + b.height * 0.65;
  await line(x0, y, x1, y);
  await line(x1, y, x1, y1);
  // three downspouts on the first gutter, all the same
  for (const f of [0.2, 0.45, 0.7]) {
    // two taps on a tool open «Для новых водостоков» (#1563 B): the next tap waits out the double tap
    await pastDoubleTap(p);
    await pickTool(p, "ds");
    await canvasAt(p, x0 + (x1 - x0) * f, y);
    await p.mouse.click(x0 + (x1 - x0) * f, y);
    // the downspout's panel may come late on a loaded machine: wait for it, then close it (closeDsMenu gives up after 2 s)
    if (h.layout.width <= 390) await tid("attr-panel").first().waitFor({ timeout: 8000 });
    await closeDsMenu(p);
  }
  await tid("draw-done").waitFor({ timeout: 8000 });

  await openView(p);
  await tid("view-house").waitFor({ timeout: 5000 });
  for (const id of ["view-details", "view-parts", "view-parts-help", "view-run-1", "view-ds-1"]) h.expect((await p.getByTestId(id).count()) === 0, `#4331 no ${id} any more`);
  h.expect((await p.locator('[data-testid^="view-part-"], [data-testid^="view-corner-"], [data-testid^="view-outlet-"]').count()) === 0, "#4331 no part, corner or outlet card");
  const row = async (id) => (await tid(id).innerText()).replace(/\u00a0/g, " ").replace(/\s+/g, " ");

  // the gutters: one row, how many and one length
  const gut = await row("view-house-gutter-0");
  h.expect(/2 участка/.test(gut) && /\d+′/.test(gut), `the gutters: «2 участка» (#4800) and the length (${gut})`);
  h.expect((await tid("view-house-gutter-1").count()) === 0, "one kind of gutter — one row");
  // the downspouts: one row for the three, with their length; one storey — no storey word
  const ds = await row("view-house-ds-0");
  h.expect(/3 шт/.test(ds) && /\d+′/.test(ds), `three equal downspouts are one row «3 шт» with the length (${ds})`);
  h.expect((await tid("view-house-ds-1").count()) === 0, "the three are one row");
  h.expect(/2×3(?!″)/.test(ds) && !/2x3|2"|2″\s*×/.test(ds), `the size «2×3» (${ds})`);
  h.expect(/\b1 шт$/.test(await row("view-house-corners")), `the corners: «1 шт» (#4500: the count once, no bare number) (${await row("view-house-corners")})`);
  const screen = await tid("view-screen").innerText();
  h.expect(!/эт \d/.test(screen), "one storey: no «эт N»");
  // founder 16.11: «труба» is never said — only «водосток»
  h.expect(!/труб/i.test(screen), "no «труба» on the screen");
  const all = (await tid("view-house").innerText()).replace(/\s+/g, " ");
  const codes = all.match(/(^|[\s·])\.\d+|\bhidden\b|\bplain\b|\b\d+x\d+\b|\d"/g);
  h.expect(!codes, `no code in «Что на доме» (${codes})`);

  // each value is one line: no taller than the row's title line
  const rows = tid("view-house").locator('[data-testid^="view-house-"]').locator("visible=true");
  const n = await rows.count();
  h.expect(n === 4 && (await tid("view-house-ends").count()) === 1, `four rows: the gutters, the downspouts, the corners, the ends and outlets (#4800) (${n})`);
  for (let i = 0; i < n; i++) {
    const r = rows.nth(i);
    const lines = await r.evaluate((el) => {
      // the value is the row's last text leaf; its height in lines of its own line-height
      const leaves = [...el.querySelectorAll("*")].filter((e) => !e.children.length && e.textContent.trim());
      const v = leaves[leaves.length - 1];
      const lh = parseFloat(getComputedStyle(v).lineHeight) || v.getBoundingClientRect().height;
      return { text: v.textContent, n: Math.round(v.getBoundingClientRect().height / lh) };
    });
    h.expect(lines.n === 1, `${await r.getAttribute("data-testid")}: the value is one line (${lines.text}: ${lines.n})`);
  }
  await h.shot("house");

  // 820 and 1280: no wider than the form's column
  if (h.layout.width >= 820) {
    const cb = await tid("view-house").boundingBox();
    h.expect(cb.width <= 561, `«Что на доме» is no wider than 560 (${cb.width})`);
  }

  // the parts are the crew's: their PDF, with the supplier's names
  const { text } = await crewPdf(p);
  h.expect(/End Cap Left/.test(text) && /End Cap Right/.test(text), "the crew's PDF: the end caps by side");
  h.expect(/Coil/.test(text), "the crew's PDF: the coil");
  h.expect(!/труб/i.test(text), "the crew's PDF: no «труба»");
};
