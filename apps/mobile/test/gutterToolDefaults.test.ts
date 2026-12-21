/**
 * #1563 PR B (spec 33-gutters-canvas-ui «Двойное нажатие на инструмент»; founder 14.11): the properties of NEW gutters and downspouts of one
 * drawing. None set — the company's defaults; set — every new one takes them (its story the one drawn now); what is drawn is not touched;
 * «Как в настройках компании» drops them; the entries of measurements that are gone are pruned.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
const mem = new Map<string, string>();
let writes = 0;
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async (k: string) => mem.get(k) ?? null, setItem: async (k: string, v: string) => { writes++; mem.set(k, v); } } }));
import { MODULE_CHOICES as ch, newDsAttrs, newRunAttrs } from "../src/modules/gutters/settings";
import { adopt, adoptKept, dsFor, likeElement, newDirty, loadDefaults, NEW_DEFAULTS_KEY, patchDs, patchRun, prune, pruneStored, putDefaults, readDefaults, resetKind, runFor, storeDefaults, type NewDefaults } from "../src/modules/gutters/canvas/toolDefaults";

describe("new objects of one drawing", () => {
  it("none set: the company's defaults, the story drawn now", () => {
    expect(runFor(ch, 3)).toEqual(newRunAttrs(ch, 3));
    expect(dsFor(ch)).toEqual(newDsAttrs(ch));
  });
  it("a colour set for new gutters: every new one takes it, on the story drawn now; the rest as the company's", () => {
    const nd = patchRun(ch, {}, { color: "brown" });
    const a = runFor(ch, 2, nd);
    expect(a.color).toBe("brown");
    expect(a.story).toBe(2);
    expect(a.size).toBe(newRunAttrs(ch, 2).size);
    expect(runFor(ch, 1, nd).story).toBe(1);
  });
  it("the story is never kept in them (it is the «Эт» button's)", () => {
    const nd = patchRun(ch, {}, { story: 4, size: "6" } as never);
    expect(runFor(ch, 1, nd).story).toBe(1);
    expect(runFor(ch, 1, nd).size).toBe("6");
  });
  it("the same rules as a gutter's own rows: a new profile takes a size it is made in", () => {
    const nd = patchRun(ch, {}, { profile: "half_round" });
    const a = runFor(ch, 1, nd);
    expect(a.profile).toBe("half_round");
    expect(a.size).toBeTruthy();
  });
  it("downspouts on their own: a size for new downspouts does not touch new gutters", () => {
    const nd = patchDs(ch, {}, { size: "3x4" });
    expect(dsFor(ch, nd).size).toBe("3x4");
    expect(runFor(ch, 1, nd)).toEqual(newRunAttrs(ch, 1));
  });
  it("«Как в настройках компании»: that kind goes back to the company's, the other stays", () => {
    let nd: NewDefaults = patchRun(ch, {}, { color: "brown" });
    nd = patchDs(ch, nd, { size: "3x4" });
    nd = resetKind(nd, "run");
    expect(runFor(ch, 1, nd)).toEqual(newRunAttrs(ch, 1));
    expect(dsFor(ch, nd).size).toBe("3x4");
  });
  it("per measurement: an empty entry is removed, the others kept; measurements that are gone are pruned", () => {
    const one = patchRun(ch, {}, { color: "brown" });
    let map = putDefaults({}, "m1", one);
    map = putDefaults(map, "m2", patchDs(ch, {}, { size: "3x4" }));
    expect(Object.keys(map).sort()).toEqual(["m1", "m2"]);
    expect(Object.keys(putDefaults(map, "m1", {}))).toEqual(["m2"]);
    expect(Object.keys(prune(map, new Set(["m2"])))).toEqual(["m2"]);
    expect(prune(map, new Set(["m1", "m2"]))).toBe(map); // nothing gone: the same map (no write)
  });
});

describe("kept on the phone (code-reviewer #1563 PR B)", () => {
  const brown = patchRun(ch, {}, { color: "brown" });
  it("putDefaults: nothing changed — the same map (no write)", () => {
    const map = putDefaults({}, "m1", brown);
    expect(putDefaults(map, "m1", patchRun(ch, {}, { color: "brown" }))).toBe(map);
    expect(putDefaults({}, "m1", {})).toEqual({});
  });
  it("adopt: a choice made before the read wins and is written; none — the stored one, nothing written", () => {
    expect(adopt(brown, patchDs(ch, {}, { size: "3x4" }))).toEqual({ nd: brown, write: true });
    expect(adopt({}, brown)).toEqual({ nd: brown, write: false });
    expect(adopt({}, undefined)).toEqual({ nd: {}, write: false });
  });
  it("two drawing screens write their own entries: neither is lost (every write re-reads the map)", async () => {
    mem.clear();
    await Promise.all([storeDefaults("A", brown), storeDefaults("B", patchDs(ch, {}, { size: "3x4" }))]);
    expect(Object.keys(await loadDefaults()).sort()).toEqual(["A", "B"]);
    expect((await readDefaults("A"))?.run?.color).toBe("brown");
  });
  it("an empty choice removes the entry; writing the same again writes nothing", async () => {
    mem.clear();
    await storeDefaults("A", brown);
    const n = writes;
    await storeDefaults("A", patchRun(ch, {}, { color: "brown" }));
    expect(writes).toBe(n);
    await storeDefaults("A", {});
    expect(await loadDefaults()).toEqual({});
  });
  it("prune keeps the open measurement and the live ones, drops the rest", async () => {
    mem.clear();
    mem.set(NEW_DEFAULTS_KEY, JSON.stringify({ open: brown, live: brown, gone: brown }));
    await pruneStored(new Set(["open", "live"]));
    expect(Object.keys(await loadDefaults()).sort()).toEqual(["live", "open"]);
  });
});

describe("one window for one and for new ones (#2987, founder 27.11)", () => {
  it("«Новые — так же» on a gutter: the next ones take its size, colour and profile, never its story", () => {
    const run = { ...newRunAttrs(ch, 3), size: "6" as const, color: "brown", profile: "k" as const };
    const nd = likeElement(ch, {}, { kind: "run", attrs: run });
    const next = runFor(ch, 1, nd);
    expect(next.size).toBe("6");
    expect(next.color).toBe("brown");
    expect(next.story).toBe(1);
    expect(nd.ds).toBeUndefined();
  });
  it("«Новые — так же» on a downspout: the next downspouts take its attributes; new gutters untouched", () => {
    const ds = { ...newDsAttrs(ch), color: "brown" } as ReturnType<typeof dsFor>;
    const nd = likeElement(ch, { run: newRunAttrs(ch, 1) }, { kind: "ds", attrs: ds });
    expect(dsFor(ch, nd).color).toBe("brown");
    expect(nd.run).toEqual(newRunAttrs(ch, 1));
  });
  it("#4160: «Новые — так же» on an outlet only — the next ones take its looks, never «outlet only», «auto» or «Так задумано» (a smaller estimate by stealth)", () => {
    const ds = { ...newDsAttrs(ch), color: "brown", outletOnly: true, auto: true, checkOk: ["far_ds"] } as ReturnType<typeof dsFor>;
    const nd = likeElement(ch, {}, { kind: "ds", attrs: ds });
    const next = dsFor(ch, nd);
    expect(next.color).toBe("brown");
    expect(next.outletOnly).toBeUndefined();
    expect(next.auto).toBeUndefined();
    expect(next.checkOk).toBeUndefined();
  });
  it("the window «Новые …» is dirty only when its draft differs (Закрыть asks only then)", () => {
    const now: NewDefaults = patchRun(ch, {}, { color: "white" });
    expect(newDirty(null, now)).toBe(false);
    expect(newDirty(now, now)).toBe(false);
    expect(newDirty(patchRun(ch, now, { color: "brown" }), now)).toBe(true);
    expect(newDirty(resetKind(now, "run"), now)).toBe(true);
  });
});

describe("#4996: kept with the measurement — what the screen takes when the measurement is known (adoptKept)", () => {
  const A: NewDefaults = { run: { ...newRunAttrs(ch, 1), size: "6" } };
  const B: NewDefaults = { ds: { ...(newDsAttrs(ch) as NonNullable<NewDefaults["ds"]>), shape: "round" } };
  it("the measurement's own (another phone set it): taken, nothing written; the phone's old entry dropped", () => {
    expect(adoptKept({}, A, undefined)).toEqual({ nd: A, write: false, dropPhone: false });
    expect(adoptKept({}, A, B)).toEqual({ nd: A, write: false, dropPhone: true });
  });
  it("none in the measurement, the phone's old entry: moved into the measurement once, the entry dropped", () => {
    expect(adoptKept({}, undefined, B)).toEqual({ nd: B, write: true, dropPhone: true });
  });
  it("a choice made on the screen before (a new drawing): it wins and is written", () => {
    expect(adoptKept(B, A, undefined)).toEqual({ nd: B, write: true, dropPhone: false });
  });
  it("nothing anywhere: the company's defaults, nothing written", () => {
    expect(adoptKept({}, undefined, undefined)).toEqual({ nd: {}, write: false, dropPhone: false });
  });
});
