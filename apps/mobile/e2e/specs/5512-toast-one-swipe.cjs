/**
 * #5478, #5377 (the founder 26.12: the toasts stood long, piled up in three; «смахнуть в сторону»): DS Б8, §15.2.
 * - three actions in a row — ONE toast, the last one;
 * - a plain message does not push «Вернуть» out: it waits and comes when «Вернуть» is swiped away;
 * - a swipe to either side takes the toast away at once; a short drag brings it back;
 * - «Вернуть» works by a press; a swiped toast leaves the action done.
 * The showcase «Уведомления». Every view. Finds things by testID, waits on what it checks.
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true");
  const toast = tid("toast");
  const until = async (ok, what) => { for (let i = 0; i < 40 && !(await ok()); i++) await p.waitForTimeout(100); h.expect(await ok(), what); };
  const says = (text) => until(async () => (await toast.count()) === 1 && (await tid("toast-text").innerText()).trim() === text, `one toast «${text}»`);
  const gone = () => until(async () => (await toast.count()) === 0, "no toast");
  const counted = async () => (await tid("showcase-note-undone").innerText()).trim();
  const three = () => tid("showcase-note-stack").getByRole("button").click();
  /** the mouse takes the toast by its words and moves it `dx` px sideways; `mid` — a shot on the way */
  const swipe = async (dx, mid) => {
    // it has come in: its place stays the same
    let box = await toast.boundingBox();
    await until(async () => { const b = await toast.boundingBox(); const same = Math.abs(b.y - box.y) < 0.5; box = b; return same; }, "the toast stands");
    const x = box.x + box.width * 0.35, y = box.y + box.height / 2;
    await p.mouse.move(x, y);
    await p.mouse.down();
    for (let i = 1; i <= 10; i++) {
      await p.mouse.move(x + (dx * i) / 10, y);
      await p.waitForTimeout(30);
      if (mid && i === 5) await h.shot(mid);
    }
    await p.waitForTimeout(200); // the finger rests: no flick, the distance alone decides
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
  const at = (await toast.boundingBox()).x;
  await swipe(40);
  await until(async () => Math.abs((await toast.boundingBox()).x - at) < 1, "the short drag: back in place");
  await says("Удалена позиция 3");
  h.expect((await counted()).endsWith(": 0"), "the drag is not a press of «Вернуть»");

  // swiped away to the right: the waiting message comes; to the left — nothing is left
  const width = (await toast.boundingBox()).width;
  await swipe(width * 0.6, "half");
  await says("Сохранено");
  h.expect((await counted()).endsWith(": 0"), "a swiped toast leaves the action done");
  await h.shot("waited");
  await swipe(-width * 0.6);
  await gone();

  // «Вернуть» by a press
  await three();
  await says("Удалена позиция 3");
  await p.locator('[data-testid="toast-undo"][aria-busy="false"]').locator("visible=true").click();
  await gone();
  await until(async () => (await counted()).endsWith(": 1"), "«Вернуть» ran");
};
