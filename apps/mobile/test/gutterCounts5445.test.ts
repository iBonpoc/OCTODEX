/**
 * #5445, #5457 (version 17) in the app: the founder's house — K-Style 5″, 40 ft, one storey, two end caps, one downspout — corrugated, plain, round and
 * into a drain: each line of the client's estimate and of the supplier's order; what the crew makes itself is never bought; a company's own
 * settings and prices keep acting. The versions before it — gutterV16AsMain5457.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("../src/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import { computeGutterParts, GUTTER_PARTS_VERSION, resolveGutterRules, RULES_BEFORE_17, type PartQty } from "@octo/estimating-engine";
import { draftsForJob } from "../src/features/purchaseOrders";
import { tFor } from "../src/i18n/translate";
import { AUTO_DS_SPACING_IN, autoDownspouts } from "../src/modules/gutters/canvas/autoDs";
import { changeDs, DS_STRAPS, dsFittings, strapOf } from "../src/modules/gutters/canvas/attrs";
import { drawingChecks } from "../src/modules/gutters/canvas/checks";
import { offsetsPatch } from "../src/modules/gutters/canvas/fittingRows";
import { DEFAULT_DS_ATTRS, fromElements, toElements } from "../src/modules/gutters/canvas/model";
import { linesFromParts } from "../src/modules/gutters/estimate";
import { toMeasurement } from "../src/modules/gutters/geometry";
import { findPriced, laborRows, matchKey, missingItems, partName } from "../src/modules/gutters/prices";
import { gutterPurchaseLines } from "../src/modules/gutters/purchase";
import { choicesFor, newDsAttrs, readRules, rulesOfVersion, toRulesOverride } from "../src/modules/gutters/settings";
import { houseOf } from "../src/modules/gutters/three/house";

const en = tFor("en");
type Ds = Record<string, unknown>;
const elementsOf = (...ds: Ds[]) => [
  { id: "r1", measurementId: "m", kind: "run", geom: { a: [0, 0], b: [480, 0] }, attrs: { profile: "k", size: "5", material: "aluminum", gauge: ".027", finish: "painted", color: "white", story: 1, mount: "fascia", hanger: "hidden" } },
  ...ds.map((x, i) => ({ id: `d${i + 1}`, measurementId: "m", kind: "downspout", geom: { runId: "r1", atIn: 36 + i * 60 }, attrs: { shape: "rect", size: "2x3", dsStyle: "corrugated", material: "aluminum", finish: "painted", color: "white", bottom: { kind: "none" }, wall: "stucco", ...x } })),
] as never[];
const partsOf = (elements: never[], settings: unknown = {}) => computeGutterParts(toMeasurement(fromElements(elements), { method: readRules(settings).corner }), toRulesOverride(settings)).parts;
const name = (p: PartQty) => partName(en, p, "ftin");
/** a price list with every part of these drawings in it (a coil and a stick are bought as the gutter and the downspout) */
const listOf = (...of: PartQty[][]) => of.reduce<ReturnType<typeof missingItems>>((cat, parts) =>
  [...cat, ...missingItems("co", parts.filter((p) => !/^(coil|section|dsstick)\./.test(p.key)).map((p) => ({ key: matchKey(p), part: p })), cat, name)], [])
  .map((it) => ({ ...it, priceCents: 100, placeholder: false }));

/** what the client's estimate and the supplier's order say; `now` — the drawing after the signature */
function papers(elements: never[], now = elements, settings: unknown = {}, known = true) {
  const parts = partsOf(elements, settings), catalog = listOf(parts, partsOf(now, settings));
  let n = 0;
  const lines = linesFromParts(parts, catalog, name, () => `l${++n}`, "rev", "m", "2026-12-26T00:00:00Z", GUTTER_PARTS_VERSION);
  const db = {
    company: { modules: { gutters: { enabled: true, unlimited: true, rowVersion: 0, settings } } }, catalog, jobs: [{ id: "j", estimateId: "e" }], jobLines: [], suppliers: [],
    estimates: [{ id: "e", status: "approved", approval: { optionId: "o" }, doc: { options: [{ id: "o", lines }] } }],
  };
  const revisions = known ? [{ id: "rev", measurementId: "m", revision: 1, elements, parts, engineVersion: "0.1" }] : [];
  const order = draftsForJob(db as never, "j", gutterPurchaseLines(db.jobs[0] as never, db as never, { elements: now, revisions }), true).flatMap((g) => g.lines);
  return {
    client: Object.fromEntries(lines.map((l) => [l.name, `${l.quantity} ${l.unit}`])),
    order: Object.fromEntries(order.map((l) => [l.name, `${l.qty} ${l.unit}`])),
    notes: order.map((l) => l.note).filter(Boolean),
  };
}
const said = (o: Record<string, string>, re: RegExp) => Object.entries(o).filter(([k]) => re.test(k)).map(([k, v]) => `${k}: ${v}`);

