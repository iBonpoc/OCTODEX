/**
 * #2478 (спека 65 §3.5, С7, В3 по умолчанию): правили отправленную смету без сети, клиент тем временем подписал —
 * сервер отказал (estimate_signed_meanwhile). Подпись клиента остаётся, а правки не пропадают: отказ хранит их
 * (RejectedOp.estimateEdit), «Сделать копию» делает из них новую смету-черновик (новые id вариантов и строк,
 * себестоимость на месте; клиент, объект, лид и название — те же), «Сбросить» — убрать карточку. Pure part.
 */
import { describe, expect, it } from "vitest";
import type { Op } from "../src/cloud/ops";
import { rejectedOf } from "../src/data/outboxRejected";
import { copyOfRejectedEstimate, copyPlaceOf } from "../src/data/rejectedEstimateCopy";

const doc = {
  options: [
    { id: "o1", name: "Good", lines: [{ id: "l1", name: "Work (test)", group: "labor", quantity: "2", unit: "ea", unitPriceCents: 1000 }, { id: "l2", name: "Part (test)", group: "materials", quantity: "1", unit: "ea", unitPriceCents: 500 }] },
  ],
  settings: { tax: { enabled: false, rateBps: 0, groups: {} }, deposit: { kind: "none" }, discount: null },
};
const save = { k: "estimate.save", id: "e-1", versionId: "v-new", customerId: "c-1", propertyId: "p-1", leadId: "lead-1", templateId: "tpl-1", title: "Gutters (test)", doc, costs: { l2: 300 }, totalCents: 2500, depositCents: 0, marginPct: null } as unknown as Op;
const at = Date.parse("2026-11-25T12:00:00Z");

