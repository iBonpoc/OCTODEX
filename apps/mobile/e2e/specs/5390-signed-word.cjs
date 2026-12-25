/**
 * e2e 5390 — «Подписана» instead of «Одобрена» where the client signed (#5332), every view.
 * С1. ДАНО смета e5 с подписью клиента. КОГДА открыта. ТОГДА в строке вида — «Подписана», на карточке «Подписана {дата} · {имя}»,
 *     слова «Одобрена» на экране нет.
 * С2. ДАНО работа j4 с изменением заказа CO-0001, согласованным устно. КОГДА открыта карточка. ТОГДА «Согласовано устно».
 * С3. ДАНО то же изменение с подписью на месте. ТОГДА «Подписано».
 * С4. ДАНО смета «approved» без подписи. ТОГДА по-прежнему «Одобрена».
 */
exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const text = async (id) => (await tid(id).innerText()).replace(/\s+/g, " ");
  const patch = async (fn) => {
    await p.evaluate(fn);
    await p.reload();
  };

  await h.go("/estimate/e5");
  await tid("est-signed").waitFor({ timeout: 8000 });
  const signer = (await h.db()).estimates.find((e) => e.id === "e5").approval.signerName;
  const signed = await text("est-signed");
  h.expect(new RegExp(`Подписана [^·]+ · ${signer}`).test(signed), `С1: «Подписана {дата} · {имя}» (${signed})`);
  const screen = await text("estimate-screen");
  h.expect(!/Одобрен/.test(screen), "С1: no «Одобрена» on a signed estimate");
  h.expect((await text("estimate-head-status")).includes("Подписана"), `С1: the status word (${await text("estimate-head-status")})`);
  await h.shot("estimate");

  await h.go("/change-order/co-demo-1");
  await tid("co-lines").waitFor({ timeout: 8000 });
  h.expect(/Согласовано устно/.test(await text("co-head-status")), `С2: by word — «Согласовано устно» (${await text("co-head-status")})`);
  await h.shot("co-verbal");

  await patch(() => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    raw.db.changeOrders = raw.db.changeOrders.map((c) => (c.id === "co-demo-1" ? { ...c, approvalMethod: "on_site" } : c));
    localStorage.setItem("octo.db.v5", JSON.stringify(raw));
  });
  await tid("co-lines").waitFor({ timeout: 8000 });
  h.expect(/Подписано/.test(await text("co-head-status")), `С3: signed — «Подписано» (${await text("co-head-status")})`);
  await h.shot("co-signed");

  await h.go("/estimate/e5");
  await patch(() => {
    const raw = JSON.parse(localStorage.getItem("octo.db.v5"));
    raw.db.estimates = raw.db.estimates.map((e) => (e.id === "e5" ? { ...e, approval: undefined, countersign: undefined, signature: undefined } : e));
    localStorage.setItem("octo.db.v5", JSON.stringify(raw));
  });
  await tid("estimate-head-status").waitFor({ timeout: 8000 });
  h.expect((await text("estimate-head-status")).includes("Одобрена"), `С4: no signature — «Одобрена» (${await text("estimate-head-status")})`);
};
