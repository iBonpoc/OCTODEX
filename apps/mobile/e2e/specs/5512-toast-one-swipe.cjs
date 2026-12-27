/**
 * #5478, #5377 (the founder 26.12: the toasts stood long, piled up in three; «смахнуть в сторону»): DS Б8, §15.2.
 * - three actions in a row — ONE toast, the last one;
 * - a plain message does not push «Вернуть» out: it waits and comes when «Вернуть» is swiped away;
 * - a swipe to either side takes the toast away at once; a short drag brings it back;
 * - «Вернуть» works by a press; a swiped toast leaves the action done;
 * - a refusal is seen at once over «Вернуть», which stays; «Вернуть» pressed — the refusal stays; swiped — both go;
 * - what «Вернуть» says itself (too late, in the screen's words) is shown;
 * - the web: Esc closes the toast and leaves the screen where it is.
 * The showcase «Уведомления». Every view. Finds things by testID, waits on what it checks.
 */
const { escOnPage } = require("../sheet.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const toast = tid("toast");
  const see = (fn, arg, what) => p.waitForFunction(fn, arg, { timeout: 4000, polling: 100 }).catch(() => h.expect(false, what));
  const says = (text) =>
    see((t) => { const all = document.querySelectorAll('[data-testid="toast"]'); return all.length === 1 && all[0].textContent.startsWith(t); }, text, `one toast «${text}»`);
  const gone = () => see(() => !document.querySelector('[data-testid="toast"]'), null, "no toast");
  const where = () => p.evaluate(() => { const r = document.querySelector('[data-testid="toast"]').getBoundingClientRect(); return `${Math.round(r.x)}:${Math.round(r.y)}`; });
  /** it has come in (or come back): its place is the same from one look to the next */
  const stands = () =>
    see(() => { const r = document.querySelector('[data-testid="toast"]')?.getBoundingClientRect(); const now = r ? `${Math.round(r.x)}:${Math.round(r.y)}` : ""; const same = !!r && window.__at === now; window.__at = now; return same; }, null, "the toast stands");
  const counted = async () => (await tid("showcase-note-undone").innerText()).trim();
  const three = () => tid("showcase-note-stack").getByRole("button").click();
  /** the mouse takes the toast by its words and moves it `dx` px sideways; `mid` — a shot on the way */
  const swipe = async (dx, mid) => {
    await stands();
    const box = await toast.boundingBox();
    const x = box.x + box.width * 0.35, y = box.y + box.height / 2;
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + dx / 2, y, { steps: 5 });
    if (mid) await h.shot(mid);
    await p.mouse.move(x + dx, y, { steps: 5 });
    // the finger rests before it lets go: no flick, the distance alone decides (the gesture's own input, not a wait for the app)
    await p.waitForFunction((t) => performance.now() - t > 200, await p.evaluate(() => performance.now()));
    await p.mouse.move(x + dx, y);
    await p.mouse.up();
  };

  await h.go("/settings/design-system/notices");
  await three();
  await says("Удалена позиция 3");
  await h.shot("one");

  // a plain message while «Вернуть» stands: it waits
  await p.getByRole("button", { name: "Показать тост", exact: true }).click();
  await says("Удалена позиция 3");
  h.expect((await tid("toast-undo").count()) === 1, "«Вернуть» is still there");

  // a short drag comes back
  await stands();
  const at = await where();
  await swipe(40);
  await stands();
  await see((was) => { const r = document.querySelector('[data-testid="toast"]').getBoundingClientRect(); return `${Math.round(r.x)}:${Math.round(r.y)}` === was; }, at, "the short drag: back in place");
  await says("Удалена позиция 3");
  h.expect((await counted()).endsWith(": 0"), "the drag is not a press of «Вернуть»");

  // swiped away to the right: the waiting message comes; to the left — nothing is left
  const width = (await toast.boundingBox()).width;
  await swipe(width * 0.6, "half");
  await says("Сохранено");
  h.expect((await counted()).endsWith(": 0"), "a swiped toast leaves the action done");
  await stands();
  await see(() => { let e = document.querySelector('[data-testid="toast"]'); for (; e; e = e.parentElement) if (Number(getComputedStyle(e).opacity) < 1) return false; return true; }, null, "it has come in whole");
  await h.shot("waited");
  await swipe(-width * 0.6);
  await gone();

  // «Вернуть» by a press
  await three();
  await says("Удалена позиция 3");
  await p.locator('[data-testid="toast-undo"][aria-busy="false"]').locator("visible=true").click();
  await gone();
  await see(() => document.querySelector('[data-testid="showcase-note-undone"]').textContent.trim().endsWith(": 1"), null, "«Вернуть» ran");

  // a refusal over «Вернуть»: one plate, two lines
  const refuse = () => tid("showcase-note-refuse").getByRole("button").click();
  const plate = (words, what) =>
    see((w) => { const all = document.querySelectorAll('[data-testid="toast"]'); return all.length === 1 && [...all[0].querySelectorAll('[data-testid="toast-text"]')].map((e) => e.textContent).join("|") === w; }, words, what);
  await three();
  await refuse();
  await plate("Нужна сеть|Удалена позиция 3", "the refusal stands over «Вернуть»");
  h.expect((await tid("toast-undo").count()) === 1 && (await tid("toast-bad").count()) === 1, "«Вернуть» stays, one refusal glyph");
  await stands();
  await h.shot("refusal");
  await p.locator('[data-testid="toast-undo"][aria-busy="false"]').locator("visible=true").click();
  await plate("Нужна сеть", "«Вернуть» pressed: the refusal stays");
  await see(() => document.querySelector('[data-testid="showcase-note-undone"]').textContent.trim().endsWith(": 2"), null, "«Вернуть» ran under the refusal");

  await three();
  await refuse();
  await plate("Нужна сеть|Удалена позиция 3", "again two lines");
  await swipe((await toast.boundingBox()).width * 0.6);
  await gone();

  // what «Вернуть» says from inside is not lost
  await tid("showcase-note-own-late").getByRole("button").click();
  await says("Оплата записана");
  await p.locator('[data-testid="toast-undo"][aria-busy="false"]').locator("visible=true").click();
  await plate("Строку уже изменили — вернуть нельзя", "the words said from inside «Вернуть»");

  await swipe((await toast.boundingBox()).width * 0.6);
  await gone();

  // a second plain message does not wipe the first one that waits
  await three();
  await p.getByRole("button", { name: "Показать тост", exact: true }).click();
  await p.getByRole("button", { name: "Показать тост", exact: true }).click();
  await refuse();
  await plate("Нужна сеть|Удалена позиция 3", "«Вернуть» stays with two said behind it");
  await swipe((await toast.boundingBox()).width * 0.6);
  await says("Сохранено");
  await swipe((await toast.boundingBox()).width * 0.6);
  await gone();

  // a signature under the toast (the cloud run lost one there): the stroke that starts on the toast is drawn
  await p.getByRole("button", { name: "Показать тост", exact: true }).click();
  await says("Сохранено");
  await stands();
  await p.evaluate(() => {
    const pad = [...document.querySelectorAll('[data-testid="showcase-signature"] [data-testid="signature-pad"]')].find((e) => e.offsetParent);
    const t = document.querySelector('[data-testid="toast"]').getBoundingClientRect();
    let s = pad.parentElement;
    while (s && !(s.scrollHeight > s.clientHeight && /auto|scroll/.test(getComputedStyle(s).overflowY))) s = s.parentElement;
    s.scrollTop += pad.getBoundingClientRect().y - (t.y - 24);
  });
  // the toast has seen what is under it
  await see(() => { const r = document.querySelector('[data-testid="toast"]').getBoundingClientRect(); return !!document.elementFromPoint(r.x + 60, r.y + r.height / 2)?.closest('[data-testid="signature-pad"]'); }, null, "the pad takes the finger under the toast");
  const t = await toast.boundingBox();
  await p.mouse.move(t.x + 60, t.y + t.height / 2);
  await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(t.x + 60 + i * 12, t.y + t.height / 2 - i);
  await p.mouse.up();
  await see(() => !!document.querySelector('[data-testid="showcase-signature"] [data-testid="signature-undo"]'), null, "the stroke is on the pad");

  // Esc: the toast goes, the screen stays
  await three();
  await says("Удалена позиция 3");
  const url = p.url();
  await escOnPage(p);
  // the «Сохранено» of the step before may still wait its turn: it comes when this one goes — that is its right
  await see(() => ![...document.querySelectorAll('[data-testid="toast"]')].some((e) => e.textContent.includes("Удалена позиция 3")), null, "Esc closed the toast");
  h.expect(p.url() === url, `Esc closed the toast only (${p.url()})`);
};
