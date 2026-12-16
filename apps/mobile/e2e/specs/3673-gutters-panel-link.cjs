/**
 * e2e 3673 — 1280: a draft linked in the panel beside «Замеры» → the estimate comes by itself, as on the phone (#3673; spec 33 П23.13 С10,
 * spec 70 §4.1 А). Once: one estimate, one toast — never a second run from the card's screen over the panel. Every view: on 390 and 820
 * there is no panel — the same link is made on the card's own screen and must give the same one estimate.
 * Finds things by testID; waits on what it checks.
 */
const { skipLength, openView, sheetGone, pressWhenStill, enableGutters, freeLead } = require("../gutters.cjs");
const DB_KEY = "octo.db.v5";

exports.run = async (h) => {
  const p = h.page;
  const desktop = h.layout.width >= 1280;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const db = () => p.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null") || {}).db, DB_KEY);
  const waitFor = async (ok, what, tries = 400) => {
    let v = await ok();
    for (let i = 0; i < tries && !v; i++) { await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r()))); v = await ok(); }
    h.expect(!!v, what);
  };
  const ofM = (mid) => (l) => l.source && l.source.module === "gutters" && l.source.measurementId === mid;
  const estimatesOf = async (mid) => ((await db())?.estimates ?? []).filter((e) => !e.deletedAt && (e.doc?.options ?? []).some((o) => o.lines.some(ofM(mid))));
  const toastText = async () => ((await tid("toast-text").count()) ? (await tid("toast-text").first().innerText()).trim() : "");

  await h.go("/today");
  await h.go("/company/modules");
  await enableGutters(p);
  await waitFor(async () => !!(await db())?.company?.modules?.gutters?.enabled, "the trial is on");

  // a draft with one gutter
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.4;
  await p.mouse.move(b.x + b.width * 0.2, y);
  await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(b.x + b.width * (0.2 + (0.4 * i) / 8), y);
  await p.mouse.up();
  await skipLength(p);
  await openView(p);
  await waitFor(() => !!new URL(p.url()).searchParams.get("m"), "the card names the measurement");
  const mid = new URL(p.url()).searchParams.get("m");
  h.expect((await estimatesOf(mid)).length === 0, "a draft: no estimate yet");

  // where the link is made: 1280 — the card in the panel beside «Замеры»; narrower — the card's own screen
  let scope = p;
  if (desktop) {
    await h.go(`/module/gutters/list?open=${encodeURIComponent(mid)}`);
    await tid("list-panel").waitFor({ timeout: 8000 });
    scope = p.getByTestId("list-panel");
    await scope.getByTestId("view-screen").waitFor({ timeout: 8000 });
  }
  const inScope = (id) => scope.getByTestId(id).locator("visible=true");
  const lead = freeLead(await db());
  h.expect(!!lead, "the demo has a lead with nothing open");
  await pressWhenStill(inScope("view-action-link"));
  await tid("link-sheet").waitFor({ timeout: 5000 });
  // #4364 PR-В: «Выбрать клиента» opens on the clients — the lead is on the first tab
  await tid("link-tabs").getByRole("tab").nth(0).click();
  await tid("link-search").locator("input").fill(lead.name.split(" ")[0]);
  await tid(`link-lead-${lead.id}`).waitFor({ timeout: 3000 });
  await tid(`link-lead-${lead.id}`).getByRole("button").click();
  await sheetGone(p);

  await waitFor(async () => (await estimatesOf(mid)).length === 1, `${desktop ? "1280 panel" : "the card"}: linked → the estimate came by itself`);
  const e = (await estimatesOf(mid))[0];
  h.expect(e.status === "draft" && e.leadId === lead.id, "a draft of the lead");
  await waitFor(async () => /Смета из замера готова — черновик/.test(await toastText()), `one toast says the link and the estimate («${await toastText()}»)`);
  h.expect((await tid("toast").count()) === 1, `one toast (${await tid("toast").count()})`);
  if (desktop) {
    // the panel's card stays open; going to its own screen does not run the step again
    await tid("list-panel-open").getByRole("button").click();
    await tid("view-screen").waitFor({ timeout: 8000 });
  }
  h.expect((await estimatesOf(mid)).length === 1, "still one estimate — the step ran once");
  const after = await db();
  h.expect(after.estimates.filter((x) => x.leadId === lead.id && !x.deletedAt).length === 1, "the lead has one estimate");
  await h.shot(desktop ? "panel-linked" : "card-linked");
};
