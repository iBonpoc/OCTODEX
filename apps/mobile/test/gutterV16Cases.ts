/** #5445, #5457: the drawings, companies and versions of `gutterV16AsMain5457.test.ts` — every part version 17 counts another way */
export const VERSIONS = ["14", "15", "16"] as const;
const pts = [[0, 0], [480, 0], [480, 240], [240, 240], [240, 480], [0, 480]]; // an L: one inside corner with its splash guard
const house = (run: Record<string, unknown>, ds: Record<string, unknown>[], len = 0) => {
  const p = pts.map(([x, y]) => [x! > 240 ? x! + len : x!, y!]);
  return [
    ...p.map((a, i) => ({ id: `r${i}`, measurementId: "m", kind: "run", geom: { a, b: p[(i + 1) % 6] }, attrs: { story: 2, profile: "k", size: "5", material: "aluminum", gauge: ".027", finish: "painted", color: "white", hanger: "hidden", mount: "fascia", ...run } })),
    ...ds.map((x, i) => ({ id: `d${i}`, measurementId: "m", kind: "downspout", geom: { runId: `r${i % 6}`, atIn: 24 }, attrs: { shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", finish: "painted", color: "black", bottom: { kind: "none" }, wall: "stucco", ...x } })),
  ] as never[];
};
type Case = { elements: never[]; later?: never[] };
const both = (run: Record<string, unknown>, ds: Record<string, unknown>[]): Case => ({ elements: house(run, ds), later: house(run, [...ds, ds[0]!], 60) });
export const ALL_CASES: Record<string, Case> = {
  "corrugated, plain, round": both({}, [{ dsStyle: "corrugated" }, {}, { shape: "round", size: "3" }, { dsStyle: "corrugated", size: "3x4", elbows: [{ style: "A", qty: 2 }, { style: "B", qty: 1 }], offsets: [{ lengthIn: 4, qty: 1 }] }]),
  "into a drain": both({}, [{ dsStyle: "corrugated", bottom: { kind: "drain", lengthIn: 48 } }, { bottom: { kind: "drain" } }, { shape: "round", size: "3", bottom: { kind: "drain", lengthIn: 24 } }]),
  "extension, flex, splash block": both({}, [{ dsStyle: "corrugated", bottom: { kind: "extension", lengthIn: 48 } }, { bottom: { kind: "extension" } }, { bottom: { kind: "flex", lengthIn: 48 } }, { bottom: { kind: "splash_block" } }]),
  "every wall and old fastener": both({}, [{ wall: "wood" }, { wall: "brick" }, { shape: "round", size: "3", wall: "stucco" }, { shape: "round", size: "3", wall: "wood" }, { wall: "sickle_hook" }, { wall: "u_bracket" }, { wall: "coil_strap" }, { wall: "brick_hook_hd" }, { wall: undefined }]),
  "old parts of the top": both({}, [{ dsStyle: "corrugated", size: "3x4", reducers: [{ to: "2x3", qty: 1 }], eaveBox: "open", head: "y_funnel", diverter: true }, { head: "conductor" }, { head: "ornate14", outletScreen: true }, { funnel: true }, { outletOnly: true }]),
  "a tile roof strap": both({ hanger: "tbar_strap" }, [{ dsStyle: "corrugated" }]),
  "copper": both({ material: "copper", gauge: "16oz", finish: "mill", color: undefined }, [{ material: "copper", finish: "mill", color: undefined }, { dsStyle: "corrugated" }]),
};
export const SETTINGS: Record<string, Record<string, unknown>> = {
  "a new company": {},
  "its own numbers": { rules: { dsStickFt: 15, wasteFt: 10, corner: "prefab" }, use: { joints: { corner_prefab: { rivets: 4, sealant: 3 }, section: { sealant: 4 } }, dsJoin: "rivet", touchUpPaint: true }, ds: { wall: "brick" }, wallKitByWall: { rect: { stucco: "u_bracket_masonry" } } },
  "sections, a tube a colour": { rules: { seamless: false, splashCoil: false, corner: "strip" }, use: { sealantByColor: true, wallInEstimate: false, joinInEstimate: false } },
};
