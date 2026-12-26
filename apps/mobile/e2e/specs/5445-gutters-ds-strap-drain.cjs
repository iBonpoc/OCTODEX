/**
 * e2e 5445 — the downspout's window by the counts of version 17 (#5445, #5457; the founder 25–26.12). Every view.
 * - «Низ» → Drain: 2 elbows and 1 offset by themselves; the offset taken off stays off, no length of the drain is asked;
 * - «Хомут»: of the coil by default; Downspout Band picked — saved in the drawing, and it is in the supplier's PDF; of the coil again — it is not.
 * The measurement is put in before the app loads (h.seed). Finds things by testID and the store; waits on what it checks.
 */
const { enableGutters, openDsMenu, dsMore, pickAttr, attrShown, winSave, docsFor, stands } = require("../gutters.cjs");
const { watchPrint, openedDoc } = require("../docView.cjs");
const KEY = "octo.db.v5";
const M = "e2e5445";

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const attrs = () => p.evaluate(([k, m]) => (((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements) || []).find((e) => e.measurementId === m && e.kind === "downspout")?.attrs, [KEY, M]);
  const until = async (ok, what) => {
    let v;
    for (let i = 0; i < 400; i++) { v = await attrs(); if (ok(v)) return; await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r()))); }
    h.expect(false, `${what} (${JSON.stringify(v)})`);
  };
  const shows = (id, n, what) => p.waitForFunction(([i, x]) => [...document.querySelectorAll(`[data-testid="${i}"]`)].some((e) => e.getClientRects().length > 0 && new RegExp(`(^|\\s)${x}(\\s|$)`).test(e.innerText)), [id, n], { timeout: 5000 }).catch(async () => h.expect(false, `${what} (${await tid(id).innerText()})`));
  const open = async () => {
    await h.go(`/module/gutters/draw?m=${M}`);
    await tid("draw-surface").waitFor({ timeout: 8000 });
    await openDsMenu(p);
    await dsMore(p);
    await tid("attr-strap").waitFor({ timeout: 5000 });
  };
  /** the supplier's PDF of the drawing */
  const orderDoc = async () => {
    await h.go(`/module/gutters/view?m=${M}`);
    await tid("view-screen").waitFor({ timeout: 8000 });
    await stands(tid("view-head"));
    await watchPrint(p);
    await docsFor(p, "view-pdf-shop-order");
    await tid("view-pdf-shop-order").getByRole("button").click();
    return openedDoc(p, "<svg", 10000);
  };

  await h.seed("octo.role.v1", "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!JSON.parse(localStorage.getItem(k) || "null")?.db?.company?.modules?.gutters?.enabled, KEY, { timeout: 5000 });
  const st = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  st.db.moduleData = st.db.moduleData || {};
  const g = st.db.moduleData.gutters || { measurements: [], elements: [] };
  g.measurements = [...(g.measurements || []).filter((x) => x.id !== M), { id: M, label: null, status: "ready", propertyId: st.db.properties[0].id, leadId: null, accuracy: "tape", updatedAt: new Date().toISOString() }];
  g.elements = [
    ...(g.elements || []).filter((e) => e.measurementId !== M),
    { id: `${M}-r1`, measurementId: M, kind: "run", geom: { a: [0, 0], b: [360, 0] }, attrs: { story: 1 }, confidence: "drawn" },
    { id: `${M}-d1`, measurementId: M, kind: "downspout", geom: { runId: `${M}-r1`, atIn: 180 }, attrs: { shape: "rect", size: "2x3", dsStyle: "corrugated" }, confidence: "drawn" },
  ];
  st.db.moduleData.gutters = g;
  await h.seed(KEY, st);

  await open();
  await shows("attr-elbow-A", 3, "3 elbows by default");
  h.expect(/coil/.test(await attrShown(p, "attr-strap")), `«Хомут»: of the coil by default (${await attrShown(p, "attr-strap")})`);
  await pickAttr(p, "attr-bottom", "drain");
  await shows("attr-elbow-A", 2, "into a drain: 2 elbows");
  await shows("attr-offset-qty", 1, "into a drain: 1 offset");
  h.expect((await p.getByTestId("attr-bottom-len").locator("visible=true").count()) === 0, "no length of the drain is asked");
  await h.shot("drain");
  await tid("attr-offset-qty").getByRole("button", { name: /−1$/ }).click();
  await shows("attr-offset-qty", 0, "the offset is taken off");
  await pickAttr(p, "attr-strap", "ds_strap");
  await shows("attr-offset-qty", 0, "…and stays off after another choice");
  await h.shot("band");
  await winSave(p);
  await until((a) => a?.wall === "ds_strap" && a?.bottom?.kind === "drain" && a?.offsets?.length === 1 && a.offsets[0].qty === 0, "the band, the drain and no offset are saved");

  const bought = await orderDoc();
  h.expect(/Downspout Band/.test(bought), "a bought band is in the supplier's PDF");
  h.expect(/Drain Adapter/.test(bought) && !/Offset/.test(bought), "…the drain adapter too, and no offset");

  await open();
  await shows("attr-offset-qty", 0, "opened again: still no offset");
  await pickAttr(p, "attr-strap", "ds_strap_made");
  await winSave(p);
  await until((a) => a?.wall !== "ds_strap", "of the coil again");
  h.expect(!/Downspout (Band|Strap)/.test(await orderDoc()), "made of the coil: the supplier is not asked for a band");
};
