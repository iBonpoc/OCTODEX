/**
 * #5149: on iPhone the end caps' «L/R» lay on their side, far off their lines, with north already up. react-native-svg 15.16.0 on iOS
 * (apple/Utils/RNSVGFabricConversions.h) does not take a prop back: the matrix is updated only when 6 numbers come, a dash array only when
 * a value comes — so `transform={undefined}` leaves the last turn on the node. The painter always sends the value («rotate(0 …)» too).
 * The browser drops a removed attribute, so e2e cannot see it: the tree is checked here, with the library's own extractors.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
// @ts-expect-error no types of react-dom in the app (web rendering only for this test)
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import type { Scene } from "../src/modules/gutters/canvas/scene";

/** what each drawn element was given, by its tag — the props before the DOM drops the undefined ones */
const seen: { tag: string; props: Record<string, unknown> }[] = [];
vi.mock("react-native-svg", async () => {
  const { createElement: el } = await import("react");
  const tag = (name: string) => (props: Record<string, unknown>) => { seen.push({ tag: name, props }); const { testID: _t, strokeDasharray: _d, ...rest } = props; return el(name, rest); };
  return { default: tag("svg"), G: tag("g"), Line: tag("line"), Path: tag("path"), Rect: tag("rect"), Text: tag("text") };
});
// the library's stroke extractor reaches react-native for colours, which the node runner cannot parse
vi.mock("../../../node_modules/react-native-svg/src/lib/extract/extractBrush", () => ({ default: (v: unknown) => v }));
vi.mock("@/theme/ThemeProvider", () => ({ useTheme: () => ({ c: { bg: "bg", ink: "ink", ov: "ov", drawing: { node: "node", story: ["s1", "s2"], part: { run: "g", ds: "d", fitting: "f", guard: "gu", remove: "r" } } } }) }));

import { SvgPainter } from "../src/modules/gutters/canvas/SvgPainter";

// by a runtime path: a typed import would type-check the library's own sources
const lib = "../../../node_modules/react-native-svg/src/lib/extract";
const { default: extractStroke } = (await import(/* @vite-ignore */ `${lib}/extractStroke.ts`)) as { default: (o: object, props: object, inherited: string[]) => void };
const { default: extractTransform } = (await import(/* @vite-ignore */ `${lib}/extractTransform.ts`)) as { default: (props: object) => number[] | null };

const scene = (flash: boolean, target: boolean): Scene => ({
  runs: [{ id: "a", a: [100, 50], b: [200, 50], story: 1, selected: false, face: [[100, 56], [200, 56]], flash, work: "new" }],
  corners: [],
  caps: [{ id: "cap-a", runId: "a", end: 0, at: [100, 50], dir: [-1, 0], side: "L", story: 1, selected: false, target, lifted: !target, work: "new" }],
  ds: [{ id: "d", at: [200, 60], story: 1, selected: false, text: "D1", kind: "rectRibbed", alongX: true, pill: { text: "D1 · 10′", more: [0, 30] }, work: "new", elbows: 0, offsets: 0, inward: [0, 1], along: [1, 0] }],
  labels: [{ id: "len:a", kind: "len", text: "12′", x: 150, y: 30, w: 40, h: 16 }],
});
const draw = (turnDeg: number, s = scene(false, true)) => {
  seen.length = 0;
  renderToStaticMarkup(createElement(SvgPainter, { scene: s, w: 400, h: 300, turnDeg }));
  return [...seen];
};
/** what iOS keeps on a node after a new value: the old one stays unless a new one comes */
const matrixAfter = (old: number[] | null, transform: unknown) => {
  const m = extractTransform({ transform });
  return m && m.length === 6 ? [...m] : old;
};
const dashAfter = (old: readonly unknown[] | null, strokeDasharray: unknown) => {
  const o: { strokeDasharray?: readonly unknown[] | null } = {};
  extractStroke(o, { strokeDasharray }, []);
  return o.strokeDasharray ?? old;
};
/** the turned things: the cap's letter, the downspout's wide mark and its words, the length's label */
const turned = (els: typeof seen) => els.filter((e) => "transform" in e.props);

describe("react-native-svg on iOS does not take a turn back (#5149)", () => {
  it("north up: the letter, the wide mark, its words and the label each still get a zero turn, a matrix of 6 numbers", () => {
    const els = turned(draw(0));
    expect(els).toHaveLength(4);
    for (const e of els) expect(matrixAfter(null, e.props.transform)).toEqual([1, 0, 0, 1, 0, 0]);
  });
  it("turned 90°, then back to north: nothing stays turned", () => {
    const first = turned(draw(90)), back = turned(draw(0));
    expect(back).toHaveLength(first.length);
    first.forEach((e, i) => {
      const was = matrixAfter(null, e.props.transform);
      expect(was).not.toEqual([1, 0, 0, 1, 0, 0]);
      matrixAfter(was, back[i]!.props.transform)!.forEach((v, k) => expect(v).toBeCloseTo([1, 0, 0, 1, 0, 0][k]!, 9));
    });
  });
  it("a flipped face line turns solid, a lifted end's ring loses the target's dashes", () => {
    const dashed = (els: typeof seen) => els.filter((e) => e.props.id === "face-a" || /^(target|lift)-/.test(String(e.props.id)));
    const before = dashed(draw(0, scene(false, true))), after = dashed(draw(0, scene(true, false)));
    expect(before).toHaveLength(2);
    before.forEach((e, i) => {
      const was = dashAfter(null, e.props.strokeDasharray);
      expect(was).toHaveLength(2);
      expect(dashAfter(was, after[i]!.props.strokeDasharray), String(after[i]!.props.id)).toEqual([]);
    });
  });
});

describe("guard: the painter never sends an empty turn or dash (#5149)", () => {
  it("every `transform` and `strokeDasharray` of SvgPainter is a value in all cases", () => {
    const src = readFileSync(join(__dirname, "../src/modules/gutters/canvas/SvgPainter.tsx"), "utf8");
    const sf = ts.createSourceFile("p.tsx", src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const bad: string[] = [];
    let n = 0;
    const visit = (node: ts.Node) => {
      if (ts.isJsxAttribute(node) && /^(transform|strokeDasharray)$/.test(node.name.getText(sf))) {
        n++;
        const v = node.initializer?.getText(sf) ?? "";
        if (/\bundefined\b|\bnull\b|&&/.test(v)) bad.push(`${node.name.getText(sf)}=${v}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    expect(n).toBeGreaterThan(5);
    expect(bad).toEqual([]);
  });
});
