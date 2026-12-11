/**
 * e2e 2663 — #2663 (debts of the drawing screen, #3995; K2 check #2662): the round downspout's window. Every view.
 * - one «Колено» row (`attr-elbow-round`, the angle is its style) and one «Смещение» row (`attr-offset-qty`) — no A/B rows;
 * - its default: 1 × 75° and 1 × 2″ (the engine's, the company has no own); a count taken to 0 stays 0 — the default 1 × 2″ never
 *   comes back (the store keeps a 0, rule 16);
 * - an old drawing with two angles / two lengths: the row shows the first, the others are said under it («Ещё в чертеже»,
 *   `attr-elbow-rest`, `attr-offset-rest`) and never rewritten.
 * Finds things by testID; waits on what it checks (no pauses).
 */
const { skipLength, pickAttr, pickDsKind, enableGutters, dsMore, openProps, DS_MARK } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const stroke = async (a, b) => {
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12);
    await p.mouse.up();
  };
  const dsAttrs = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).find((e) => e.kind === "downspout" && !e.deletedAt)?.attrs ?? null, KEY);
  const stored = (what, src) =>
    p
      .waitForFunction(([k, s]) => {
        const e = ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).find((x) => x.kind === "downspout" && !x.deletedAt);
        return !!e && new Function("a", `return ${s}`)(e.attrs);
      }, [KEY, src], { timeout: 5000 })
      .catch(async () => { throw new Error(`${what}: ${JSON.stringify(await dsAttrs())}`); });
  /** the stepper's count as it reads (the number between − and +) */
  const qtyOf = async (id) => Number(((await tid(id).innerText()).match(/(?:^|\s)(\d+)(?:\s|$)/) || [])[1] ?? NaN);
  const minus = (id) => tid(id).getByRole("button", { name: /−1$/ }).click();

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.42;
  await stroke([b.x + b.width * 0.08, y], [b.x + b.width * 0.4, y]);
  await skipLength(p);
  // a downspout on the gutter, its window; the round smooth kind
  await tid("draw-tool-ds").getByRole("button").click();
  await p.mouse.click(b.x + b.width * 0.24, y + 3);
  await tid("attr-panel").waitFor({ timeout: 5000 });
  await dsMore(p);
  await pickDsKind(p, "roundPlain"); // #4158: on «Вид downspout», then back in the window
  await stored("the store: round", "a.shape === 'round'");

  // one row each, no A / B
  await tid("attr-elbow-round").waitFor({ timeout: 5000 });
  h.expect((await tid("attr-elbow-A").count()) === 0 && (await tid("attr-elbow-B").count()) === 0, "a round one has no «Elbow A / B» rows");
  h.expect((await tid("attr-offset-qty").count()) === 1 && (await tid("attr-offset-B-qty").count()) === 0, "one «Смещение» row, no B");
  h.expect((await qtyOf("attr-elbow-round")) === 1, `the default elbow: 1 (${await qtyOf("attr-elbow-round")})`);
  h.expect((await qtyOf("attr-offset-qty")) === 1, `the default offset: 1 (${await qtyOf("attr-offset-qty")})`);
  await h.shot("round-window");

  // to 0: stays 0, the default never comes back
  await minus("attr-offset-qty");
  await stored("the offset 0 is kept as a 0", "Array.isArray(a.offsets) && a.offsets.length === 1 && a.offsets[0].qty === 0");
  await minus("attr-elbow-round");
  await stored("the elbow 0 is kept as a 0", "Array.isArray(a.elbows) && a.elbows.every((e) => e.qty === 0)");
  h.expect((await qtyOf("attr-offset-qty")) === 0 && (await qtyOf("attr-elbow-round")) === 0, "both rows say 0, not 1 × 2″ / 1 × 75° again");

  // an old drawing: two angles and two lengths — the first in the row, the rest said under it, never rewritten
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const els = st.db.moduleData.gutters.elements;
  const d = els.find((e) => e.kind === "downspout" && !e.deletedAt);
  d.attrs = { ...d.attrs, elbows: [{ style: "75", qty: 1 }, { style: "90", qty: 2 }], offsets: [{ lengthIn: 2, qty: 1 }, { lengthIn: 4, qty: 3 }] };
  await h.seed(KEY, st);
  await h.go(`/module/gutters/draw?m=${encodeURIComponent(d.measurementId)}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  // its window: on the phone the downspout picked and a second tap (the canvas's double tap, spec 33 §3); from 820 the column beside
  // the canvas is always there — one tap on the mark shows the downspout in it
  if (h.layout.width > 390) {
    const mark = (await p.getByTestId("draw-svg").first().locator(DS_MARK).evaluateAll((cs) => cs.map((c) => { const r = c.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })))[0];
    await tid("draw-tool-line").getByRole("button").click();
    await p.mouse.click(mark[0], mark[1]);
  } else await openProps(p);
  await dsMore(p);
  await tid("attr-elbow-rest").waitFor({ timeout: 5000 });
  h.expect(/90°/.test(await tid("attr-elbow-rest").innerText()) && /× 2/.test(await tid("attr-elbow-rest").innerText()), `the other angle is said: ${await tid("attr-elbow-rest").innerText()}`);
  h.expect(/4″/.test(await tid("attr-offset-rest").innerText()) && /× 3/.test(await tid("attr-offset-rest").innerText()), `the other length is said: ${await tid("attr-offset-rest").innerText()}`);
  h.expect((await qtyOf("attr-elbow-round")) === 1 && (await qtyOf("attr-offset-qty")) === 1, "the rows show the first entries");
  // a step on the row changes the first entry only — the others stay as they were
  await tid("attr-elbow-round").getByRole("button", { name: /\+1$/ }).click();
  await stored("the first angle 2, the other kept", "a.elbows.length === 2 && a.elbows[0].style === '75' && a.elbows[0].qty === 2 && a.elbows[1].style === '90' && a.elbows[1].qty === 2");
  await h.shot("old-drawing");
};