describe("unit:gutterCounts5445 — the founder's house, line by line", () => {
  const SCREW8 = "#8 × 1/2″ Zip Screw · metal to metal: joints, elbows, bands", ELBOW = "2×3 A Elbow 75° · Corrugated · Aluminum", PIPE = "2×3 Square Corrugated Downspout · Aluminum";
  /** what every variant has: in both papers · the client's only · the order's only */
  const BOTH = {
    "5″ K-Style End Cap · Aluminum · 0.027″ · White": "2 ea", "5″ Hidden Hanger with Screw · K-Style · Aluminum": "21 ea",
    "#10 × 1 1/2″ Hanger Screw · for the gutter hangers · downspout to wall": "2 ea", "Anchor · plastic · downspout to wall": "2 ea", "Gutter Sealant": "1 ea",
  };
  const CLIENT = { "5″ K-Style Gutter · Aluminum · 0.027″ · White": "40 ft", "Gutter fabrication on site": "40 ft", "Gutter install · st 1": "40 ft", "Downspout install · st 1": "1 ea" };
  const ORDER = { "5″ K-Style Gutter · Aluminum · 0.027″ · White": "43 ft", "Touch Up Paint · White": "1 ea" };
  const STRAPS = { "2×3 Downspout Band · Aluminum": "2 ea" };
  /** `screws` — by the joints, 2 each: the outlet + the elbows + the offset + the drain adapter + the straps (#5445, the founder 25.12; was 22) */
  const VARIANTS: Record<string, { ds: Ds; screws: number; both: Record<string, string>; client: Record<string, string> }> = {
    corrugated: { ds: {}, screws: 2 + 3 * 2 + 2 * 2, both: { [`${ELBOW} · White`]: "3 ea", [`${PIPE} · White`]: "10 ft", "Outlet 2×3": "1 ea" }, client: STRAPS },
    plain: { ds: { dsStyle: "plain" }, screws: 2 + 2 * 2, both: { "2×3 Plain Square Downspout · Aluminum · White": "10 ft", "Outlet 2×3": "1 ea" }, client: { ...STRAPS, "Bend on site": "3 ea" } },
    round: {
      ds: { shape: "round", size: "3" }, screws: 2 + 3 * 2 + 2 * 2, client: { "3″ Round Downspout Band · Aluminum": "2 ea" },
      both: { "3″ Round Elbow 75° · Corrugated · Aluminum · White": "3 ea", "3″ Round Corrugated Downspout · Aluminum · White": "10 ft", "Outlet 3″ Round": "1 ea" },
    },
    drain: {
      ds: { bottom: { kind: "drain" } }, screws: 2 + 2 * 2 + 2 + 2 + 2 * 2, client: STRAPS,
      both: { [`${ELBOW} · White`]: "2 ea", "2×3 Offset 1″ · Corrugated · Aluminum · White": "1 ea", "2×3 Drain Adapter": "1 ea", [`${PIPE} · White`]: "10 ft", "Outlet 2×3": "1 ea" },
    },
    "plain into a drain": {
      ds: { dsStyle: "plain", bottom: { kind: "drain" } }, screws: 2 + 2 + 2 * 2, client: { ...STRAPS, "Bend on site": "4 ea" },
      both: { "2×3 Drain Adapter": "1 ea", "2×3 Plain Square Downspout · Aluminum · White": "10 ft", "Outlet 2×3": "1 ea" },
    },
  };
  for (const [v, x] of Object.entries(VARIANTS)) it(v, () => {
    const now = papers(elementsOf(x.ds));
    const both = { ...BOTH, [`${SCREW8} · White`]: `${x.screws} ea`, ...x.both };
    expect(now.client).toEqual({ ...both, ...CLIENT, ...x.client });
    // the order writes the colour as the item's variant («white») — and an outlet's too: the item is the same
    const plain = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, q]) => [k.replace(/^(Outlet .*?) · white$/i, "$1").toLowerCase(), q]));
    expect(plain(now.order)).toEqual(plain({ ...both, ...ORDER }));
    expect(now.notes.some((n) => n!.startsWith("Coil 5″ K-Style · runs 40′ · trimming 3′"))).toBe(true);
  });
});