describe("unit:rejectedEstimateCopy — #2478", () => {
  it("the refusal keeps the edits: title, client, place, lead, document, costs", () => {
    const rej = rejectedOf({ id: "ob-1", op: save, tries: 4 } as never, "refused", at, null, "estimate_signed_meanwhile");
    expect(rej?.estimateEdit).toEqual({ title: "Gutters (test)", customerId: "c-1", propertyId: "p-1", leadId: "lead-1", templateId: "tpl-1", doc, costs: { l2: 300 } });
  });
  it("another refusal of a save keeps nothing extra", () => {
    const rej = rejectedOf({ id: "ob-1", op: { ...save, k: "estimate.send" } as never, tries: 4 } as never, "refused", at, null, "estimate_lines_mismatch");
    expect(rej && "estimateEdit" in rej).toBe(false);
  });
  it("#5152: a refusal nobody named (the client's address was never made) keeps all that was typed; a card of its own for each save (#5618)", () => {
    const rej = rejectedOf({ id: "ob-1", op: save, tries: 4 } as never, "refused", at, null, undefined);
    expect(rej).toMatchObject({ what: "estimate", reason: "estimate_not_saved", href: "/lead/lead-1", estimateEdit: { title: "Gutters (test)", doc, costs: { l2: 300 } } });
    expect(rejectedOf({ id: "ob-2", op: save, tries: 4 } as never, "refused", at, null, "customer_merged")).toMatchObject({ reason: "estimate_not_saved" });
    expect(rejectedOf({ id: "ob-2", op: save, tries: 4 } as never, "refused", at, null, "customer_merged")!.id).not.toBe(rej!.id);
    // an estimate that is on the server already opens itself
    expect(rejectedOf({ id: "ob-3", op: { ...save, base: { rowVersion: 2 } } as never, tries: 4 } as never, "refused", at, null, undefined)).toMatchObject({ href: "/estimate/e-1", labelKey: "est.rej.editsNotSaved" });
    // the property deleted meanwhile (t26): what was typed is kept too
    expect(rejectedOf({ id: "ob-4", op: save, tries: 4 } as never, "refused", at, null, "property_deleted")?.estimateEdit?.doc).toEqual(doc);
  });
  describe("#5152: where the copy goes", () => {
    const edit = { customerId: "A", propertyId: "pA", leadId: "L" };
    const c = (id: string, x: object = {}) => ({ id, name: `Client ${id}`, status: "active", ...x });
    const db = (x: object) => ({ customers: [c("A"), c("B")], properties: [], leads: [{ id: "L" }], ...x }) as never;
    it("its own client and address when both are there; the address is told", () => {
      expect(copyPlaceOf(db({ properties: [{ id: "p0", customerId: "A", address: "1 Main St", city: "Reno, NV" }, { id: "pA", customerId: "A", address: "1 Main St", city: "Reno, NV" }] }), edit)).toEqual({ customerId: "A", propertyId: "pA", name: "Client A", address: "1 Main St, Reno" });
    });
    it("the lead is another client's: only to him; he is «не обслуживаем» or has no address — nowhere, never back to the first one", () => {
      const both = [{ id: "pA", customerId: "A", address: "1 Main St", city: "Reno, NV" }, { id: "p1", customerId: "B", address: "1 Main St", city: "Reno, NV" }];
      const leads = [{ id: "L", customerId: "B" }];
      expect(copyPlaceOf(db({ properties: both, leads }), edit)).toMatchObject({ customerId: "B", propertyId: "p1" });
      expect(copyPlaceOf(db({ properties: [both[0]], leads }), edit)).toBeNull();
      expect(copyPlaceOf(db({ customers: [c("A"), c("B", { status: "do_not_service" })], properties: both, leads }), edit)).toBeNull();
    });
    it("the address was never made: the client the lead has now, at the lead's address", () => {
      expect(copyPlaceOf(db({ properties: [{ id: "p1", customerId: "B", address: "1 Main St", city: "Reno, NV" }, { id: "p2", customerId: "B", address: "1 Main St", city: "Reno, NV" }], leads: [{ id: "L", customerId: "B", propertyId: "p2" }] }), edit)).toMatchObject({ customerId: "B", propertyId: "p2" });
    });
    it("the lead has no client: the edits' client at his first address; merged — the card that is kept", () => {
      expect(copyPlaceOf(db({ properties: [{ id: "p1", customerId: "A", address: "1 Main St", city: "Reno, NV" }] }), edit)).toMatchObject({ customerId: "A", propertyId: "p1" });
      expect(copyPlaceOf(db({ customers: [c("A", { mergedIntoId: "B" }), c("B")], properties: [{ id: "p1", customerId: "B", address: "1 Main St", city: "Reno, NV" }] }), edit)).toMatchObject({ customerId: "B", propertyId: "p1" });
    });
    it("no address, no client, «не обслуживаем» — nowhere: the card keeps the edits", () => {
      expect(copyPlaceOf(db({}), edit)).toBeNull();
      expect(copyPlaceOf(db({ customers: [] }), edit)).toBeNull();
      expect(copyPlaceOf(db({ customers: [c("A", { status: "do_not_service" })], properties: [{ id: "pA", customerId: "A", address: "1 Main St", city: "Reno, NV" }] }), edit)).toBeNull();
    });
  });
  it("the copy: new ids for options and lines, costs back on their lines, everything else the same", () => {
    const rej = rejectedOf({ id: "ob-1", op: save, tries: 4 } as never, "refused", at, null, "estimate_signed_meanwhile")!;
    let n = 0;
    const c = copyOfRejectedEstimate(rej.estimateEdit!, () => `n${++n}`);
    expect(c.customerId).toBe("c-1");
    expect(c.propertyId).toBe("p-1");
    expect(c.leadId).toBe("lead-1");
    expect(c.title).toBe("Gutters (test)");
    const o = c.doc.options[0]!;
    expect(o.id).not.toBe("o1");
    expect(o.lines.map((l) => l.id)).not.toContain("l1");
    expect(o.lines.map((l) => [l.name, l.quantity, l.unitPriceCents, l.unitCostCents])).toEqual([["Work (test)", "2", 1000, undefined], ["Part (test)", "1", 500, 300]]);
    expect(c.doc.settings).toEqual(doc.settings);
    // the refused document itself is not changed
    expect(doc.options[0]!.id).toBe("o1");
  });
});
