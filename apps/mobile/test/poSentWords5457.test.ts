/**
 * unit:poSentWords5457 — review of #5487: what tells two lines of one name apart goes into the order at the sending; a later change of the
 * price list does not rewrite an order that is with the supplier.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { computeGutterParts, type PartQty } from "@octo/estimating-engine";
import { makeSeed } from "../src/data/seed";
import type { CatalogItem, DB, PurchaseOrder, Supplier } from "../src/data/types";
import { noteOfItem } from "../src/features/itemName";
import { poAsSending, poMessage } from "../src/features/poSend";
import { poHtml } from "../src/features/poPdf";
import { registerModule, storedName, withModuleNames, type ModuleDef } from "../src/modules/registry";
import { autoApart, autoItemName, autoItemNames } from "../src/modules/gutters/autoNames";
import { matchKey, missingItems, sampleJob } from "../src/modules/gutters/prices";
import { nameBefore } from "../src/modules/gutters/prices/legacyNames";

registerModule({ key: "gutters", itemName: autoItemName, formerNames: autoItemNames, apart: autoApart } as unknown as ModuleDef);
const cap = computeGutterParts(sampleJob({})).parts.find((p) => (p.attrs as Record<string, string>).part === "end_cap")!;
const item = (id: string, gauge: string): CatalogItem => {
  const p: PartQty = { ...cap, attrs: { ...cap.attrs, gauge } };
  return { ...missingItems("co", [{ key: matchKey(p), part: p }], [], (x) => nameBefore("en", x, "ftin"))[0]!, id, supplierId: "s1" };
};
const items = withModuleNames([item("a", ".032"), item("b", ".027")]);
const sup = { id: "s1", name: "Supply Co" } as Supplier;
const draft: PurchaseOrder = {
  id: "p1", supplierId: "s1", status: "draft", revision: 0, fulfillment: "delivery", printPrices: false, createdAt: "2026-12-26T12:00:00Z",
  lines: items.map((it, i) => ({ id: `l${i}`, position: i, catalogItemId: it.id, name: it.name, qty: "1", unit: "ea", receivedQty: "0", checkPack: false })),
};
const company = (catalog: CatalogItem[]): DB => ({ ...makeSeed(), catalog });
/** the thickness of one corrected, then one removed */
const later = [items.map((x) => (x.id === "a" ? { ...x, attributes: { ...x.attributes, gauge: ".040" } } : x)), items.slice(1), []];
const said = (o: PurchaseOrder, catalog: CatalogItem[]) => [poMessage(company(catalog), o, "Co", false).body, poHtml(company(catalog), o, { name: "Co", contacts: [], licenses: [] } as never, { lang: "en", prices: false } as never)].join("\n").replace(/\u2060/g, "");
const thick = (s: string) => [...new Set(s.match(/\.0\d\d/g) ?? [])].sort();
const send = (o: PurchaseOrder, catalog = items) => poAsSending(o, sup, "2026-12-26T20:00:00Z", catalog);

describe("unit:poSentWords5457", () => {
  it("sent — then the item's thickness is corrected or the item removed: the text and the PDF of the order are as they went", () => {
    const sent = send(draft);
    expect(thick(said(sent, items))).toEqual([".027", ".032"]);
    for (const catalog of later) expect(thick(said(sent, catalog))).toEqual([".027", ".032"]);
    for (const status of ["partially_received", "received", "cancelled"] as const) expect(thick(said({ ...sent, status }, []))).toEqual([".027", ".032"]);
  });

  it("a draft says them as the list is now and keeps nothing", () => {
    expect(thick(said(draft, items))).toEqual([".027", ".032"]);
    expect(thick(said(draft, later[0]!))).toEqual([".027", ".040"]);
    expect(draft.lines.every((l) => !l.note)).toBe(true);
  });

  it("sent again keeps what each line went with, once; a draft again counts anew", () => {
    const sent = send(draft);
    const again = send(sent, later[0]!);
    expect(again.lines).toEqual(sent.lines);
    expect(thick(said(again, later[0]!))).toEqual([".027", ".032"]);
    const back: PurchaseOrder = { ...sent, status: "draft", revision: 0 };
    expect(thick(said(back, later[0]!))).toEqual([".027", ".040"]);
    expect(thick(said(send(back, later[0]!), later[0]!))).toEqual([".027", ".040"]);
  });

  it("the recorded word is not a difference for the plan of the job, and the note stays within what the database takes", () => {
    const long: PurchaseOrder = { ...draft, lines: draft.lines.map((l) => ({ ...l, note: "x".repeat(200) })) };
    for (const l of send(long).lines) expect(l.note!.length).toBeLessThanOrEqual(200);
    const noted: PurchaseOrder = { ...draft, lines: draft.lines.map((l) => ({ ...l, note: "runs 34′" })) };
    expect(noteOfItem(items[0]!, send(noted).lines[0]!.note)).toBe(noteOfItem(items[0]!, "runs 34′"));
  });

  it("one line with the name of before, the other with the name of now: both say their word", () => {
    const o: PurchaseOrder = { ...draft, lines: [{ ...draft.lines[0]!, name: storedName(items[0]!)! }, draft.lines[1]!] };
    expect(thick(said(o, items))).toEqual([".027", ".032"]);
  });
});
