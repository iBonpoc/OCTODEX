/**
 * e2e — смета на любом выходе с холста (#4472; #4461 — founder 16.12: «после замера непонятно, как сделать смету»; spec 70 §4.1 С6, С7). Every view.
 * С6 (S4g → S5g through «‹»): a lead with nothing open → «Замер gutter» → a run → «‹» in the canvas's header: back on the lead, the estimate
 *    came by itself (a draft of the lead, the measurement's lines), the toast says it with «Вернуть»; the lead has no «＋ Смета из замера».
 * С7: the measurement's own estimate went to the client (sent) → another run → «‹»: no question, the sent estimate as it was (S5g); the
 *    measurement's card has its step «Обновить смету» (the director's call 16.12: DS Б3, §12.2а п.1).
 * «Готово» is the old way of the same step (spec 3027, 154); the canvas's «‹» is the new one. Finds things by testID; waits on what it checks.
 */
const { skipLength, savedOnce, freeLead, enableGutters, pickTool } = require("../gutters.cjs");
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db, DB_KEY);
  const waitFor = async (ok, what, tries = 400) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r()))); v = await ok(); }
    h.expect(!!v, what);
  };
  const drawRun = async (at) => {
    const b = await p.getByTestId("draw-surface").boundingBox();
    const y = b.y + b.height * at;
    const a = [b.x + b.width * 0.25, y], z = [b.x + b.width * 0.7, y];
    await pickTool(p, "line");
    await p.mouse.move(a[0], a[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((z[0] - a[0]) * i) / 12, y);
    await p.mouse.up();
    await skipLength(p);
    await savedOnce(p);
  };
  const toastText = async () => ((await tid("toast-text").count()) ? (await tid("toast-text").first().innerText()).trim() : "");
  const ofM = (mid) => (l) => l.source && l.source.module === "gutters" && l.source.measurementId === mid;
  const estimatesOf = async (mid) => ((await db())?.estimates ?? []).filter((e) => (e.doc?.options ?? []).some((o) => o.lines.some(ofM(mid))));
  const gutterQty = async (eid, mid) => Number((((await db()).estimates.find((x) => x.id === eid)?.doc.options[0].lines) || []).find((l) => ofM(mid)(l) && l.source.section === "gutter")?.quantity || 0);
  const back = () => tid("draw-back").getByRole("button").click();

  await h.go("/today");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitFor(async () => !!(await db())?.company?.modules?.gutters?.enabled, "the trial is on");
  const lead = freeLead(await db());
  h.expect(!!lead, "the demo has a lead with no estimate");

  // С6: «‹» — the estimate comes by itself, as «Готово» made it
  await h.go(`/lead/${lead.id}`);
  await tid("module-gutters-measure").waitFor({ timeout: 8000 });
  await tid("module-gutters-measure").getByRole("button").click();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await drawRun(0.4);
  await waitFor(() => !!new URL(p.url()).searchParams.get("m"), "saved: the address names the measurement");
  const mid = new URL(p.url()).searchParams.get("m");
  await back();
  await waitFor(async () => new URL(p.url()).pathname === `/lead/${lead.id}`, `«‹»: back on the lead (${p.url()})`);
  await waitFor(async () => (await estimatesOf(mid)).length === 1, "С6: «‹» made the estimate by itself");
  const e1 = (await estimatesOf(mid))[0];
  h.expect(e1.status === "draft" && e1.leadId === lead.id, "a draft of the lead");
  await waitFor(async () => /Смета из замера готова — черновик/.test(await toastText()), `С6: the toast says it («${await toastText()}»)`);
  h.expect((await tid("toast-undo").count()) + (await p.getByRole("button", { name: /Вернуть/ }).count()) > 0, "С6: the toast has «Вернуть»");
  await tid("module-gutters-measure").waitFor({ timeout: 8000 });
  h.expect((await tid("module-gutters-estimate").count()) === 0, "С6: no «＋ Смета из замера» on the lead (#4472)");
  await h.shot("back-made");

  // С7: its own estimate went to the client — «‹» changes nothing and asks nothing; its step «Обновить смету» stands on the card
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
  st.db.estimates.find((x) => x.id === e1.id).status = "sent";
  await h.seed(DB_KEY, st);
  const q1 = await gutterQty(e1.id, mid);
  await h.go(`/module/gutters/draw?m=${encodeURIComponent(mid)}`);
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await drawRun(0.65);
  await back();
  await waitFor(async () => !/\/module\/gutters\/draw/.test(p.url()), `С7: «‹» left the canvas (${p.url()})`);
  h.expect((await p.getByTestId("confirm-dialog").count()) === 0, "С7: no question on the way out");
  const e1b = (await db()).estimates.find((x) => x.id === e1.id);
  h.expect(e1b.status === "sent" && (await gutterQty(e1.id, mid)) === q1 && (await estimatesOf(mid)).length === 1, "С7: the sent estimate as it was");
  await h.go(`/module/gutters/view?m=${encodeURIComponent(mid)}`);
  await tid("view-action-update").waitFor({ timeout: 8000 });
  await h.shot("sent-step");
};
