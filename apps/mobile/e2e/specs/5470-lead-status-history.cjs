/**
 * e2e 5470 — #5381 PR 2, the lead (orchestrator 25.12), the director, every view.
 * С1. ДАНО лид l5 со отправленной сметой. КОГДА нажат бейдж статуса. ТОГДА меню у бейджа (не шторка): «Сделать клиентом», «Отложить до»,
 *     красным «Закрыть лид»; цепочки этапов нет; «Отложить» открывает свою шторку.
 * С2. КОГДА открыт «Обзор». ТОГДА «Последних событий» нет.
 * С3. КОГДА открыта «История». ТОГДА поле заметки сверху, значок отправки виден и при пустом поле (не выцветший), ниже события по дням;
 *     у сметы — «EST-0006 · время» без названия; нажатие открывает смету.
 * С4. КОГДА крупный системный шрифт. ТОГДА те же пункты шторкой; «Отложить» закрывает её и открывает шторку отсрочки.
 */
const { pressEscUntilClosed } = require("../sheet.cjs");
const { useFontScale } = require("../fontScale.cjs");

exports.run = async (h) => {
  const p = h.page;
  const vis = (id) => p.getByTestId(id).locator("visible=true");
  const tid = (id) => vis(id).first();

  await h.go("/lead/l5");
  await tid("lead-screen").waitFor({ timeout: 8000 });
  await tid("lead-tasks").waitFor();
  h.expect((await vis("lead-recent").count()) === 0, "С2: no «Последние события» on «Обзор»"); // i18n-old: ok

  // 1280 opens the card from the address too — the same header
  await tid("lead-header-status").click();
  await tid("lead-header-status-snooze").waitFor({ timeout: 4000 });
  const menu = await tid("menu-items").innerText();
  h.expect(/Сделать клиентом[\s\S]*Отложить до[\s\S]*Закрыть лид/.test(menu), `С1: the three moves in order (${menu})`);
  h.expect((await vis("lead-status-actions").count()) === 0 && !/Новый[\s\S]*На связи[\s\S]*Оценка/.test(menu), "С1: no sheet, no chain of stages");
  await h.shot("menu");
  await pressEscUntilClosed(p, tid("lead-header-status-snooze"));
  // rule 34: «⋯» does not say the badge's moves again
  await tid("lead-screen-more").getByRole("button").first().click();
  await tid("lead-act-missed-call").waitFor({ timeout: 4000 });
  h.expect((await p.getByTestId(/^lead-act-(status|client|snooze|close)$/).count()) === 0, "no status moves in «⋯»");
  await pressEscUntilClosed(p, tid("lead-act-missed-call"));
  await tid("lead-header-status").click();
  await tid("lead-header-status-snooze").click();
  await p.getByPlaceholder("Позвонить весной").locator("visible=true").first().waitFor({ timeout: 4000 });
  await pressEscUntilClosed(p, p.getByPlaceholder("Позвонить весной").locator("visible=true").first());

  await tid("lead-screen-sections-history").click();
  await tid("note-composer").waitFor({ timeout: 5000 });
  const send = tid("note-add");
  await send.waitFor();
  const faded = await send.evaluate((el) => {
    let o = 1;
    for (let n = el; n && n !== document.body; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
    for (const n of el.querySelectorAll("div")) o *= Number(getComputedStyle(n).opacity);
    return o;
  });
  h.expect(faded > 0.99, `С3: the send icon of an empty field is not faded (opacity ${faded})`);
  const event = tid("lead-event-es-e6");
  await event.waitFor({ timeout: 5000 });
  const words = (await event.innerText()).replace(/\s+/g, " ");
  h.expect(/Смета отправлена EST-0006 · \d{1,2}:\d\d [AP]M/.test(words), `С3: the name, then «number · time» (${words})`);
  h.expect(!/Carpet/.test(words), "С3: no estimate title (it holds the address)");
  const top = (await tid("note-composer").boundingBox()).y;
  h.expect(top < (await event.boundingBox()).y, "С3: the note field stands over the events");
  // a note: its words are the big line, «Заметка · time · who» the quiet one
  await tid("note-composer").evaluate((e) => (e.matches("input,textarea") ? e : e.querySelector("input,textarea")).focus());
  await p.keyboard.type("Ворота открыты");
  await send.click();
  const note = p.locator('[data-testid^="lead-event-"]').filter({ hasText: "Ворота открыты" }).locator("visible=true").first();
  await note.waitFor({ timeout: 5000 });
  const said = (await note.innerText()).replace(/\s+/g, " ");
  h.expect(/Ворота открыты Заметка · \d{1,2}:\d\d [AP]M · /.test(said) && !/для команды/.test(said), `the note's words first (${said})`); // i18n-old: ok
  await h.shot("history");
  await event.click();
  await p.waitForFunction(() => /\/estimate\//.test(location.pathname), null, { timeout: 8000 });

  await useFontScale(p, 1.35);
  await h.go("/lead/l5");
  await tid("lead-header-status").click();
  await tid("lead-header-status-sheet-snooze").waitFor({ timeout: 4000 });
  await tid("lead-header-status-sheet-snooze").click();
  await p.getByPlaceholder("Позвонить весной").locator("visible=true").first().waitFor({ timeout: 4000 });
  await tid("lead-header-status-sheet-snooze").waitFor({ state: "hidden", timeout: 4000 });
};
