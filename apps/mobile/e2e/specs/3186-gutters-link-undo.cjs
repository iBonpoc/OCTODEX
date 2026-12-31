/**
 * e2e 3186 — С10: review K1 of #3186 (rule 5): a draft linked in the card → the estimate comes by itself (#3027) → ONE toast, ONE «Вернуть»
 * that takes back the estimate, the link and the new lead together — never an estimate left on a lead that is gone. Every view.
 * A) «Привязать» → a new lead by phone → the estimate made → «Вернуть»: no lead, no estimate, no client made from the lead, the draft
 *    is a draft without a lead again;
 * B) «Привязать» → a lead whose estimate is SENT → the drawing went into it → «Вернуть»: the estimate is sent again, as it was, without
 *    the drawing's lines; the draft has no lead.
 * Finds things by testID; waits on what it checks.
 */
const { skipLength, openView, pressUndo, sheetGone, pressWhenStill, enableGutters, pickTool } = require("../gutters.cjs");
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
  const ofM = (mid) => (l) => l.source && l.source.module === "gutters" && l.source.measurementId === mid;
  const estimatesOf = async (mid) => ((await db())?.estimates ?? []).filter((e) => !e.deletedAt && (e.doc?.options ?? []).some((o) => o.lines.some(ofM(mid))));
  const measurement = async (mid) => ((await db())?.moduleData?.gutters?.measurements ?? []).find((m) => m.id === mid);
  /** a draft with one gutter, «Готово» → its card; the measurement's id */
  const draft = async () => {
    await h.go("/module/gutters/draw");
    await tid("draw-surface").waitFor({ timeout: 8000 });
    const b = await p.getByTestId("draw-surface").boundingBox();
    const y = b.y + b.height * 0.4;
    await pickTool(p, "line");
    await p.mouse.move(b.x + b.width * 0.2, y);
    await p.mouse.down();
    for (let i = 1; i <= 8; i++) await p.mouse.move(b.x + b.width * (0.2 + (0.4 * i) / 8), y);
    await p.mouse.up();
    await skipLength(p);
    await openView(p);
    await waitFor(() => !!new URL(p.url()).searchParams.get("m"), "the card names the measurement");
    const mid = new URL(p.url()).searchParams.get("m");
    await tid("view-action-link").waitFor({ timeout: 8000 });
    return mid;
  };

  await h.go("/today");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await waitFor(async () => !!(await db())?.company?.modules?.gutters?.enabled, "the trial is on");
  const d0 = await db();

  // A) a new lead by phone
  const midA = await draft();
  await pressWhenStill(tid("view-action-link"));
  await tid("link-sheet").waitFor({ timeout: 5000 });
  // #4364 PR-В: «Выбрать клиента» opens on the clients — the lead is on the first tab
  await tid("link-tabs").getByRole("tab").nth(0).click();
  await tid("link-new-phone").locator("input").fill("(555) 555-3186");
  await tid("link-new-save").getByRole("button").click();
  await sheetGone(p);
  await waitFor(async () => (await estimatesOf(midA)).length === 1, "the link: the estimate came by itself");
  const leadA = (await measurement(midA)).leadId;
  h.expect(!!leadA && (await db()).leads.some((l) => l.id === leadA), "the new lead is there");
  const customersBefore = d0.customers.length;
  // one toast says both — the link and the estimate (not two toasts, the link's «Вернуть» under the estimate's)
  await waitFor(async () => (await tid("toast").count()) === 1, `one toast (${await tid("toast").count()})`);
  await h.shot("linked-new-lead");
  await pressUndo(p);
  await waitFor(async () => (await estimatesOf(midA)).length === 0, "«Вернуть»: the estimate is gone");
  const dA = await db();
  h.expect(!dA.leads.some((l) => l.id === leadA && !l.deletedAt), "«Вернуть»: the new lead is gone");
  h.expect(!dA.estimates.some((e) => e.leadId === leadA && !e.deletedAt), "no estimate left on the lead that is gone");
  h.expect(dA.customers.filter((c) => !c.deletedAt).length === customersBefore, "no client made from the lead is left");
  h.expect(!(await measurement(midA)).leadId, "the draft has no lead again");
  await tid("view-action-link").waitFor({ timeout: 8000 });

  // B) a lead whose estimate is sent
  const sent = d0.estimates.find((e) => e.status === "sent" && e.leadId && d0.leads.some((l) => l.id === e.leadId && !["won", "lost", "declined"].includes(l.status)));
  h.expect(!!sent, "the demo has a lead with a sent estimate");
  const lead = d0.leads.find((l) => l.id === sent.leadId);
  const midB = await draft();
  await pressWhenStill(tid("view-action-link"));
  await tid("link-sheet").waitFor({ timeout: 5000 });
  // #4364 PR-В: «Выбрать клиента» opens on the clients — the lead is on the first tab
  await tid("link-tabs").getByRole("tab").nth(0).click();
  await tid("link-search").locator("input").fill(lead.name.split(" ")[0]);
  await tid(`link-lead-${lead.id}`).waitFor({ timeout: 3000 });
  await tid(`link-lead-${lead.id}`).getByRole("button").click();
  await sheetGone(p);
  await waitFor(async () => (await estimatesOf(midB)).some((e) => e.id === sent.id), `the drawing went into ${sent.number}`);
  await waitFor(async () => (await tid("toast").count()) === 1, `one toast (${await tid("toast").count()})`);
  await pressUndo(p);
  await waitFor(async () => (await estimatesOf(midB)).length === 0, "«Вернуть»: the drawing's lines are out of the estimate");
  const sB = (await db()).estimates.find((e) => e.id === sent.id);
  h.expect(sB.status === "sent", `«Вернуть»: ${sent.number} is sent again (${sB.status})`);
  const key = (l) => `${l.name}|${l.quantity}|${l.unitPriceCents}`;
  h.expect(JSON.stringify(sB.doc.options[0].lines.map(key)) === JSON.stringify(sent.doc.options[0].lines.map(key)), "its lines as they were");
  h.expect(!(await measurement(midB)).leadId, "the draft has no lead again");
};
