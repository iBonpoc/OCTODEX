/**
 * Rule 2 / unslop 05.11: at most one visible yellow (acc) element on a screen — the main action — besides the «＋» of
 * the shell (the floating «＋», «＋ Создать» in the menu). Used by the specs of the screens already fixed (11, 12, 21); 08-layouts gets it when all screens are.
 */
const { load, rgb } = require("../../../scripts/one-look/tokens.cjs");

/** the accent as the page computes it — read from the tokens, never written here: a number of the old accent (#FBFF00) kept this
 *  check green on any screen for weeks (#5151; test/oneLook.test.ts holds the e2e to the colours of today) */
const ACC = `rgb(${rgb(load().accents.yellow.dark.acc).slice(0, 3).join(", ")})`;
exports.ACC = ACC;

/** `within`: a CSS selector to count inside (e.g. the open sheet on 820 / 1280, where the page stays visible behind it) */
exports.accentCount = (page, within) =>
  page.evaluate(([acc, within]) => {
    const seen = [];
    const root = within ? [...document.querySelectorAll(within)].pop() ?? document.body : document.body;
    for (const el of root.querySelectorAll("*")) {
      const st = getComputedStyle(el);
      if (st.backgroundColor !== acc || st.visibility === "hidden" || st.display === "none" || Number(st.opacity) === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight) continue;
      // «＋ Создать» of the menu and the screen's floating «＋» (13 v2 §2.4, §2.5): the accent of the shell, not of the screen
      if (el.closest('[aria-label="Создать"], [aria-label="Create"], [aria-label="Crear"], [data-testid="fab"]')) continue;
      // a switch that is on is filled with acc by the design system itself (design/gorix-ds/components/core/Toggle.jsx:
      // background on ? var(--acc)) — the state of a setting, not the main action (spec 27 §4.12, decision of the lead 07.11).
      // A second yellow BUTTON next to switches is still counted (e2e 125 checks it).
      if (el.closest('[role="switch"]')) continue;
      if (seen.some((s) => s.contains(el) || el.contains(s))) continue;
      seen.push(el);
    }
    return seen.length;
  }, [ACC, within]);

exports.expectOneAccent = async (h, where, within) => {
  await h.page.waitForTimeout(300);
  const n = await exports.accentCount(h.page, within);
  h.expect(n <= 1, `one yellow on ${where} (rule 2), found ${n}`);
};
