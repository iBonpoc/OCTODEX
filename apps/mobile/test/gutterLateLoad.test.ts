/**
 * #811 [G-12]: the measurement screen read its measurement once, at the first render. A cold start straight onto a measurement of a
 * company not read on this phone yet (the cloud, the company's data still on its way) read nothing: the canvas stayed empty, and the
 * first gutter drawn after the data came wrote the screen's blank fields over the measurement — its lead, property and name were gone.
 * Now: the screen reads the measurement once the company is loaded (`store.companyLoaded`), and the canvas's store never writes fields
 * it has not read (a measurement it never read keeps the stored fields; only its drawing changes).
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("@/cloud/client", () => ({ supabase: { from: () => ({}), rpc: () => Promise.resolve({ data: null, error: null }) } }));

import { gutterData, K, putMeasurement, withGutterData } from "../src/modules/gutters/data";
import { makeModuleStore } from "../src/modules/gutters/canvas/moduleStore";
import { makeSeed } from "../src/data/seed";
import { markUndo } from "../src/data/undo";
import type { DB } from "../src/data/types";
import type { ElementRow, MeasurementRow } from "../src/modules/gutters/canvas/model";

const STORED: MeasurementRow = { id: "m1", label: "Front", status: "ready", accuracy: "rough", propertyId: "p1", leadId: "l1" };
/** what the screen made of «nothing read»: a blank draft under the address's id */
const BLANK: MeasurementRow = { id: "m1", label: null, status: "draft", accuracy: "rough", propertyId: null, leadId: null };
const E: ElementRow = { id: "e9", measurementId: "m1", kind: "run", geom: { a: [0, 0], b: [120, 0] }, attrs: { story: 1 }, confidence: "drawn" };

const harness = (db: DB) => {
  const sent: { kind: string; payload: Record<string, unknown> }[] = [];
  const s = {
    db,
    moduleOp: (_m: string, c: { kind: string; payload: Record<string, unknown>; apply: (d: DB) => DB }) => {
      sent.push({ kind: c.kind, payload: c.payload });
      s.db = c.apply(s.db);
      return markUndo(() => true);
    },
  };
  return { s, sent };
};

describe("unit:#811 — a measurement read before the company's data came", () => {
  it("С1: the first gutter after the data came keeps the measurement's lead, property and name", async () => {
    // the company's data is not on the phone yet: the read finds nothing
    const { s, sent } = harness(makeSeed());
    const st = makeModuleStore(() => s as never, "m1");
    expect(await st.load()).toBeNull();
    // the data comes (the server's read): the measurement is there, linked to its lead and property
    s.db = withGutterData(s.db, putMeasurement(STORED));
    // a gutter is drawn on the canvas that holds the blank draft
    await st.save(BLANK, { save: [E], remove: [] });
    const m = gutterData(s.db).measurements.find((x) => x.id === "m1")!;
    expect(m.leadId).toBe("l1");
    expect(m.propertyId).toBe("p1");
    expect(m.label).toBe("Front");
    // the measurement's row is written with the stored fields only (a drawing change makes it a draft); the gutter is saved
    for (const x of sent.filter((x) => x.kind === K.mSave)) expect(x.payload.m).toMatchObject({ leadId: "l1", propertyId: "p1", label: "Front" });
    expect(sent.some((x) => x.kind === K.eSave && (x.payload.e as ElementRow).id === "e9")).toBe(true);
  });

  it("С1б: an unread measurement already a draft — the first save changes no field; a later name change on the screen still goes", async () => {
    const { s, sent } = harness(makeSeed());
    const st = makeModuleStore(() => s as never, "m1");
    expect(await st.load()).toBeNull();
    s.db = withGutterData(s.db, putMeasurement({ ...STORED, status: "draft" }));
    await st.save(BLANK, { save: [E], remove: [] });
    expect(sent.filter((x) => x.kind === K.mSave)).toEqual([]);
    await st.save({ ...BLANK, label: "Back" }, { save: [], remove: [] });
    const m = gutterData(s.db).measurements.find((x) => x.id === "m1")!;
    expect(m).toMatchObject({ label: "Back", leadId: "l1", propertyId: "p1" });
  });

  it("С2: read after the data came — the phone's own change of a field is still written", async () => {
    const { s, sent } = harness(withGutterData(makeSeed(), putMeasurement(STORED)));
    const st = makeModuleStore(() => s as never, "m1");
    expect((await st.load())?.m.leadId).toBe("l1");
    await st.save({ ...STORED, label: "Back" }, { save: [], remove: [] });
    expect(sent.map((x) => x.kind)).toEqual([K.mSave]);
    expect(sent[0]!.payload.m).toMatchObject({ label: "Back", leadId: "l1", propertyId: "p1" });
  });

  it("С3: the screen reads the measurement once the company is loaded, not at its first render", () => {
    const src = readFileSync(new URL("../src/modules/gutters/draw/DrawScreen.tsx", import.meta.url), "utf8");
    const at = src.indexOf("void mstore.load()");
    expect(at).toBeGreaterThan(0);
    // the read's effect waits for the company and runs once
    const effect = src.slice(src.lastIndexOf("useEffect(() => {", at), at);
    expect(effect).toMatch(/if \(!store\.companyLoaded \|\| read\.current\) return;/);
    expect(src.slice(at, at + 4000)).toMatch(/\}, \[store\.companyLoaded\]\);/);
  });
});
