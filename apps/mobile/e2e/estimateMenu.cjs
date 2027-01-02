/**
 * The estimate card's «⋯» (#1412, DS Б4): «Изменить», «Показать клиенту», «Сохранить как шаблон», «PDF», «Отозвать ссылку» live in
 * the menu, not on the page. `estMore(p)` — the card is up (its «⋯» is there); `estAct(p, key)` opens «⋯» and presses the item
 * (`edit` — the pencil of the top bar, `pdf` — the button under the title, #5105 | `client` | `template` | `revoke`); `estHas(p, key)` — the item is in the menu (it opens and closes «⋯»).
 * The main button «Отправить клиенту» stays on the page (`est-send`: the pinned bar on a phone, the top of the content from 820).
 * DS §12.11 (#2350): the estimate is the Object template — its «⋯» is the header's `estimate-screen-more`, and «PDF», «Изменить»,
 * «Изменить» stand on the page itself (`est-act-pdf` under the title, `est-act-edit` the pencil, #5105), not menu items: `estAct`
 * presses the button when it is on the page, else opens «⋯»; «Отозвать ссылку» runs at once, its toast has «Вернуть» (#5432).
 */
const { pressEscUntilClosed } = require("./sheet.cjs");

const vis = (p, id) => p.getByTestId(id).locator("visible=true").first();
// the «⋯» of the estimate: the header's (DS Object template), the old card's, or the one of a draft's own screen (#5571)
const more = (p) => p.locator('[data-testid="estimate-screen-more"], [data-testid="est-more"], [data-testid="est-menu"]').locator("visible=true").first();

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
}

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
  const pad = p.getByLabel(/расписывается|signs here|подпись за компанию|signature for the company/i).locator("visible=true");
  await pad.last().waitFor({ timeout });
  await pad.last().scrollIntoViewIfNeeded();
  return pad.last();
}

/**
 * The header's sheet (#5105): «Связано» (the drawing too, #4822 п.1), «Направление» and «Действует до» — behind «⌄» of the head
 * (`estimate-head-toggle`); on a draft's own screen (#5571) there is no window: the related rows and «Направление» are the card `est-links`
 * in the page. `estDetails(p)` opens the sheet when it is closed and answers the testID of where the rows are (`est-fold` | `est-links`).
 */
async function estDetails(p, timeout = 8000) {
  const toggle = p.getByTestId("estimate-head-toggle").locator("visible=true").first();
  const links = p.getByTestId("est-links").locator("visible=true").first();
  await toggle.or(links).first().waitFor({ timeout });
  if (await links.count()) return "est-links";
  if ((await p.getByTestId("est-fold").locator("visible=true").count()) === 0) await toggle.click();
  await vis(p, "est-fold").waitFor({ timeout });
  return "est-fold";
}

module.exports = { estMore, estAct, estHas, countersignPad, estDetails };
