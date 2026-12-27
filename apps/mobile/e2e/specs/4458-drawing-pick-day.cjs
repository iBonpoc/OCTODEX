/**
 * e2e 4458 — #4451: an estimate made of two Gutters drawings — «Чертёж» opens a choice, and each row says which drawing it is:
 * its name (none — what is measured, «40 ft · 0 downspout», #5509) and under it the day it was changed — DS §4.5 «День в строке»: «Изменён сегодня»,
 * an older one «Изменён пн, 3 нояб.» (never MM/DD/YYYY: that is for the client's documents); the newest first. A row opens that
 * drawing's card. Every view. The measurements and the estimate are put in before the app loads (h.seed); the days come from
 * the spec's clock (noon of the company's day), finds by testID.
 */
const { estDetails } = require("../estimateMenu.cjs");
const { enableGutters } = require("../gutters.cjs");
const KEY = "octo.db.v5";
const NEW = "e2e4451new";
const OLD = "e2e4451old";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");

  await h.go("/today");
  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });

  // the stored state: two measurements of one address (the newer without a name, the older «Front»), an estimate of both
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const base = st.db.estimates.find((e) => e.status === "draft" && e.doc?.options?.length) || st.db.estimates.find((e) => e.doc?.options?.length);
  h.expect(!!base, "the demo has an estimate with a document");
  h.expect(base.doc.options[0].lines.length >= 2, "the estimate has two lines to tie to two drawings");
  const now = await p.evaluate(() => Date.now());
  const today = new Date(now).toISOString();
  const older = new Date(now - 40 * 86_400_000);
  const olderDay = await p.evaluate((ms) => new Intl.DateTimeFormat("en-US", { day: "numeric", timeZone: "America/Los_Angeles" }).format(new Date(ms)), older.getTime());
  const g = st.db.moduleData?.gutters || { measurements: [], elements: [] };
  const mk = (id, label, updatedAt) => ({ id, label, status: "ready", propertyId: base.propertyId, leadId: null, accuracy: "tape", updatedAt });
  g.measurements = [...(g.measurements || []).filter((x) => x.id !== NEW && x.id !== OLD), mk(NEW, null, today), mk(OLD, "Front", older.toISOString())];
  g.elements = [
    ...(g.elements || []).filter((e) => e.measurementId !== NEW && e.measurementId !== OLD),
    ...[NEW, OLD].map((m) => ({ id: `${m}-r1`, measurementId: m, kind: "run", geom: { a: [0, 0], b: [480, 0] }, attrs: {}, confidence: "drawn" })),
  ];
  st.db.moduleData = { ...(st.db.moduleData || {}), gutters: g };
  const EST = "e2e4451-est";
  const at = today;
  const src = (i) => (i === 0 ? { module: "gutters", measurementId: OLD, at } : i === 1 ? { module: "gutters", measurementId: NEW, at } : undefined);
  const est = {
    ...JSON.parse(JSON.stringify(base)),
    id: EST,
    number: undefined,
    status: "draft",
    doc: { ...base.doc, options: base.doc.options.map((o, n) => ({ ...o, lines: o.lines.map((l, i) => ({ ...l, source: n === 0 ? src(i) : undefined })) })) },
  };
  st.db.estimates = [...st.db.estimates.filter((e) => e.id !== EST), est];
  await h.seed(KEY, st);

  // С1: «Чертёж» → the choice; the newest first, each with its day under the name
  await h.go(`/estimate/${EST}`);
  // #4822 п.1: «Чертёж» — a row of «Связано» («⌄» of the head opens it)
  await estDetails(p);
  const cell = tid("related-module-gutters-drawing");
  await cell.waitFor({ timeout: 8000 });
  await cell.click();
  const rowNew = tid(`module-gutters-drawing-pick-${NEW}`);
  const rowOld = tid(`module-gutters-drawing-pick-${OLD}`);
  await rowNew.waitFor({ timeout: 5000 });
  await rowOld.waitFor({ timeout: 5000 });
  const textNew = await rowNew.innerText();
  const textOld = await rowOld.innerText();
  h.expect(/40 ft · 0 downspout/.test(textNew) && /(Изменён|Changed|Modificado) (сегодня|today|hoy)/.test(textNew), `the newer drawing has no name: «40 ft · 0 downspout» and «Изменён сегодня» (${JSON.stringify(textNew)})`);
  h.expect(/Front/.test(textOld) && /(Изменён|Changed|Modificado) /.test(textOld) && new RegExp(`\\b${olderDay}\\b`).test(textOld), `the older drawing: its name and «Изменён <weekday>, ${olderDay} <month>» (${JSON.stringify(textOld)})`);
  h.expect(![textNew, textOld].some((x) => /\d{1,2}\/\d{1,2}\/\d{4}/.test(x)), "no MM/DD/YYYY in the app (DS §4.5)");
  const yNew = (await rowNew.boundingBox()).y;
  const yOld = (await rowOld.boundingBox()).y;
  h.expect(yNew < yOld, "the newest first");
  await h.shot("pick");

  // С2: a row opens that drawing's card
  await rowOld.click();
  await p.waitForURL(new RegExp(`/module/gutters/view\\?m=${OLD}`), { timeout: 8000 });
  await tid("view-screen").waitFor({ timeout: 8000 });
};
