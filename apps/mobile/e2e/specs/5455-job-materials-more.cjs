/**
 * #5318, the code review and the second walk: more after the order went — into a new draft of the same supplier; «do not order» of it is only
 * about these («не докупаем»), nothing is too much; put back — into his draft again; nothing to order — said; the counter of «Заказы
 * поставщикам» counts what is listed.
 * #5314: a wall without a colour is drawn after the draft: «Выбрать» in the place of «Отправить»; the basket there is kept — the colour chosen,
 * the outlet does not come back, and the order can be sent.
 */
const { objSection } = require("../objectScreen.cjs");
const { settle } = require("../settle.cjs");

exports.moduleDemo = "on";
const { chooseWay } = require("../poSend.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const press = (id) => tid(id).locator('[role="button"]').first().click();
  const read = () => p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  const shot = async (name) => { await settle(p, { quietMs: 400 }); await h.shot(name); };
  const now = new Date().toISOString();

  await h.go("/today");
  await p.waitForFunction(() => !!localStorage.getItem("octo.db.v5"), null, { timeout: 8000 });
  const box = await read();
  box.db.jobs.find((j) => j.id === "j2").estimateId = "e6";
  const sup = box.db.suppliers.find((s) => s.id !== "sup-hd");
  const bracket = box.db.catalog.find((c) => c.id === "cat-bracket");
  box.db.catalog = box.db.catalog.map((c) => (/^cat-(bracket|led)$/.test(c.id) ? { ...c, supplierId: undefined, supplier: undefined, supplierName: undefined, packSize: undefined, purchaseUnit: undefined } : c));
  // the job needs 12; 7 went to the supplier chosen for that order; everything else is not ordered
  box.db.purchaseOrders = [
    { id: "po-s", jobId: "j2", supplierId: sup.id, supplierName: sup.name, status: "sent", revision: 1, sentAt: now, fulfillment: "delivery", printPrices: false, createdAt: now,
      lines: [{ id: "l1", position: 0, catalogItemId: "cat-bracket", name: bracket.name, qty: "7", unit: "ea", itemUnit: "ea", packSize: "1", receivedQty: "0", checkPack: false }] },
    { id: "po-e", jobId: "j2", supplierId: "sup-hd", status: "draft", revision: 0, fulfillment: "delivery", printPrices: false, createdAt: now, lines: [] },
  ];
  await h.seed("octo.db.v5", box);

  // the empty draft is neither listed nor counted
  await h.go("/purchase-orders");
  await tid("po-card-po-s").waitFor({ timeout: 6000 });
  h.expect(!(await p.getByTestId("po-card-po-e").count()), "an empty draft is not listed");
  // #5562: nothing closed — a lane of the one «Открытые» is not drawn; the empty draft would make nothing to switch to either
  h.expect((await p.locator('[data-testid^="po-card-"]:visible').count()) === 1, "one order listed");
  h.expect(!(await p.locator('[data-testid^="filter-lane-"]:visible').count()), "no row of one button");

  const plan = async () => { await h.go("/job/plan?jobId=j2"); await tid("job-materials").waitFor({ timeout: 6000 }); };
  const drafts = async (want, what) => {
    const of = (db) => db.purchaseOrders.filter((o) => o.jobId === "j2" && o.status === "draft").map((o) => [o.supplierId ?? null, o.lines.filter((l) => l.catalogItemId === "cat-bracket").map((l) => l.qty).join()]).filter(([, q]) => q).map((x) => x.join(":")).join(" ");
    await p.waitForFunction(([w, src]) => new Function("db", `return (${src})(db)`)(JSON.parse(localStorage.getItem("octo.db.v5")).db) === w, [want, of.toString()], { timeout: 6000 }).catch(async () => h.expect(false, `${what} (${of((await read()).db)})`));
    const v = of((await read()).db);
    h.expect(v === want, `${what} (${v})`);
  };
  await plan();
  await tid(`mat-group-${sup.id}`).waitFor({ timeout: 5000 }).catch(() => h.expect(false, "listed under the supplier of the order that went"));
  await tid("mat-make").click();
  await drafts(`${sup.id}:5`, "the draft is made for the supplier it is listed under");

  // «do not order»: only these five
  const skip = async () => {
    await plan();
    await tid("mat-row-cat-bracket").click();
    await tid("mat-choice-skip").click();
    await press("mat-save");
    await p.getByTestId("mat-sheet").waitFor({ state: "hidden", timeout: 5000 });
  };
  await skip();
  await drafts("", "out of the draft");
  await tid("mat-dropped-cat-bracket").waitFor({ timeout: 5000 }).catch(() => h.expect(false, "«Не докупаем: 5 ea»"));
  h.expect(/Не докупаем: 5 ea/.test(await tid("mat-dropped-cat-bracket").innerText()), "how much is not ordered more");
  h.expect(!(await p.getByTestId("mat-over-cat-bracket").count()), "what went is not too much");
  await shot("5455-01-not-more");

  // …the other materials not ordered at all: nothing to order, said in words
  const db = await read();
  const others = await p.evaluate(() => [...document.querySelectorAll('[data-testid^="mat-row-"]')].map((e) => e.getAttribute("data-testid").slice(8)));
  db.db.jobMaterials = [...(db.db.jobMaterials || []), ...others.filter((id) => id !== "cat-bracket").map((id) => ({ id: `j2|${id}`, jobId: "j2", catalogItemId: id, ownQty: "0", skipped: true, needSeen: "1" }))];
  await h.seed("octo.db.v5", db);
  await h.go("/job/j2");
  await objSection(p, "job-screen", "money");
  await tid("job-materials-open").waitFor({ timeout: 6000 });
  const entry = await tid("job-materials-open").innerText();
  h.expect(/Всё уже заказано/.test(entry) && !/позиций: 0/.test(entry), `nothing to order, in words (${entry.replace(/\n/g, " | ")})`);
  await shot("5455-02-entry");

  // more is needed since: the window says what is to order now, and «do not order» is kept again
  const more = await read();
  more.db.jobMaterials = more.db.jobMaterials.map((m) => (m.catalogItemId === "cat-bracket" && m.jobId === "j2" ? { ...m, skipQty: "2" } : m));
  await h.seed("octo.db.v5", more);
  await plan();
  await tid("mat-row-cat-bracket").click();
  await tid("mat-order").waitFor({ timeout: 5000 });
  h.expect(/^3 ea$/.test((await tid("mat-order").innerText()).trim()), `to order now — 3, not 0 (${await tid("mat-order").innerText()})`);
  await tid("mat-choice-skip").click();
  await press("mat-save");
  await p.getByTestId("mat-sheet").waitFor({ state: "hidden", timeout: 5000 });
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("octo.db.v5")).db.jobMaterials.find((m) => m.jobId === "j2" && m.catalogItemId === "cat-bracket").skipQty === "5", null, { timeout: 5000 }).catch(() => h.expect(false, "«Не заказывать» a second time is kept"));
  await drafts("", "still nothing in a draft");

  // put back: the draft of the same supplier, once
  await plan();
  await tid("mat-back-cat-bracket").click();
  await drafts(`${sup.id}:5`, "put back: into his draft again, by itself, one");
  await tid("mat-open-draft").waitFor({ timeout: 5000 });

  // a gutters job: its draft is ready, then a wall is drawn without a colour
  await h.go("/module/gutters/prices");
  await p.waitForFunction(() => (JSON.parse(localStorage.getItem("octo.db.v5"))?.db.catalog || []).some((c) => c.attributes?.part === "outlet"), null, { timeout: 8000 });
  await h.go("/module/gutters/view?m=gm-demo-1&estimate=1");
  await press("view-estimate-ask-action");
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("octo.db.v5")).db.estimates.some((e) => (e.doc?.options || []).some((o) => (o.lines || []).some((l) => l.source?.module === "gutters"))), null, { timeout: 8000 });
  const g = await read();
  const est = g.db.estimates.find((e) => (e.doc?.options || []).some((o) => (o.lines || []).some((l) => l.source?.module === "gutters")));
  const busy = new Set(g.db.purchaseOrders.map((o) => o.jobId));
  const job = g.db.jobs.find((j) => !busy.has(j.id) && j.status !== "done").id;
  g.db.jobs = g.db.jobs.map((j) => (j.id === job ? { ...j, estimateId: est.id } : j));
  await h.seed("octo.db.v5", g);
  await h.go(`/job/plan?jobId=${job}`);
  await tid("mat-make").click();
  await p.waitForFunction((j) => JSON.parse(localStorage.getItem("octo.db.v5")).db.purchaseOrders.some((o) => o.jobId === j), job, { timeout: 6000 });
  const held = await read();
  const outlets = new Set(held.db.catalog.filter((c) => c.attributes?.part === "outlet").map((c) => c.id));
  const po = held.db.purchaseOrders.find((o) => o.jobId === job && o.lines.some((l) => outlets.has(l.catalogItemId)));
  h.expect(!!po, "an outlet is in the draft");
  held.db.purchaseOrders = held.db.purchaseOrders.map((o) => (o.id === po.id ? { ...o, supplierId: sup.id } : o));
  const wall = held.db.moduleData.gutters.elements.find((x) => x.id === "gr-demo-2");
  const chosen = { ...wall.attrs };
  Object.assign(wall.attrs, { tbd: "color", tbdWork: `color=${wall.attrs.color}`, color: "TBD" });
  await h.seed("octo.db.v5", held);
  await h.go(`/purchase-order/${po.id}`);
  await tid("po-choose").waitFor({ timeout: 6000 }).catch(() => h.expect(false, "«Выбрать» in the place of «Отправить»"));
  h.expect((await tid("po-choose").innerText()).trim() === "Выбрать" && !(await p.getByTestId("po-send").count()), "no «Отправить» while the colour is open");
  await tid("po-hold").waitFor({ timeout: 5000 });
  h.expect(!(await p.getByTestId("po-hold-action").count()), "one way to choose, not two");
  await shot("5455-03-hold");
  const at = po.lines.findIndex((l) => outlets.has(l.catalogItemId));
  await tid(`po-line-${at}`).getByRole("button", { name: "Убрать позицию" }).click();
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="toast"]')].some((e) => /не заказываем/i.test(e.innerText)), null, { timeout: 5000 }).catch(() => h.expect(false, "said: not ordered"));
  await press("po-save");
  await p.waitForFunction(([j, id]) => (JSON.parse(localStorage.getItem("octo.db.v5")).db.jobMaterials || []).some((m) => m.jobId === j && m.catalogItemId === id && m.skipped), [job, po.lines[at].catalogItemId], { timeout: 5000 }).catch(() => h.expect(false, "«do not order» is kept"));
  await press("po-choose");
  await tid("open-sheet").waitFor({ timeout: 8000 });

  // the colour is chosen: the draft is counted again, the outlet stays out, «Отправить» is back and sends
  const after = await read();
  after.db.moduleData.gutters.elements.find((x) => x.id === "gr-demo-2").attrs = chosen;
  await h.seed("octo.db.v5", after);
  await h.go(`/purchase-order/${po.id}`);
  await tid("po-send").waitFor({ timeout: 6000 });
  await settle(p, { quietMs: 400 });
  const ordered = (await read()).db.purchaseOrders.filter((o) => o.jobId === job).flatMap((o) => o.lines);
  h.expect(ordered.length > 0 && !ordered.some((l) => l.catalogItemId === po.lines[at].catalogItemId), "the outlet does not come back");
  await press("po-send");
  await chooseWay(p, "phone");
  await p.waitForFunction((id) => JSON.parse(localStorage.getItem("octo.db.v5")).db.purchaseOrders.find((o) => o.id === id).status === "sent", po.id, { timeout: 6000 }).catch(() => h.expect(false, "sent"));
};
