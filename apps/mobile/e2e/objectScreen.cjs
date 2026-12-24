/**
 * The Object template of DS §12.11 (#2350, src/ui/templates/ObjectScreen) in a spec, by testID (CHECKS §9 №2/№26):
 * - the sections' line: `<screen>-sections-<key>` (ViewTabs) — `objSection(p, "job-screen", "invoices")`;
 * - «⋯» of the header: `<screen>-more` (MenuButton; its items in `menu-items`, each by its own testID) —
 *   `objMore(p, screen, itemId)` presses the item (a red item asks first in the template's sheet — `tpl-confirm-yes`, pressed
 *   too unless `{ confirm: false }`), `objMoreHas(p, screen, itemId)` — the item is in the menu, `objMoreText(p, screen, itemId)` its words;
 * - the main step under the header: MainStep, its testID on the button itself.
 */
const { pressEscUntilClosed } = require("./sheet.cjs");

const vis = (p, id) => p.getByTestId(id).locator("visible=true").first();

async function objSection(p, screen, key) {
  const tab = vis(p, `${screen}-sections-${key}`);
  await tab.waitFor({ timeout: 8000 });
  await tab.click();
  // the tab is selected (aria-selected) once the section is switched
  await p.locator(`[data-testid="${screen}-sections-${key}"][aria-selected="true"]`).locator("visible=true").first().waitFor({ timeout: 3000 });
}

async function openMore(p, screen) {
  await vis(p, `${screen}-more`).waitFor({ timeout: 8000 });
  await vis(p, `${screen}-more`).getByRole("button").first().click();
  await vis(p, "menu-items").waitFor({ timeout: 3000 });
}

const menuGone = (p) => p.getByTestId("menu-items").locator("visible=true").first().waitFor({ state: "hidden", timeout: 3000 });

async function objMore(p, screen, itemId, { confirm = true } = {}) {
  await openMore(p, screen);
  await vis(p, itemId).click();
  // the item runs once the menu is gone (menuPick)
  await menuGone(p);
  if (!confirm) return;
  // a red item asks first (MoreButton → ConfirmSheet); a dimmed one (it says why not) does not
  const yes = p.getByTestId("tpl-confirm-yes").locator("visible=true");
  try {
    await yes.first().waitFor({ timeout: 800 });
  } catch {
    return; // nothing asked: the item ran at once
  }
  await yes.first().click();
}

async function objMoreHas(p, screen, itemId) {
  if ((await p.getByTestId(`${screen}-more`).locator("visible=true").count()) === 0) return false;
  await openMore(p, screen);
  const has = (await p.getByTestId(itemId).locator("visible=true").count()) > 0;
  await pressEscUntilClosed(p, p.getByTestId("menu-items").locator("visible=true").first());
  return has;
}

async function objMoreText(p, screen, itemId) {
  await openMore(p, screen);
  const txt = await vis(p, itemId).innerText();
  await pressEscUntilClosed(p, p.getByTestId("menu-items").locator("visible=true").first());
  return txt;
}

/** «＋» of the header (`<screen>-create`, MenuButton): press the item by its testID */
async function objCreate(p, screen, itemId) {
  await vis(p, `${screen}-create`).waitFor({ timeout: 8000 });
  await vis(p, `${screen}-create`).getByRole("button").first().click();
  await vis(p, "menu-items").waitFor({ timeout: 3000 });
  await vis(p, itemId).click();
  await menuGone(p);
}

/**
 * «⌄» of the header (`<head>-toggle`): opens the panel under it (the related line, the dates) when it is shut. A shut panel is clipped
 * to 0 but still in the DOM — a spec opens it before it presses anything in it.
 */
async function objOpenHead(p, head) {
  const t = vis(p, `${head}-toggle`);
  await t.waitFor({ timeout: 8000 });
  // a panel unfolds in the page («Свернуть») or, on the client and the job, opens as a sheet (`<head>-details`; «⌄» stays «⌄»)
  const open = p.locator(`[data-testid="${head}-toggle"][aria-label="Свернуть"], [data-testid="${head}-details"]`).locator("visible=true").first();
  // a press while the screen is still coming in (1280: «Открыть» from the list's panel on a slow runner) can be lost — the panel
  // stays shut (full matrix on main 3ff7721, spec 16 @1280): press again until it says «Свернуть», at most three times
  for (let i = 0; i < 3; i++) {
    if (!(await open.isVisible()) && (await t.getAttribute("aria-label")) === "Раскрыть") await t.click();
    if (await open.waitFor({ timeout: 1500 }).then(() => true, () => false)) return;
  }
  await open.waitFor({ timeout: 3000 });
}

