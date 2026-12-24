const { objMore } = require("../objectScreen.cjs");
exports.run = async (h) => {
  const p = h.page; const tid = (id) => p.getByTestId(id).locator("visible=true").first();
  await h.go("/today");
  const db0 = await h.db();
  const A = db0.customers.find((c) => !c.mergedIntoId && (c.status ?? "active") === "active" && db0.properties.some((x) => x.customerId === c.id && !db0.visits.some((v) => v.propertyId === x.id)));
  const lead = db0.leads.find((l) => !l.customerId && ["new", "replied"].includes(l.status));
  const pa = db0.properties.find((x) => x.customerId === A.id);
  const B = db0.customers.find((c) => c.id !== A.id && !c.mergedIntoId && (c.status ?? "active") === "active" && db0.properties.some((x) => x.customerId === c.id) && !db0.leads.some((l) => l.customerId === c.id));
  const est = db0.estimates.find((e) => e.status === "draft") ?? db0.estimates[0];
  const seed = async (x) => {
    const box = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5")));
    const d = box.db;
    d.leads = db0.leads.map((l) => (l.id === lead.id ? { ...l, customerId: A.id, propertyId: pa.id, status: "booked", name: "Dave Kim", phone: B.phone, people: undefined } : l));
    d.customers = db0.customers.map((c) => (c.id === A.id ? { ...c, createdAt: "2025-01-01T00:00:00.000Z" } : c));
    d.estimates = [...db0.estimates.filter((e) => e.leadId !== lead.id), ...(x.bare ? [] : [{ ...est, id: "e-proto", number: "EST-0112", leadId: lead.id, customerId: A.id, propertyId: pa.id, status: x.sent ? "sent" : "draft", sentAt: x.sent ? "2026-12-20T18:00:00.000Z" : undefined, lastSentAt: undefined, approvals: undefined }])];
    const v = db0.visits[0];
    d.visits = [...db0.visits.filter((q) => q.leadId !== lead.id), ...(x.bare ? [] : [{ ...v, id: "v-proto", jobId: undefined, leadId: lead.id, propertyId: pa.id, step: "scheduled", closed: undefined, payment: undefined, signature: undefined, kind: "inspection", start: new Date(Date.now() + 2 * 864e5).toISOString() }])];
    await h.seed("octo.db.v5", box);
    await h.go(`/lead/${lead.id}`);
    await tid("lead-more").waitFor({ timeout: 8000 }).catch(() => {});
  };
  const calm = () => p.waitForTimeout(700);
  await seed({});
  await h.shot("1-card"); // as is
  await p.getByTestId("lead-screen-more").or(p.getByTestId("lead-more")).locator("visible=true").first().click({ timeout: 5000 }).catch(() => {}); await calm(); await h.shot(process.env.ASIS ? "0-asis" : "2-menu"); if (process.env.ASIS) return;
  if (process.env.ASIS) return;
  await p.keyboard.press("Escape"); await calm();
  await objMore(p, "lead-screen", "menu-items-moveClient"); await calm(); await h.shot("3-pick");
  await tid(`lead-move-pick-${B.id}`).click(); await tid("lead-move-confirm").waitFor({ timeout: 8000 }); await calm(); await h.shot("4-confirm");
  await tid("lead-move-go").click(); await calm(); await h.shot("5-done");
  await seed({ sent: true }); await objMore(p, "lead-screen", "menu-items-moveClient"); await tid("lead-move-stop").waitFor({ timeout: 8000 }); await calm(); await h.shot("6-stop");
  await seed({ bare: true }); await objMore(p, "lead-screen", "menu-items-moveClient"); await calm(); await h.shot("7-pick-bare");
};