describe("unit:gutterCounts5445 — what the crew makes is the client's, never the supplier's", () => {
  const STRAP = /Downspout Band/, EXT = /Extension/;
  it("a strap of the coil: a line of the estimate, none in the order; a bought band or a brick hook — in both", () => {
    const made = papers(elementsOf({}));
    expect([said(made.client, STRAP).length, said(made.order, STRAP)]).toEqual([1, []]);
    for (const [wall, re] of [["ds_strap", STRAP], ["brick_hook", /Brick Hook/]] as const) {
      const x = papers(elementsOf({ wall }));
      expect(said(x.order, re), wall).toEqual(said(x.client, re));
      expect(said(x.order, re), wall).toHaveLength(1);
    }
  });
  it("one downspout on each: the client pays for all of them, the order has the bought ones only", () => {
    const x = papers(elementsOf({}, { wall: "ds_strap" }));
    expect(said(x.client, STRAP)[0]).toMatch(/: 4 ea$/);
    expect(said(x.order, STRAP)[0]).toMatch(/: 2 ea$/);
  });
  it("the drawing changed after the signature — the kind of the strap, a downspout more, none left; the signed drawing known or not", () => {
    for (const known of [true, false]) {
      const order = (was: Ds[], now: Ds[]) => said(papers(elementsOf(...was), elementsOf(...now), {}, known).order, STRAP).map((s) => s.split(": ")[1]);
      expect(order([{}], [{ wall: "ds_strap" }]), `made → bought ${known}`).toEqual(["2 ea"]);
      expect(order([{ wall: "ds_strap" }], [{}]), `bought → made ${known}`).toEqual([]);
      expect(order([{}], [{}, {}]), `one more made ${known}`).toEqual([]);
      // the signed drawing is not on the phone: as for any piece, a person says whether the 2 of the estimate are still needed
      expect(order([{}], []), `none left ${known}`).toEqual(known ? [] : ["2 ea"]);
      expect(order([{ wall: "ds_strap" }], [{ wall: "ds_strap" }, { wall: "ds_strap" }]), `one more bought ${known}`).toEqual(["4 ea"]);
    }
  });
  it("an extension of 4 ft: a piece for the client, its length in the sticks of the order — 10 + 4 ft are 2 pieces of 10 ft; its elbow is no part of it", () => {
    const x = papers(elementsOf({ bottom: { kind: "extension", lengthIn: 48 } })), none = papers(elementsOf({}));
    expect(said(x.client, EXT)[0]).toMatch(/: 1 ea$/);
    expect(said(x.order, EXT)).toEqual([]);
    const pipe = /Corrugated.*Downspout|Downspout.*Corrugated/;
    expect([said(none.order, pipe)[0], said(x.order, pipe)[0]].map((s) => s?.split(": ")[1])).toEqual(["10 ft", "20 ft"]);
    expect(said(x.client, /Elbow/)).toEqual(said(none.client, /Elbow/));
  });
});

