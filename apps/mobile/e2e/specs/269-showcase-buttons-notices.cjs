/**
 * Showcase «Кнопки» and «Уведомления» (#1093 В1), every view:
 * - every kind of button is pressable and the counter says so; a disabled one is not; sizes name their live tokens;
 * - «＋» of the header opens its sheet;
 * - a toast shows; a toast with «Отменить» undoes and goes by itself after about 5 seconds;
 * - «нет сети» shows the badge and the network comes back on the next press;
 * - CardBar (#4692): the side buttons 44 wide × 52, the main step on the rest, each presses (#5305);
 * - «Текст в цвете статуса» (DS §3.1 п.2, #1386): each of ok / info / warn / bad has its icon before its words.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");
const { settle } = require("../settle.cjs");

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true").first();
  const counter = async () => Number(/(\d+)/.exec(await vis("showcase-btn-counter").innerText())?.[1]);

  await h.go("/settings/design-system/buttons");
  await vis("showcase-buttons").waitFor({ timeout: 5000 });
  h.expect((await counter()) === 0, "nothing pressed yet");
  let n = 0;
  for (const id of ["primary", "secondary", "ghost", "danger", "icon", "size-phone", "size-md", "size-sm", "state-normal"]) {
    await vis(`showcase-btn-${id}`).getByRole("button").first().click();
    n++;
    h.expect((await counter()) === n, `${id} presses (${n})`);
  }
  // a forced click goes to the point, not to the button: centre it first, else at 390 it can sit under the tab bar and the
  // click lands on a tab (#1310: the bigger font moved it there)
  const disabled = vis("showcase-btn-state-disabled").getByRole("button").first();
  await disabled.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await disabled.click({ force: true });
  h.expect((await counter()) === n, "a disabled button does not press");
  await vis("showcase-btn-iconbutton").getByRole("button").first().click();
  h.expect((await counter()) === n + 1, "the round button presses");
  // CardBar (#4692, SPEC 18.12; #5305): Call · Text · Route 44 × 52 and the main step on the rest of the row; each presses
  const bar = vis("showcase-cardbar");
  await bar.evaluate((e) => e.scrollIntoView({ block: "center" }));
  const barBox = await bar.boundingBox();
  const mainBox = await vis("showcase-cardbar-main").boundingBox();
  const sideBox = await vis("showcase-cardbar-call").boundingBox();
  h.expect(Math.round(sideBox.width) === 44 && Math.round(sideBox.height) === 52 && Math.round(mainBox.height) === 52, `side 44 × 52, main 52 high (${sideBox.width} × ${sideBox.height}, ${mainBox.height})`);
  h.expect(Math.abs(mainBox.width - (barBox.width - 2 * 16 - 3 * 44 - 3 * 8)) <= 1, `the main step takes the rest (${mainBox.width} of ${barBox.width})`);
  h.expect(Math.abs(mainBox.x + mainBox.width - (barBox.x + barBox.width - 16)) <= 1, "…up to the right side");
  await vis("showcase-cardbar-main").click();
  await vis("showcase-cardbar-route").click();
  h.expect((await counter()) === n + 3, "the bar's main step and Route press");
  h.expect((await vis("showcase-cardbar-hint").count()) === 1 && (await p.getByTestId("showcase-cardbar-nomain-hint").count()) === 0, "the hint stands only where it is given");
  const sizes = await Promise.all(["size-phone", "size-md", "size-sm"].map((id) => vis(`showcase-btn-${id}`).innerText()));
  // rule 3 (founder 21.11, #2350): visible 40 on a phone, 36 tablet/desktop, 32 small; the touch zone 44 for all
  h.expect(/\b40\b/.test(sizes[0]) && /\b36\b/.test(sizes[1]) && /\b32\b/.test(sizes[2]) && sizes.every((x) => /\b44\b/.test(x)), `sizes name the live tokens (${sizes.map((x) => x.replace(/\n/g, " ")).join(" | ")})`);
  h.expect(/44/.test(sizes[0]), "…and the 44 tap area");
  // the «＋» of the header: its sheet opens
  await vis("showcase-btn-fab").getByRole("button").first().click();
  await p.locator('[aria-modal="true"]').filter({ has: p.getByTestId("fab-estimate") }).last().waitFor({ timeout: 3000 });
  await pressEscUntilClosed(p);

  // notices
  await h.go("/settings/design-system/notices");
  await vis("showcase-notices").waitFor({ timeout: 5000 });
  for (const tone of ["ok", "info", "warn", "bad"]) {
    h.expect((await p.getByTestId(`showcase-status-${tone}-icon`).locator("visible=true").count()) === 1, `«${tone}» text has its icon`);
    h.expect((await vis(`showcase-status-${tone}`).innerText()).trim().length > 0, `«${tone}» text has its words`);
  }
  await vis("showcase-note-toast").getByRole("button").first().click();
  await p.getByText("Сохранено", { exact: true }).locator("visible=true").first().waitFor({ timeout: 3000 });

  await vis("showcase-note-undo").getByRole("button").first().click();
  const undo = p.getByTestId("toast-undo").locator("visible=true").first();
  await undo.waitFor({ timeout: 3000 });
  // the toast ignores a tap in its first moments (the second tap of a double tap): press until it takes it and goes
  for (let i = 0; i < 20 && (await undo.count()) > 0; i++) {
    await undo.click({ timeout: 1000 }).catch(() => {});
    await settle(p, { quietMs: 100, maxMs: 500 });
  }
  await p.getByText("Возвращено раз: 1", { exact: true }).locator("visible=true").first().waitFor({ timeout: 3000 });

  // the toast with «Отменить» stays about 5 seconds and goes by itself
  await vis("showcase-note-undo").getByRole("button").first().click();
  const t0 = Date.now();
  await p.getByTestId("toast-undo").locator("visible=true").first().waitFor({ timeout: 3000 });
  await p.getByTestId("toast-undo").waitFor({ state: "detached", timeout: 9000 });
  const lived = Date.now() - t0;
  h.expect(lived >= 4000 && lived <= 8000, `the «Отменить» toast lives about 5 s (${lived} ms)`);

  // offline: the live sync line (#5362) — not the fixed samples of the showcase
  const live = () => p.evaluate(() => [...document.querySelectorAll('[data-testid="queue-line"]')].filter((e) => !e.closest('[data-testid="showcase-queue-line"]') && e.getBoundingClientRect().width > 0).map((e) => e.getAttribute("aria-label")));
  const liveIs = (on) => p.waitForFunction((want) => [...document.querySelectorAll('[data-testid="queue-line"]')].some((e) => !e.closest('[data-testid="showcase-queue-line"]') && e.getBoundingClientRect().width > 0 && /Нет сети/.test(e.getAttribute("aria-label") || "")) === want, on, { timeout: 3000 });
  h.expect((await live()).length === 0, "online: no sync line");
  await vis("showcase-note-offline").getByRole("button").first().click();
  await liveIs(true);
  await vis("showcase-note-offline").getByRole("button", { name: "Включить сеть", exact: true }).click();
  await liveIs(false);
};