/**
 * #4822 (founder 19.12, DS §12.13.0 п.2): the object's head as drawn — the kind line over the name «Смета · EST-0001 · ◷ Отправлена»
 * (`screen-head-kicker-line`: `screen-head-kicker`, a «·», the status `<head>-status`) and the fact line under the name
 * (`<screen>-subtitle-text`, absent with no fact). Waits for the status, then reads the visible one:
 * `{ kicker, status, line, fact, row, sep, above, factUnder, statusUnder, lineH, factH }` — `row`: the status stands on the kicker's row (centres
 * within 4px); `sep`: a «·» between the kicker and the status, on the same row; `above`: the whole line ends over the name
 * (`screen-title`); `factUnder`: the fact line starts under the name (true with no fact); `statusUnder`: a status is drawn under the
 * name too (the old place — must be false).
 */
async function objHead(p, screen, head) {
  await vis(p, `${head}-status`).waitFor({ timeout: 8000 });
  return p.evaluate(
    ({ screen, head }) => {
      const shown = (n) => !!n && n.offsetParent !== null && n.getBoundingClientRect().height > 0;
      const st = [...document.querySelectorAll(`[data-testid="${head}-status"]`)].filter(shown);
      const s = st[0];
      const line = s?.closest('[data-testid="screen-head-kicker-line"]') ?? null;
      const kick = line?.querySelector('[data-testid="screen-head-kicker"]') ?? null;
      const big = (line ?? s)?.closest('[data-testid="screen-head-big"]') ?? null;
      const title = big?.querySelector('[data-testid="screen-title"]') ?? null;
      const fact = [...document.querySelectorAll(`[data-testid="${screen}-subtitle-text"]`)].find(shown) ?? null;
      const r = (n) => n?.getBoundingClientRect();
      const mid = (b) => b.top + b.height / 2;
      // the «·»: a text leaf of the line, neither the kicker's nor the status's
      const sepEl = line ? [...line.querySelectorAll("*")].find((n) => n.children.length === 0 && n.textContent.trim() === "·" && !kick?.contains(n) && !s.contains(n)) : null;
      const sb = r(s), kb = r(kick), tb = r(title), pb = r(sepEl), fb = r(fact);
      const under = tb ? st.filter((n) => r(n).top >= tb.bottom - 1 && !n.closest('[data-testid="screen-head-kicker-line"]')).length > 0 : false;
      return {
        count: st.length,
        kicker: kick?.innerText.trim() ?? null,
        status: s?.innerText.replace(/\s+/g, " ").trim() ?? null,
        line: line?.innerText.replace(/\s+/g, " ").trim() ?? null,
        fact: fact?.innerText.replace(/\s+/g, " ").trim() ?? null,
        row: !!(kb && sb && Math.abs(mid(kb) - mid(sb)) <= 4),
        sep: !!(pb && kb && sb && pb.left >= kb.right - 1 && pb.right <= sb.left + 1 && Math.abs(mid(pb) - mid(sb)) <= 4),
        above: !!(line && tb && r(line).bottom <= tb.top + 1),
        factUnder: !fact || !!(tb && fb.top >= tb.bottom - 1),
        statusUnder: under,
        lineH: line ? Math.round(r(line).height) : 0,
        factH: fb ? Math.round(fb.height) : 0,
        box: sb && { y: Math.round(sb.top), kickerY: kb && Math.round(kb.top), titleY: tb && Math.round(tb.top), factY: fb && Math.round(fb.top) },
      };
    },
    { screen, head },
  );
}

module.exports = { openClientInfo, objSection, objMore, objMoreHas, objMoreText, objCreate, objOpenHead, objHead };

/** #5105: the client's «⌄» is a sheet — open it (contacts, addresses, facts are drawn only while it is open) */
async function openClientInfo(p) {
  await p.getByTestId("client-header-toggle").locator("visible=true").first().click();
  await p.getByTestId("client-details").locator("visible=true").first().waitFor({ timeout: 8000 });
}

/** … and close it (Esc), waiting until it has left */
async function closeClientInfo(p) {
  await require("./sheet.cjs").pressEscUntilClosed(p);
  await p.waitForFunction(() => !document.querySelector('[data-testid="client-details"]'), null, { timeout: 8000 });
}
module.exports.openClientInfo = openClientInfo;
module.exports.closeClientInfo = closeClientInfo;
