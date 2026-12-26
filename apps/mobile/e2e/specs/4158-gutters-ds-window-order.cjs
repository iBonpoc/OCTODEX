/**
 * e2e 4158 — the downspout's window (#4158, founder 10.12: «в первую очередь меняем elbow или offset… потом этаж… когда я выбираю внизу
 * extension, то оно должно спросить, сколько feet… а внизу уже мы выбираем вид даунспота»; spec 33-gutters-windows С5):
 * - top to bottom: elbows, offsets, «Этаж · Своя высота» in one row, «Низ · Верх», «Сменить вид ›»;
 * - «Низ: Extension» asks its length — the company's 4 ft written in the field; 6 typed → 72″ in the store after «Сохранить»;
 * - «Сменить вид ›» opens «Вид downspout» (the kind's tiles and the size); a round kind there; «‹ Назад» — back in the window.
 * Every view. Finds things by testID; waits on what it checks.
 */
const { skipLength, enableGutters, openDsMenu, dsMore, pickAttr, kindFor, winSave } = require("../gutters.cjs");
const KEY = "octo.db.v5";
exports.autoDs = true; // the gutter gets its downspout by itself

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const stroke = async (a, b) => { await p.mouse.move(a[0], a[1]); await p.mouse.down(); for (let i = 1; i <= 12; i++) await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / 12, a[1] + ((b[1] - a[1]) * i) / 12); await p.mouse.up(); await skipLength(p); };
  const dsStored = (fn, what) => p.waitForFunction(([k, src]) => { const d = ((JSON.parse(localStorage.getItem(k) || "null") || {}).db?.moduleData?.gutters?.elements || []).find((e) => !e.deletedAt && e.kind === "downspout"); return !!d && new Function("a", `return ${src}`)(d.attrs); }, [KEY, fn], { timeout: 8000 }).catch(() => h.expect(false, what));
  const top = (id) => p.evaluate((t) => { const e = [...document.querySelectorAll(`[data-testid="${t}"]`)].find((x) => x.getClientRects().length); return e ? ([...e.querySelectorAll("svg")].find((s) => s.getBoundingClientRect().width > 60) ?? e).getBoundingClientRect().top : NaN; }, id); // a field: its frame, not the room kept above for the label (#5481)

  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(JSON.parse(localStorage.getItem(k) || "null") || {}).db?.company?.modules?.gutters?.enabled, KEY, { timeout: 8000 });
  await h.go("/module/gutters/draw");
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  await stroke([b.x + b.width * 0.15, b.y + b.height * 0.24], [b.x + b.width * 0.6, b.y + b.height * 0.24]);
  await dsStored("true", "the gutter has its downspout");
  await openDsMenu(p);
  await dsMore(p);

  // С5: the order, top to bottom
  await tid("attr-ds-kind-open").waitFor({ timeout: 5000 });
  const ys = {};
  for (const id of ["attr-elbow-qty", "attr-offsets", "attr-ds-story", "attr-ds-length", "attr-bottom", "attr-head", "attr-ds-kind-open"]) ys[id] = await top(id);
  h.expect(ys["attr-elbow-qty"] < ys["attr-offsets"] && ys["attr-offsets"] < ys["attr-ds-story"] && ys["attr-ds-story"] < ys["attr-bottom"] && ys["attr-bottom"] < ys["attr-ds-kind-open"], `elbows → offsets → storey → bottom → «Сменить вид ›» (${JSON.stringify(ys)})`);
  h.expect(Math.abs(ys["attr-ds-story"] - ys["attr-ds-length"]) < 4 && Math.abs(ys["attr-bottom"] - ys["attr-head"]) < 4, `«Этаж · Своя высота» and «Низ · Верх» in one row each (${JSON.stringify(ys)})`);
  h.expect((await tid("attr-ds-kind").count()) === 0 && (await tid("attr-bottom-len").count()) === 0, "no kind tiles in the window, no length while the bottom is «None»");

  // «Низ: Extension» asks its length: the company's 4 ft, written out
  await pickAttr(p, "attr-bottom", "extension");
  await tid("attr-bottom-len").waitFor({ timeout: 5000 });
  h.expect((await tid("attr-bottom-len").locator("input").inputValue()) === "4", "the length field shows the company's 4 ft");
  h.expect(ys["attr-bottom"] < (await top("attr-bottom-len")) && (await top("attr-bottom-len")) < (await top("attr-ds-kind-open")), "the length is under «Низ», over «Сменить вид ›»");
  await tid("attr-bottom-len").locator("input").fill("6");

  // «Сменить вид ›»: the page «Вид downspout» — a round kind; back in the window
  await kindFor(p, "attr-ds-kind");
  await tid("attr-ds-kind-page").waitFor({ timeout: 5000 });
  h.expect((await tid("attr-ds-size").count()) === 1, "the size is on the page with the kind");
  await pickAttr(p, "attr-ds-kind", "roundPlain"); // i18n-old: ok
  await kindFor(p, "attr-bottom");
  await tid("attr-bottom-len").waitFor({ timeout: 5000 });
  h.expect((await tid("attr-bottom-len").locator("input").inputValue()) === "6", "back in the window: the length typed is kept");
  await h.shot("ds-window");
  await winSave(p);
  await dsStored("a.shape === 'round' && a.bottom.kind === 'extension' && a.bottom.lengthIn === 72", "the store: round, extension 6 ft (72″)");
};
