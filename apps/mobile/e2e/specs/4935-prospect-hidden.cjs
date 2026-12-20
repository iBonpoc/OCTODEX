/**
 * e2e 4935 — #4841 PR-2: a «prospect» (a person who is only a lead) is not a client: no «Потенциальные» filter, no row on the list,
 * and its old address /client/<id> opens the lead's card. Every view, by testID / URL.
 */
exports.run = async (h) => {
  const p = h.page;
  await h.go("/leads");
  const raw = await p.evaluate(() => JSON.parse(localStorage.getItem("octo.db.v5") || "null"));
  const lead = raw.db.leads.find((l) => !l.customerId && l.status !== "lost" && l.status !== "won");
  const base = raw.db.customers.find((c) => !c.mergedIntoId && (c.status ?? "active") === "active");
  h.expect(!!lead && !!base, "the demo has an open lead without a client and a client to copy");
  const id = "c-prospect-4935";
  raw.db.customers.push({ ...base, id, name: "Prospect Only", number: undefined, status: "prospect", phone: "", email: "", people: undefined, tagIds: base.tagIds ?? [] });
  raw.db.estimates = [...raw.db.estimates, ...(raw.db.estimates[0] ? [{ ...raw.db.estimates[0], id: "e-prospect-4935", customerId: id, status: "sent" }] : [])];
  raw.db.leads = raw.db.leads.map((l) => (l.id === lead.id ? { ...l, customerId: id } : l));
  await h.seed("octo.db.v5", raw);

  await h.go("/clients");
  await p.getByTestId(`client-row-${base.id}`).first().waitFor({ timeout: 8000 });
  h.expect((await p.getByText(/^Потенциальные/).count()) === 0, "no «Потенциальные» filter on the clients list");
  h.expect((await p.getByTestId(`client-row-${id}`).count()) === 0, "the prospect has no row on the clients list");
  // the «estimate sent» filter does not bring it back either
  await p.getByText(/^Смета у клиента/).first().click();
  await h.settle?.();
  h.expect((await p.getByTestId(`client-row-${id}`).count()) === 0, "nor under «Смета у клиента»");

  await h.go(`/client/${id}`);
  await p.waitForURL(new RegExp(`/lead/${lead.id}`), { timeout: 8000 });
  await h.shot("lead");
};
