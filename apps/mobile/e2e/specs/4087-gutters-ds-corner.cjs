/**
 * e2e 4087 — #2287 (founder 20.11: «я не могу передвинуть даунспот за угол… он у меня не может через угол перепрыгнуть»;
 * docs/specs/33-gutters-canvas.md П43 С1, С4). Every view.
 * - an L: two gutters with a corner; a downspout on the first;
 * - dragged by the finger round the corner onto the second: the store has it on the second gutter, its mark stands on that line;
 * - «Назад» (the canvas's undo): back on the first gutter.
 * Finds things by testID; waits on what it checks (no fixed sleeps).
 */
const { skipLength, closeDsMenu, canvasAt, enableGutters, DS_MARK } = require("../gutters.cjs");
const { settle } = require("../settle.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const svg = () => p.getByTestId("draw-svg").first();
  const live = (kind) => p.evaluate(([k, kd]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === kd && !e.deletedAt), [KEY, kind]);
  /** waits until the store says so (no sleeps): `test` is run in the page over the live elements of a kind */
  const stored = async (kind, test, arg, what) => {
    const ok = await p.waitForFunction(([k, kd, src, a]) => {
      const els = ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => e.kind === kd && !e.deletedAt);
      return new Function("els", "a", `return (${src})(els, a)`)(els, a);
    }, [KEY, kind, test.toString(), arg], { timeout: 6000 }).then(() => true, () => false);
    h.expect(ok, `${what} (${JSON.stringify(await live(kind))})`);
  };
  const drag = async (a, b) => {
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12);
    await p.mouse.up();
    await skipLength(p);
    await settle(p, { quietMs: 120, maxMs: 2000 });
  };

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await tid("module-gutters-status").filter({ hasText: /^Без срока/ }).waitFor({ timeout: 5000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.3;
  const x0 = b.x + b.width * 0.15, x1 = b.x + b.width * 0.5;
  const y1 = y + b.height * 0.3;

  // the L: along, then down from its right end (a corner)
  await drag([x0, y], [x1, y]);
  await stored("run", (els) => els.length === 1, null, "the first gutter");
  await canvasAt(p, x1, y);
  await drag([x1, y], [x1, y1]);
  await stored("run", (els) => els.length === 2, null, "the second gutter: an L");
  const runs = await live("run");
  const first = runs.find((r) => Math.abs(r.geom.a[1] - r.geom.b[1]) < Math.abs(r.geom.a[0] - r.geom.b[0]));
  const second = runs.find((r) => r.id !== first.id);

  // the downspout on the first gutter (put by the program on a new line, or by hand)
  if ((await live("downspout")).length === 0) {
    await tid("draw-tool-ds").getByRole("button").click();
    await p.mouse.click(x0 + (x1 - x0) * 0.4, y + 2);
    await closeDsMenu(p);
    await tid("draw-tool-line").getByRole("button").click();
  }
  await stored("downspout", (els) => els.length >= 1, null, "a downspout");
  const ds0 = (await live("downspout")).find((e) => e.geom.runId === first.id) ?? (await live("downspout"))[0];
  if (ds0.geom.runId !== first.id) {
    h.expect(false, `the downspout is not on the first gutter (${JSON.stringify(ds0.geom)})`);
  }
  await h.shot("before");

  // dragged by the finger round the corner, well down the second gutter (С1)
  const marks = svg().locator(DS_MARK);
  const boxes = await marks.evaluateAll((cs) => cs.map((c) => { const r = c.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
  const mark = boxes.filter(([, my]) => Math.abs(my - y) < 20).sort((a, c) => Math.abs(a[0] - x1) - Math.abs(c[0] - x1))[0];
  h.expect(!!mark, `a downspout mark on the first gutter (${JSON.stringify(boxes)})`);
  await canvasAt(p, mark[0], mark[1]);
  await drag(mark, [x1 + 4, y + (y1 - y) * 0.6]);
  await stored("downspout", (els, a) => els.some((e) => e.id === a.id && e.geom.runId === a.second && e.geom.atIn > 12), { id: ds0.id, second: second.id }, "the store: the downspout went over to the second gutter (С1)");
  h.expect((await live("run")).length === 2, "dragging a downspout draws no line");
  const after = await marks.evaluateAll((cs) => cs.map((c) => { const r = c.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
  h.expect(after.some(([mx, my]) => Math.abs(mx - x1) < 8 && my > y + 12), `its mark stands on the second gutter (${JSON.stringify(after)})`);
  await h.shot("after");

  // «Назад»: back on the first gutter
  await tid("draw-undo").getByRole("button").click();
  await stored("downspout", (els, a) => els.some((e) => e.id === a.id && e.geom.runId === a.first), { id: ds0.id, first: first.id }, "«Назад»: back on the first gutter");
};