describe("unit:gutterCounts5445 — the downspout's window", () => {
  it("into a drain the offset is taken off or resized, and stays so — saved and read again", () => {
    for (const shape of ["rect", "round"] as const) {
      const ds = { ...DEFAULT_DS_ATTRS, shape, size: shape === "round" ? "3" : "2x3", dsStyle: "corrugated" as const, bottom: { kind: "drain" as const } };
      const offsets = (a: typeof ds) => {
        const d = fromElements(elementsOf(a as never));
        const back = fromElements(JSON.parse(JSON.stringify(toElements(d, "m"))));
        return computeGutterParts(toMeasurement(back)).parts.filter((p) => p.attrs.part === "offset").map((p) => `${p.attrs.lengthIn}×${p.qty}`);
      };
      expect(offsets(ds), shape).toEqual(["1×1"]);
      expect(offsets({ ...ds, ...offsetsPatch(ds, "A", { qty: 0 }) } as never), shape).toEqual([]);
      expect(offsets({ ...ds, ...offsetsPatch(ds, "A", { lengthIn: 4 }) } as never), shape).toEqual(["4×1"]);
      expect(dsFittings(ds)).toEqual([{ what: "elbow", qty: 2, of: shape === "round" ? "75°" : "A" }, { what: "offset", qty: 1, of: "1″" }]);
    }
  });
  it("the strap: three to choose from; no choice — of the coil on any wall; an old drawing's own kit, a company's own kit keep their word", () => {
    expect([...DS_STRAPS]).toEqual(["ds_strap_made", "ds_strap", "brick_hook"]);
    for (const shape of ["rect", "round"]) for (const wall of [undefined, "wood", "stucco", "brick"]) expect(strapOf({ shape, wall } as never), `${shape} ${wall}`).toBe("ds_strap_made");
    for (const kit of DS_STRAPS) for (const shape of ["rect", "round"] as const) {
      const a = changeDs({ ...DEFAULT_DS_ATTRS, shape, size: shape === "round" ? "3" : "2x3" }, { wall: kit }, choicesFor({}));
      expect(strapOf(a), `${shape} ${kit}`).toBe(kit);
    }
    expect(strapOf({ shape: "rect", wall: "sickle_hook" })).toBe("sickle_hook");
    // counted by the rules of an older estimate, the window says what that estimate has
    expect(strapOf({ shape: "rect", wall: "stucco" }, resolveGutterRules(RULES_BEFORE_17))).toBe("ds_strap");
    // «Стены обычно» and the kit of a wall a company saved before act on its new downspouts, with no row on the settings page
    expect(newDsAttrs(choicesFor({ ds: { wall: "brick" } })).wall).toBe("brick");
    expect(strapOf(newDsAttrs(choicesFor({ ds: { wall: "brick" }, wallKitByWall: { rect: { brick: "brick_hook" } } })) as never)).toBe("brick_hook");
  });
  it("in volume: into a drain both elbows are at the top, the offset just over the ground and nothing turns the water off the wall", () => {
    const pieces = (ds: Ds) => houseOf(fromElements(elementsOf({ dsStyle: "corrugated", ...ds }))).parts.filter((p) => p.kind === "elbow");
    const low = (ps: ReturnType<typeof pieces>) => Math.min(...ps.flatMap((p) => (p.pts as [number, number, number][]).map((q) => q[2])));
    const foot = pieces({}), drain = pieces({ bottom: { kind: "drain" } });
    expect(low(drain)).toBeGreaterThan(low(foot));
    const pipes = houseOf(fromElements(elementsOf({ bottom: { kind: "drain" } }))).parts.filter((p) => p.kind === "ds");
    expect(Math.min(...pipes.flatMap((p) => (p.pts as [number, number, number][]).map((q) => q[2])))).toBe(0);
  });
});

describe("unit:gutterCounts5445 — settings and prices a company has", () => {
  const joints = (raw: unknown, v: string) => rulesOfVersion(raw, v).joints!;
  it("its own sealant points act for the sealant and the solder in every version; the default corner is 2 of sealant, 1 of solder", () => {
    const own = { use: { joints: { corner_cut: { sealant: 3 } } } };
    for (const v of ["15", "16", "17"]) expect(joints(own, v).corner_cut, v).toMatchObject({ sealant: 3, solder: 3 });
    expect(joints({}, "17").corner_cut).toMatchObject({ sealant: 2, solder: 1 });
    expect(joints({}, "17").section).toMatchObject({ sealant: 1, solder: 2 });
    expect(joints({}, "16").corner_cut).toMatchObject({ sealant: 1, solder: 1 });
    expect(joints({}, "14").corner_cut).toMatchObject({ sealant: 2, solder: 2 });
  });
  it("a piece is 10 ft whatever was saved — and as it was in an older estimate", () => {
    const raw = { rules: { dsStickFt: 20 } };
    expect([toRulesOverride(raw).dsStickIn, rulesOfVersion(raw, "16").dsStickIn]).toEqual([120, 240]);
  });
  it("a price saved for the old leader head prices the one picked now, until the company prices its own; no second item is asked for", () => {
    const now = partsOf(elementsOf({ head: "conductor" })).find((p) => p.key.startsWith("leaderhead."))!;
    const item = (part: string, priceCents: number) => ({ id: part, kind: "material", name: part, unit: "ea", priceCents, attributes: { ...now.attrs, part, color: undefined } });
    const old = item("conductor_head", 9900), own = item("leader_head", 5500);
    expect(findPriced([old] as never, now).it?.id).toBe("conductor_head");
    expect(missingItems("co", [{ key: matchKey(now), part: now }], [old] as never, name)).toEqual([]);
    expect(findPriced([old, own] as never, now).it?.id).toBe("leader_head");
  });
  it("«Gutter fabrication on site»: a row of the work's prices, on by default, off by the key in the data; ready sections are not made", () => {
    const row = laborRows().find((r) => r.part.attrs.work === "fabricate")!;
    expect([name(row.part), row.part.unit]).toEqual(["Gutter fabrication on site", "ft"]);
    expect(laborRows().some((r) => r.part.attrs.work === "outlet_cut")).toBe(false);
    const feet = (raw: unknown) => partsOf(elementsOf({}), raw).find((p) => p.key === "labor.fabricate")?.qty;
    expect([feet({}), feet({ rules: { fabricationLine: false } }), feet({ rules: { seamless: false } })]).toEqual(["40", undefined, undefined]);
  });
});

