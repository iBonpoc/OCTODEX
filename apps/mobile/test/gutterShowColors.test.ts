/**
 * #3611 «Показать цвета клиенту»: the client's colours into the drawing, «Same as …» both ways, the sheet going on to the other part,
 * and the estimate's notes line in the client's words (#3555).
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { nextTab, notesLine, sameAs, withClientColors, withNotesLine } from "../src/modules/gutters/draw/showColorsRule";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import type { Drawing } from "../src/modules/gutters/geometry";
import { noteClientColors } from "../src/modules/gutters/estimateLink";
import { markUndo } from "../src/data/undo";
import type { Estimate } from "../src/data/types";

const d: Drawing = {
  runs: [
    { id: "r1", a: [0, 0], b: [240, 0], attrs: { ...DEFAULT_RUN_ATTRS } },
    { id: "r2", a: [240, 0], b: [240, 120], attrs: { ...DEFAULT_RUN_ATTRS, material: "copper", finish: "mill" } },
  ],
  downspouts: [{ ...DEFAULT_DS_ATTRS, id: "d1", runId: "r1", atIn: 12 }],
};

describe("unit:gutterShowColors — what the client's choice writes (#3611, #3555)", () => {
  it("every gutter and downspout that can be painted takes the colour; copper stays bare", () => {
    const out = withClientColors(d, { gutters: "musketBrown", downspouts: "almond" });
    expect(out.runs[0]!.attrs).toMatchObject({ finish: "painted", color: "musketBrown" });
    expect(out.runs[1]!.attrs).toMatchObject({ material: "copper", finish: "mill" });
    expect(out.runs[1]!.attrs.color).toBe(d.runs[1]!.attrs.color);
    expect(out.downspouts[0]).toMatchObject({ finish: "painted", color: "almond" });
  });
  it("only the part chosen changes; nothing new — the same drawing (no empty save)", () => {
    const g = withClientColors(d, { gutters: "black" });
    expect(g.downspouts[0]).toBe(d.downspouts[0]);
    expect(withClientColors(d, {})).toBe(d);
    expect(withClientColors(g, { gutters: "black" })).toBe(g);
  });
  it("«Same as …» both ways: on Downspouts after Gutters, on Gutters after Downspouts; not when already the same or nothing there", () => {
    expect(sameAs({ gutters: "black" }, "downspouts")).toEqual({ from: "gutters", color: "black" });
    expect(sameAs({ downspouts: "almond" }, "gutters")).toEqual({ from: "downspouts", color: "almond" });
    expect(sameAs({ gutters: "black", downspouts: "black" }, "downspouts")).toBeNull();
    expect(sameAs({}, "gutters")).toBeNull();
    expect(sameAs({ gutters: "black" }, "gutters")).toBeNull();
  });
  it("after the first part the sheet goes on to the other one; both chosen — it stays", () => {
    expect(nextTab({ gutters: "black" }, "gutters")).toBe("downspouts");
    expect(nextTab({ downspouts: "black" }, "downspouts")).toBe("gutters");
    expect(nextTab({ gutters: "black", downspouts: "almond" }, "downspouts")).toBe("downspouts");
  });
  it("the notes line in the client's words; a second showing replaces its line, the person's own text stays", () => {
    const w = { head: "Color chosen by client", date: "Dec 2, 2026", name: (c: string) => (c === "musketBrown" ? "Musket Brown" : c) };
    const line = notesLine({ gutters: "musketBrown", downspouts: "musketBrown" }, w)!;
    expect(line).toBe("Color chosen by client: Gutters — Musket Brown; Downspouts — Musket Brown · Dec 2, 2026");
    expect(notesLine({}, w)).toBeNull();
    const once = withNotesLine("Remove old gutters first.", line, w.head);
    expect(once).toBe(`Remove old gutters first.\n${line}`);
    const again = withNotesLine(once, "Color chosen by client: Gutters — Black · Dec 3, 2026", w.head);
    expect(again).toBe("Remove old gutters first.\nColor chosen by client: Gutters — Black · Dec 3, 2026");
    expect(withNotesLine(undefined, line, w.head)).toBe(line);
  });
});

describe("unit:gutterShowColors — the line into the estimate's notes (#3555)", () => {
  const line = "Color chosen by client: Gutters — Black · Dec 2, 2026";
  const head = "Color chosen by client";
  const est = (x: Partial<Estimate>): Estimate =>
    ({ id: "e1", customerId: "c1", propertyId: "p1", title: "Gutters", totalCents: 0, status: "draft", createdBy: "office",
      doc: { options: [{ id: "o1", name: "A", lines: [{ id: "l1", name: "Gutter", quantity: "10", unit: "ft", unitPriceCents: 1000, source: { module: "gutters", measurementId: "m1" } }] }], note: "Remove old gutters first." }, ...x }) as unknown as Estimate;
  const store = (e: Estimate) => {
    const saved: { doc: { note?: string } }[] = [];
    return { saved, s: { db: { estimates: [e] }, saveEstimate: (x: { doc: { note?: string } }) => (saved.push(x), markUndo(() => true)) } as never };
  };
  it("the estimate of the measurement gets the line; the person's own text stays", () => {
    const h = store(est({}));
    expect(noteClientColors(h.s, { id: "m1" }, line, head)).toBeTruthy();
    expect(h.saved[0]!.doc.note).toBe(`Remove old gutters first.\n${line}`);
  });
  it("signed, or not this tech's own draft, or no estimate — nothing written (the drawing still takes the colours)", () => {
    for (const e of [est({ status: "approved" }), est({ status: "sent" })]) {
      const h = store(e);
      const r = noteClientColors(h.s, { id: "m1" }, line, head, { role: "tech", me: "tech-1" });
      expect(r).toBeNull();
      expect(h.saved).toEqual([]);
    }
    expect(noteClientColors(store(est({ status: "approved" })).s, { id: "m1" }, line, head)).toBeNull();
    expect(noteClientColors(store(est({})).s, { id: "m9" }, line, head)).toBeNull();
  });
});
