/**
 * e2e 3678 — the joints of «смета сама» left after review K1 #3186 (#3678; spec 33 П23.13 С4, С9, С10). Every view.
 * A) С10, п.4: a draft linked to a lead with nothing open → a NEW draft estimate of that lead by itself; the toast says the link and the
 *    estimate in words (#3674: «… · Смета из замера готова — черновик»);
 * B) С4, п.1: that estimate is the measurement's own and SENT → the drawing edited → «Готово» → it stays sent, its lines as they were; the
 *    same for a SIGNED one (approved);
 * C) п.4: a draft linked to a CLIENT (by the client's address) → the estimate by itself, at that address;
 * D) С4, п.5: a draft with nobody to bill → «Готово» → no estimate, no toast of one;
 * E) С9, п.5: a tech draws from a lead → «Готово» → no estimate, no toast of one.
 * The review is waited on by its folded drawing (#4331). Finds things by testID; waits on what it checks.
 */
const { skipLength, openView, sheetGone, pressWhenStill, enableGutters, freeLead } = require("../gutters.cjs");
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
  const toastText = async () => ((await tid("toast-text").count()) ? (await tid("toast-text").first().innerText()).trim() : "");
  const drawRun = async (at) => {
    const b = await p.getByTestId("draw-surface").boundingBox();
    const y = b.y + b.height * at;
    await p.mouse.move(b.x + b.width * 0.2, y);
    await p.mouse.down();
    for (let i = 1; i <= 8; i++) await p.mouse.move(b.x + b.width * (0.2 + (0.4 * i) / 8), y);
    await p.mouse.up();
    await skipLength(p);
  };
  /** a draft with one gutter, «Готово» → its card; the measurement's id */
  const draft = async () => {
    await h.go("/module/gutters/draw");
    await tid("draw-surface").waitFor({ timeout: 8000 });
    await drawRun(0.4);
    await openView(p);
    await waitFor(() => !!new URL(p.url()).searchParams.get("m"), "the card names the measurement");
    const mid = new URL(p.url()).searchParams.get("m");
    await tid("view-action-link").waitFor({ timeout: 8000 });
    return mid;
  };
  const openLink = async () => {
    await pressWhenStill(tid("view-action-link"));
    await tid("link-sheet").waitFor({ timeout: 5000 });
    // #4364 PR-В: «Выбрать клиента» opens on the clients — the lead is on the first tab
    await tid("link-tabs").getByRole("tab").nth(0).click();
  };
  const linkLead = async (lead) => {
    await openLink();
    await tid("link-search").locator("input").fill(lead.name.split(" ")[0]);
    await tid(`link-lead-${lead.id}`).waitFor({ timeout: 3000 });
    await tid(`link-lead-${lead.id}`).getByRole("button").click();
    await sheetGone(p);
  };
  /** put a field on an estimate in the phone's data (a status the core gives by sending / signing — not what this spec checks) */
  const setEstimate = async (id, patch) => {
    const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB_KEY);
    Object.assign(st.db.estimates.find((x) => x.id === id), patch);
    await h.seed(DB_KEY, st);
  };
  const key = (l) => `${l.name}|${l.quantity}|${l.unitPriceCents}`;

  await h.go("/today");
  await h.go("/company/modules");
  await enableGutters(p);
  await waitFor(async () => !!(await db())?.company?.modules?.gutters?.enabled, "the trial is on");
  const d0 = await db();

  // A) a draft → a lead with nothing open: a NEW estimate of that lead, by itself
  const lead = freeLead(d0);
  h.expect(!!lead, "the demo has a lead with nothing open");
  const midA = await draft();
  await linkLead(lead);
  await waitFor(async () => (await estimatesOf(midA)).length === 1, "С10: linked → the estimate came by itself");
  const eA = (await estimatesOf(midA))[0];
  h.expect(eA.status === "draft" && eA.leadId === lead.id, `a new draft of the lead (${eA.status})`);
  h.expect(!d0.estimates.some((e) => e.id === eA.id), "a new estimate, not one the demo had");
  await waitFor(async () => /Смета из замера готова — черновик/.test(await toastText()), `#3674: the toast says the estimate («${await toastText()}»)`);

  // B) its own estimate SENT → the drawing edited → «Готово»: it stays sent, its lines as they were (the card asks instead)
  for (const status of ["sent", "approved"]) {
    await setEstimate(eA.id, { status, ...(status === "sent" ? { sentAt: new Date().toISOString() } : {}) });
    const before = (await db()).estimates.find((e) => e.id === eA.id);
    await h.go(`/module/gutters/draw?m=${encodeURIComponent(midA)}`);
    await tid("draw-surface").waitFor({ timeout: 8000 });
    await drawRun(0.7);
    await openView(p);
    await tid("view-drawing-fold").waitFor({ timeout: 8000 }); // #4331: the drawing folded to one line
    const after = (await db()).estimates.find((e) => e.id === eA.id);
    h.expect(after.status === status, `С4: its own ${status} estimate is not changed by itself (${after.status})`);
    h.expect(JSON.stringify(after.doc.options[0].lines.map(key)) === JSON.stringify(before.doc.options[0].lines.map(key)), `С4: its lines as they were (${status})`);
    h.expect((await estimatesOf(midA)).length === 1, `С4: no second estimate (${status})`);
  }

  // C) a draft → a CLIENT: the estimate by itself, at that client's address
  const client = d0.customers.find((c) => !c.deletedAt && d0.properties.filter((x) => x.customerId === c.id && !x.deletedAt).length === 1
    && !d0.estimates.some((e) => e.customerId === c.id && !e.deletedAt && ["draft", "sent"].includes(e.status)));
  if (client) {
    const prop = d0.properties.find((x) => x.customerId === client.id && !x.deletedAt);
    const midC = await draft();
    await openLink();
    await tid("link-tabs").getByRole("tab").nth(1).click();
    await tid("link-search").locator("input").fill(client.name.split(" ")[0]);
    await tid(`link-client-${client.id}`).waitFor({ timeout: 3000 });
    await tid(`link-client-${client.id}`).getByRole("button").click();
    if (await tid(`link-place-${prop.id}`).count()) await tid(`link-place-${prop.id}`).getByRole("button").click();
    await sheetGone(p);
    await waitFor(async () => (await estimatesOf(midC)).length === 1, "п.4: linked to a client → the estimate came by itself");
    const eC = (await estimatesOf(midC))[0];
    h.expect(eC.customerId === client.id && eC.propertyId === prop.id, "at the client's address");
  } else h.expect(true, "the demo has no client with one address and nothing open — part C not run");

  // D) nobody to bill: «Готово» on a draft → no estimate
  const midD = await draft();
  h.expect((await estimatesOf(midD)).length === 0, "С4: a draft with no lead and no client — no estimate");
  h.expect(!/Смета/.test(await toastText()), `no toast of an estimate («${await toastText()}»)`);

  // E) a tech: a measurement from a lead → «Готово» → no estimate, no toast of one (the step is the office's)
  const lead2 = freeLead(await db());
  h.expect(!!lead2, "another lead with nothing open");
  await h.seed("octo.role.v1", "tech");
  await h.go(`/lead/${lead2.id}`);
  await tid("module-gutters-measure").waitFor({ timeout: 8000 });
  await tid("module-gutters-measure").getByRole("button").click();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  await drawRun(0.4);
  await openView(p);
  await waitFor(() => !!new URL(p.url()).searchParams.get("m"), "the tech's card names the measurement");
  const midE = new URL(p.url()).searchParams.get("m");
  await tid("view-drawing-fold").waitFor({ timeout: 8000 }); // #4331: the drawing folded to one line
  h.expect((await measurement(midE))?.leadId === lead2.id, "the tech's measurement is the lead's");
  h.expect((await estimatesOf(midE)).length === 0, "С9: a tech — no estimate by itself");
  h.expect(!/Смета/.test(await toastText()), `С9: no toast of an estimate («${await toastText()}»)`);
  await h.shot("tech-done-no-estimate");
};
