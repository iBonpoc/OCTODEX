// node test.cjs <index.html>: the money and the steps of a signed estimate, by taps
const { chromium } = require("playwright"), assert = require("assert"), eq = assert.equal, E = require("./engine.cjs");
const U = "file://" + require("path").resolve(process.argv[2] || __dirname + "/index.html") + "?bare&";
(async () => {
  const br = await chromium.launch(); let bad = 0;
  const run = async (name, q, f, w = 390) => {
    const c = await br.newContext({ viewport: { width: w, height: 844 } }), p = await c.newPage(); p.setDefaultTimeout(3000); const er = []; p.on("pageerror", (e) => er.push(e.message));
    await p.goto(U + q);
    const k = { p, S: () => p.evaluate(() => JSON.parse(JSON.stringify(window.__S()))), t: (s) => p.innerText(s), tap: (a) => p.locator(`[data-a="${a}"]`).first().click(), undo: () => p.click('#t [data-a=toast]'), has: (a) => p.locator(`[data-a="${a}"]`).count(),
      line: async (re) => (await k.S()).lines.find((l) => re.test(l.name)).id, sum: async () => (await k.t("#bar .sm .b")).trim(), dif: async () => (await k.t(".dif")).replace(/\s+/g, " ").trim() };
    try { await f(k); assert.deepEqual(er, []); console.log("ok  ", name); } catch (e) { bad++; console.log("FAIL", name, "\n   ", String(e.stack).split("\n").slice(0, 8).join("\n    "), er); }
    await c.close();
  };
  const T0 = "$4,199.97", T1 = "$3,275.97", drop = async (k, re) => { const id = await k.line(re); await k.tap("open:" + id); await k.tap("del:" + id); };
  const flash = async (k) => { await drop(k, /^Drip/); await drop(k, /^Flashing/); };
  await run("закрыта до «Внести изменения»; нажатие на позицию предлагает то же", "", async (k) => { const id = await k.line(/^Gutter ·/); eq(await k.has("open:" + id), 0); await k.tap("hint:" + id); await k.undo(); eq((await k.S()).open, id); eq((await k.S()).edit, true); });
  await run("сняли flashing → «Клиент согласился»; «Вернуть»", "", async (k) => {
    const doc = (await k.S()).signedData; await k.tap("coedit"); eq(await k.p.locator("#bar .big:disabled").count(), 2); await flash(k);
    eq(await k.dif(), `Было ${T0} Стало ${T1} Разница −$924.00`); await k.tap("coagree"); eq(await k.sum(), T1);
    let s = await k.S(); eq(s.signedData, doc); eq(s.cos[0].st, "agreed"); assert((await k.t("#strip")).includes(`Подписана 12/30 · ${T0}`)); assert((await k.t("#due")).includes("$2,855.97"));
    await k.tap("sheet:more"); await k.tap("doc"); assert((await k.t(".doc")).includes(T0) && (await k.t(".doc")).includes("Drip Edge")); await k.tap("est");
  });
  await run("«Вернуть» после согласия", "co=edit", async (k) => { await k.tap("coagree"); await k.undo(); eq((await k.S()).edit, true); eq((await k.S()).cos.length, 0); });
  await run("до согласия действует прежняя; правки ждут; отмена правок", "co=edit", async (k) => { await k.tap("leave"); eq(await k.sum(), T0); assert((await k.t("#strip")).includes("не отправлены: −$924.00")); await k.p.reload(); eq(await k.sum(), T0); await k.tap("coedit"); eq((await k.dif()).endsWith("−$924.00"), true); await k.tap("coback0"); eq((await k.dif()).endsWith("$0.00"), true); await k.tap("leave"); eq((await k.S()).edData, null); });
  await run("отправка → клиент подписывает", "co=edit", async (k) => {
    await k.tap("cosend"); await k.tap("colook"); assert((await k.t(".doc")).includes("New total") && !(await k.p.locator("#sign").count())); await k.tap("coback"); await k.tap("sent:SMS"); await k.tap("deliver:SMS"); eq(await k.sum(), T0);
    await k.p.evaluate(() => { const b = document.createElement("button"); b.dataset.a = "cpage"; b.id = "zz"; document.body.append(b); }); await k.p.evaluate(() => document.querySelector("#zz").click());
    await k.tap("consent"); const b = await k.p.locator("canvas.pad").boundingBox(); await k.p.locator("canvas.pad").scrollIntoViewIfNeeded(); const c = await k.p.locator("canvas.pad").boundingBox(); await k.p.mouse.move(c.x + 20, c.y + 40); await k.p.mouse.down(); await k.p.mouse.move(c.x + 120, c.y + 80, { steps: 5 }); await k.p.mouse.up();
    await k.tap("cosigned"); assert((await k.t("#sign")).includes("Signed")); await k.tap("coback"); eq(await k.sum(), T1); assert((await k.t("#cos")).includes("Клиент подписал"));
  });
  await run("отправлено: правка заново, отзыв, отказ", "co=sent", async (k) => {
    await k.tap("coedit"); eq(await k.p.locator("#bar .pri:disabled").count(), 1); await drop(k, /^Gutter Sealant/); eq(await k.p.locator("#bar .pri:disabled").count(), 0); await k.tap("leave"); assert((await k.t("#strip")).includes("Новые правки не отправлены"));
    await k.tap("coedit"); await k.tap("cosend"); await k.tap("sent:Email"); await k.tap("deliver:Email"); let s = await k.S(); eq(s.cos.length, 1); eq(s.cos[0].c.cents, -92400 - 2547);
    const id = s.cos[0].id; await k.tap("sheet:coview:" + id); await k.tap("sheet:codecline"); await k.p.fill('[data-v="v"]', "дорого"); await k.tap("codecline:me"); eq(await k.sum(), T0); assert((await k.t("#strip")).includes("дорого"));
    await k.tap("coedit"); await k.tap("coagree"); s = await k.S(); eq(s.cos.length, 2); eq(s.cos[1].no, 2); eq(s.cos[1].st, "agreed");
  });
  await run("свой расход — сразу, без согласия", "", async (k) => {
    const pr = async () => (await k.t("#own .row.sum .v")), a = await pr(); await k.tap("coedit"); await k.tap("sheet:add"); await k.tap("sheet:cat"); await k.tap("cat:2"); await k.tap("close"); eq(await k.p.locator("#bar .big:disabled").count(), 2);
    const id = await k.line(/^Drip/); await k.tap("open:" + id); await k.p.fill('.ln.open [data-f="cost"]', "1.20"); await k.tap("leave"); const b = await pr(); eq(await k.sum(), T0);
    const c = (x) => Math.round(parseFloat(x.replace(/[$,]/g, "")) * 100); eq(c(a) - c(b), 18000 + 240 * 25); eq((await k.S()).edData, null);
  });
  await run("свой расход при правках клиента тоже сразу", "co=edit", async (k) => { await k.tap("sheet:add"); await k.tap("sheet:cat"); await k.tap("cat:2"); await k.tap("leave"); const s = await k.S(); assert(s.lines.some((l) => /подъёмника/.test(l.name))); assert(s.lines.some((l) => /^Drip/.test(l.name))); await k.tap("coedit"); await k.tap("coback0"); assert((await k.S()).lines.some((l) => /подъёмника/.test(l.name))); });
  await run("счёт: согласованная сумма, предупреждение; согласие уменьшает счёт само", "co=sent", async (k) => { await k.tap("sheet:bill"); const t = await k.t(".sh"); assert(t.includes("не согласовал изменение −$924.00") && t.includes("уменьшится сам") && t.includes("$3,779.97")); await k.tap("bill"); let s = await k.S(); eq(s.invs[1].cents, 377997); eq(s.cos[0].st, "sent"); await k.tap("coagree"); s = await k.S(); eq(s.cos[0].st, "agreed"); eq(s.invs[1].cents, 285597); assert((await k.t("#t")).includes("Счёт INV-0112 теперь $2,855.97")); await k.undo(); eq((await k.S()).invs[1].cents, 377997); });
  const more = async (k) => { await k.tap("sheet:add"); await k.tap("sheet:cat"); await k.tap("cat:0"); await k.tap("close"); };
  await run("счёт не оплачен: меньше и больше", "co=billed", async (k) => { await k.tap("coedit"); await flash(k); await k.tap("coagree"); let s = await k.S(); eq(s.invs[1].cents, 285597); eq(await k.sum(), T1); assert((await k.t("#strip")).includes("выставлен · $2,855.97")); await k.tap("coedit"); await more(k); await k.tap("coagree"); s = await k.S(); eq(s.invs[1].cents, 285597 + 11100); });
  await run("счёт не оплачен: ниже депозита нельзя", "co=billed", async (k) => { await k.tap("coedit"); for (const l of (await k.S()).lines.slice(1)) { await k.tap("open:" + l.id); await k.tap("del:" + l.id); } const id = await k.line(/^Gutter ·/); await k.tap("open:" + id); await k.p.fill('.ln.open [data-f="qty"]', "200"); await k.tap("close"); assert((await k.t("#bar")).includes("Клиент уже оплатил $420.00")); eq(await k.has("coagree"), 0); });
  await run("счёт оплачен: меньше нельзя, больше — новый счёт", "co=paid", async (k) => { await k.tap("coedit"); await flash(k); assert((await k.t("#bar")).includes("Клиент уже оплатил $4,199.97")); eq(await k.has("coagree"), 0); await k.tap("coback0"); await more(k); await k.tap("coagree"); const s = await k.S(); eq(s.invs[1].cents, 377997); eq(s.invs[2].cents, 11100); assert((await k.t("#due")).includes("$111.00")); });
  await run("предоплата не двигается", "co=agreed", async (k) => { const s = await k.S(); eq(s.paid.cents, 42000); eq(s.depFix, 42000); });
  await run("скидка и налог: разница = строки движка", "", async (k) => {
    await k.p.evaluate(() => { const b = document.createElement("button"); b.dataset.a = "demo:money"; b.id = "zz"; document.body.append(b); b.click(); });
    await k.tap("coedit"); await flash(k); await k.tap("cosend"); const c = await k.t(".chg"); assert(c.includes("Скидка") && c.includes("Налог")); await k.p.click('.sh header button'); await k.tap("coagree"); const s = await k.S();
    // the document of the server: the lines, the discount's own line, the tax once
    const r = E.changeOrderTotals([{ name: "a", quantity: "240", unitPriceCents: -210, taxable: true, group: "material" }, { name: "b", quantity: "240", unitPriceCents: -175, taxable: true, group: "labor" }, { name: "d", quantity: "1", unitPriceCents: 4620, taxable: true, group: "service" }], { enabled: true, mode: "added_on_top", rateBps: 1025, ratePpm: 102500, groups: { material: true, labor: true, service: true } });
    console.log("     разница на экране", s.cos[0].c.cents, "документ сервера", r.total); assert(Math.abs(s.cos[0].c.cents - r.total) <= 1);
  });
  await run("варианты: только выбранный", "", async (k) => { await k.p.evaluate(() => { const b = document.createElement("button"); b.dataset.a = "demo:vars"; b.id = "zz"; document.body.append(b); b.click(); }); await k.tap("coedit"); let s = await k.S(); eq(s.cur, "v2"); await flash(k); await k.tap("coagree"); s = await k.S(); eq(s.cos[0].c.cents, -92400); eq(s.vars.find((v) => v.id === "v1").lines.some((l) => /^Drip/.test(l.name)), true); await k.tap("var:v1"); eq(await k.sum(), (await k.t("#pay [data-r=total]")).trim()); });
  const qty = async (k, v) => { const id = await k.line(/^Gutter ·/); await k.tap("open:" + id); await k.p.fill('.ln.open [data-f="qty"]', v); await k.tap("close"); };
  await run("согласие на прежнюю версию не стирает новые правки", "co=sent", async (k) => { await k.tap("coedit"); await qty(k, "200"); await k.tap("leave"); await k.tap("coagree"); assert((await k.t("#strip")).includes("не отправлены: −$144.84")); eq(await k.sum(), T1); await k.tap("coedit"); eq((await k.S()).lines[0].quantity, "200"); });
  await run("вернули как было: изменение отозвано", "", async (k) => { await k.tap("coedit"); await qty(k, "200"); await k.tap("cosend"); await k.tap("sent:SMS"); await k.tap("deliver:SMS"); await k.tap("coedit"); await qty(k, "271"); await k.tap("leave"); let s = await k.S(); eq(s.cos.length, 0); eq(s.edData, null); await k.undo(); eq((await k.S()).cos[0].st, "sent"); });
  await run("нет призрачного расхода", "", async (k) => { await k.tap("coedit"); await k.tap("sheet:add"); await k.tap("new"); await k.p.fill('.ln.open [data-f="name"]', "Extra"); await k.p.fill('.ln.open [data-f="cost"]', "300"); await k.p.fill('.ln.open [data-f="price"]', "600"); await k.tap("coback0"); assert(!(await k.S()).lines.some((l) => l.name === "Extra")); });
  await run("счёт выставлен — сказано в плашке", "co=billed", async (k) => assert((await k.t("#strip")).includes("Счёт INV-0112 выставлен · $3,779.97")));
  for (const st of ["edit", "sent"]) await run("только подпись: " + st, "co=" + st, async (k) => {
    await k.p.evaluate(() => { const b = document.createElement("button"); b.dataset.a = "signonly:on"; document.body.append(b); b.click(); b.remove(); }); eq(await k.has("coagree"), 0); await k.tap("cosignnow"); assert((await k.t(".doc")).includes("−$924.00")); await k.tap("consent");
    const pad = k.p.locator("canvas.pad"); await pad.scrollIntoViewIfNeeded(); const c = await pad.boundingBox(); await k.p.mouse.move(c.x + 20, c.y + 40); await k.p.mouse.down(); await k.p.mouse.move(c.x + 120, c.y + 80, { steps: 5 }); await k.p.mouse.up(); await k.tap("cosigned"); await k.tap("coback"); eq(await k.sum(), T1); eq((await k.S()).cos[0].via, "signed"); });
  await run("имя: замена — убрано и добавлено", "", async (k) => { await k.tap("coedit"); const id = await k.line(/^Drip/); await k.tap("open:" + id); await k.p.fill('.ln.open [data-f="name"]', "Gutter Apron"); await k.tap("cosend"); const t = await k.t(".chg"); assert(t.includes("Убрано") && t.includes("Добавлено")); });
  await run("мастер: без сумм и без правки", "co=sent", async (k) => { await k.p.evaluate(() => { const b = document.createElement("button"); b.dataset.a = "role:tech"; b.id = "zz"; document.body.append(b); b.click(); }); assert(!(await k.t(".app")).includes("$")); eq(await k.has("coedit"), 0); });
  console.log(bad ? `${bad} FAILED` : "all ok"); await br.close(); process.exit(bad ? 1 : 0);
})();
