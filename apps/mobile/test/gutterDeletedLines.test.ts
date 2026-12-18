/**
 * #536 (founder 18.12, answer A; spec 33-gutters-estimate П23.8б): a line of the measurement a person deleted from the estimate
 * does not come back on «Обновить смету». The module's section of the measurement remembers the parts it wrote (`keys`); the
 * toast «Вернуть» puts the line back — then the part is not deleted. Red before the fix: the deleted line came back.
 */
import { describe, expect, it, vi } from "vitest";
import { computeGutterParts, type PartQty } from "@octo/estimating-engine";
import type { CatalogItem, EstimateDoc } from "../src/data/types";
import { deletedKeys, docWithLines, ofMeasurement } from "../src/modules/gutters/estimateLink";
import { linesFromParts, type ModuleLine } from "../src/modules/gutters/estimate";
import { laborRows, materialRows, missingItems, sampleJob } from "../src/modules/gutters/prices";
import { newDoc, reIdDoc } from "../src/features/estimateDoc";
import { dropLine, restoreDeleted } from "../src/features/estimateRows";

vi.mock("@/cloud/client", () => ({ supabase: {} }));

const C = "11111111-1111-4111-8111-111111111111";
const name = (p: PartQty) => `${p.attrs.part ?? p.attrs.work ?? p.key}`;
let n = 0;
const uid = () => `x${++n}`;
const parts = computeGutterParts(sampleJob({})).parts;
// the drawing changed: every quantity is another
const changed = parts.map((p) => ({ ...p, qty: String(Number(p.qty) + 3) }));
const list = (): CatalogItem[] =>
  missingItems(C, [...materialRows({}), ...laborRows()], [], name).map((it) => ({ ...it, placeholder: false, priceCents: 1234 }));
const SEC = "Gutters · 12/18";
const fresh = () => ({ ...newDoc(), options: [{ id: "o1", name: "Option", lines: [] }] }) as EstimateDoc;
const make = () => docWithLines(undefined, linesFromParts(parts, list(), name, uid, "r1", "m1"), "m1", fresh, list(), SEC);
const update = (d: EstimateDoc, ps: PartQty[] = changed) => docWithLines(d, linesFromParts(ps, list(), name, uid, "r2", "m1"), "m1", fresh, list(), SEC);
const lines = (d: EstimateDoc) => d.options[0]!.lines as unknown as ModuleLine[];
const partKey = (l: { source?: unknown }) => (l.source as { key: string }).key;
const withLines = (d: EstimateDoc, ls: EstimateDoc["options"][number]["lines"]): EstimateDoc => ({ ...d, options: [{ ...d.options[0]!, lines: ls }] });

