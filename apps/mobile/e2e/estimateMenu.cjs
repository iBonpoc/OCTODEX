/**
 * The estimate card's «⋯» (#1412, DS Б4): «Изменить», «Показать клиенту», «Сохранить как шаблон», «PDF», «Отозвать ссылку» live in
 * the menu, not on the page. `estMore(p)` — the card is up (its «⋯» is there); `estAct(p, key)` opens «⋯» and presses the item
 * (`edit` — the pencil of the top bar, `pdf` — the button under the title, #5105 | `client` | `template` | `revoke`); `estHas(p, key)` — the item is in the menu (it opens and closes «⋯»).
 * The main button «Отправить клиенту» stays on the page (`est-send`: the pinned bar on a phone, the top of the content from 820).
 * DS §12.11 (#2350): the estimate is the Object template — its «⋯» is the header's `estimate-screen-more`, and «PDF», «Изменить»,
 * «Изменить» stand on the page itself (`est-act-pdf` under the title, `est-act-edit` the pencil, #5105), not menu items: `estAct`
 * presses the button when it is on the page, else opens «⋯»; a dangerous item (`revoke`) is confirmed in the template's sheet.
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
  // #5105: «PDF» and «Изменить» (the pencil) are buttons of the page, not «⋯» items — pressed below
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
  // to the middle of the window: a pad half under the phone's bottom bar counts as «in view», and a stroke there hits the bar
  await pad.last().evaluate((el) => el.scrollIntoView({ block: "center" }));
  return pad.last();
}

/**
 * The header's sheet (#5105): «Связано» (the drawing too, #4822 п.1), «Направление» and «Действует до» — behind «⌄» of the head
 * (`estimate-head-toggle`). `estDetails(p)` opens it when it is closed.
 */
async function estDetails(p, timeout = 8000) {
  const toggle = vis(p, "estimate-head-toggle");
  await toggle.waitFor({ timeout });
  if ((await p.getByTestId("est-fold").locator("visible=true").count()) === 0) await toggle.click();
  await vis(p, "est-fold").waitFor({ timeout });
}

module.exports = { estMore, estAct, estHas, countersignPad, estDetails };
