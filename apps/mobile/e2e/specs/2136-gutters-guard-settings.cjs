/**
 * e2e 2136 — «Защита и демонтаж» в настройках модуля Gutters (docs/specs/73-gutters-guards-removal.md §4.4, PR-B). Every view.
 * - director, the trial on: «Компания → Модули → Gutters → Настройки» → the section «Защита и демонтаж»;
 * - «Сетка для новых gutter» → Hinged: saved (`use.guardNew`), the field says it;
 * - «Работа для новых gutter» → «Замена»: saved (`use.workNew`);
 * - «Вывоз мусора отдельной строкой» off: saved (`use.haulLine: false`);
 * - the kind Brush (a row «›») opens its window: «Винтов на кусок» + → 1, «Предлагать на gutter» off → `use.guardOff` has it,
 *   the row says «Не предлагаем»; the window closes;
 * - «Hinged» off while it is the guard of new gutters → said under the switch, the new gutter's guard goes back to «Нет» (only offered kinds).
 * Finds things by testID and the store; waits on what it checks.
 */
const { enableGutters } = require("../gutters.cjs");
const { MODAL, pressEscUntilClosed } = require("../sheet.cjs");
const KEY = "octo.db.v5";
const setRole = (h, r) => h.seed("octo.role.v1", r); // from a page without the app (CHECKS §9 №12)

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  // waits on the sign itself (no fixed sleeps): the saved settings (`use`) and a field's text, read in the page
  const waitUse = async (body, what) => {
    const ok = await p.waitForFunction(([k, b]) => {
      const u = ((((JSON.parse(localStorage.getItem(k) || "null") || {}).db || {}).company?.modules?.gutters?.settings || {}).use || {});
      return Function("u", `return (${b})`)(u);
    }, [KEY, body], { timeout: 6000 }).then(() => true, () => false);
    h.expect(ok, what);
  };
  const waitText = async (id, re, want, what) => {
    const ok = await p.waitForFunction(([i, src, w]) => {
      const el = [...document.querySelectorAll(`[data-testid="${i}"]`)].find((e) => e.getBoundingClientRect().height > 0);
      return !!el && new RegExp(src).test(el.innerText) === w;
    }, [id, re, want], { timeout: 6000 }).then(() => true, () => false);
    h.expect(ok, what);
  };
  const pick = async (field, key) => {
    await tid(`${field}-button`).click();
    // a menu (`<field>-<key>`) up to 6 values, the list (`<field>-picker-<key>`) past 6 — «Нет» + 7 guards (DS Б0, #3635)
    await p.locator(`[data-testid="${field}-${key}"], [data-testid="${field}-picker-${key}"]`).locator("visible=true").first().click();
  };

  await h.go("/today");
  await setRole(h, "director");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction((k) => !!(((JSON.parse(localStorage.getItem(k) || "null") || {}).db || {}).company?.modules?.gutters?.enabled), KEY);
  await h.go("/module/gutters/settings");
  await tid("gset-guards").waitFor({ timeout: 5000 });
  await tid("gset-guards").scrollIntoViewIfNeeded();
  await h.shot("guards");

  // the defaults of a new gutter
  await pick("gset-guards-new", "hinged"); // i18n-old: ok (a testID key)
  await waitUse('u.guardNew === "hinged"', "«Сетка для новых» Hinged is saved"); // i18n-old: ok (the key, not a label)
  await waitText("gset-guards-new", "Hinged", true, "the field says Hinged");
  await pick("gset-guards-work", "replace");
  await waitUse('u.workNew === "replace"', "«Работа для новых» Замена is saved");
  await tid("gset-guards-haul").getByRole("switch").click();
  await waitUse("u.haulLine === false", "the haul line off is saved");

  // a kind's window: screws and «offered»
  await tid("gset-guard-brush").click(); // i18n-old: ok (a testID)
  await tid("gset-guard-sheet").waitFor({ timeout: 5000 });
  await h.shot("brush"); // i18n-old: ok (a shot name)
  await tid("gset-guard-screws").getByRole("button").last().click();
  await waitUse("(u.guardScrews || {}).brush === 1", "brush: 1 screw a piece is saved"); // i18n-old: ok (the key, not a label)
  await tid("gset-guard-on").getByRole("switch").click();
  await waitUse('(u.guardOff || []).includes("brush")', "brush is not offered any more"); // i18n-old: ok (the key, not a label)
  await pressEscUntilClosed(p, p.locator(MODAL).last()); // a centred window on 820/1280: its scrim is a «Закрыть» too
  await tid("gset-guard-brush").waitFor({ timeout: 5000 }); // i18n-old: ok (a testID)
  h.expect((await tid("gset-guard-sheet").count()) === 0, "the window is closed");

  // the guard of new gutters must be an offered kind: Hinged off → «Нет»
  await tid("gset-guard-hinged").click(); // i18n-old: ok (a testID)
  await tid("gset-guard-sheet").waitFor({ timeout: 5000 });
  await tid("gset-guard-on").getByRole("switch").click();
  await waitUse('(u.guardOff || []).includes("hinged")', "hinged is not offered any more"); // i18n-old: ok (the key, not a label)
  // said, not silent (crm review №1): the guard of new gutters is «None» from now on
  await tid("gset-guard-on-warn").waitFor({ timeout: 5000 });
  await h.shot("default-off");
  await pressEscUntilClosed(p, p.locator(MODAL).last()); // a centred window on 820/1280: its scrim is a «Закрыть» too
  await waitText("gset-guards-new", "Hinged", false, "the new gutter's guard is «Нет» again");
};
