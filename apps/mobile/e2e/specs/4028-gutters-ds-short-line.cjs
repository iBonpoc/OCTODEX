/**
 * e2e 4028 — #4028 / #4035 (founder 09.12: «предупреждение… сверху, но не на 2 строчки»; «нельзя закрыть… может быть, там старый даунспот»):
 * a downspout taken off — at that moment only the toast «Удалено · Вернуть», no warning; after it the warning as ONE row ~56 at the top (#5562: «Добавить» at the right, «✕» without a plate = «Так задумано», no «⋯»);
 * «Оставить так» — the warning goes, the decision is kept on the gutter (`checkOk`), «Вернуть» brings the warning back. Every view.
 * Finds things by testID / stored elements; waits on what it checks (no pauses).
 */
const { skipLength, enableGutters, DS_MARK, pickTool } = require("../gutters.cjs");
const KEY = "octo.db.v5";

exports.autoDs = true; // about the automatic downspouts (the runner switches them off for the others)

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const svg = () => p.getByTestId("draw-svg").first();
  const els = () => p.evaluate((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt), KEY);
  const until = (fn, arg, what) => p.waitForFunction(fn, arg, { timeout: 8000 }).catch(async () => { throw new Error(`${what}: ${JSON.stringify((await els()).map((e) => [e.kind, e.attrs?.checkOk]))}`); });
  const stroke = async (a, b) => {
    await pickTool(p, "line");
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12);
    await p.mouse.up();
    await skipLength(p);
  };
  const dsCount = (n) => until(([k, want]) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).filter((e) => !e.deletedAt && e.kind === "downspout").length === want, [KEY, n], `downspouts ${n}`);

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.35;
  await stroke([b.x + b.width * 0.15, y], [b.x + b.width * 0.55, y]);
  await dsCount(1);

  // the downspout taken off: the toast «Удалено · Вернуть», and no warning with it
  await pickTool(p, "line");
  const mark = (await svg().locator(DS_MARK).evaluateAll((cs) => cs.map((c) => { const r = c.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })))[0];
  await p.mouse.click(mark[0], mark[1]);
  await tid("draw-delete").getByRole("button").click();
  await dsCount(0);
  await p.getByRole("button", { name: "Вернуть", exact: true }).locator("visible=true").first().waitFor({ timeout: 3000 });
  h.expect((await p.getByTestId("draw-ds-short").count()) === 0, "at the moment of deletion — only the toast, no warning");
  await h.shot("at-delete");

  // after the toast: the warning at the top, one row ~56 (not 2–3 lines and a button under them)
  const warn = tid("draw-ds-short");
  await warn.waitFor({ timeout: 9000 });
  const wb = await warn.boundingBox();
  h.expect(wb.height >= 52 && wb.height <= 64, `the warning is one row ~56 (${Math.round(wb.height)} px high)`);
  // #5562: the button at the right, 8 from the frame; the «✕» after it; no «⋯»; the title is not cut
  const act = await tid("draw-ds-short-action").boundingBox();
  const x = await tid("draw-ds-short-dismiss").boundingBox();
  h.expect(act.x + act.width <= x.x + 1 && Math.abs(x.width - 44) <= 1, `«Добавить», then «✕» in its 44 (${Math.round(act.x + act.width)} ≤ ${Math.round(x.x)}, ${x.width})`);
  h.expect(Math.abs(act.y - wb.y - 9) <= 2, `the button 8 from the frame (${act.y - wb.y})`);
  h.expect((await p.getByTestId("draw-ds-short-more").count()) === 0, "no «⋯»");
  h.expect(await warn.evaluate((el) => [...el.querySelectorAll("*")].every((n) => !(n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).textOverflow === "ellipsis"))), "the title is not cut");
  const sb = await p.getByTestId("draw-surface").boundingBox();
  h.expect(wb.y < sb.y + sb.height / 3, `the warning stands at the top (${Math.round(wb.y)} in ${Math.round(sb.y)}…${Math.round(sb.y + sb.height)})`);
  h.expect(/Не хватает downspout/.test(await warn.innerText()), "it says «Не хватает downspout»");
  await h.shot("warning");

  // «✕» is the decision «Так задумано» — the words are its name for the screen reader (#5562)
  await tid("draw-ds-short-dismiss").getByRole("button", { name: "Так задумано" }).click();
  await warn.first().waitFor({ state: "detached", timeout: 5000 });
  await until((k) => ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => !e.deletedAt && e.kind === "run" && (e.attrs?.checkOk || []).some((x) => x.startsWith("ds_short:"))), KEY, "«Оставить так» kept on the gutter");
  h.expect((await els()).filter((e) => e.kind === "downspout").length === 0, "no downspout was put");
  await h.shot("kept");

  // «Вернуть» on its toast: the decision off the gutter — the warning is back
  // #4211 put «Повернуть чертёж…» on the compass: «Вернуть» by its exact name, or the compass is pressed (CHECKS §9 №163)
  await p.getByRole("button", { name: "Вернуть", exact: true }).locator("visible=true").first().click();
  await until((k) => !((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).some((e) => !e.deletedAt && e.kind === "run" && (e.attrs?.checkOk || []).some((x) => x.startsWith("ds_short:"))), KEY, "«Вернуть» takes the decision off");
  await warn.waitFor({ timeout: 9000 });
};