describe("a deleted line of the measurement stays deleted (#536)", () => {
  it("С1: delete → «Обновить» with other quantities: the line is not back, the others take the new quantities", () => {
    const d0 = make();
    const gone = lines(d0)[1]!;
    const d1 = withLines(d0, dropLine(d0.options[0]!.lines, gone.id));
    const d2 = update(d1);
    expect(lines(d2).some((l) => partKey(l) === partKey(gone))).toBe(false);
    expect(lines(d2)).toHaveLength(lines(d0).length - 1);
    const first = lines(d2).find((l) => partKey(l) === partKey(lines(d0)[0]!))!;
    expect(String(first.quantity)).not.toBe(String(lines(d0)[0]!.quantity));
    // and at every later update too
    const d3 = update(d2, parts);
    expect(lines(d3).some((l) => partKey(l) === partKey(gone))).toBe(false);
    expect(deletedKeys(d3.options[0]!, "m1")).toEqual(new Set([partKey(gone)]));
  });

  it("С2: the toast «Вернуть» puts the line back — then it is the measurement's again and is updated", () => {
    const d0 = make();
    const index = 2;
    const gone = d0.options[0]!.lines[index]!;
    const after = dropLine(d0.options[0]!.lines, gone.id);
    const back = withLines(d0, restoreDeleted(after, [{ line: gone, index }]));
    const d2 = update(back);
    expect(lines(d2).filter((l) => partKey(l) === partKey(gone))).toHaveLength(1);
    expect(deletedKeys(d2.options[0]!, "m1").size).toBe(0);
  });

  it("a saved new version of a sent estimate (new ids) remembers it", () => {
    const d0 = make();
    const gone = lines(d0)[0]!;
    const d1 = update(withLines(d0, dropLine(d0.options[0]!.lines, gone.id)));
    const sentCopy = reIdDoc(d1, uid).doc;
    const d2 = update(sentCopy, parts);
    expect(lines(d2).some((l) => partKey(l) === partKey(gone))).toBe(false);
  });

  it("С4: an estimate written before #536 (no keys): the first «Обновить» works as before and learns the keys", () => {
    const d0 = make();
    const old = JSON.parse(JSON.stringify(d0)) as EstimateDoc;
    for (const s of old.options[0]!.sections ?? []) delete (s as { keys?: unknown }).keys;
    const gone = lines(old)[0]!;
    const d1 = update(withLines(old, dropLine(old.options[0]!.lines, gone.id)));
    expect(lines(d1).some((l) => partKey(l) === partKey(gone))).toBe(true); // as before: no memory yet
    const again = lines(d1).find((l) => partKey(l) === partKey(gone))!;
    const d2 = update(withLines(d1, dropLine(d1.options[0]!.lines, again.id)));
    expect(lines(d2).some((l) => partKey(l) === partKey(gone))).toBe(false);
  });

  it("С3: a line marked «нет в замере» (gone) that a person cleans up is not remembered: drawn again, the part comes back (review №1)", () => {
    const d0 = make();
    const part = lines(d0).find((l) => (l.source as { section: string }).section !== "gutter")!;
    // a hand change on it, then the part is gone from the drawing: the line stays, marked «gone»
    const edited = withLines(d0, d0.options[0]!.lines.map((l) => (l.id === part.id ? { ...l, quantity: "99" } : l)));
    const without = parts.filter((p) => !linesFromParts([p], list(), name, uid, "r", "m1").some((l) => partKey(l) === partKey(part)));
    const d1 = update(edited, without);
    const kept = lines(d1).find((l) => l.id === part.id)!;
    expect((kept.source as { gone?: boolean }).gone).toBe(true);
    // the person deletes the «gone» line; later the part is drawn again
    const d2 = update(withLines(d1, dropLine(d1.options[0]!.lines, part.id)), without);
    const d3 = update(d2, parts);
    expect(lines(d3).filter((l) => partKey(l) === partKey(part))).toHaveLength(1);
  });

  it("an option without the measurement's lines keeps what it remembers (only the options «Обновить» looks at are written)", () => {
    const d0 = make();
    const second = { id: "o2", name: "B", lines: [], sections: [{ id: "keep", title: "X", kind: "module" as const, module: "gutters", keys: ["a|b"] }] };
    const d1 = update({ ...d0, options: [d0.options[0]!, second as unknown as EstimateDoc["options"][number]] });
    expect(d1.options[1]).toEqual(second);
  });

  it("an extension deleted before it had a colour (#4164) is the coloured extension too; another part only by its whole key", () => {
    const BASE = "ea|part=extension|shape=rect|size=9x9"; // a size the sample job has not (its own extension stays as it is)
    const ELBOW = "ea|part=elbow|shape=rect|size=9x9";
    const re = (ls: ModuleLine[], keys: Record<number, string>) => ls.map((l, i) => (keys[i] ? { ...l, source: { ...l.source!, key: keys[i]! } } : l)) as ModuleLine[];
    const d0 = make();
    const was = re(lines(d0), { 0: BASE, 1: ELBOW });
    const sec = { ...d0.options[0]!.sections![0]!, keys: [...new Set(was.map(partKey))] };
    // the person deleted both the uncoloured extension and the uncoloured elbow
    const prev: EstimateDoc = { ...d0, options: [{ ...d0.options[0]!, sections: [sec], lines: was.slice(2) as unknown as EstimateDoc["options"][number]["lines"] }] };
    const next = re(linesFromParts(parts, list(), name, uid, "r2", "m1"), { 0: BASE.replace("ea|", "ea|color=white|"), 1: ELBOW.replace("ea|", "ea|color=white|") });
    const out = lines(docWithLines(prev, next, "m1", fresh, list(), SEC)).map(partKey);
    expect(out).not.toContain(BASE.replace("ea|", "ea|color=white|")); // the same extension: stays deleted
    expect(out).toContain(ELBOW.replace("ea|", "ea|color=white|")); // another part: a new key is a new line
  });

  it("every line of the measurement deleted — as before #536: the lines come again (not taken in #536)", () => {
    const d0 = make();
    const empty = withLines(d0, d0.options[0]!.lines.filter((l) => !ofMeasurement(l, "m1")));
    const d1 = update(empty);
    expect(lines(d1)).toHaveLength(lines(d0).length);
  });

  it("the module section remembers the parts it wrote (app.client_sections passes the client only id, title, kind, parentId)", () => {
    const d0 = make();
    const s = d0.options[0]!.sections![0]! as { keys?: unknown; module?: string; kind?: string };
    expect(s.kind).toBe("module");
    expect(Array.isArray(s.keys)).toBe(true);
    expect((s.keys as string[]).length).toBe(lines(d0).length);
  });
});
