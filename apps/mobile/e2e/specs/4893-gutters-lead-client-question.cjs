/**
 * e2e 4893 (#4841, #4893, Gutters) — the estimate from a drawing of a lead that calls from an existing client's phone under another name: «Смета» on the
 * canvas asks «Тот же клиент / Новый клиент» first; closed — the person stays, nothing is made; «Тот же клиент» — the estimate is his, no second client.
 * Every view, by testID.
 */
const { skipLength, savedOnce, enableGutters, freeLead } = require("../gutters.cjs");
const { sheetGone } = require("../sheet.cjs");
const { settle } = require("../settle.cjs");

exports.run = async (h) => {
  const p = h.page;
  const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  const n10 = (x) => String(x ?? "").replace(/\D/g, "").slice(-10);
  await h.go("/today");
  const db0 = await h.db();
  const lead = freeLead(db0);
  const used = new Set(db0.leads.map((l) => n10(l.phone)));
  const client = db0.customers.find((c) => c.phone && !c.mergedIntoId && (c.status ?? "active") === "active" && !used.has(n10(c.phone)));
  h.expect(!!lead && !lead.customerId && !!client, "the demo has a free lead and a client no lead calls from");
  await h.go("/company/modules/gutters");
  await enableGutters(p);
  await p.waitForFunction(() => !!JSON.parse(localStorage.getItem("octo.db.v5") || "null")?.db?.company?.modules?.gutters?.enabled, null, { timeout: 8000 });
  const box = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
  box.db.leads = box.db.leads.map((l) => (l.id === lead.id ? { ...l, name: "Zed Unrelated", phone: client.phone, email: undefined, people: undefined, contacts: undefined, phone2: undefined } : l));
  await h.seed("octo.db.v5", box);
  const mine = async () => {
    const d = await h.db();
    return { client: d.leads.find((l) => l.id === lead.id).customerId, customers: d.customers.length, made: d.estimates.filter((e) => !db0.estimates.some((x) => x.id === e.id)) };
  };

  await h.go(`/lead/${lead.id}`);
  await tid("module-gutters-measure").getByRole("button").click();
  await tid("draw-surface").waitFor({ timeout: 8000 });
  const b = await p.getByTestId("draw-surface").boundingBox();
  const y = b.y + b.height * 0.4;
  await p.mouse.move(b.x + b.width * 0.25, y);
  await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(b.x + b.width * (0.25 + (0.45 * i) / 12), y);
  await p.mouse.up();
  await skipLength(p);
  await tid("draw-estimate-make").waitFor({ timeout: 8000 });
  await savedOnce(p);

  // asked; closed — still on the canvas, nothing made
  await tid("draw-estimate-make").getByRole("button").click();
  await tid("lead-match").waitFor({ timeout: 8000 });
  await h.shot("question");
  await tid("sheet-close").click();
  await sheetGone(p);
  let s = await mine();
  h.expect(!s.client && !s.made.length && s.customers === db0.customers.length && /\/draw/.test(p.url()), "closed: nothing made, still on the canvas");

  // С5. «Тот же клиент»: the estimate and the lead are his
  await tid("draw-estimate-make").getByRole("button").click();
  // the client looked at from the question and «Назад»: the same question over the same drawing, nothing made
  await tid(`lead-match-${client.id}`).click();
  await p.waitForURL(new RegExp(`/client/${client.id}`), { timeout: 8000 });
  await sheetGone(p);
  await p.goBack();
  await tid("lead-match").waitFor({ timeout: 8000 });
  s = await mine();
  h.expect(!s.client && !s.made.length && /\/draw/.test(p.url()), "looked at the client: still asked on the canvas");
  await tid(`lead-match-${client.id}-pick`).click();
  await p.waitForURL((u) => /^\/estimate\/(?!new$)[^/]+$/.test(u.pathname), { timeout: 8000 }); // a draft opens on its own address (#5571)
  for (let i = 0; i < 40 && !(s = await mine()).made.length; i++) await settle(p, { quietMs: 100, maxMs: 400 });
  h.expect(s.made.length === 1 && s.made[0].customerId === client.id && s.client === client.id && s.customers === db0.customers.length, `С5. his estimate, no second client (${JSON.stringify({ ...s, made: s.made.map((e) => e.customerId) })})`);
};