describe("unit:gutterCounts5445 — a downspout for every started 50 ft (the founder 25.12: «не каждые 40 фит, а каждые 50»)", () => {
  const wall = (ft: number, n: number) => ({ runs: [{ id: "a", a: [0, 0], b: [ft * 12, 0], attrs: { profile: "k", size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" } }], downspouts: Array.from({ length: n }, (_, i) => ({ ...DEFAULT_DS_ATTRS, id: `d${i}`, runId: "a", atIn: 36 + i * 120 })) }) as never;
  const codes = (ft: number, n: number, settings?: unknown) => drawingChecks(wall(ft, n), readRules(settings).runPerDsFt).filter((h) => h.code === "ds_short").map((h) => h.need);
  const put = (ft: number, settings?: unknown) => { const r = readRules(settings); let n = 0; return autoDownspouts(wall(ft, 0), { spacingIn: r.runPerDsFt * 12, edgeIn: r.dsEdgeIn, attrs: DEFAULT_DS_ATTRS, newId: () => `n${++n}` }).downspouts.length; };
  it("50 ft — one, a foot more — two: what is put, what is checked and what the engine says", () => {
    expect([put(50), put(51)]).toEqual([1, 2]);
    expect([codes(50, 1), codes(51, 1)]).toEqual([[], [2]]);
    expect(toRulesOverride({}).maxRunPerDownspoutIn).toBe(600);
    expect(AUTO_DS_SPACING_IN).toBe(600);
  });
  it("the company's own number acts as it did; a document of an older version keeps 40", () => {
    const own = { rules: { runPerDsFt: 40 } };
    expect([put(41, own), codes(41, 1, own)]).toEqual([2, [2]]);
    expect(rulesOfVersion({}, "16").maxRunPerDownspoutIn).toBe(480);
    expect(rulesOfVersion({ rules: { runPerDsFt: 45 } }, "16").maxRunPerDownspoutIn).toBe(540);
  });
});

describe("unit:gutterCounts5445 — the screws of a joint (the founder 25.12)", () => {
  const zip = (settings: unknown, version = GUTTER_PARTS_VERSION) => {
    const p = computeGutterParts(toMeasurement(fromElements(elementsOf({})), { method: "cut" }), rulesOfVersion(settings, version)).parts.find((x) => (x.attrs.part === "screw" && x.attrs.screw === "8x0.5") || x.attrs.part === "rivet");
    return Number(p!.qty);
  };
  it("the one number is of every joint; the old «20 a downspout» is not read; rivets are counted the same", () => {
    expect(zip({})).toBe(12);
    expect(zip({ use: { perJoint: 3 } })).toBe(18);
    expect(zip({ use: { dsScrewsPerDs: 30 } })).toBe(12);
    expect(zip({ use: { dsJoin: "rivet" } })).toBe(12);
  });
  it("a joint the company counted itself stays its own", () => {
    expect(zip({ use: { joints: { ds: { rivets: 4 } } } })).toBe(2 + 5 * 4);
    expect(zip({ use: { perJoint: 3, joints: { outlet: { rivets: 0 } } } })).toBe(5 * 3);
  });
  it("a document of version 16 keeps its 20, or the company's; the new number never touches it", () => {
    expect(zip({}, "16")).toBe(22);
    expect(zip({ use: { dsScrewsPerDs: 30, perJoint: 3 } }, "16")).toBe(32);
  });
});
