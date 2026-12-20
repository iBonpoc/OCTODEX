/**
 * The estimate card's «⋯» (#1412, DS Б4): «Изменить», «Показать клиенту», «Сохранить как шаблон», «PDF», «Отозвать ссылку» live in
 * the menu, not on the page. `estMore(p)` — the card is up (its «⋯» is there); `estAct(p, key)` opens «⋯» and presses the item
 * (`edit` | `pdf` — cells of the row of actions since #4822 п.Б | `client` | `template` | `revoke`); `estHas(p, key)` — the item is in the menu (it opens and closes «⋯»).
 * The main button «Отправить клиенту» stays on the page (`est-send`: the pinned bar on a phone, the top of the content from 820).
 * DS §12.11 (#2350): the estimate is the Object template — its «⋯» is the header's `estimate-screen-more`, and «PDF», «Изменить»,
 * «SMS», «Почта», «Ссылка» are icons of the row under the header (`est-act-pdf`, `est-act-edit`…), not menu items: `estAct`
 * presses the icon when it is on the page, else opens «⋯»; a dangerous item (`revoke`) is confirmed in the template's sheet.
 */
const { pressEscUntilClosed } = require("./sheet.cjs");

const vis = (p, id) => p.getByTestId(id).locator("visible=true").first();
// the «⋯» of the estimate: the header's (DS Object template) or the old card's
const more = (p) => p.locator('[data-testid="estimate-screen-more"], [data-testid="est-more"]').locator("visible=true").first();

async function estMore(p, timeout = 8000) {
  await more(p).waitFor({ timeout });
}

async function openMenu(p) {
  await estMore(p);
  await more(p).getByRole("button").first().click();
  await vis(p, "menu-items").waitFor({ timeout: 3000 });
}

async function estAct(p, key) {
  await estMore(p);
  // #4822 п.Б: «Открыть PDF» is a cell of the row of actions (`est-act-pdf`), not a «⋯» item — pressed below as an icon
  const icon = p.locator(`[data-testid="est-act-${key}"]`).locator("visible=true");
  if ((await icon.count()) > 0 && (await p.getByTestId("menu-items").locator("visible=true").count()) === 0) {
    await icon.first().click();
    return;
  }
  await openMenu(p);
  await vis(p, `est-act-${key}`).click();
  // the item runs once the menu is gone (menuPick)
  await p.getByTestId("menu-items").locator("visible=true").first().waitFor({ state: "hidden", timeout: 3000 });
  // a dangerous item («Отозвать ссылку», red, last) asks first — the template's confirm sheet (DS MoreButton)
  if (DANGEROUS.has(key)) await vis(p, "tpl-confirm-yes").click();
}
const DANGEROUS = new Set(["revoke"]);

async function estHas(p, key) {
  if ((await more(p).count()) === 0) return false;
  if ((await p.locator(`[data-testid="est-act-${key}"]`).locator("visible=true").count()) > 0) return true;
  await openMenu(p);
  const has = (await p.getByTestId(`est-act-${key}`).locator("visible=true").count()) > 0;
  await pressEscUntilClosed(p, p.getByTestId("menu-items").locator("visible=true").first());
  return has;
}

/**
 * The employee's pad on the estimate (#4822 п.Б): at the end of the estimate, under the lines the client signed (no section of its own).
 * Returns the pad, scrolled into view.
 */
async function countersignPad(p, timeout = 8000) {
  const pad = p.getByLabel(/расписывается|signs here/i).locator("visible=true");
  await pad.last().waitFor({ timeout });
  await pad.last().scrollIntoViewIfNeeded();
  return pad.last();
}

/**
 * The header's panel (DS ObjectHeader): the people, the address, «Связано» (the drawing too, #4822 п.1) and «Действует до» — opened by
 * «Связано» of the row of actions (`est-act-related`, #4822 п.Б; no «⌄» beside the title). `estDetails(p)` opens it when it is closed.
 */
async function estDetails(p, timeout = 8000) {
  const cell = vis(p, "est-act-related");
  await cell.waitFor({ timeout });
  if ((await p.getByTestId("est-fold").locator("visible=true").count()) === 0) await cell.click();
  await vis(p, "est-fold").waitFor({ timeout });
}

module.exports = { estMore, estAct, estHas, countersignPad, estDetails };
